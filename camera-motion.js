// Four signed components per grid point: forward and backward displacement
// in half-pixels of the original painting. One atlas belongs to one film.
function prepareCameraMap(name, portrait, onReady) {
  if (typeof DecompressionStream !== 'function' || navigator.connection?.saveData) return null;
  const tileWidth = portrait ? 32 : 64;
  const tileHeight = portrait ? 68 : 36;
  const columns = portrait ? 15 : 12;
  const rows = portrait ? 15 : 12;
  const width = columns * tileWidth;
  const height = rows * tileHeight;
  const controller = new AbortController();
  const map = {width,height,tileWidth,tileHeight,columns, pixels:null,
    dispose() { controller.abort(); this.pixels=null; }
  };
  async function load() {
    const variant = portrait ? 'tall' : 'wide';
    const response = await fetch('assets/theatre/motion-maps/'+variant+'/'+name+'.bin',
      {signal:controller.signal,priority:'low'});
    if (!response.ok) return;
    const raw = await new Response(response.body.pipeThrough(new DecompressionStream('gzip'))).arrayBuffer();
    const planeSize = width*height;
    if (controller.signal.aborted || raw.byteLength!==planeSize*4) return;
    const deltas=new Uint8Array(raw), pixels=new Uint8Array(raw.byteLength);
    for (let channel=0;channel<4;channel++) {
      let offset=channel*planeSize;
      for (let row=0;row<height;row++) {
        let value=0, dest=(row*width)*4+channel;
        for (let x=0;x<width;x++,dest+=4) {
          value=(value+deltas[offset++])&255;
          pixels[dest]=value;
        }
      }
    }
    map.pixels=pixels;
    onReady();
  }
  load().catch(()=>{}); // The film remains available if the optional map does not load.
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
