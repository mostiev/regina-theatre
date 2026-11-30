// The living paintings meet the original film at the entrance and exit of each room.
function createDesktopCamera() {
  const ensemble=createDesktopEnsemble();
  let painted=-1, details=false, retireTimer=0, previousView=0;
  const ready=scenes.map(({image})=>image.complete && image.naturalWidth>1);
  scenes.forEach(({image},i)=>{
    image.addEventListener('load',()=>{ready[i]=image.naturalWidth>1;schedule();});
    image.addEventListener('error',()=>{ready[i]=false;});
  });

  function render(view,destination) {
    const pair=Math.min(scenes.length-2,Math.floor(view));
    const fraction=view-pair;
    const nearest=Math.round(view);
    if (!flight && !reduced.matches && !navigator.connection?.saveData &&
        fraction>.24 && fraction<.76 && view!==previousView) {
      // Decode the next full-size painting while the opaque doorway is in view.
      const upcoming=view>previousView ? pair+1 : pair;
      if (destination===undefined || upcoming===destination) {
        loadPainting(scenes[upcoming],'low');
        ensemble.prepare(upcoming);
      }
    }
    previousView=view;
    if (theatreFilm.render(pair,fraction,ready[nearest])) {
      if (details && !retireTimer) {
        // Release the preceding ambient decoder after the compositor has
        // finished bringing the camera film in above its first frame.
        retireTimer=setTimeout(()=>{
          retireTimer=0;
          ensemble.suspend();
          if (painted>=0) updateAmbient(scenes[painted],false);
          details=false;
        },200);
      }
      return;
    }
    if (retireTimer) {clearTimeout(retireTimer);retireTimer=0;}
    loadPainting(scenes[nearest],'high');
    const index=ready[nearest] ? nearest : (painted>=0 ? painted : 0);
    if (painted!==index) {
      if (painted>=0) {
        const last=scenes[painted];
        if (painted!==0) last.layer.style.visibility='hidden';
        updateAmbient(last,false);
      }
      scenes[index].layer.style.visibility='visible';
      painted=index;
      if (scenes.some(s=>s.video?.hasAttribute('src'))) releaseDistantMedia(index);
      details=false;
    }
    const show=!reduced.matches && ready[index];
    if (!show && !details) return;
    const scene=scenes[index];
    ensemble.prepare(index);
    ensemble.begin(index);
    const shared=ensemble.show(index,show);
    if (!shared || index===0) updateAmbient(scene,show && (!shared || !ensemble.ready(index)),ambientFile(scene));
    ensemble.commit();
    details=show;
  }
  function reset() {
    clearTimeout(retireTimer);retireTimer=0;
    if (painted>=0) scenes[painted].layer.style.visibility='hidden';
    painted=-1;details=false;
    ensemble.suspend();
    theatreFilm.suspend();
  }
  return {render,reset,suspend(){ensemble.suspend();theatreFilm.pause();details=false;}};
}

// Adjacent rooms use different tracks, so the outgoing and incoming details
// can overlap without seeking a decoder or copying any frames through canvas.
function createDesktopEnsemble() {
  const cells=[[0,690,688,450],[0,630,788,474],[0,0,920,670],[788,630,640,638],
    [920,0,472,690],[1136,0,588,630],[688,690,496,482],[0,0,1136,602]];
  const tracks=[['a',1392,1172],['b',1724,1268]].map(([name,w,h])=>{
    const viewport=document.createElement('div');
    viewport.className='ensemble-window';
    const crop=document.createElement('div');
    crop.className='ensemble-crop';
    const video=document.createElement('video');
    video.muted=video.defaultMuted=video.loop=video.playsInline=true;
    video.preload='auto';
    video.className='ensemble-source';
    video.style.width=w+'px';
    video.style.height=h+'px';
    crop.append(video);
    viewport.append(crop);
    shade.before(viewport);
    const track={name,viewport,crop,video,index:-1,used:false,starting:false,failed:false};
    video.addEventListener('loadeddata',schedule);
    video.addEventListener('playing',schedule);
    video.addEventListener('pause',()=>{if (track.used && !document.hidden) schedule();});
    video.addEventListener('error',()=>{track.failed=true;schedule();});
    return track;
  });
  function prepare(index) {
    const {name,video,failed}=tracks[index%2];
    if (!reduced.matches && !failed && !video.hasAttribute('src')) {
      video.src='assets/theatre/cinema/desktop-'+name+'.mp4';
    }
  }
  function begin(pair) {
    for (let i=0;i<tracks.length;i++) {
      const track=tracks[i];
      track.used=false;
      const z=i===pair%2 ? '1' : '2';
      if (track.viewport.style.zIndex!==z) track.viewport.style.zIndex=z;
    }
  }
  function show(i,visible) {
    const track=tracks[i%2],scene=scenes[i];
    const {viewport,crop,video}=track;
    scene.ensembleSurface=null;
    if (track.failed) return false;
    if (!visible) return true;
    const [x,y,w,h]=cells[i];
    const geometry=(scene.video || scene.clouds).style;
    const changed=i!==track.index;
    if (changed) {
      video.style.transform='translate3d('+(-x)+'px,'+(-y)+'px,0)';
      track.index=i;
    }
    if (changed || viewport.style.width!==geometry.width || viewport.style.height!==geometry.height) {
      viewport.style.width=geometry.width;
      viewport.style.height=geometry.height;
      crop.style.transform='scale('+parseFloat(geometry.width)/w+','+parseFloat(geometry.height)/h+')';
    }
    if (viewport.style.left!==geometry.left) viewport.style.left=geometry.left;
    if (viewport.style.top!==geometry.top) viewport.style.top=geometry.top;
    track.used=true;
    scene.ensembleSurface=viewport;
    return true;
  }
  function commit() {
    for (const track of tracks) {
      const {video,viewport}=track;
      const visible=track.used && video.readyState>=2 && !track.failed;
      const visibility=visible ? 'visible' : 'hidden';
      if (viewport.style.visibility!==visibility) viewport.style.visibility=visibility;
      if (!track.used && !video.paused) video.pause();
      if (track.used && !track.failed && video.paused && !track.starting && video.hasAttribute('src')) {
        track.starting=true;
        video.play().catch(error=>{
          if (error.name!=='AbortError') {track.failed=true;schedule();}
        }).finally(()=>{track.starting=false;});
      }
    }
  }
  function suspend() {
    for (const track of tracks) {
      track.video.pause();
      track.viewport.style.visibility='hidden';
      track.index=-1;
      track.used=false;
    }
    for (const scene of scenes) scene.ensembleSurface=null;
  }
  function ready(i) {const v=tracks[i%2].video;return v.readyState>=2 && !v.paused;}
  return {prepare,begin,show,commit,suspend,ready};
}
