// Four signed components per point, in half-pixels of the original painting.
async function readCameraField(url,width,height,signal) {
  const response=await fetch(url,{signal,priority:'low'});
  if(!response.ok)throw Error('Missing camera field');
  const raw=await new Response(response.body.pipeThrough(new DecompressionStream('gzip'))).arrayBuffer();
  const planeSize=width*height;
  if(signal.aborted || raw.byteLength!==planeSize*4)throw Error('Incomplete camera field');
  const deltas=new Uint8Array(raw), pixels=new Uint8Array(raw.byteLength);
  for(let channel=0;channel<4;channel++) {
    let offset=channel*planeSize;
    for(let row=0;row<height;row++) {
      let value=0, dest=row*width*4+channel;
      for(let x=0;x<width;x++,dest+=4) {
        value=(value+deltas[offset++])&255;
        pixels[dest]=value;
      }
    }
  }
  return pixels;
}

// The same lossless unpacker serves older browsers and the background worker.
const fieldWorkerURL=typeof document==='undefined' ? null : document.currentScript.src;
if(!fieldWorkerURL) {
  const reads=new Map();
  self.onmessage=async({data:{id,url,width,height}})=>{
    if(!url){reads.get(id)?.abort();return;}
    if(typeof DecompressionStream!=='function'){self.postMessage({id,local:true});return;}
    const controller=new AbortController();
    reads.set(id,controller);
    try {
      const pixels=await readCameraField(url,width,height,controller.signal);
      if(!controller.signal.aborted)self.postMessage({id,pixels},[pixels.buffer]);
    } catch {
      if(!controller.signal.aborted)self.postMessage({id});
    } finally {reads.delete(id);}
  };
}

let fieldWorker, workerUnavailable=false, nextFieldId=0;
const pendingFields=new Map();
function backgroundReader() {
  if(fieldWorker || workerUnavailable || !window.Worker)return fieldWorker;
  try {
    fieldWorker=new Worker(fieldWorkerURL);
    fieldWorker.onmessage=({data:{id,pixels,local}})=>{
      const task=pendingFields.get(id);
      pendingFields.delete(id);
      if(pixels)task?.accept(pixels);
      else if(local)task?.readLocally();
    };
    fieldWorker.onerror=()=>{
      workerUnavailable=true;
      fieldWorker.terminate();
      fieldWorker=null;
      const interrupted=[...pendingFields.values()];
      pendingFields.clear();
      for(const task of interrupted)task.readLocally();
    };
  } catch {workerUnavailable=true;}
  return fieldWorker;
}

function prepareCameraMap(name,portrait,onReady,cachedPixels) {
  if(typeof DecompressionStream!=='function' || navigator.connection?.saveData)return null;
  const tileWidth=portrait ? 32 : 64, tileHeight=portrait ? 68 : 36;
  const columns=portrait ? 15 : 12, width=columns*tileWidth, height=columns*tileHeight;
  const controller=new AbortController(), id=++nextFieldId;
  const map={width,height,tileWidth,tileHeight,columns,pixels:cachedPixels || null,
    dispose(){
      controller.abort();
      if(pendingFields.delete(id))fieldWorker?.postMessage({id});
      this.pixels=null;
    }
  };
  if(cachedPixels)return map;
  const variant=portrait ? 'tall' : 'wide';
  const url=new URL('assets/theatre/motion-maps/'+variant+'/'+name+'.bin',document.baseURI).href;
  function accept(pixels) {
    if(controller.signal.aborted)return;
    map.pixels=pixels;
    onReady();
  }
  function readLocally(){
    readCameraField(url,width,height,controller.signal).then(accept).catch(()=>{});
  }
  const worker=backgroundReader();
  if(worker) {
    pendingFields.set(id,{accept,readLocally});
    worker.postMessage({id,url,width,height});
  } else readLocally();
  return map;
}

function placePaintedDetails(brushes, details, map, point, phase, scale) {
  for (const cue of details) {
    const holder=brushes[cue.slot].canvas.parentElement;
    if (!map || !phase) {
      if (holder.style.translate) holder.style.translate='';
      continue;
    }
    const x=Math.min(map.tileWidth-1,Math.max(0,Math.round((cue.left+cue.w/2)*(map.tileWidth-1))));
    const y=Math.min(map.tileHeight-1,Math.max(0,Math.round((cue.top+cue.h/2)*(map.tileHeight-1))));
    const col=(point%map.columns)*map.tileWidth+x;
    const row=Math.floor(point/map.columns)*map.tileHeight+y;
    const i=(row*map.width+col)*4+(phase<0 ? 2 : 0);
    const amount=.5*Math.abs(phase)*scale;
    holder.style.translate=(map.pixels[i]-128)*amount+'px '+(map.pixels[i+1]-128)*amount+'px';
  }
}
