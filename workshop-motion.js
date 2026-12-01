// Each matte follows one original frame. Alpha limits the effect; the red
// channel separates flexible material from illuminated glass.
function workshopMovement(parent, visible) {
  const atlas = new Image();
  const url = 'assets/theatre/workshop-gesture/materials.png';
  const canvas = document.createElement('canvas');
  canvas.className = 'workshop-material';
  canvas.hidden = true;
  parent.append(canvas);
  let source, point, frame = 0, draw, upload, fallback;
  const columns=8, rows=18, cellWidth=384, cellHeight=216;

  function setup() {
    const gl = canvas.getContext('webgl',{alpha:true,premultipliedAlpha:false,antialias:false,depth:false});
    if (!gl) return useFallback();
    const program = gl.createProgram();
    function shader(type,code) {
      const part=gl.createShader(type);
      gl.shaderSource(part,code);
      gl.compileShader(part);
      gl.attachShader(program,part);
      gl.deleteShader(part);
    }
    shader(gl.VERTEX_SHADER,`attribute vec2 vertex;
      varying vec2 uv;
      void main(){ uv=vec2(vertex.x*.5+.5,.5-vertex.y*.5); gl_Position=vec4(vertex,0.,1.); }`);
    shader(gl.FRAGMENT_SHADER,`precision highp float;
      varying vec2 uv;
      uniform sampler2D painting, matte;
      uniform float phase;
      void main(){
        vec4 material=texture2D(matte,uv);
        float weight=material.a*material.r;
        float lamp=material.a*(1.-material.r);
        if(material.a<.004) discard;
        float sway=sin(phase+.32*sin(uv.y*4.0)+.25*sin(uv.x*12.));
        vec2 shift=vec2(4.1/1920.,.4/1080.)*weight*sway;
        vec3 rgb=texture2D(painting,uv-shift).rgb;
        rgb+=vec3(.092,.064,.026)*lamp*(.48+.38*sin(phase*2.)+.14*sin(phase*5.));
        gl_FragColor=vec4(rgb,smoothstep(.004,.08,material.a));
      }`);
    gl.linkProgram(program);
    if (!gl.getProgramParameter(program,gl.LINK_STATUS)) return useFallback();
    gl.useProgram(program);
    gl.bindBuffer(gl.ARRAY_BUFFER,gl.createBuffer());
    gl.bufferData(gl.ARRAY_BUFFER,new Float32Array([-1,-1,3,-1,-1,3]),gl.STATIC_DRAW);
    const vertex=gl.getAttribLocation(program,'vertex');
    gl.enableVertexAttribArray(vertex);
    gl.vertexAttribPointer(vertex,2,gl.FLOAT,false,0,0);
    const textures=['painting','matte'].map((name,i)=>{
      const tex=gl.createTexture();
      gl.activeTexture(gl.TEXTURE0+i);
      gl.bindTexture(gl.TEXTURE_2D,tex);
      for (const axis of [gl.TEXTURE_WRAP_S,gl.TEXTURE_WRAP_T]) gl.texParameteri(gl.TEXTURE_2D,axis,gl.CLAMP_TO_EDGE);
      for (const filter of [gl.TEXTURE_MIN_FILTER,gl.TEXTURE_MAG_FILTER]) gl.texParameteri(gl.TEXTURE_2D,filter,gl.LINEAR);
      gl.uniform1i(gl.getUniformLocation(program,name),i);
      return tex;
    });
    const tile=document.createElement('canvas');
    tile.width=cellWidth;
    tile.height=cellHeight;
    const ctx=tile.getContext('2d');
    ctx.globalCompositeOperation='copy';
    const phase=gl.getUniformLocation(program,'phase');
    upload=()=>{
      ctx.drawImage(atlas,(point%columns)*cellWidth,Math.floor(point/columns)*cellHeight,
        cellWidth,cellHeight,0,0,cellWidth,cellHeight);
      [source,tile].forEach((image,i)=>{
        gl.activeTexture(gl.TEXTURE0+i);
        gl.bindTexture(gl.TEXTURE_2D,textures[i]);
        gl.texImage2D(gl.TEXTURE_2D,0,gl.RGBA,gl.RGBA,gl.UNSIGNED_BYTE,image);
      });
    };
    draw=now=>{
      gl.clear(gl.COLOR_BUFFER_BIT);
      gl.uniform1f(phase,(now%6000)*2*Math.PI/6000);
      gl.drawArrays(gl.TRIANGLES,0,3);
    };
    canvas.addEventListener('webglcontextlost',()=>{
      useFallback();
      refresh();
    },{once:true});
    gl.viewport(0,0,canvas.width,canvas.height);
  }

  // Preserve the silhouette in browsers that only provide a 2D canvas.
  function useFallback() {
    canvas.hidden=true;
    fallback=document.createElement('canvas');
    fallback.width=canvas.width;
    fallback.height=canvas.height;
    fallback.className='workshop-material workshop-fallback';
    parent.append(fallback);
    const ctx=fallback.getContext('2d');
    upload=()=>{
      ctx.globalCompositeOperation='copy';
      ctx.drawImage(source,0,0);
      ctx.globalCompositeOperation='destination-in';
      ctx.drawImage(atlas,(point%columns)*cellWidth,Math.floor(point/columns)*cellHeight,
        cellWidth,cellHeight,0,0,fallback.width,fallback.height);
    };
    draw=null;
  }
  function tick(now) {
    frame=0;
    if (!source || document.hidden || !visible() || !draw) return;
    draw(now);
    frame=requestAnimationFrame(tick);
  }
  function refresh() {
    if (!source || !visible() || !atlas.complete || !atlas.naturalWidth) return;
    if (!upload) {
      canvas.width=source.videoWidth || source.width;
      canvas.height=source.videoHeight || source.height;
      setup();
    }
    upload();
    (fallback || canvas).hidden=false;
    if (draw) {
      draw(performance.now());
      if (!frame) frame=requestAnimationFrame(tick);
    }
  }
  atlas.onload=refresh;
  document.addEventListener('visibilitychange',()=>{
    if (!document.hidden) refresh();
  });
  return {
    prepare(){ if (!atlas.src) atlas.src=url; },
    show(image,index){
      source=image;
      point=index;
      this.prepare();
      refresh();
    },
    hide(){
      source=null;
      canvas.hidden=true;
      if (fallback) fallback.hidden=true;
      cancelAnimationFrame(frame);
      frame=0;
    }
  };
}
