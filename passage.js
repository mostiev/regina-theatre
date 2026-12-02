// The index describes the short GOPs in the seven scroll videos.
// Each group starts with a keyframe and contains no reordered frames.
const passageIndexes = new Map();
let activePassage;
function indexedPassage(name, onChange, root, url, useRanges) {
  const canvas = document.createElement('canvas');
  canvas.width = 1364;
  canvas.height = 768;
  const ctx = canvas.getContext('2d', {alpha:false});
  const entrance = !useRanges && entranceDownload?.url === url ? entranceDownload : null;
  if (entrance) entranceDownload = undefined;
  const controller = entrance ? entrance.controller : new AbortController();
  const state = {canvas, shown:-1, failed:false};
  let decoder, bytes, ends, group, loaded = 0, waitingFor = 0, next = -1, expected = -1, sequence = 0;
  let flushing = false, config;
  // On a phone the first swipe can land anywhere in a take. Fetch around
  // that frame instead of waiting for the entire preceding video to arrive.
  const blocks = new Map();
  let loadingBlock = false;
  async function loadBlock(point) {
    if (loadingBlock || !ends || state.failed || controller.signal.aborted) return;
    const start = point-point%(group*4);
    if (blocks.has(start)) return;
    const offset = ends[start], end = ends[Math.min(start+group*4,ends.length-1)];
    loadingBlock = true;
    try {
      const response = await fetch(url+'?block='+start,{signal:controller.signal,
        headers:{Range:'bytes='+offset+'-'+(end-1)}});
      if (!response.ok) throw Error(response.status);
      const data = new Uint8Array(await response.arrayBuffer());
      if (response.status===200 && data.length===ends.at(-1)) {
        bytes=data;
        loaded=data.length;
      } else {
        if (response.status!==206 || data.length!==end-offset) throw Error('Incomplete camera block');
        blocks.set(start,{data,offset});
        if (blocks.size>6) blocks.delete(blocks.keys().next().value);
      }
    } catch { failed(); }
    finally {
      loadingBlock=false;
      if (!controller.signal.aborted) onChange();
    }
  }
  function failed() {
    if (controller.signal.aborted) return;
    state.failed = true;
    onChange();
  }
  async function load() {
    if (!passageIndexes.has(root)) {
      const request = entrance?.index ?? fetch(root+'/index.json');
      passageIndexes.set(root,request.then(r => {
        if (!r?.ok) throw Error(r?.status || 'Frame index unavailable');
        return r.json();
      }).catch(e => { passageIndexes.delete(root); throw e; }));
    }
    // Start the film and its frame index together. The first frames can be
    // displayed while the rest of the same response is still arriving.
    const film = useRanges ? null : entrance?.response ?? fetch(url,{signal:controller.signal});
    const [manifest,response] = await Promise.all([passageIndexes.get(root),film]);
    const index = manifest[name];
    canvas.width = index.width || 1364;
    canvas.height = index.height || 768;
    if (controller.signal.aborted) return;
    const description = Uint8Array.from(index.config.match(/../g), v=>parseInt(v,16));
    config = {codec:'avc1.'+index.config.slice(2,8),description,optimizeForLatency:true,hardwareAcceleration:"prefer-hardware"};
    group = index.group;
    ends = [index.offset];
    for (const size of index.sizes) ends.push(ends.at(-1)+size);
    if (useRanges) { loadBlock(0); return; }
    if (!response?.ok) throw Error(response?.status || 'Camera download failed');
    bytes = new Uint8Array(ends.at(-1));
    const reader = response.body.getReader();
    while (true) {
      const {value,done} = await reader.read();
      if (done) break;
      bytes.set(value,loaded);
      loaded += value.length;
      if (waitingFor && loaded>=waitingFor) { waitingFor=0; onChange(); }
    }
    if (loaded!==bytes.length) throw Error('Incomplete passage');
  }
  state.suspend = () => {
    const previous = decoder;
    decoder = undefined;
    expected = -1;
    flushing = false;
    if (previous && previous.state!=='closed') previous.close();
    if (activePassage===state) activePassage=undefined;
  };
  function activate() {
    if (decoder) return;
    activePassage?.suspend();
    activePassage=state;
    const current = new VideoDecoder({
      output(frame) {
        try {
          if (decoder===current && frame.timestamp===expected) {
            ctx.drawImage(frame,0,0);
            state.shown = next-1;
            expected = -1;
            onChange();
          }
        } finally { frame.close(); }
      },
      error() { if (decoder===current) failed(); }
    });
    decoder=current;
    decoder.configure(config);
  }
  state.draw = point => {
    let source=bytes, offset=0;
    if (useRanges && !source) {
      const block=blocks.get(point-point%(group*4));
      if (!block) {loadBlock(point); return;}
      source=block.data;
      offset=block.offset;
    }
    if (!source) { waitingFor=1; return; }
    if (source===bytes && loaded<ends[point+1]) {
      // The network can trail a cold swipe by a few frames. Show the closest
      // complete frame now and request the exact pose as more bytes arrive.
      let low=0, high=point;
      while (low<high) {
        const mid=Math.floor((low+high)/2);
        if (ends[mid+1]<=loaded) low=mid+1;
        else high=mid;
      }
      waitingFor=ends[low+1];
      point=low-1;
      if (point<0) return;
    }
    if (flushing || expected!==-1 || state.shown===point || state.failed) return;
    const key = point-point%group;
    const start = key;
    expected = sequence+point-start+1;
    next = point+1;
    try {
      activate();
      for (let i=start;i<=point;i++) {
        decoder.decode(new EncodedVideoChunk({type:i===key?'key':'delta',timestamp:++sequence,
          data:source.subarray(ends[i]-offset,ends[i+1]-offset)}));
      }
      // Some hardware decoders buffer an entire short seek. Drain it before the
      // next request; following submissions always start with a keyframe.
      flushing = true;
      const current = decoder;
      current.flush().then(() => {
        if (decoder!==current) return;
        flushing = false;
        if (!controller.signal.aborted) onChange();
      },() => { if (decoder===current) failed(); });
    } catch { failed(); }
  };
  state.dispose = () => {
    controller.abort();
    state.suspend();
    bytes = null;
  };
  if (!ctx) state.failed = true;
  else load().catch(failed);
  return state;
}
