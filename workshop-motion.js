// Each matte follows one original frame. Alpha limits the effect; the red
// channel separates flexible material from illuminated glass.
function paintedMaterials(parent, visible) {
  const atlases=new Map();
  let atlas, columns, cellWidth, cellHeight;
  function prepare(name,part=0) {
    const key=name+'/'+part;
    if (atlases.has(key)) return atlases.get(key);
    const image=new Image();
    image.onload=()=>{if (atlas===image) refresh();};
    image.src = name === 'wide' ? 'assets/theatre/workshop-gesture/materials.png' :
      'assets/theatre/'+name+'/'+part+'.webp';
    atlases.set(key,image);
    if (atlases.size>3) {
      const oldest=[...atlases].find(([other,value])=>other!==key && value!==atlas);
      if (oldest) atlases.delete(oldest[0]);
    }
    return image;
  }
  const canvas = document.createElement('canvas');
  canvas.className = 'workshop-material';
  canvas.hidden = true;
  parent.append(canvas);
  let useDisplacement = false;
  let source, point, frame = 0, draw, upload, fallback, glow;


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
      uniform bool displacementMap;
      void main(){
        vec4 material=texture2D(matte,uv);
        float weight=material.a*material.r;
        float lamp=material.a*(1.-material.r);
        if(material.a<.004) discard;
        float sway=sin(phase+.32*sin(uv.y*4.0)+.25*sin(uv.x*12.));
        vec2 shift=mix(vec2(4.1/1920.,.4/1080.),vec2(.0042,.00075),material.b)*weight*sway;
        // In the sky set the green and blue channels describe the direction
        // and amplitude at each point of the clouds and suspended crescent.
        if(displacementMap) shift=(material.gb*2.-1.)*vec2(.028,.006)*weight*sin(phase);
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

    const ctx=tile.getContext('2d');
    const phase=gl.getUniformLocation(program,'phase');
    const displacementMap=gl.getUniformLocation(program,'displacementMap');
    upload=()=>{
      gl.uniform1i(displacementMap,Number(useDisplacement));
      if (tile.width!==cellWidth || tile.height!==cellHeight) {tile.width=cellWidth;tile.height=cellHeight;}
      ctx.globalCompositeOperation='copy';
      ctx.drawImage(atlas,(point%columns)*cellWidth,Math.floor(point/columns)*cellHeight,
        cellWidth,cellHeight,0,0,cellWidth,cellHeight);
      [source,tile].forEach((image,i)=>{
        gl.activeTexture(gl.TEXTURE0+i);
        gl.bindTexture(gl.TEXTURE_2D,textures[i]);
        gl.texImage2D(gl.TEXTURE_2D,0,gl.RGBA,gl.RGBA,gl.UNSIGNED_BYTE,image);
      });
    };
    draw=now=>{
      gl.viewport(0,0,canvas.width,canvas.height);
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
    glow=document.createElement('canvas');
    glow.width=canvas.width;
    glow.height=canvas.height;
    glow.className='workshop-material material-glow';
    parent.append(glow);
    const tile=document.createElement('canvas');
    const masks=tile.getContext('2d',{willReadFrequently:true});
    const surfaces=[fallback,glow].map(node=>node.getContext('2d'));
    upload=()=>{
      if (tile.width!==cellWidth || tile.height!==cellHeight) {tile.width=cellWidth;tile.height=cellHeight;}
      masks.globalCompositeOperation='copy';
      masks.drawImage(atlas,(point%columns)*cellWidth,Math.floor(point/columns)*cellHeight,
        cellWidth,cellHeight,0,0,cellWidth,cellHeight);
      const raw=masks.getImageData(0,0,cellWidth,cellHeight);
      const mask=masks.createImageData(cellWidth,cellHeight);
      for (const [channel,ctx] of surfaces.entries()) {
        for (let i=0;i<raw.data.length;i+=4) {
          const bend=raw.data[i]/255;
          mask.data[i+3]=raw.data[i+3]*(channel ? 1-bend : bend);
        }
        masks.putImageData(mask,0,0);
        ctx.globalCompositeOperation='copy';
        ctx.drawImage(source,0,0);
        ctx.globalCompositeOperation='destination-in';
        ctx.drawImage(tile,0,0,canvas.width,canvas.height);
      }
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
    const width=source.videoWidth || source.width, height=source.videoHeight || source.height;
    if (canvas.width!==width || canvas.height!==height) {
      canvas.width=width; canvas.height=height;
      if (fallback) {fallback.width=glow.width=width;fallback.height=glow.height=height;}
    }
    if (!upload) setup();
    upload();
    (fallback || canvas).hidden=false;
    if (glow) glow.hidden=false;
    if (draw) {
      draw(performance.now());
      if (!frame) frame=requestAnimationFrame(tick);
    }
  }

  document.addEventListener('visibilitychange',()=>{
    if (!document.hidden) refresh();
  });
  return {
    prepare,
    show(image,index,name,displacement=false){
      useDisplacement=displacement;
      const wide=name==='wide';
      const part=wide ? 0 : Math.floor(index/72);
      const next=prepare(name,part);
      if (next!==atlas && !next.naturalWidth) this.hide();
      atlas=next;
      columns=wide ? 8 : 18;
      cellWidth=wide ? 384 : 144;
      cellHeight=wide ? 216 : 312;
      source=image;
      point=wide ? index : index%72;
      if (!wide && point>59 && part<2) prepare(name,part+1);
      if (!wide && point<12 && part>0) prepare(name,part-1);
      refresh();
    },
    hide(){
      source=null;
      canvas.hidden=true;
      if (fallback) fallback.hidden=glow.hidden=true;
      cancelAnimationFrame(frame);
      frame=0;
    }
  };
}
