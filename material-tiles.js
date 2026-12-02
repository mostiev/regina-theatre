// Only the lit glass, cloth and leaves have nonzero coverage in this mask.
// One small texture is enough for the current camera pose.
function loadGardenTiles(onReady, onError) {
  const controller = new AbortController();
  const width = 384, height = 216, count = 142;
  const headerSize = 12 + 4*(count+1);
  let records, offsets, view, pixels, last = -1;

  async function load() {
    const response = await fetch('assets/theatre/matte-tiles/workshop-gesture/materials.bin',
      {signal:controller.signal,priority:'low'});
    if (!response.ok) throw Error('Missing material mask');
    const stream = response.body.pipeThrough(new DecompressionStream('gzip'));
    const buffer = await new Response(stream).arrayBuffer();
    if (controller.signal.aborted) return;
    const header = new DataView(buffer);
    if (header.getUint32(0)!==0x52544d31 || header.getUint16(4,true)!==width ||
        header.getUint16(6,true)!==height || header.getUint32(8,true)!==count) throw Error('Invalid material mask');
    const entries = Array.from({length:count+1},(_,i)=>header.getUint32(12+4*i,true));
    const payload = new Uint8Array(buffer,headerSize);
    if (entries[0]!==0 || entries[count]!==payload.byteLength ||
        entries.some((offset,i)=>i>0 && offset<entries[i-1])) throw Error('Invalid material index');
    records=payload;
    offsets=entries;
    view=new DataView(buffer,headerSize);
    pixels=new Uint8Array(width*height*4);
    onReady();
  }
  load().catch(()=>{if(!controller.signal.aborted)onError();});
  return {
    width,height,
    get ready(){return !!records;},
    get(index) {
      if(last===index)return pixels;
      pixels.fill(0);
      let pos=offsets[index];
      const end=offsets[index+1];
      while(pos<end) {
        if(pos+8>end)throw Error('Incomplete material span');
        const destination=view.getUint32(pos,true)*4, length=view.getUint32(pos+4,true)*4;
        pos+=8;
        if(pos+length>end || destination+length>pixels.length)throw Error('Invalid material span');
        pixels.set(records.subarray(pos,pos+length),destination);
        pos+=length;
      }
      last=index;
      return pixels;
    },
    dispose(){controller.abort();records=offsets=view=pixels=null;last=-1;}
  };
}
