// Keep the decoder's full-resolution surface on the GPU between trackpad events.
// The external texture stays valid until its owning VideoFrame is closed.
function theatreGpuCamera(parent, onReady) {
  if (!navigator.gpu || !window.VideoFrame) return null;
  const canvas = document.createElement('canvas');
  canvas.className = 'workshop-material';
  canvas.hidden = true;
  parent.prepend(canvas);
  let device, context, pipeline, initialization, failed = false;
  let submitted=0, completed=0, needsFrame=false, presentedSource, presentedPoint=null;
  let sampler, uniformBuffer, fieldTexture, matteTexture, fieldView, matteView, bindings;
  let lastField, lastAtlas, lastCell=-1, source, point, frame, picture, pending;
  const neutral={width:1,height:1,tileWidth:2,tileHeight:2,columns:1};
  const bitmaps=new WeakMap();
  const meshes=new Map();
  const uniforms = new Float32Array(40);
  const types=['cloud','linen','velvet','gown','puppet','leaves','lamp','sun'];
  const cueTimings=new Map();
  const code = `
    struct Scene {
      field: vec4f, atlas: vec4f, matteCell: vec4f,
      clock: vec4f, flags: vec4f, image: vec4f,
      rectA: vec4f, detailA: vec4f, rectB: vec4f, detailB: vec4f,
    }
    @group(0) @binding(0) var linearSampler: sampler;
    @group(0) @binding(1) var artwork: texture_external;
    @group(0) @binding(2) var vectors: texture_2d<f32>;
    @group(0) @binding(3) var matte: texture_2d<f32>;
    @group(0) @binding(4) var<uniform> scene: Scene;
    struct VertexOut { @builtin(position) position: vec4f, @location(0) uv: vec2f }
    @vertex fn vertex(@builtin(vertex_index) id: u32) -> VertexOut {
      let cols=u32(scene.field.z);
      let grid=vec2f(f32(id%cols),f32(id/cols));
      let uv=grid/(scene.field.zw-1.);
      var projected=uv;
      if(abs(scene.clock.x)>.002) {
        let distance=abs(scene.clock.x);
        projected+=min(distance,1.)*velocity(uv,scene.field.xy);
        if(distance>1.) {
          // Continue from the advected vertex using the adjacent frame's field.
          let next=scene.clock.z+sign(scene.clock.x);
          let columns=scene.clock.w;
          let row=floor(next/columns);
          let origin=vec2f(next-row*columns,row)*scene.field.zw;
          projected+=(distance-1.)*velocity(projected,origin);
        }
        if(uv.x==0.) {projected.x=min(0.,projected.x);}
        if(uv.y==0.) {projected.y=min(0.,projected.y);}
        if(uv.x==1.) {projected.x=max(1.,projected.x);}
        if(uv.y==1.) {projected.y=max(1.,projected.y);}
      }
      return VertexOut(vec4f(2.*projected.x-1.,1.-2.*projected.y,0,1),uv);
    }
    fn velocity(pos: vec2f, origin: vec2f) -> vec2f {
      let coord = (origin + .5 + clamp(pos,vec2f(0),vec2f(1))*(scene.field.zw-1.))/scene.atlas.xy;
      let v = textureSampleLevel(vectors,linearSampler,coord,0.);
      return (select(v.ba,v.rg,scene.clock.x>=0.)*255.-128.)*.5/scene.image.xy;
    }
    fn color(pos: vec2f) -> vec3f {
      return textureSampleBaseClampToEdge(artwork,linearSampler,pos).rgb;
    }
    // The original feathered pieces, with the same pivot, dimensions and
    // amplitudes as their CSS counterparts. Only sample inside each piece.
    fn brush(base:vec3f,original:vec3f,pos:vec2f,rect:vec4f,detail:vec4f) -> vec3f {
      if(detail.y<=0.) {return base;}
      let local=(pos-rect.xy)/rect.zw;
      let radial=length((local-.5)*2.);
      if(radial>=1.) {return base;}
      var p=local;
      let k=detail.x;
      let wave=detail.z;
      let alpha=detail.y*clamp((1.-radial)/.52,0.,1.);
      if(k>=7.) {return mix(base,clamp(detail.w*original,vec3f(0),vec3f(1)),alpha);}
      if(k==1.) {p.x-=.028*wave;}
      if(k==2. || k==3.) {
        p.x-=.005*wave+tan(.023562*wave)*(p.y-.1)*rect.w*scene.image.y/(rect.z*scene.image.x);
      }
      if(k==4. || k==5. || k==6.) {
        let angle=select(.027925,.022689,k==6.)*wave;
        let extent=rect.zw*scene.image.xy;
        let center=vec2f(.5,.1);
        let delta=(p-center)*extent;
        p=center+vec2f(cos(angle)*delta.x+sin(angle)*delta.y,-sin(angle)*delta.x+cos(angle)*delta.y)/extent;
        if(k==6.) {p.x-=tan(.012217*wave)*(p.y-.1)*extent.y/extent.x;}
      }
      if(any(p<vec2f(0)) || any(p>vec2f(1))) {return base;}
      return mix(base,clamp(color(rect.xy+p*rect.zw),vec3f(0),vec3f(1)),alpha);
    }
    @fragment fn fragment(input: VertexOut) -> @location(0) vec4f {
      let pos=input.uv;
      let base = color(pos);
      if(scene.flags.x<.5) {
        let first=brush(base,base,pos,scene.rectA,scene.detailA);
        return vec4f(brush(first,base,pos,scene.rectB,scene.detailB),1);
      }
      let cell = (scene.matteCell.xy+clamp(pos*scene.matteCell.zw,vec2f(.5),scene.matteCell.zw-.5))/scene.atlas.zw;
      let material = textureSampleLevel(matte,linearSampler,cell,0.);
      if(material.a < .004) { return vec4f(base,1); }
      let weight = material.r*material.a;
      let lamp = (1.-material.r)*material.a;
      let phase = scene.clock.y;
      var paint=base;
      if(weight>0.) {
        var shift:vec2f;
        if(scene.flags.y>.5) {
          shift=(material.gb*2.-1.)*vec2f(.028,.006)*weight*sin(phase);
        } else {
          let sway=sin(phase+.32*sin(pos.y*4.)+.25*sin(pos.x*12.));
          shift=mix(vec2f(4.1/1920.,.4/1080.),vec2f(.0042,.00075),material.b)*weight*sway;
        }
        paint=color(pos-shift);
      }
      let lit = paint + vec3f(.092,.064,.026)*lamp*(.48+.38*sin(phase*2.)+.14*sin(phase*5.));
      return vec4f(mix(base,lit,smoothstep(.004,.08,material.a)),1);
    }`;
  // A vertex for each optical-flow sample follows the original camera motion.
  // The rasterizer interpolates the source coordinates across the painted cell.
  function meshFor(columns,rows) {
    const key=columns+'x'+rows;
    if (meshes.has(key)) return meshes.get(key);
    // Adjacent cells share their vertices. A restart separates rows while
    // preserving the original diagonal and winding of every painted triangle.
    const indices=new Uint16Array(2*columns*(rows-1)+rows-2);
    let offset=0;
    for(let row=0;row<rows-1;row++){
      if(row>0)indices[offset++]=0xffff;
      for(let col=0;col<columns;col++){
        const upper=row*columns+col;
        indices[offset++]=upper;
        indices[offset++]=upper+columns;
      }
    }
    const buffer=device.createBuffer({size:indices.byteLength,usage:GPUBufferUsage.INDEX|GPUBufferUsage.COPY_DST});
    device.queue.writeBuffer(buffer,0,indices);
    const mesh={buffer,count:indices.length};
    meshes.set(key,mesh);
    return mesh;
  }
  function prepareMatte(image) {
    if (!initialization || failed || !image.naturalWidth || !window.createImageBitmap || bitmaps.has(image)) return;
    const entry={bitmap:null,failed:false};
    bitmaps.set(image,entry);
    createImageBitmap(image).then(bitmap=>{
      if(bitmaps.get(image)!==entry){bitmap.close();return;}
      entry.bitmap=bitmap;
      onReady();
    }).catch(()=>{entry.failed=true;onReady();});
  }
  function forgetMatte(image) {
    bitmaps.get(image)?.bitmap?.close();
    bitmaps.delete(image);
    if(!failed && pipeline && lastAtlas===image){
      matteTexture.destroy();
      matteTexture=texture(1,1,true);
      matteView=matteTexture.createView();
      lastAtlas=bindings=null;
    }
  }
  function texture(width, height, external = false) {
    return device.createTexture({size:[width,height],format:'rgba8unorm',
      usage:GPUTextureUsage.TEXTURE_BINDING | GPUTextureUsage.COPY_DST |
        (external ? GPUTextureUsage.RENDER_ATTACHMENT : 0)});
  }
  function release() {
    canvas.hidden = true;
    presentedSource=null;
    presentedPoint=null;
    needsFrame=false;
    pending?.frame.close();
    pending=null;
    frame?.close();
    frame = picture = source = bindings = null;
    cueTimings.clear();
  }
  function disable() {
    if (failed) return;
    failed = true;
    release();
    fieldTexture?.destroy();
    matteTexture?.destroy();
    uniformBuffer?.destroy();
    device?.destroy();
    onReady();
  }
  async function initialize() {
    const adapter = await navigator.gpu.requestAdapter();
    if (!adapter) throw Error('GPU adapter unavailable');
    device = await adapter.requestDevice();
    device.lost.then(disable);
    device.addEventListener('uncapturederror',disable);
    context = canvas.getContext('webgpu');
    const format = navigator.gpu.getPreferredCanvasFormat();
    context.configure({device,format,alphaMode:'opaque',colorSpace:'srgb'});
    const shader = device.createShaderModule({code});
    const compiled = await device.createRenderPipelineAsync({layout:'auto',
      vertex:{module:shader,entryPoint:'vertex'},
      fragment:{module:shader,entryPoint:'fragment',targets:[{format}]},
      primitive:{topology:'triangle-strip',stripIndexFormat:'uint16'}});
    if (failed) return;
    sampler = device.createSampler({minFilter:'linear',magFilter:'linear'});
    uniformBuffer = device.createBuffer({size:uniforms.byteLength,usage:GPUBufferUsage.UNIFORM|GPUBufferUsage.COPY_DST});
    fieldTexture = texture(1,1);
    matteTexture = texture(1,1,true);
    fieldView=fieldTexture.createView();
    matteView=matteTexture.createView();
    pipeline = compiled;
    onReady();
  }
  function prime() {
    if (!initialization) initialization=initialize().catch(disable);
  }
  function capture(image,index,decoded) {
    if (failed || !pipeline) return false;
    try {
      pending?.frame.close();
      pending={source:image,point:index,frame:decoded.clone()};
      return true;
    } catch {disable();return false;}
  }
  const durations=[5.6,3.7,3.7,2.9,2.9,3.2,3.4,4.8];
  const delays=[2,1.2,1.2,1.7,1.7,1,.8,1.9];
  // Invert CSS cubic-bezier(.42,0,.58,1) for the original ease-in-out.
  function ease(x) {
    let t=x;
    for(let i=0;i<3;i++) t-=(t*(1.26+t*(-.78+.52*t))-x)/(1.26+t*(-1.56+1.56*t));
    return t*t*(3-2*t);
  }
  function writeCues(cues,now) {
    uniforms.fill(0,24);
    for(const cue of cues) {
      const kind=types.indexOf(cue.kind), slot=cue.slot;
      let timing=cueTimings.get(slot);
      if(timing?.kind!==kind) {
        timing={kind,start:now};
        cueTimings.set(slot,timing);
      }
      const progress=((now-timing.start)/1000+delays[kind])/durations[kind];
      const fraction=Math.max(0,progress%1);
      const wave=2*ease(Math.floor(progress)%2 ? 1-fraction : fraction)-1;
      let gain=1;
      if(cue.kind==='sun') gain=1.035+.095*wave;
      if(cue.kind==='lamp') {
        const stops=[0,.32,.44,.55,1],levels=[.94,1.16,.99,1.10,.94];
        let end=1;
        while(end<4 && fraction>stops[end])end++;
        const t=ease((fraction-stops[end-1])/(stops[end]-stops[end-1]));
        gain=levels[end-1]+t*(levels[end]-levels[end-1]);
      }
      uniforms.set([cue.left,cue.top,cue.w,cue.h,kind+1,cue.alpha,wave,gain],24+slot*8);
    }
  }
  function draw(image,index,map,phase,atlas,cell,columns,cellWidth,cellHeight,directional,cues,now,ensureBackup,currentFrame) {
    // Avoid building a queue of obsolete full-screen views under GPU load.
    // Keep the last submitted image until there is space for the current pose.
    if (pipeline && !failed && submitted-completed>=3 && !canvas.hidden && presentedSource===image) {
      needsFrame=true;
      return true;
    }
    if(map==null){map=neutral;phase=0;}
    if (!failed && pipeline && (image!==source || index!==point) &&
        !(pending?.source===image && pending.point===index) && image instanceof HTMLCanvasElement) {
      // A previously visited pose can already be decoded when a map arrives
      // or the viewport returns. Adopt that same painting before resuming.
      try {
        const original=currentFrame?.();
        if(!original)ensureBackup?.();
        pending?.frame.close();
        pending={source:image,point:index,frame:original ? original.clone() : new VideoFrame(image,{timestamp:index})};
      } catch {disable();}
    }
    if (!failed && pipeline && pending?.source===image && pending.point===index) {
      try {
        const next=device.importExternalTexture({source:pending.frame,colorSpace:'srgb'});
        frame?.close();
        frame=pending.frame;
        source=image;
        point=index;
        picture=next;
        pending=null;
        bindings=null;
      } catch {disable();}
    }
    if (failed || !pipeline || image!==source || index!==point) {
      canvas.hidden=true;
      return false;
    }
    try {
      if (canvas.width!==image.width || canvas.height!==image.height) {
        canvas.width=image.width;
        canvas.height=image.height;
      }
      if (map.pixels && lastField!==map) {
        if(fieldTexture.width!==map.width || fieldTexture.height!==map.height) {
          fieldTexture.destroy();
          fieldTexture=texture(map.width,map.height);
          fieldView=fieldTexture.createView();
          bindings=null;
        }
        device.queue.writeTexture({texture:fieldTexture},map.pixels,{bytesPerRow:map.width*4},[map.width,map.height]);
        lastField=map;
      }
      const tiles=atlas?.tiles?.ready ? atlas.tiles : null;
      if (tiles && (atlas!==lastAtlas || cell!==lastCell)) {
        if (atlas!==lastAtlas || lastCell===-1) {
          matteTexture.destroy();
          matteTexture=texture(tiles.width,tiles.height);
          matteView=matteTexture.createView();
          bindings=null;
        }
        device.queue.writeTexture({texture:matteTexture},tiles.get(cell),{bytesPerRow:tiles.width*4},[tiles.width,tiles.height]);
        lastAtlas=atlas;
        lastCell=cell;
      } else if (!tiles && atlas?.naturalWidth && lastAtlas!==atlas) {
        prepareMatte(atlas);
        const entry=bitmaps.get(atlas);
        const matteSource=entry && !entry.failed ? entry.bitmap : atlas;
        if (matteSource) {
          if(lastCell!==-1 || matteTexture.width!==atlas.naturalWidth || matteTexture.height!==atlas.naturalHeight) {
            matteTexture.destroy();
            matteTexture=texture(atlas.naturalWidth,atlas.naturalHeight,true);
            matteView=matteTexture.createView();
            bindings=null;
          }
          device.queue.copyExternalImageToTexture({source:matteSource},{texture:matteTexture},[atlas.naturalWidth,atlas.naturalHeight]);
          lastAtlas=atlas;
          lastCell=-1;
        }
      }
      if (!bindings) bindings=device.createBindGroup({layout:pipeline.getBindGroupLayout(0),entries:[
        {binding:0,resource:sampler},{binding:1,resource:picture},{binding:2,resource:fieldView},
        {binding:3,resource:matteView},{binding:4,resource:{buffer:uniformBuffer}}
      ]});
      // A flat projection needs only two triangles. Material animation still
      // samples the complete original artwork at the same resolution.
      const projected=Math.abs(phase)>.002;
      const columnsOnMesh=projected ? map.tileWidth : 2;
      const rowsOnMesh=projected ? map.tileHeight : 2;
      uniforms.set([(index%map.columns)*map.tileWidth,Math.floor(index/map.columns)*map.tileHeight,columnsOnMesh,rowsOnMesh,
        map.width,map.height,tiles?.width||atlas?.naturalWidth||1,tiles?.height||atlas?.naturalHeight||1,
        tiles ? 0 : (cell%columns)*cellWidth,tiles ? 0 : Math.floor(cell/columns)*cellHeight,
        cellWidth,cellHeight,phase,(now%6000)*Math.PI/3000,index,map.columns,Number(!!(tiles || atlas?.naturalWidth) && lastAtlas===atlas),Number(directional),0,0,
        image.width,image.height,0,0]);
      writeCues(cues,now);
      device.queue.writeBuffer(uniformBuffer,0,uniforms);
      const encoder=device.createCommandEncoder();
      const pass=encoder.beginRenderPass({colorAttachments:[{view:context.getCurrentTexture().createView(),
        loadOp:'clear',storeOp:'store',clearValue:{r:0,g:0,b:0,a:1}}]});
      pass.setPipeline(pipeline);
      pass.setBindGroup(0,bindings);
      const mesh=meshFor(columnsOnMesh,rowsOnMesh);
      pass.setIndexBuffer(mesh.buffer,'uint16');
      pass.drawIndexed(mesh.count);
      pass.end();
      device.queue.submit([encoder.finish()]);
      presentedSource=image;
      presentedPoint=index+phase;
      const serial=++submitted;
      device.queue.onSubmittedWorkDone().then(()=>{
        completed=Math.max(completed,serial);
        if(needsFrame && !failed) {needsFrame=false;onReady();}
      }).catch(disable);
      canvas.hidden=false;
      return true;
    } catch {disable();return false;}
  }
  function trim() {
    release();
    canvas.width=canvas.height=1;
    if(!pipeline || failed)return;
    fieldTexture.destroy();
    matteTexture.destroy();
    fieldTexture=texture(1,1);
    matteTexture=texture(1,1,true);
    fieldView=fieldTexture.createView();
    matteView=matteTexture.createView();
    lastField=lastAtlas=null;
  }
  return {prime,capture,draw,release,trim,prepareMatte,forgetMatte, get active(){return !canvas.hidden;},get position(){return presentedPoint;},get pending(){return !!initialization && !pipeline && !failed;},get failed(){return failed;}, conceal(){canvas.hidden=true;}};
}
