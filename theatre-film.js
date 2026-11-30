// Scroll positions address the same camera frames when moving forward or back.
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
  let flightVideo,flightFile='',route=null,flightPlaying=false,flightWait=0;
  let worker,canvas,player,root,requested=null,presented=null,previousView=0,direction=1;
  const frameCount=213;
  function closeCuts() {
    worker?.terminate();worker=null;
    canvas?.remove();canvas=null;
    if (player) {
      player.removeAttribute('src');player.load();player.remove();player=null;
    }
    requested=presented=null;root=null;
  }
  function useVideo() {
    worker?.terminate();worker=null;
    canvas?.remove();canvas=null;
    requested=presented=null;
    const video=inlineVideo();
    player=video;
    video.preload='auto';
    layer.prepend(video);
    video.addEventListener('loadeddata',schedule);
    video.addEventListener('seeked',()=>{
      if (player!==video || !requested || video.seeking) return;
      presented={index:Number(video.dataset.shot),point:Math.round(video.currentTime*60)};
      schedule();
    });
    schedule();
  }
  function openCuts() {
    root='assets/theatre/scroll-cuts/'+(portraitLayout.matches?'tall':'wide');
    canvas=document.createElement('canvas');
    if (!canvas.transferControlToOffscreen || typeof Worker==='undefined') return useVideo();
    canvas.width=portraitLayout.matches?852:1920;
    canvas.height=portraitLayout.matches?1846:1080;
    layer.prepend(canvas);
    try {
      const surface=canvas.transferControlToOffscreen();
      const next=new Worker('camera-worker.js?v=scroll-cuts-1');
      worker=next;
      next.onmessage=({data})=>{
        if (worker!==next) return;
        if (data.type==='error') {useVideo();return;}
        presented=data;
        schedule();
      };
      next.onerror=()=>{if (worker===next) useVideo();};
      next.postMessage({type:'init',surface,root:new URL(root,document.baseURI).href,names:moves},[surface]);
    } catch {useVideo();}
  }
  function draw(index,point) {
    if (!root) openCuts();
    const changed=requested?.index!==index || requested.point!==point;
    requested={index,point};
    if (worker) {
      if (changed) {
        worker.postMessage(requested);
        if (!navigator.connection?.saveData && point>175 && index<moves.length-1)
          worker.postMessage({type:'warm',index:index+1,point:0});
        if (!navigator.connection?.saveData && point<35 && index>0)
          worker.postMessage({type:'warm',index:index-1,point:frameCount-1});
      }
      return;
    }
    if (Number(player.dataset.shot)!==index) {
      presented=null;
      player.dataset.shot=index;
      player.src=root+'/'+moves[index]+'.mp4';
    }
    if (player.readyState>=2 && !player.seeking) {
      const time=point/60;
      if (Math.abs(player.currentTime-time)>1/120) player.currentTime=time;
      else presented={index,point};
    }
  }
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
          flightVideo.src=flightFile+'?v=scroll-cuts-1';
          if (route) player.play().catch(error=>{if (error.name==='NotAllowedError') endFlight();});
        } else if (route) endFlight();
        schedule();
      });
    }
    if (file!==flightFile) {
      flightFile=file;
      const format=portraitLayout.matches?'portrait':'wide';
      flightVideo.src=flightVideo.canPlayType('application/vnd.apple.mpegurl')
        ? 'assets/theatre/afisha-stream/'+format+'/index.m3u8'+(format==='wide'?'?v=scroll-cuts-1':'')
        : file+'?v=scroll-cuts-1';
    }
  }
  function endFlight() {
    route?.trigger.removeAttribute('aria-busy');
    route=null;flightPlaying=false;
    if (flightVideo) {flightVideo.pause();flightVideo.hidden=true;}
  }
  function beginFlight(next) {
    endFlight();
    if (reduced.matches || next.hash!=='#events' || next.start>.015) return;
    prepareFlight();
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
    if (reduced.matches) {layer.style.opacity='0';return false;}
    if (route && !route.movieBegan && route.elapsed===0) {
      // WebKit may defer the first presentation of a fully transparent video.
      // Its first frame matches the live auditorium underneath it.
      flightVideo.style.opacity='1';
      layer.style.opacity=flightVideo.readyState>=2 ? '.06' : '0';
      return false;
    }
    if (route && flightPlaying && flightVideo.readyState>=2) {
      flightVideo.style.opacity='1';
      layer.style.opacity=String(smooth(clamp(Math.min(route.elapsed,route.duration-route.elapsed)/120)));
      return layer.style.opacity==='1';
    }
    // If the dedicated flight buffers, expose the normal camera underneath.
    if (route && flightVideo.style.opacity!=='0') flightVideo.style.opacity='0';
    const view=index+fraction;
    if (previousView!==view) direction=Math.sign(view-previousView);
    previousView=view;
    draw(index,Math.round(fraction*(frameCount-1)));
    const distance=Math.min(fraction,1-fraction);
    const available=presented?.index===index;
    const opacity=available ? (paintingReady ? smooth(clamp(distance/.048)) : 1) : 0;
    const value=String(opacity);
    if (layer.style.opacity!==value) layer.style.opacity=value;
    return available && opacity===1 && (paintingReady || distance>=.048);
  }
  function sample() {
    if (route && flightPlaying) return {room:Math.floor(previousView),pose:0,mode:'afisha'};
    if (!presented) return {room:-1,pose:-1,mode:'loading'};
    return {room:presented.index,pose:presented.point*141/(frameCount-1),mode:direction>0?'forward':'return'};
  }
  function pause() {endFlight();}
  function suspend() {
    endFlight();closeCuts();
    if (flightVideo) {
      flightVideo.removeAttribute('src');flightVideo.load();flightVideo.remove();
      flightVideo=null;flightFile='';
    }
    previousView=0;direction=1;layer.style.opacity='0';
  }
  return {render,suspend,pause,prepareFlight,beginFlight,endFlight,elapsed,sample,ready:()=>Boolean(presented)};
}
