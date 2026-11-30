// Two continuous editions of the original seven camera shots. A trackpad
// controls native playback speed. Crossing a doorway never changes the file.
function createTheatreFilm() {
  const layer=document.createElement('div');
  layer.className='theatre-film';
  shade.before(layer);
  function inlineVideo() {
    const v=document.createElement('video');
    v.muted=v.defaultMuted=v.playsInline=true;
    v.preload='metadata';
    return v;
  }
  let desired=0,previous=0,lastInput=-Infinity,direction=1;
  let active=null,front=null,fallback=null,failed=false;
  const tracks=new Map();
  let flightVideo,route=null,flightPlaying=false,flightWait=0;
  function track(sign) {
    if (tracks.has(sign)) return tracks.get(sign);
    const video=inlineVideo();
    const s={video,sign,seeks:0,frameTime:null,lastTune:-Infinity,lastSeek:-Infinity,starting:false};
    video.preload=sign>0?'auto':'metadata';
    video.style.opacity='0';
    layer.prepend(video);
    tracks.set(sign,s);
    video.addEventListener('error',()=>{if(tracks.get(sign)===s && video.hasAttribute('src')){failed=true;schedule();}});
    for (const event of ['loadeddata','seeked','playing']) video.addEventListener(event,schedule);
    if (video.requestVideoFrameCallback) {
      const presented=(_,meta)=>{
        if (tracks.get(sign)!==s) return;
        s.frameTime=meta.mediaTime;
        if (s===active && s!==front) schedule();
        video.requestVideoFrameCallback(presented);
      };
      video.requestVideoFrameCallback(presented);
    }
    video.src='assets/theatre/journey/'+(sign>0?'forward':'return')+'.mp4';
    return s;
  }
  function roomAt(s,seconds) {
    const travelled=7*seconds/s.video.duration;
    return Math.max(0,Math.min(7,s.sign>0 ? travelled : 7-travelled));
  }
  function place(s,time,now) {
    if (s.video.seeking || now-s.lastSeek<70) return;
    s.video.currentTime=Math.max(0,Math.min(s.video.duration-1/60,time));
    s.lastSeek=now;s.seeks++;
  }
  function fallbackFrame(index,fraction) {
    if (!fallback) {
      const v=inlineVideo();
      fallback={v,index:-1};
      layer.prepend(v);
      v.addEventListener('loadeddata',schedule);v.addEventListener('seeked',schedule);
      for (const s of tracks.values()) {s.video.pause();s.video.style.opacity='0';}
    }
    const {v}=fallback;
    if (fallback.index!==index) {fallback.index=index;v.src='assets/theatre/film/'+moves[index]+'.mp4';}
    if (v.readyState>=2 && !v.seeking && Math.abs(v.currentTime-fraction*141/24)>1/48) v.currentTime=fraction*141/24;
    return v.readyState>=2;
  }
  function follow(view,now) {
    const delta=view-previous;
    if (Math.abs(delta)>.000015) {
      direction=Math.sign(delta);
      lastInput=now;
    }
    previous=desired=view;
    const next=track(direction);
    if (view>.05) track(-direction);
    const switched=next!==active;
    if (switched) {
      active?.video.pause();
      active=next;
      next.video.preload='auto';
    }
    const v=next.video;
    if (v.readyState<1 || !Number.isFinite(v.duration)) return;
    const span=v.duration/7;
    const goal=(direction>0?view:7-view)*span;
    const error=goal-v.currentTime;
    // Follow distance rather than instantaneous wheel velocity. Trackpads send
    // bursts separated by quiet frames, even in a single continuous gesture.
    const moving=now-lastInput<220;
    const catchUp=error>.025;
    if ((switched && Math.abs(error)>.05) || Math.abs(error)>span*.65) {
      v.pause();
      place(next,goal,now);
    } else if (!v.seeking && v.readyState>=2) {
      if (!catchUp) {
        if (!v.paused && (error<-.055 || !moving)) v.pause();
        if (!moving && Math.abs(error)>.026) place(next,goal,now);
      } else {
        // Give WebKit time to present consecutive frames at the same speed.
        // Switching playbackRate on every wheel packet interrupts presentation.
        let rate=v.playbackRate;
        if (!moving) rate=1;
        else if (error>1.5) rate=3;
        else if (error>.86) rate=2;
        else if (error>.56 && rate<=1) rate=1.5;
        else if (error<.29 && rate>1) rate=1;
        else if (v.paused && error<.075) rate=.65;
        else if (error>.19 && rate<1) rate=1;
        if (rate!==v.playbackRate && now-next.lastTune>=700) {
          try {v.playbackRate=rate;} catch {v.playbackRate=1;}
          next.lastTune=now;
        }
        if (v.paused && !next.starting) {
          next.starting=true;
          v.play().catch(e=>{if(e.name!=='AbortError'){failed=true;schedule();}}).finally(()=>{next.starting=false;});
        }
      }
    }
    const actual=roomAt(next,next.frameTime??v.currentTime);
    if (v.readyState>=2 && !v.seeking && Math.abs(actual-view)<.15 && next!==front) {
      if (front) front.video.style.opacity='0';
      v.style.opacity='1';front=next;
    }
    if (moving || v.seeking || catchUp || !v.paused) schedule();
  }
  function prepareFlight() {
    if (portraitLayout.matches || reduced.matches) return;
    if (!flightVideo) {
      flightVideo=inlineVideo();
      flightVideo.src='assets/theatre/travel-hd/afisha.mp4';
      flightVideo.hidden=true;
      layer.append(flightVideo);
    }
  }
  function endFlight() {
    route=null;flightPlaying=false;
    if (flightVideo) {flightVideo.pause();flightVideo.hidden=true;}
  }
  function beginFlight(next) {
    endFlight();
    if (portraitLayout.matches || reduced.matches || next.hash!=='#events' || next.start>.015) return;
    prepareFlight();active?.video.pause();route=next;next.duration=8000;
    flightWait=performance.now();
    flightVideo.currentTime=0;flightVideo.hidden=false;flightVideo.style.opacity='0';
    const video=flightVideo;
    video.play().then(()=>{if(route===next) {flightPlaying=true;schedule();}}).catch(()=>{if(route===next) endFlight();});
  }
  function elapsed(next,fallback) {
    if (next!==route) return fallback;
    const now=performance.now();
    if (!flightPlaying || flightVideo.readyState<2) {
      if (now-flightWait>300) endFlight();
      return fallback;
    }
    const time=flightVideo.currentTime*1000;
    if (Math.abs(time-fallback)>300 || (next.lastMovie===time && now-flightWait>260)) {
      endFlight();return fallback;
    }
    if (time!==next.lastMovie) {next.lastMovie=time;flightWait=now;}
    return flightVideo.ended ? next.duration : Math.min(next.duration,Math.max(next.elapsed,time));
  }
  function render(index,fraction,paintingReady) {
    if (reduced.matches) {layer.style.opacity='0';return false;}
    if (route && flightPlaying && flightVideo.readyState>=2) {
      if (active && !active.video.paused) active.video.pause();
      flightVideo.style.opacity='1';
      layer.style.opacity=String(smooth(clamp(Math.min(route.elapsed,route.duration-route.elapsed)/120)));
      return layer.style.opacity==='1';
    }
    const now=performance.now();
    if (!failed) follow(index+fraction,now);
    const available=failed ? fallbackFrame(index,fraction) : Boolean(front);
    const atRoom=Math.min(fraction,1-fraction)<.09;
    const view=index+fraction;
    const presented=front && roomAt(front,front.frameTime??front.video.currentTime);
    const arrived=failed || !front || Math.abs(presented-view)<.045;
    const landing=atRoom && arrived && (now-lastInput>=200 || view===0 || view===moves.length);
    const opacity=available && (!landing || !paintingReady) ? '1' : '0';
    if (layer.style.opacity!==opacity) layer.style.opacity=opacity;
    return available && !landing;

  }
  function sample() {
    if (route && flightPlaying) return {room:Math.floor(desired),pose:0,mode:'afisha'};
    if (failed && fallback) return {room:fallback.index,pose:fallback.v.currentTime*24,mode:'seek'};
    if (!front) return {room:-1,pose:-1,mode:'loading'};
    const view=roomAt(front,front.frameTime??front.video.currentTime);
    const room=Math.min(6,Math.floor(view));
    return {room,pose:(view-room)*141,mode:front.sign>0?'forward':'return',seeks:front.seeks};
  }
  function pause() {
    endFlight();
    for (const {video} of tracks.values()) video.pause();
    fallback?.v.pause();
  }
  function suspend() {
    endFlight();
    for (const {video} of tracks.values()) {
      video.pause();video.removeAttribute('src');video.load();video.remove();
    }
    tracks.clear();active=front=null;
    if (fallback) {fallback.v.removeAttribute('src');fallback.v.load();fallback.v.remove();fallback=null;}
    desired=previous=0;lastInput=-Infinity;direction=1;failed=false;layer.style.opacity='0';
  }
  return {render,suspend,pause,prepareFlight,beginFlight,endFlight,elapsed,sample};
}
