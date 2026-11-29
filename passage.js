// The index describes the short GOPs in the seven scroll videos.
// Each group starts with a keyframe and contains no reordered frames.
const passageIndexes = new Map();
let activePassage;
function indexedPassage(name, onChange, root) {
  const canvas = document.createElement('canvas');
  canvas.width = 1364;
  canvas.height = 768;
  const ctx = canvas.getContext('2d', {alpha:false});
  const controller = new AbortController();
  const state = {canvas, shown:-1, failed:false};
  let decoder, bytes, ends, group, loaded = 0, waitingFor = 0, next = -1, expected = -1, sequence = 0;
  let flushing = false, config;
  function failed() {
    if (controller.signal.aborted) return;
    state.failed = true;
    onChange();
  }
  async function load() {
    if (!passageIndexes.has(root)) passageIndexes.set(root,fetch(root+'/index.json').then(r => {
      if (!r.ok) throw Error(r.status);
      return r.json();
    }).catch(e => { passageIndexes.delete(root); throw e; }));
    const index = (await passageIndexes.get(root))[name];
    canvas.width = index.width || 1364;
    canvas.height = index.height || 768;
    if (controller.signal.aborted) return;
    const description = Uint8Array.from(index.config.match(/../g), v=>parseInt(v,16));
    config = {codec:'avc1.'+index.config.slice(2,8),description,optimizeForLatency:true,hardwareAcceleration:"prefer-software"};
    group = index.group;
    ends = [index.offset];
    for (const size of index.sizes) ends.push(ends.at(-1)+size);
    const response = await fetch(root+'/'+name+'/passage.mp4',{signal:controller.signal});
    if (!response.ok) throw Error(response.status);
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
    if (!bytes) { waitingFor=1; return; }
    if (loaded<ends[point+1]) { waitingFor=ends[point+1]; return; }
    if (flushing || expected!==-1 || state.shown===point || state.failed) return;
    const key = point-point%group;
    const start = key;
    expected = sequence+point-start+1;
    next = point+1;
    try {
      activate();
      for (let i=start;i<=point;i++) {
        decoder.decode(new EncodedVideoChunk({type:i===key?'key':'delta',timestamp:++sequence,
          data:bytes.subarray(ends[i],ends[i+1])}));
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
