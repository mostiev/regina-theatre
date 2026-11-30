// Each desktop passage is a pair of high-resolution paintings and a foreground
// cut from the original theatre film. Only the visible passage needs layers.
function createDesktopCamera() {
  const ensemble=createDesktopEnsemble();
  const pivots = [[67,49],[64,46],[74,50],[70,46],[48,45],[53,52],[72,52],[57,50]];
  const ready=scenes.map(({image})=>image.complete && image.naturalWidth>1);
  scenes.forEach(({image},i)=>{
    image.addEventListener('load',()=>{ready[i]=image.naturalWidth>1; schedule();});
    image.addEventListener('error',()=>{ready[i]=false;});
  });
  const portalReady=[];
  const plates = moves.map((name,index) => {
    const image = document.createElement('img');
    image.className = 'portal-plate' + (index===0 ? ' velvet' : '');
    image.alt = '';
    image.decoding = 'async';
    image.hidden = true;
    image.addEventListener('load',()=>{portalReady[index]=true;schedule();});
    shade.before(image);
    return image;
  });
  const previousStyle = new WeakMap();
  function reset() {
    ensemble.suspend();
    plates.forEach(plate => { plate.hidden = true; });
    previousBase = undefined;
    warmPair=-1;
    clearTimeout(warmTimer);
    warmTimer=0;
  }
  function sample(keys,progress) {
    let i=1;
    while (i<keys.length-1 && progress>keys[i][0]) i++;
    const a=keys[i-1], b=keys[i];
    const t=clamp((progress-a[0])/(b[0]-a[0]));
    return [a[1]+(b[1]-a[1])*t,a[2]+(b[2]-a[2])*t];
  }
  function move(node,scale,dx,dy,opacity) {
    const previous=previousStyle.get(node);
    if (!previous || previous.dx!==dx || previous.dy!==dy || previous.scale!==scale) {
      node.style.transform='translate3d('+dx+'px,'+dy+'px,0) scale('+scale+')';
    }
    if (!previous || previous.opacity!==opacity) node.style.opacity=String(opacity);
    previousStyle.set(node,{scale,dx,dy,opacity});
  }
  function placeRoom(scene,i,scale,opacity,backing,detailOpacity=opacity) {
    const [x,y]=pivots[i];
    const dx=width*x/100*(1-scale), dy=height*y/100*(1-scale);
    function place(node,left=0,top=0,alpha=opacity) {
      if (!node) return;
      move(node,scale,dx+left*(scale-1),dy+top*(scale-1),alpha);
      const z=backing ? '-1' : '';
      if (node!==scene.ensembleSurface && node.style.zIndex!==z) node.style.zIndex=z;
    }
    place(scene.image,scene.artLeft,scene.artTop);
    const detail=scene.ensembleSurface || scene.video || scene.clouds;
    if (detail) place(detail,scene.detailLeft,scene.detailTop,scene.ensembleSurface ? detailOpacity : opacity);
    if (scene.clouds && !scene.clouds.hidden && detail!==scene.clouds) place(scene.clouds,scene.detailLeft,scene.detailTop);
    if (i===0) place(tickets.get('wide'),scene.ticketLeft,scene.ticketTop);
  }
  let width=0,height=0;
  function resize(w,h) { width=w;height=h; }
  let previousBase, warmPair=-1, warmTimer;
  const roomKeys=[[-1,1,0],[-.76,1.01,0],[-.46,1.035,1],[0,1.065,1],[.18,1.09,1],[1,1.39,1]];
  const hallKeys=[[0,1,1],[1,1.36,1]];
  const portalKeys=[[.12,1,0],[.23,1.035,.36],[.38,1.13,1],[.51,1.27,1],[.66,1.58,.9],[.79,1.96,.38],[.9,2.23,0]];
  const velvetKeys=[[0,112,1],[.12,109,1],[.2,100,1],[.32,66,1],[.5,0,1],[.68,-66,1],[.8,-100,1],[.88,-109,1],[1,-112,1]];
  function warm(index,priority) {
    if (index<0 || index>=scenes.length) return;
    loadPainting(scenes[index],priority);
    const plate=plates[index];
    if (plate && !plate.hasAttribute('src')) {
      plate.fetchPriority = priority;
      plate.src='assets/theatre/portals/'+moves[index]+'.webp';
      plate.decode().then(schedule).catch(() => {});
    }
  }
  function render(view) {
    const pair=Math.min(scenes.length-2,Math.floor(view));
    const nearest=Math.round(view);
    warm(pair,'high');
    warm(pair+1,'high');
    if (warmPair!==pair) {
      warmPair=pair;
      clearTimeout(warmTimer);
      if (!navigator.connection?.saveData) {
        const prepareNeighbors=() => {
          if (warmPair!==pair || portraitLayout.matches || document.hidden) return;
          warm(pair+2,'low');
          warm(pair-1,'low');
        };
        warmTimer=setTimeout(() => {
          if (window.requestIdleCallback) requestIdleCallback(prepareNeighbors,{timeout:700});
          else prepareNeighbors();
        },120);
      }
    }
    const base = ready[pair] ? pair : previousBase;
    const incoming = ready[pair+1];
    if (base===pair) previousBase=pair;
    if (incoming && view-pair>.65) previousBase=pair+1;
    const fraction=view-pair;
    if (ready[0] || pair>0) ensemble.prepare();
    const mix=incoming ? sample(roomKeys,fraction-1)[1] : 0;
    ensemble.begin(pair);
    scenes.forEach((scene,i) => {
      const onstage=i===pair || i===pair+1 || i===base;
      // Keep the entrance painting under the whole route. Recreating this
      // Retina surface during the reverse journey can cost several frames.
      const visible=i===0 || onstage || (i===pair-1 && fraction<.34) || (i===pair+2 && fraction>.66);
      if (!visible && scene.staged===false && !scene.active && !scene.ensembleSurface) return;
      const ambient = onstage && ready[i] && !reduced.matches;
      const detailVisible=ambient && (i===base && base!==pair ||
        (i===pair ? fraction<.55 || !incoming : fraction>.18));
      const shared=ensemble.show(i,detailVisible);
      if (!shared || i===0) updateAmbient(scene,detailVisible && (!shared || !ensemble.ready(i)),ambientFile(scene));
      if (scene.staged!==visible) {
        scene.staged=visible;
        scene.layer.style.visibility=visible ? 'visible' : 'hidden';
        scene.layer.classList.toggle('prepared',visible && !reduced.matches);
      }
      if (!visible) return;
      const backing=i===base && i!==pair;
      if (!onstage) {placeRoom(scene,i,1,i<pair && base===pair ? 1 : 0,false);return;}
      if (reduced.matches || backing) {
        const show=!reduced.matches || i===(ready[nearest] ? nearest : base);
        placeRoom(scene,i,1,Number(show),backing);
      } else {
        const [scale,opacity]=sample(i===0 ? hallKeys : roomKeys,view-i);
        placeRoom(scene,i,scale,opacity,false,i===pair ? 1-mix : opacity);
      }
    });
    plates.forEach((plate,i) => {
      const fraction=view-i;
      const nearby=i===pair || (i===pair-1 && view-pair<.4) || (i===pair+1 && view-pair>.6);
      const visible=nearby && portalReady[i] && !reduced.matches;
      if (plate.hidden===Boolean(visible)) plate.hidden=!visible;
      if (visible && (i!==pair || !incoming)) {
        move(plate,1,0,0,0);
      } else if (visible) {
        const [v,alpha]=sample(i===0 ? velvetKeys : portalKeys,fraction);
        if (i===0) move(plate,1,width*1.2*v/100,0,alpha);
        else move(plate,v,width*pivots[i][0]/100*(1-v),height*pivots[i][1]/100*(1-v),alpha);
      }
    });
    ensemble.commit();
    releaseDistantMedia(nearest);
  }
  return {render,reset,resize,suspend:ensemble.suspend};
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
    video.addEventListener('error',()=>{track.failed=true;schedule();});
    return track;
  });
  let prepared=false;
  function prepare() {
    if (prepared || reduced.matches) return;
    prepared=true;
    for (const {name,video,failed} of tracks) {
      if (!failed && !video.hasAttribute('src')) video.src='assets/theatre/cinema/desktop-'+name+'.mp4';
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
