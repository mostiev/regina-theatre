// The index describes the short GOPs in the seven scroll videos.
// Each group starts with a keyframe and contains no reordered frames.
const passageIndexes = new Map();
// A temporary pose must move toward the playhead without crossing it.
function advancesToward(candidate,shown,target) {
  return (shown<candidate && candidate<=target) || (shown>candidate && candidate>=target);
}
// Every submitted group starts with a keyframe. Safari can therefore
// use the same configured hardware session for another film with identical
// decoder parameters, including on a change of scroll direction.
const cameraDecoder = (() => {
  let decoder, format, pending, selected;
  // Only the active take can keep decoded surfaces. Its short keyframe group
  // serves small forward steps and reversals without another hardware flush.
  const frames = new Map();
  let cachedKey, waitingTake;
  function clearFrames() {
    for (const frame of frames.values()) frame.close();
    frames.clear();
    cachedKey = undefined;
  }
  function select(owner) {
    if (selected===owner) return;
    clearFrames();
    waitingTake = undefined;
    selected = owner;
  }
  function close() {
    const previous=decoder;
    decoder=undefined;
    pending=undefined;
    select(undefined);
    if(previous && previous.state!=='closed') previous.close();
  }
  function reject(job) {
    if(pending!==job)return;
    close();
    job.fail();
    job.change();
  }
  function submit(job,bytes,offset,ends,last) {
    if(pending)return;
    try {
      if(!decoder || decoder.state==='closed' || format!==job.format) {
        close();
        const current=new VideoDecoder({
          output(frame) {
            try {
              const work=pending;
              if (decoder!==current || !work || work.owner!==selected) return;
              const point = frame.timestamp;
              if (work.cache && cachedKey===work.key && !frames.has(point)) {
                frames.set(point,frame.clone());
              }
              if (point===work.point || (work.cache && point===work.owner.wanted)) work.present(point,frame);
            } finally {frame.close();}
          },
          error(){
            if(decoder!==current)return;
            if(pending)reject(pending);
            else close();
          }
        });
        decoder=current;
        format=job.format;
        pending=job;
        decoder.configure(job.config);
      }
      const key = job.key;
      select(job.owner);
      if (job.cache && cachedKey!==key) {
        clearFrames();
        cachedKey = key;
      }
      pending=job;
      for(let i=key;i<=last;i++) {
        decoder.decode(new EncodedVideoChunk({type:i===key?'key':'delta',timestamp:i,
          data:bytes.subarray(ends[i]-offset,ends[i+1]-offset)}));
      }
      decoder.flush().then(()=>{
        if(pending!==job)return;
        pending=undefined;
        // A scroll event may have moved the playhead while the hardware was
        // busy. Start its latest request before the next display refresh.
        const next = waitingTake;
        waitingTake = undefined;
        if (next && !document.hidden) next.draw(next.wanted);
        job.change();
      },()=>reject(job));
    } catch {if(pending===job)reject(job);else {close();job.fail();}}
  }
  return {
    submit, close, select,
    closestFrame(point,shown) {
      const exact = frames.get(point);
      if (exact || shown<0) return exact;
      let best = shown;
      for (const available of frames.keys()) {
        if (advancesToward(available,best,point)) best = available;
      }
      return best===shown ? undefined : frames.get(best);
    },
    release(owner) { if (selected===owner) select(undefined); },
    deferIfBusy() {
      if (!pending) return false;
      waitingTake = selected;
      return true;
    }
  };
})();
function indexedPassage(name, onChange, root, url, useRanges, onFrame, tailFirst=false, savedFilm) {
  const canvas = document.createElement('canvas');
  let ctx;
  function paintOriginal(frame) {
    ctx ??= canvas.getContext('2d', {alpha:false});
    if (!ctx) {failed();return;}
    ctx.drawImage(frame,0,0);
  }
  const entrance = !useRanges && entranceDownload?.url === url ? entranceDownload : null;
  if (entrance) entranceDownload = undefined;
  const controller = entrance ? entrance.controller : new AbortController();
  const state = {canvas, shown:-1, failed:false,
    get wanted(){return requested;},
    get receivingReturn(){return tailFirst && firstReady!==0;},
    get bufferedFraction(){return bytes?.length ? loaded/bytes.length : 0;}
  };
  let bytes, ends, group, loaded = 0, waitingFor = 0;
  let config, format, requested = -1, originalFrame, firstReady;
  state.completeFilm = () => {
    if (bytes && !state.failed && loaded===bytes.length && (!tailFirst || firstReady===0)) return bytes;
  };
  state.currentFrame = () => originalFrame;
  state.ensureCanvas = () => {
    if (!originalFrame) return;
    paintOriginal(originalFrame);
    originalFrame.close();
    originalFrame=undefined;
  };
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
  // The camera can enter the garden take from either end. These are the
  // same H.264 packets, with complete keyframe groups delivered exit first.
  async function readReturn(response) {
    if(!response?.ok)throw Error('Return film unavailable');
    const reader=response.body.getReader();
    firstReady=ends.length-1;
    let start=Math.floor((firstReady-1)/group)*group;
    let at=ends[start];
    bytes=new Uint8Array(ends.at(-1));
    loaded=ends[0];
    for(;;) {
      const {value,done}=await reader.read();
      if(done)break;
      if(controller.signal.aborted)return;
      let used=0;
      while(used<value.length) {
        if(firstReady===0)throw Error('Unexpected return film data');
        const size=Math.min(ends[firstReady]-at,value.length-used);
        bytes.set(value.subarray(used,used+size),at);
        at+=size;
        used+=size;
        loaded+=size;
        if(at===ends[firstReady]) {
          const waiting=requested>=0 && requested<firstReady;
          firstReady=start;
          start=Math.max(0,start-group);
          at=ends[start];
          if(waiting)onChange();
        }
      }
    }
    if(firstReady!==0)throw Error('Incomplete return film');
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
    const movieURL=tailFirst ? root+'/'+name+'/return.avc' : url;
    const wideFilm = root==='assets/theatre/travel-hd' && !navigator.connection?.saveData;
    const requestFilm = wideFilm && !tailFirst ? fetchDesktopFilm : fetch;
    const film = useRanges || savedFilm ? null : entrance?.response ?? requestFilm(movieURL,{signal:controller.signal,priority:tailFirst?'high':'auto'}).catch(()=>null);
    const [manifest,download] = await Promise.all([passageIndexes.get(root),film]);
    const index = manifest[name];
    if (controller.signal.aborted) return;
    canvas.width = index.width || 1364;
    canvas.height = index.height || 768;
    const description = Uint8Array.from(index.config.match(/../g), v=>parseInt(v,16));
    config = {codec:'avc1.'+index.config.slice(2,8),description,optimizeForLatency:true,hardwareAcceleration:"prefer-hardware"};
    format=index.config;
    group = index.group;
    ends = [index.offset];
    for (const size of index.sizes) ends.push(ends.at(-1)+size);
    if (savedFilm) {
      bytes=savedFilm;
      loaded=bytes.length;
      savedFilm=undefined;
      onChange();
      return;
    }
    if (useRanges) { loadBlock(0); return; }
    let response=download;
    if(tailFirst) {
      try {await readReturn(response);return;}
      catch {
        if(controller.signal.aborted)return;
        tailFirst=false;
        bytes=null;
        loaded=0;
        waitingFor=1;
        onChange();
        response=await fetch(url,{signal:controller.signal});
      }
    }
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
    if (wideFilm && !controller.signal.aborted && !response.headers.get('X-Theatre-Local')) {
      saveDesktopFilm(url,bytes).catch(() => {});
    }
    // The entrance may still be on frame zero when its last packet arrives.
    if(entrance && group===4 && !controller.signal.aborted)onChange();
  }
  function present(decoded,frame) {
    if(controller.signal.aborted || (state.shown>=0 && !advancesToward(decoded,state.shown,requested)))return;
    originalFrame?.close();
    originalFrame=undefined;
    if(onFrame?.(canvas,decoded,frame))originalFrame=frame.clone();
    else paintOriginal(frame);
    state.shown=decoded;
    onChange();
  }
  state.draw = point => {
    requested = point;
    cameraDecoder.select(state);
    let source=bytes, offset=0;
    if (useRanges && !source) {
      const block=blocks.get(point-point%(group*4));
      if (!block) {loadBlock(point); return;}
      source=block.data;
      offset=block.offset;
    }
    if (!source) { waitingFor=1; return; }
    if(tailFirst) {
      if(firstReady===ends.length-1)return;
      point=Math.max(point,firstReady);
    } else if (source===bytes && loaded<ends[point+1]) {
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
    if (state.shown===point || state.failed) return;
    // A fast gesture can leave the cached group. Show its closest original
    // on the way to the target while the next group is decoded.
    const cached = cameraDecoder.closestFrame(point,state.shown);
    if (cached) {
      present(cached.timestamp,cached);
      if (cached.timestamp===point) return;
    }
    if (cameraDecoder.deferIfBusy()) return;
    const key = point-point%group;
    // Wide films use four-frame groups. Longer portrait groups keep their
    // single-frame memory budget. Never wait for a future packet to arrive.
    const cache = group===4 && !navigator.connection?.saveData;
    let last = point;
    // During a jump decode only as far as the playhead. On a small forward
    // step, finish the group if its following packets have already arrived.
    const step = point-state.shown;
    if (cache && state.shown>=0 && step>0 && step<=2) {
      const available = source===bytes && !tailFirst ? loaded : offset+source.length;
      while (last+1<Math.min(key+group,ends.length-1) && ends[last+2]<=available) last++;
    }
    cameraDecoder.submit({owner:state,key,point,cache,config,format,change:onChange,fail:failed,present},
      source,offset,ends,last);
  };
  state.dispose = () => {
    cameraDecoder.release(state);
    controller.abort();
    originalFrame?.close();
    originalFrame=undefined;
    blocks.clear();
    bytes = null;
  };
  state.ready = load().catch(failed);
  return state;
}
