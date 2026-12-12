// Each matte follows one original frame. Alpha limits the effect; the red
// channel separates flexible material from illuminated glass.
function paintedMaterials(parent, visible, scenePaintPending) {
  const atlases=new Map();
  let atlas, columns, cellWidth, cellHeight;
  function prepare(name,part=0) {
    const key=name+'/'+part;
    if (atlases.has(key)) return atlases.get(key);
    const image=new Image();
    image.onload=()=>{
      if(atlases.get(key)!==image)return;
      gpu?.prepareMatte(image);
      if (atlas===image) invalidate();
    };
    const legacyUrl = name === 'wide' ? 'assets/theatre/workshop-gesture/materials.png' :
      'assets/theatre/'+name+'/'+part+'.webp';
    image.loadOriginal=()=>{if(!image.hasAttribute('src')) image.src=legacyUrl;};
    if(name==='wide' && window.VideoDecoder && gpu && !gpu.failed && !navigator.connection?.saveData &&
        typeof DecompressionStream==='function') {
      image.tiles=loadGardenTiles(()=>{if(atlas===image)invalidate();},image.loadOriginal);
    } else image.loadOriginal();
    atlases.set(key,image);
    if (atlases.size>3) {
      const oldest=[...atlases].find(([other,value])=>other!==key && value!==atlas);
      if (oldest) {
        oldest[1].tiles?.dispose();
        gpu?.forgetMatte(oldest[1]);
        atlases.delete(oldest[0]);
      }
    }
    return image;
  }
  const canvas = document.createElement('canvas');
  canvas.className = 'workshop-material';
  canvas.hidden = true;
  parent.prepend(canvas);
  let useDisplacement = false;
  let source, point=-1, cell=0, frame=0, draw, upload, fallback, glow;
  let cameraMap=null, cameraPhase=0, presented=null, details=[], ensureBackup, currentFrame;
  let lastViewTick=null, deferredAmbient=false, dirty=false;
  let uploadedMap, uploadedSource, uploadedPoint=-1, uploadedAtlas;
  const planes=decodedPlanes();
  let pendingFrame=null, pendingSource=null, pendingPoint=-1, nativeUpload;
  function releaseFrame() {
    pendingFrame?.close();
    pendingFrame=null;
    pendingSource=null;
  }
  // Atlas, decoder and GPU notifications can arrive together between paints.
  // Submit one view at the current scroll position on the next display tick.
  function invalidate() {
    if (!source) return;
    dirty=true;
    schedule();
  }
  const gpu=theatreGpuCamera(parent,invalidate);
  function drawGpu(now) {
    return gpu?.draw(source,point,cameraMap,cameraPhase,atlas,cell,columns,cellWidth,cellHeight,useDisplacement,details,now,ensureBackup,currentFrame);
  }
  let preparing = false, trimTextures;
  function hasMatte() {return Boolean(atlas?.naturalWidth);}
  function hasLivingDetails(){return hasMatte() || atlas?.tiles?.ready || details.length>0;}
  function hasMotion() {return Boolean(cameraMap?.pixels && Math.abs(cameraPhase)>.002);}

  function setup() {
    if (preparing || upload) return;
    preparing = true;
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
      uniform sampler2D painting, matte, luma, chroma;
      uniform bool planar, fullRange, nativeFilm;
      vec3 paintingAt(vec2 coord){
        if(!planar)return texture2D(painting,coord).rgb;
        float y=texture2D(luma,coord).r;
        vec2 uv=texture2D(chroma,coord).ra-vec2(128./255.);
        if(!fullRange){y=(y*255.-16.)/219.;uv*=255./224.;}
        return clamp(vec3(y+1.5748*uv.y,y-.187324*uv.x-.468124*uv.y,y+1.8556*uv.x),0.,1.);
      }
      uniform float phase;
      uniform bool displacementMap, hasMaterial, hasCamera;
      uniform sampler2D vectors;
      uniform vec2 gridOrigin, gridSize, atlasSize, imageSize;
      uniform float cameraPhase;
      vec2 velocity(vec2 pos){
        vec2 coord=(gridOrigin+.5+clamp(pos,0.,1.)*(gridSize-1.))/atlasSize;
        vec4 flow=texture2D(vectors,coord);
        return ((cameraPhase>=0.?flow.rg:flow.ba)*255.-128.)*.5/imageSize;
      }
      void main(){
        vec2 pos=uv;
        if(hasCamera){
          float t=abs(cameraPhase);
          pos=uv-t*velocity(uv);
          pos=clamp(uv-t*velocity(pos),0.,1.);
        }
        vec4 material=hasMaterial ? texture2D(matte,pos) : vec4(0.);
        float weight=material.a*material.r;
        float lamp=material.a*(1.-material.r);
        if(material.a<.004){
          if(!hasCamera && !nativeFilm) discard;
          gl_FragColor=vec4(paintingAt(pos),1.);
          return;
        }
        float sway=sin(phase+.32*sin(pos.y*4.0)+.25*sin(pos.x*12.));
        vec2 shift=mix(vec2(4.1/1920.,.4/1080.),vec2(.0042,.00075),material.b)*weight*sway;
        // In the sky set the green and blue channels describe the direction
        // and amplitude at each point of the clouds and suspended crescent.
        if(displacementMap) shift=(material.gb*2.-1.)*vec2(.028,.006)*weight*sin(phase);
        vec3 rgb=paintingAt(pos-shift);
        rgb+=vec3(.092,.064,.026)*lamp*(.48+.38*sin(phase*2.)+.14*sin(phase*5.));
        float alpha=smoothstep(.004,.08,material.a);
        if(hasCamera || nativeFilm) gl_FragColor=vec4(mix(paintingAt(pos),rgb,alpha),1.);
        else gl_FragColor=vec4(rgb,alpha);
      }`);
    gl.linkProgram(program);
    const parallel = gl.getExtension('KHR_parallel_shader_compile');
    function complete() {
      if (parallel && !gl.isContextLost() && !gl.getProgramParameter(program,parallel.COMPLETION_STATUS_KHR)) {
        requestAnimationFrame(complete);
        return;
      }
      install();
      invalidate();
    }
    function install() {
      if (!gl.getProgramParameter(program,gl.LINK_STATUS)) return useFallback();
      gl.useProgram(program);
      gl.bindBuffer(gl.ARRAY_BUFFER,gl.createBuffer());
      gl.bufferData(gl.ARRAY_BUFFER,new Float32Array([-1,-1,3,-1,-1,3]),gl.STATIC_DRAW);
      const vertex=gl.getAttribLocation(program,'vertex');
      gl.enableVertexAttribArray(vertex);
      gl.vertexAttribPointer(vertex,2,gl.FLOAT,false,0,0);
      ['painting','matte','vectors','luma','chroma'].forEach((name,i)=>{
        const tex=gl.createTexture();
        gl.activeTexture(gl.TEXTURE0+i);
        gl.bindTexture(gl.TEXTURE_2D,tex);
        for (const axis of [gl.TEXTURE_WRAP_S,gl.TEXTURE_WRAP_T]) gl.texParameteri(gl.TEXTURE_2D,axis,gl.CLAMP_TO_EDGE);
        for (const filter of [gl.TEXTURE_MIN_FILTER,gl.TEXTURE_MAG_FILTER]) gl.texParameteri(gl.TEXTURE_2D,filter,gl.LINEAR);
        gl.texImage2D(gl.TEXTURE_2D,0,gl.RGBA,1,1,0,gl.RGBA,gl.UNSIGNED_BYTE,new Uint8Array(4));
        gl.uniform1i(gl.getUniformLocation(program,name),i);
      });
      const tile=document.createElement('canvas');

      const ctx=tile.getContext('2d');
      const phase=gl.getUniformLocation(program,'phase');
      const uniforms={};
      for(const name of ['displacementMap','hasMaterial','hasCamera','gridOrigin','gridSize','atlasSize','imageSize','cameraPhase','planar','fullRange','nativeFilm']){
        uniforms[name]=gl.getUniformLocation(program,name);
      }
      let artWidth=0, artHeight=0, planeWidth=0, planeHeight=0;
      function uploadPlanes(data) {
        const w=canvas.width,h=canvas.height;
        const resize=planeWidth!==w || planeHeight!==h;
        gl.pixelStorei(gl.UNPACK_ALIGNMENT,1);
        gl.activeTexture(gl.TEXTURE3);
        if(resize)gl.texImage2D(gl.TEXTURE_2D,0,gl.LUMINANCE,w,h,0,gl.LUMINANCE,gl.UNSIGNED_BYTE,null);
        gl.texSubImage2D(gl.TEXTURE_2D,0,0,0,w,h,gl.LUMINANCE,gl.UNSIGNED_BYTE,data.bytes.subarray(0,data.lumaSize));
        gl.activeTexture(gl.TEXTURE4);
        if(resize)gl.texImage2D(gl.TEXTURE_2D,0,gl.LUMINANCE_ALPHA,w/2,h/2,0,gl.LUMINANCE_ALPHA,gl.UNSIGNED_BYTE,null);
        gl.texSubImage2D(gl.TEXTURE_2D,0,0,0,w/2,h/2,gl.LUMINANCE_ALPHA,gl.UNSIGNED_BYTE,data.bytes.subarray(data.lumaSize));
        gl.uniform1i(uniforms.fullRange,Number(data.fullRange));
        planeWidth=w;planeHeight=h;
      }
      trimTextures=()=>{
        for(let unit=0;unit<5;unit++){
          gl.activeTexture(gl.TEXTURE0+unit);
          gl.texImage2D(gl.TEXTURE_2D,0,gl.RGBA,1,1,0,gl.RGBA,gl.UNSIGNED_BYTE,null);
        }
        artWidth=artHeight=planeWidth=planeHeight=0;
      };
      upload=()=>{
        const newFrame=uploadedSource!==source || uploadedPoint!==point;
        if(newFrame){
          const data=planes.take(source,point);
          gl.uniform1i(uniforms.planar,Number(!!data));
          if(data)uploadPlanes(data);
          else {
            gl.activeTexture(gl.TEXTURE0);
            if(artWidth!==canvas.width || artHeight!==canvas.height){
              artWidth=canvas.width;artHeight=canvas.height;
              gl.texImage2D(gl.TEXTURE_2D,0,gl.RGBA,artWidth,artHeight,0,gl.RGBA,gl.UNSIGNED_BYTE,null);
            }
            let native=false;
            if(pendingFrame && pendingSource===source && pendingPoint===point){
              try {
                gl.texSubImage2D(gl.TEXTURE_2D,0,0,0,gl.RGBA,gl.UNSIGNED_BYTE,pendingFrame);
                if(nativeUpload===undefined)nativeUpload=gl.getError()===gl.NO_ERROR;
                native=nativeUpload;
              } catch {nativeUpload=false;}
            }
            if(!native)gl.texSubImage2D(gl.TEXTURE_2D,0,0,0,gl.RGBA,gl.UNSIGNED_BYTE,source);
          }
          releaseFrame();
          uploadedSource=source;
          uploadedPoint=point;
        }
        if(hasMatte() && (newFrame || uploadedAtlas!==atlas)){
          if(tile.width!==cellWidth || tile.height!==cellHeight){tile.width=cellWidth;tile.height=cellHeight;}
          ctx.globalCompositeOperation='copy';
          ctx.drawImage(atlas,(cell%columns)*cellWidth,Math.floor(cell/columns)*cellHeight,
            cellWidth,cellHeight,0,0,cellWidth,cellHeight);
          gl.activeTexture(gl.TEXTURE1);
          gl.texImage2D(gl.TEXTURE_2D,0,gl.RGBA,gl.RGBA,gl.UNSIGNED_BYTE,tile);
          uploadedAtlas=atlas;
        }
        if(hasMotion() && uploadedMap!==cameraMap){
          gl.activeTexture(gl.TEXTURE2);
          gl.texImage2D(gl.TEXTURE_2D,0,gl.RGBA,cameraMap.width,cameraMap.height,0,gl.RGBA,gl.UNSIGNED_BYTE,cameraMap.pixels);
          uploadedMap=cameraMap;
        }
        gl.uniform1i(uniforms.displacementMap,Number(useDisplacement));
        gl.uniform1i(uniforms.hasMaterial,Number(hasMatte()));
        // Safari can composite a newer video frame below an older material patch.
        // Draw both from the same uploaded frame to avoid bright cutout edges.
        gl.uniform1i(uniforms.nativeFilm,Number(source instanceof HTMLVideoElement));
        gl.uniform1i(uniforms.hasCamera,Number(hasMotion()));
        if(hasMotion()){
          const m=cameraMap;
          gl.uniform2f(uniforms.gridOrigin,(point%m.columns)*m.tileWidth,Math.floor(point/m.columns)*m.tileHeight);
          gl.uniform2f(uniforms.gridSize,m.tileWidth,m.tileHeight);
          gl.uniform2f(uniforms.atlasSize,m.width,m.height);
          gl.uniform2f(uniforms.imageSize,canvas.width,canvas.height);
          gl.uniform1f(uniforms.cameraPhase,cameraPhase);
        }
      };
      draw=now=>{
        gl.viewport(0,0,canvas.width,canvas.height);
        gl.clear(gl.COLOR_BUFFER_BIT);
        gl.uniform1f(phase,(now%6000)*2*Math.PI/6000);
        gl.drawArrays(gl.TRIANGLES,0,3);
      };
      canvas.addEventListener('webglcontextlost',()=>{
        presented=null;
        useFallback();
        invalidate();
      },{once:true});
      gl.viewport(0,0,canvas.width,canvas.height);
    }
    if (parallel) requestAnimationFrame(complete);
    else install();
  }

  // Preserve the silhouette in browsers that only provide a 2D canvas.
  function useFallback() {
    canvas.hidden=true;
    trimTextures=null;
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
      masks.drawImage(atlas,(cell%columns)*cellWidth,Math.floor(cell/columns)*cellHeight,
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
    if (!source || document.hidden || !visible() || !hasLivingDetails()) return;
    if (scenePaintPending() || lastViewTick===document.timeline.currentTime) {
      deferredAmbient=scenePaintPending();
      frame=requestAnimationFrame(tick);
      return;
    }
    if (gpu?.active) {
      if(!drawGpu(now)) {refresh();return;}
    }
    else if (draw) draw(now);
    else return;
    frame=requestAnimationFrame(tick);
  }
  function conceal() {
    gpu?.conceal();
    canvas.hidden=true;
    if (fallback) fallback.hidden=glow.hidden=true;
    cancelAnimationFrame(frame);
    frame=0;
    presented=null;
  }
  function refresh() {
    dirty=false;
    if (!source || !visible()) {conceal();return;}
    lastViewTick=document.timeline.currentTime;
    deferredAmbient=false;
    if (drawGpu(performance.now())) {
      canvas.hidden=true;
      if(fallback) fallback.hidden=glow.hidden=true;
      presented=gpu.position;
      if(hasLivingDetails() && !frame)frame=requestAnimationFrame(tick);
      return;
    }
    if(gpu?.failed || source instanceof HTMLVideoElement)atlas?.loadOriginal();
    // The WebGL backup has one motion field per pose. It may take over mid-shot.
    cameraPhase=Math.max(-1,Math.min(1,cameraPhase));
    ensureBackup?.();
    if (!hasMatte() && !hasMotion()) {conceal();return;}
    const width=source.videoWidth || source.width, height=source.videoHeight || source.height;
    if (canvas.width!==width || canvas.height!==height) {
      canvas.width=width;canvas.height=height;
      if (fallback) {fallback.width=glow.width=width;fallback.height=glow.height=height;}
    }
    if (gpu?.pending && !upload) {conceal();return;}
    if (!upload) setup();
    if (!upload) return;
    if (fallback && !hasMatte()) {conceal();return;}
    upload();
    (fallback || canvas).hidden=false;
    if (glow) glow.hidden=false;
    presented=draw && hasMotion() ? point+cameraPhase : null;
    if (draw) {
      draw(performance.now());
      if (hasMatte() && !frame) frame=requestAnimationFrame(tick);
    }
  }

  document.addEventListener('visibilitychange',()=>{
    if (!document.hidden) invalidate();
  });
  return {
    prepare,
    prime() { if(gpu && !gpu.failed) gpu.prime(); else setup(); },
    capture(image,index,frame,needsOverlay){
      if(gpu && !gpu.failed && !navigator.connection?.saveData)gpu.prime();
      releaseFrame();
      if(gpu?.capture(image,index,frame)) return true;
      if(fallback || !needsOverlay)return;
      planes.capture(image,index,frame);
      if(nativeUpload===false)return;
      try{
        pendingFrame=frame.clone();
        pendingSource=image;
        pendingPoint=index;
      }catch{nativeUpload=false;}
    },
    get position(){return presented;},
    get opaque(){return !!gpu?.active;},
    show(image,index,name,displacement,map,phase,cues=[],backup,original){
      details=cues;
      ensureBackup=backup;
      currentFrame=original;
      const wide=name==='wide';
      const part=wide ? 0 : Math.floor(index/72);
      const next=name ? prepare(name,part) : null;
      const readyMap=map?.pixels && (!fallback || (gpu && !gpu.failed)) ? map : null;
      if(!readyMap || Math.abs(phase)<.002)phase=0;
      if(source===image && point===index && atlas===next && cameraMap===readyMap && cameraPhase===phase){
        if(deferredAmbient || dirty) refresh();
        return;
      }
      source=image;
      point=index;
      atlas=next;
      cameraMap=readyMap;
      cameraPhase=phase;
      useDisplacement=displacement;
      cell=wide ? index : index%72;
      columns=wide ? 8 : 18;
      cellWidth=wide ? 384 : 144;
      cellHeight=wide ? 216 : 312;
      if(name && !wide && cell>59 && part<2)prepare(name,part+1);
      if(name && !wide && cell<12 && part>0)prepare(name,part-1);
      refresh();
    },
    releaseWideMatte(){
      const image=atlases.get('wide/0');
      if(!image || (source && atlas===image))return;
      image.tiles?.dispose();
      gpu?.forgetMatte(image);
      atlases.delete('wide/0');
      if(atlas===image)atlas=null;
      if(uploadedAtlas===image)uploadedAtlas=null;
    },
    release(){
      this.hide();
      for(const image of atlases.values()){image.tiles?.dispose();gpu?.forgetMatte(image);}
      atlases.clear();
      atlas=uploadedAtlas=null;
      canvas.width=canvas.height=1;
      if(fallback) fallback.width=fallback.height=glow.width=glow.height=1;
      gpu?.trim();
      trimTextures?.();
      planes.trim();
    },
    hide(){
      planes.clear();
      gpu?.conceal();
      releaseFrame();
      if(!source)return;
      source=null;
      ensureBackup=currentFrame=null;
      cameraMap=null;
      uploadedSource=null;
      uploadedMap=null;
      conceal();
    }
  };
}
