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
  let desired=0,previous=0,turningPoint=0,lastInput=-Infinity,direction=1;
  let active=null,front=null,fallback=null,failed=false,needsGesture=false;
  const tracks=new Map();
  let livingRoom=-1;
  let flightVideo,flightFile='',route=null,flightPlaying=false,flightWait=0;
  const codecChecks=new Map();
  function codecFor(portrait) {
    if (codecChecks.has(portrait)) return codecChecks.get(portrait);
    const type='video/mp4; codecs="hvc1.1.6.L123.B0"';
    const capabilities=navigator.mediaCapabilities;
    let check=Promise.resolve('');
    if (capabilities && document.createElement('video').canPlayType(type)) {
      const probe=capabilities.decodingInfo({type:'file',video:{contentType:type,
        width:portrait?852:1920,height:portrait?1846:1080,bitrate:16000000,framerate:60}})
        .then(info=>info.supported && info.smooth && info.powerEfficient ? '-hevc' : '')
        .catch(()=>'');
      check=Promise.race([probe,new Promise(resolve=>setTimeout(()=>resolve(''),250))]);
    }
    codecChecks.set(portrait,check);
    return check;
  }
  function track(sign) {
    if (tracks.has(sign)) return tracks.get(sign);
    const video=inlineVideo();
    const s={video,sign,seeks:0,frameTime:null,lastTune:-Infinity,lastSeek:-Infinity,starting:false};
    video.preload=sign>0?'auto':'metadata';
    video.style.opacity='0';
    layer.prepend(video);
    tracks.set(sign,s);
    const portrait=portraitLayout.matches;
    const file='assets/theatre/journey/'+(portrait?'portrait-':'')+(sign>0?'forward':'return');
    video.addEventListener('error',()=>{
      if (tracks.get(sign)!==s || !video.hasAttribute('src')) return;
      if (s.codec==='-hevc') {
        s.codec='';
        s.frameTime=null;
        if (projection?.aligned===s) projection.aligned=null;
        video.src=file+'.mp4?v=cinema3';
      } else {
        s.failed=true;
      }
      schedule();
    });
    for (const event of ['loadedmetadata','loadeddata','playing','canplay','ended']) video.addEventListener(event,schedule);
    if (sign===1) video.addEventListener('loadeddata',()=>{
      if (front || desired!==0 || document.hidden || reduced.matches) return;
      // Opening the media pipeline is a one-off cost. Prime a silent frame
      // while the auditorium is already visible and alive.
      s.priming=true;
      const stop=()=>{
        if (!s.priming) return;
        s.priming=false;
        if (desired===0) {video.pause();video.currentTime=0;}
        schedule();
      };
      const guard=setTimeout(stop,140);
      video.play().then(()=>{
        if (video.requestVideoFrameCallback) video.requestVideoFrameCallback(()=>{clearTimeout(guard);stop();});
      }).catch(()=>{clearTimeout(guard);stop();});
    },{once:true});
    video.addEventListener('seeked',()=>{
      schedule();
    });
    if (video.requestVideoFrameCallback) {
      const presented=(_,meta)=>{
        if (tracks.get(sign)!==s) return;
        s.frameTime=meta.mediaTime;
        if (s.wake && !video.seeking && Math.abs(meta.mediaTime-video.currentTime)<.16) {
          s.wake=false;
          schedule();
        }
        if (s===active && (s!==front || projection)) schedule();
        video.requestVideoFrameCallback(presented);
      };
      video.requestVideoFrameCallback(presented);
    }
    codecFor(portrait).then(codec=>{
      if (tracks.get(sign)!==s) return;
      s.codec=codec;
      video.src=file+codec+'.mp4?v=cinema3';
    });
    return s;
  }
  function roomAt(s,seconds) {
    const travelled=7*seconds/s.video.duration;
    return Math.max(0,Math.min(7,s.sign>0 ? travelled : 7-travelled));
  }
  function startPlayback(s) {
    const v=s.video;
    if (!v.paused || s.starting || needsGesture) return;
    s.starting=true;
    v.play().catch(error=>{
      if (error.name==='NotAllowedError') needsGesture=true;
      else if (error.name!=='AbortError') s.failed=true;
      schedule();
    }).finally(()=>{s.starting=false;});
  }
  function place(s,time,now) {
    if (s.video.seeking || now-s.lastSeek<70) return false;
    s.video.currentTime=Math.max(0,Math.min(s.video.duration-1/60,time));
    if (s===active && s.video.requestVideoFrameCallback) {
      s.wake=true;
      s.wakeStarted=0;
    }
    s.lastSeek=now;s.seeks++;
    return true;
  }
  function fallbackFrame(index,fraction) {
    if (portraitLayout.matches) return false;
    if (!fallback) {
      const v=inlineVideo();
      fallback={v,index:-1};
      layer.prepend(v);
      v.addEventListener('loadeddata',schedule);v.addEventListener('seeked',schedule);
    }
    if (!fallback.on) {
      for (const s of tracks.values()) {s.video.pause();s.video.style.opacity='0';}
      front=null;
      fallback.on=true;
      fallback.v.hidden=false;
    }
    const {v}=fallback;
    if (fallback.index!==index) {fallback.index=index;v.src='assets/theatre/film/'+moves[index]+'.mp4';}
    if (v.readyState>=2 && !v.seeking && Math.abs(v.currentTime-fraction*141/24)>1/48) v.currentTime=fraction*141/24;
    return v.readyState>=2;
  }
  // Ease the first and last part of each shot without retiming the doorway.
  // The curve meets the middle of the take at the same position and velocity.
  function manualShot(fraction) {
    const edge=.18;
    const distance=Math.min(fraction,1-fraction);
    if (distance>=edge) return fraction;
    const t=distance/edge;
    const eased=distance*t*(2-t);
    return fraction<.5 ? eased : 1-eased;
  }
  function tuneRate(s,target,now) {
    if (now-s.lastTune<180) return;
    const current=s.video.playbackRate;
    const step=target>2 ? .5 : .24;
    const rate=current+Math.max(-step,Math.min(step,target-current));
    if (Math.abs(rate-current)<.01) return;
    try {s.video.playbackRate=rate;} catch {s.video.playbackRate=1;}
    s.lastTune=now;
  }
  function follow(view,now) {
    const delta=view-previous;
    if (Math.abs(delta)>.000015) {
      // A trackpad can bounce by a fraction of one video frame at a turn.
      // Hold the decoder until the gesture actually crosses that frame.
      if ((view-turningPoint)*direction>=0) turningPoint=view;
      else if ((turningPoint-view)*direction>.004) {
        direction=-direction;
        turningPoint=view;
      }
      lastInput=now;
    }
    previous=desired=view;
    const next=track(direction);
    if (view>.32) track(-direction);
    const switched=next!==active;
    if (switched) {
      active?.video.pause();
      active=next;
      next.align=true;
      next.video.preload='auto';
    }
    failed=Boolean(next.failed);
    if (failed) return;
    const v=next.video;
    if (v.readyState<1 || !Number.isFinite(v.duration)) return;
    const span=v.duration/7;
    const goal=(direction>0?view:7-view)*span;
    const error=goal-v.currentTime;
    const firstAlignment=next.align;
    if (firstAlignment && v.requestVideoFrameCallback && next.frameTime!==null &&
        Math.abs(goal-next.frameTime)>.10) {next.wake=true;next.wakeStarted=0;}
    if (!v.seeking && Math.abs(error)<=.05) next.align=false;
    // Follow distance rather than instantaneous wheel velocity. Trackpads send
    // bursts separated by quiet frames, even in a single continuous gesture.
    if (view!==0) next.priming=false;
    const moving=now-lastInput<220;
    const catchUp=error>.025;
    if ((firstAlignment && Math.abs(error)>.05) || Math.abs(error)>span*.65) {
      v.pause();
      if (place(next,goal,now)) next.align=false;
    } else if (needsGesture) {
      next.wake=false;
      // Low Power Mode can require a tap for play(). A paused movie can still
      // present the requested original shot while waiting for that gesture.
      if (Math.abs(error)>1/45) place(next,goal,now);
    } else if (next.wake && !v.seeking && v.readyState>=2) {
      // Safari can finish a paused seek while still displaying the previous
      // painting. Run the decoder until it actually presents its new frame.
      if (!next.wakeStarted) next.wakeStarted=now;
      startPlayback(next);
      if (now-next.wakeStarted>500) next.wake=false;
    } else if (!v.seeking && v.readyState>=1) {
      if (!catchUp) {
        // Coast through the quiet spaces between trackpad packets. Brake
        // gently before pausing, so a slow gesture still advances frame by frame.
        const brake=error<-.10 ? .30 : .55;
        if (moving && !v.paused && error<-.035 && v.playbackRate>brake) tuneRate(next,brake,now);
        if (!next.priming && !v.paused && (error<-.23 || !moving)) v.pause();
        if (!moving && v.paused && Math.abs(error)>.045) place(next,goal,now);
      } else {
        // Give WebKit time to present consecutive frames at the same speed.
        // Switching playbackRate on every wheel packet interrupts presentation.
        let rate=v.playbackRate;
        if (!moving) rate=1;
        else if (error>1.5) rate=3;
        else if (error>.86) rate=2;
        else if (error>.56 && rate<1.5) rate=1.5;
        else if (error<.29 && rate>1) rate=1;
        else if (v.paused && error<.075) rate=.65;
        else if (error>.13 && rate<1) rate=1;
        else if (error>.045 && rate<.65) rate=.65;
        tuneRate(next,rate,now);
        startPlayback(next);
      }
    }
    if (!moving && !v.seeking && v.paused && !navigator.connection?.saveData) {
      const opposite=tracks.get(-direction);
      if (opposite && opposite!==front && opposite.video.readyState>=1 && !opposite.video.seeking) {
        const back=(direction>0 ? 7-view : view)*opposite.video.duration/7;
        if (Math.abs(opposite.video.currentTime-back)>.35) place(opposite,back,now);
      }
    }
    const actual=roomAt(next,next.frameTime??v.currentTime);
    if (v.readyState>=2 && !v.seeking && (!front || Math.abs(actual-view)<.15) && next!==front) {
      if (front) front.video.style.opacity='0';
      v.style.opacity='1';front=next;
    }
    if (moving || v.seeking || next.wake || catchUp || !v.paused) schedule();
  }
  // Desktop keeps the chosen take running between wheel packets. Only seek
  // when changing reels, from the last frame actually shown on screen.
  let projection=null;
  function projectRoom(room,view,now) {
    if (!projection) projection={view,origin:Math.round(view),aligned:null};
    const p=projection;
    desired=room;
    const remaining=room-p.view;
    if (Math.abs(remaining)<.004) {
      active?.video.pause();
      p.view=p.origin=room;
      if (!active) track(1);
      if (active && !navigator.connection?.saveData) {
        const back=tracks.get(-active.sign);
        if (back && back!==front && Number.isFinite(back.video.duration)) {
          const time=(back.sign>0 ? room : 7-room)*back.video.duration/7;
          if (Math.abs(time-back.video.currentTime)>.10) place(back,time,now);
        }
      }
      return room;
    }
    const sign=Math.sign(remaining);
    const next=track(sign);
    if (next!==active || p.aligned!==next) {
      if (active!==next) active?.video.pause();
      active=next;
      next.priming=false;
      next.video.preload='auto';
      p.aligned=null;
    }
    const v=next.video;
    if (next.failed || needsGesture) {
      failed=true;
      p.view=p.origin=room;
      return room;
    }
    failed=false;
    if (!Number.isFinite(v.duration) || v.readyState<1) return p.view;
    const span=v.duration/7;
    if (!p.aligned) {
      const time=(sign>0 ? p.view : 7-p.view)*span;
      if (v.seeking) return p.view;
      if (Math.abs(v.currentTime-time)>.045 && !place(next,time,now)) {
        schedule();
        return p.view;
      }
      p.aligned=next;
      p.waitFor=time;
    }
    if (v.seeking) return p.view;
    const actual=next.frameTime ?? v.currentTime;
    if (p.waitFor!==null && Math.abs(actual-p.waitFor)>.12 &&
        (Math.abs(actual-v.currentTime)>.16 || actual<p.waitFor-.12)) {
      // A seeked event can precede presentation of that frame in Safari.
      startPlayback(next);
      schedule();
      return p.view;
    }
    p.waitFor=null;
    if (v.readyState>=2 && !navigator.connection?.saveData && !tracks.has(-sign)) track(-sign);
    const position=roomAt(next,actual);
    if (sign*(position-p.view)>=0) p.view=sign>0 ? Math.min(room,position) : Math.max(room,position);
    if (next!==front && v.readyState>=2) {
      if (front) front.video.style.opacity='0';
      v.style.opacity='1';
      front=next;
    }
    // A long wheel flick can cross multiple chapters. Change gears only
    // across whole rooms, never in response to individual wheel packets.
    const distance=Math.abs(room-p.view);
    // On WebKit the final presented-frame callback can precede the end
    // by several frames. Treat the reel's ended event as the true endpoint.
    const atEnd=v.ended && room===(sign>0 ? moves.length : 0);
    if (distance<.008 || atEnd) {
      v.pause();
      p.view=p.origin=room;
      return room;
    }
    const rate=distance>1.8 ? 2 : distance<.85 ? 1 : v.playbackRate;
    if (v.playbackRate!==rate) v.playbackRate=rate;
    startPlayback(next);
    // Presented-frame callbacks wake the renderer; older browsers use rAF.
    if (!v.requestVideoFrameCallback) schedule();
    return p.view;
  }
  function endProjection() {projection=null;}
  function unlock() {
    if (!active || !needsGesture || reduced.matches) return;
    const video=active.video;
    video.play().then(()=>{needsGesture=false;schedule();}).catch(()=>{});
  }
  for (const event of ['touchstart','pointerdown','keydown']) addEventListener(event,unlock,{passive:true});
  function prepareFlight() {
    if (reduced.matches) return;
    const file=portraitLayout.matches ? 'assets/theatre/journey/portrait-afisha.mp4' : 'assets/theatre/travel-hd/afisha.mp4';
    if (!flightVideo) {
      flightVideo=inlineVideo();
      flightVideo.dataset.afisha='';
      flightVideo.hidden=true;
      layer.append(flightVideo);
      const player=flightVideo;
      player.addEventListener('error',()=>{
        if (player!==flightVideo || !player.hasAttribute('src')) return;
        if (player.src.includes('.m3u8') && !route?.movieBegan) {
          flightVideo.src=flightFile+'?v=cinema4';
          if (route) player.play().catch(error=>{if (error.name==='NotAllowedError') endFlight();});
        } else if (route) endFlight();
        schedule();
      });
    }
    if (file!==flightFile) {
      flightFile=file;
      const format=portraitLayout.matches?'portrait':'wide';
      flightVideo.src=flightVideo.canPlayType('application/vnd.apple.mpegurl')
        ? 'assets/theatre/afisha-stream/'+format+'/index.m3u8'
        : file+'?v=cinema4';
    }
  }
  function endFlight() {
    route?.trigger.removeAttribute('aria-busy');
    route=null;flightPlaying=false;
    if (flightVideo) {flightVideo.pause();flightVideo.hidden=true;}
  }
  function beginFlight(next) {
    endFlight();
    livingRoom=-1;
    if (reduced.matches || next.hash!=='#events' || next.start>.015) return;
    prepareFlight();
    active?.video.pause();
    // A click during the initial request gives the chosen route the connection.
    if (active && !front && active.video.readyState<2) {
      const unused=active;
      tracks.delete(unused.sign);
      active=null;
      unused.video.removeAttribute('src');
      unused.video.load();
      unused.video.remove();
    }
    route=next;next.duration=8000;
    next.movieStart=flightWait=performance.now();
    flightVideo.preload='auto';
    if (flightVideo.currentTime>0) flightVideo.currentTime=0;
    flightVideo.hidden=false;flightVideo.style.opacity='0';
    const video=flightVideo;
    video.play().then(()=>{if(route===next) schedule();}).catch(error=>{
      if (route===next && error.name==='NotAllowedError') endFlight();
    });
  }
  function elapsed(next,fallback) {
    if (next!==route) return fallback;
    const now=performance.now();
    if (flightVideo.ended) return next.duration;
    const time=flightVideo.currentTime*1000;
    const usable=flightVideo.readyState>=2 && !flightVideo.paused && !flightVideo.seeking;
    // The auditorium stays alive while a cold connection delivers the first
    // frames. Let the film run from frame zero, including its gradual opening.
    if (!next.movieBegan && (!usable || time<25)) {
      const waited=now-next.movieStart;
      if (waited>300 && !next.trigger.hasAttribute('aria-busy')) next.trigger.setAttribute('aria-busy','true');
      // A slow stream keeps the living entrance on screen until a frame is
      // playable. An actual media error immediately starts the other route.
      if (waited<20000) return 0;
      endFlight();
      return fallback;
    }
    if (!next.movieBegan) next.trigger.removeAttribute('aria-busy');
    next.movieBegan=true;
    if (time!==next.lastMovie) {next.lastMovie=time;flightWait=now;}
    if (!usable || now-flightWait>220) {
      if (now-flightWait<10000) return next.elapsed;
      endFlight();
      return fallback;
    }
    flightPlaying=true;
    return Math.min(next.duration,Math.max(next.elapsed,time));
  }
  function render(index,fraction,paintingReady) {
    if (projection && failed && !flight) {layer.style.opacity='0';return false;}
    if (reduced.matches) {layer.style.opacity='0';return false;}
    if (route && !route.movieBegan && route.elapsed===0) {
      // WebKit may defer the first presentation of a fully transparent video.
      // Its first frame matches the live auditorium underneath it.
      flightVideo.style.opacity='1';
      layer.style.opacity=flightVideo.readyState>=2 ? '.06' : '0';
      return false;
    }
    if (route && flightPlaying && flightVideo.readyState>=2) {
      if (active && !active.video.paused) active.video.pause();
      flightVideo.style.opacity='1';
      layer.style.opacity=String(smooth(clamp(Math.min(route.elapsed,route.duration-route.elapsed)/120)));
      return layer.style.opacity==='1';
    }
    // If the dedicated flight buffers, expose the normal camera underneath.
    if (route && flightVideo.style.opacity!=='0') flightVideo.style.opacity='0';
    const now=performance.now();
    const view=index+fraction;
    const projecting=Boolean(projection) && !flight;
    if (projecting && view===desired) {
      // A completed flight can leave a different reel parked underneath.
      // Always hand an actual stop to its own live painting.
      if (paintingReady || !front) layer.style.opacity='0';
      return false;
    }
    const target=flight || projecting ? view : index+manualShot(fraction);
    if (!projecting) follow(target,now);
    if (!failed && front && fallback?.on) {
      fallback.on=false;
      fallback.v.hidden=true;
    }
    const available=failed || (fallback?.on && !front) ? fallbackFrame(index,fraction) : Boolean(front);
    const room=Math.round(view);
    const endpoint=!projecting || room===projection.origin || room===desired;
    const atRoom=endpoint && Math.min(fraction,1-fraction)<.09;
    const presented=front && roomAt(front,front.frameTime??front.video.currentTime);
    const arrived=failed || !front || Math.abs(presented-target)<.045;
    const landing=atRoom && arrived && (now-lastInput>=200 || view===0 || view===moves.length);
    // Use the living painting at both ends even while the reader is scrolling.
    // Fade only where the *presented* movie frame still matches that painting.
    const distance=Math.abs(view-room);
    const nearPainting=endpoint && !flight && !failed && front && distance<.12;
    const shotDistance=front ? Math.abs(presented-room) : Infinity;
    // Keep a little hysteresis around the handover: one compositor fade per
    // doorway, including when a trackpad changes direction near its threshold.
    if (!nearPainting || !paintingReady || distance>.095 || shotDistance>.064) livingRoom=-1;
    else if (distance<.075 && shotDistance<.045) livingRoom=room;
    const showRoom=livingRoom===room || landing;
    const opacity=available && (!showRoom || !paintingReady) ? '1' : '0';
    if (layer.style.opacity!==opacity) layer.style.opacity=opacity;
    return available && !showRoom && !(nearPainting && !paintingReady);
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
    endProjection();
    endFlight();
    if (flightVideo) {
      flightVideo.removeAttribute('src');
      flightVideo.load();
      flightVideo.remove();
      flightVideo=null;
      flightFile='';
    }
    for (const {video} of tracks.values()) {
      video.pause();video.removeAttribute('src');video.load();video.remove();
    }
    tracks.clear();active=front=null;livingRoom=-1;
    if (fallback) {fallback.v.removeAttribute('src');fallback.v.load();fallback.v.remove();fallback=null;}
    desired=previous=turningPoint=0;lastInput=-Infinity;direction=1;failed=needsGesture=false;layer.style.opacity='0';
  }
  return {render,projectRoom,endProjection,suspend,pause,prepareFlight,beginFlight,endFlight,elapsed,sample,ready:()=>Boolean(front) && !failed};
}
