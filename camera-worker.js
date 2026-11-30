// One film strip serves both directions. Decode short, independently seekable
// groups off the UI thread and retain only nearby frames in GPU memory.
const strips = new Map();
let contexts, root, names, manifest, target, decoder, decoding = false;
let frames = new Map(), activeRoom, shown = -1, lastDirection = 1;
let acceleration, stopped = false;
let painted = [-1,-1];
let singlePlane = false;

function fail(reason) {
  if (stopped) return;
  stopped = true;
  postMessage({type:'error',decoder:reason==='decoder'});
  close();
}

function strip(index) {
  if (strips.has(index)) return strips.get(index);
  const promise = manifest.then(async indexData => {
    const name = names[index];
    const info = indexData[name];
    const offsets = [info.offset];
    for (const size of info.sizes) offsets.push(offsets.at(-1) + size);
    const response = await fetch(root + '/' + name + '.mp4');
    if (!response.ok) throw Error(response.status);
    const bytes = new Uint8Array(offsets.at(-1));
    let loaded = 0, needed = 0, resume, error;
    const available = end => {
      if (error) throw error;
      if (loaded >= end) return;
      needed = end;
      return new Promise(resolve => { resume = resolve; });
    };
    (async () => {
      try {
        const reader = response.body.getReader();
        for (;;) {
          const {value,done} = await reader.read();
          if (done) break;
          bytes.set(value,loaded);
          loaded += value.length;
          if (resume && loaded>=needed) { resume(); resume=null; }
        }
        if (loaded!==bytes.length) throw Error('Incomplete film');
      } catch (e) {
        error = e;
        resume?.();
        fail();
      }
    })();
    return {info, offsets, bytes, available};
  });
  strips.set(index,promise);
  promise.catch(() => strips.delete(index));
  return promise;
}

function openRoom(index, info) {
  decoder?.close();
  for (const frame of frames.values()) frame.close();
  frames.clear();
  painted = [-1,-1];
  activeRoom = index;
  shown = -1;
  const description = Uint8Array.from(info.config.match(/../g), value => parseInt(value,16));
  decoder = new VideoDecoder({
    output(frame) { frames.set(Math.round(frame.timestamp*24/1e6),frame); },
    error() { fail('decoder'); }
  });
  decoder.configure({codec:'avc1.' + info.config.slice(2,8), description,
    optimizeForLatency:true, hardwareAcceleration:acceleration});
}

function present(point) {
  if (shown === point || !frames.has(point) || (!singlePlane && !frames.has(point+1))) return;
  for (const pose of singlePlane ? [point] : [point,point+1]) {
    const slot = singlePlane ? 0 : pose%2;
    if (painted[slot]===pose) continue;
    contexts[slot].drawImage(frames.get(pose),0,0);
    painted[slot]=pose;
  }
  shown = point;
  postMessage({type:'frame',index:activeRoom,point,singlePlane});
}

async function render() {
  if (decoding || !target || stopped) return;
  decoding = true;
  try {
    while (target && !stopped) {
      const {index} = target;
      const {info,offsets,bytes,available} = await strip(index);
      if (target.index !== index) continue;
      if (activeRoom !== index) openRoom(index,info);
      const point = target.point;
      const size = info.group;
      const key = point - point % size;
      present(point);
      // Prime the adjoining group in the direction of actual travel. A reversal
      // inside the retained window needs neither a seek nor a decoder restart.
      const ahead = key + lastDirection * size;
      const nextKey = point+1-(point+1)%size;
      let group = ahead;
      if (!singlePlane && !frames.has(point+1)) group = nextKey;
      if (!frames.has(point)) group = key;
      if (group < 0 || group >= info.sizes.length || frames.has(group)) break;
      await available(offsets[Math.min(group+size,info.sizes.length)]);
      if (stopped || target.index!==index || Math.abs(target.point-point)>=size) continue;
      for (const [time,frame] of frames) {
        if (Math.abs(time-time%size-key) <= size) continue;
        frame.close();
        frames.delete(time);
      }
      for (let i=group; i<Math.min(group+size,info.sizes.length); i++) {
        decoder.decode(new EncodedVideoChunk({type:i===group?'key':'delta',timestamp:Math.round(i*1e6/24),duration:41667,
          data:bytes.subarray(offsets[i],offsets[i+1])}));
      }
      await decoder.flush();
    }
  } catch (error) { fail(error.name==='EncodingError' || error.name==='NotSupportedError' ? 'decoder' : null); }
  finally { decoding = false; }
}
onmessage = ({data}) => {
  if (data.type === 'init') {
    contexts = data.surfaces.map(canvas => canvas.getContext('2d',{alpha:false}));
    if (contexts.some(ctx => !ctx) || typeof VideoDecoder === 'undefined') return fail();
    root = data.root;
    acceleration = data.acceleration;
    names = data.names;
    manifest = fetch(root + '/index.json').then(response => {
      if (!response.ok) throw Error(response.status);
      return response.json();
    });
    strip(0).catch(fail);
  } else if (data.type === 'warm') {
    strip(data.index).catch(() => {});
  } else {
    if (target && data.index === target.index && data.point !== target.point)
      lastDirection = Math.sign(data.point-target.point);
    if (data.singlePlane && !singlePlane) {
      singlePlane=true;
      shown=-1;
      painted=[-1,-1];
    }
    target = data;
    if (data.index===activeRoom) present(data.point);
    render();
  }
};
