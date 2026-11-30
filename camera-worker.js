importScripts('painted-motion.js?v=stage-life-1');
// Each take has independent six-frame groups and no reordered frames.
// Decode adjacent frames off the UI thread; both directions use the same pixels.
let context, decoder, manifest, root, names, target, active=-1, shown=-1, busy=false;
let direction=1, stopped=false, brushes, portrait, saveData, warmTimer, priming=false;
const frames=new Map();
const blocks=new Map();

function fail() {
  if (stopped) return;
  stopped=true;
  postMessage({type:'error'});
  close();
}

function block(index,point) {
  const info=manifest[names[index]];
  const start=point-point%24, end=Math.min(start+24,info.sizes.length);
  const key=index+'/'+start;
  if (!blocks.has(key)) {
    const offset=info.offsets[start], last=info.offsets[end]-1;
    const request=fetch(root+'/'+names[index]+'.mp4?block='+start,{
      headers:{Range:'bytes='+offset+'-'+last}
    }).then(async response=>{
      if (!response.ok) throw Error(response.status);
      const bytes=new Uint8Array(await response.arrayBuffer());
      const data=response.status===206 ? bytes : bytes.subarray(offset,last+1);
      if (data.length!==last-offset+1) throw Error('Incomplete camera frames');
      return {data,offset};
    });
    blocks.set(key,request);
    request.then(chunk=>{request.chunk=chunk;render();},()=>blocks.delete(key));
    if (blocks.size>12) blocks.delete(blocks.keys().next().value);
  }
  return blocks.get(key);
}

// A reader can linger in a room for seconds. Use that time to cache both
// the upcoming entrance and the reverse doorway, one range at a time.
function warmFromRoom(index,point) {
  clearTimeout(warmTimer);
  if (!portrait || saveData || (point!==0 && point!==212)) return;
  warmTimer=setTimeout(async ()=>{
    const candidates=[];
    const room=point===0 ? index : index+1;
    for (let k=0;k<9;k++) {
      if (room<names.length) candidates.push([room,k*24]);
      if (room>0 && k<3) candidates.push([room-1,212-k*24]);
    }
    for (const [i,p] of candidates) {
      if (target?.index!==index || target.point!==point || stopped) break;
      try {await block(i,p);} catch {break;}
    }
  },240);
}

function openDecoder(index) {
  if (decoder) decoder.close();
  for (const f of frames.values()) f.close();
  frames.clear();
  active=index;shown=-1;
  const info=manifest[names[index]];
  const description=Uint8Array.from(info.config.match(/../g),b=>parseInt(b,16));
  decoder=new VideoDecoder({
    output(frame){frames.set(Math.round(frame.timestamp*60/1e6),frame);},
    error:fail
  });
  decoder.configure({codec:'avc1.'+info.config.slice(2,8),description,optimizeForLatency:true});
}

function present() {
  if (!target || target.index!==active || shown===target.point) return;
  const frame=frames.get(target.point);
  if (!frame) return;
  context.drawImage(frame,0,0);
  shown=target.point;
  const details=shown===0 || shown===212 ? [] : paintedMotion.paint(brushes,frame,portrait,active,shown);
  postMessage({type:'frame',index:active,point:shown,details});
}

async function render() {
  if (busy || !target || !manifest || stopped) return;
  busy=true;
  try {
    while (target) {
      const {index,point}=target, info=manifest[names[index]], size=info.group;
      if (index!==active) openDecoder(index);
      present();
      const key=point-point%size;
      const ahead=key+direction*size;
      const group=frames.has(point) ? ahead : key;
      if (group<0 || group>=info.sizes.length || frames.has(group)) break;
      const request=block(index,group);
      if (!request.chunk) {request.catch(fail);break;}
      const chunk=request.chunk;
      for (const [k,frame] of frames) {
        if (Math.abs(k-k%size-key)>size*2) {frame.close();frames.delete(k);}
      }
      for (let k=group;k<Math.min(group+size,info.sizes.length);k++) {
        decoder.decode(new EncodedVideoChunk({type:k===group?'key':'delta',
          timestamp:Math.round(k*1e6/60),duration:16667,
          data:chunk.data.subarray(info.offsets[k]-chunk.offset,info.offsets[k+1]-chunk.offset)}));
      }
      await decoder.flush();
    }
  } catch {fail();}
  finally {busy=false;}
}

onmessage=async ({data})=>{
  try {
    if (data.type==='init') {
      root=data.root;names=data.names;portrait=data.portrait;saveData=data.saveData;
      brushes=data.brushes.map(c=>c.getContext('2d',{alpha:false,colorSpace:'srgb'}));
      context=data.surface.getContext('2d',{alpha:false,colorSpace:'srgb'});
      if (!context || typeof VideoDecoder==='undefined') return fail();
      const response=await fetch(root+'/index.json');
      if (!response.ok) return fail();
      manifest=await response.json();
      for (const info of Object.values(manifest)) {
        info.offsets=[info.offset];
        for (const size of info.sizes) info.offsets.push(info.offsets.at(-1)+size);
      }
    } else if (data.type==='warm') {
      if (manifest) block(data.index,data.point).catch(()=>{});
      return;
    } else {
      if (target?.index===data.index && target.point!==data.point) direction=Math.sign(data.point-target.point);
      target=data;
      present();
    }
    if (manifest && target) {
      if (!priming && target.prime) {
        priming=true;
        const points=saveData ? [0] : [0,24,48];
        Promise.all(points.map(p=>block(0,p))).then(()=>postMessage({type:'primed'}),()=>{});
      }
      warmFromRoom(target.index,target.point);
      // Start the current request even if a superseded one is on the network.
      block(target.index,target.point).catch(fail);
      const ahead=target.point+direction*18;
      if (ahead>=0 && ahead<manifest[names[target.index]].sizes.length)
        block(target.index,ahead).catch(()=>{});
      render();
    }
  } catch {fail();}
};
