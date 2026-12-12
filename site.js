const world = document.querySelector('.film-world');
const journey = document.querySelector('.journey');
const stage = journey.querySelector('.stage');
const backstage = document.getElementById('backstage');
const titles = [...stage.querySelectorAll('.title')];
const locationLabel = stage.querySelector('.location');
const portraitLayout = matchMedia('(max-width:650px) and (orientation:portrait)');
const reduced = matchMedia('(prefers-reduced-motion: reduce)');
const stops = [
  ['auditorium', 'Зрительный зал'], ['mirror', 'Гримёрная'], ['sky', 'Сцена', '#about'],
  ['archive', 'Костюмерная', '#costume-room'], ['rehearsal', 'Репетиционная', '#programs'],
  ['foyer', 'Фойе', '#meeting-formats'], ['workshop', 'Бутафорская', '#contacts'],
  ['garden', 'Зимний сад', '.finale']
];
const moves = ['hall-to-mirror','mirror-to-sky','sky-to-archive','archive-to-rehearsal','rehearsal-to-foyer','foyer-to-workshop','workshop-to-garden'];
const portraitStreams = {
  'mirror-to-sky': 'portrait-stage-door',
  'sky-to-archive': 'portrait-wardrobe',
  'foyer-to-workshop': 'portrait-arch'
};
// These three portrait shots have no interchangeable painted zoom.
const continuousShots = new Set(['sky-to-archive','foyer-to-workshop','workshop-to-garden']);
function portraitMaterials(name) {
  return portraitStreams[name] ? portraitStreams[name]+'/materials' : 'portrait-materials/'+name;
}
const portraitHall = world.querySelector('.portrait-hall');
const portraitGarden = world.querySelector('.portrait-garden');
const portraitWorkshop = world.querySelector('.portrait-workshop');
const portraitFoyer = world.querySelector('.portrait-foyer');
const portraitRehearsal = world.querySelector('.portrait-rehearsal');
const portraitArchive = world.querySelector('.portrait-archive');
const portraitSky = world.querySelector('.portrait-sky');
const portraitMirror = world.querySelector('.portrait-mirror');
const shade = world.querySelector('.shade');
// Normalized rectangles in the corresponding paintings. Each film contains actual
// generated frames registered to these coordinates, with its perimeter feathered offline.
const landscapeDetails = [
  [0.564, 0.16, 0.9, 0.6],
  [0.55, 0, 1, 0.48],
  [0.42, 0, 1, 0.75],
  [0.04, 0.3, 0.43, 0.99],
  [0.025, 0, 0.345, 0.83],
  [0.47, 0, 0.77, 0.57],
  [0.445, 0.015, 0.69, 0.438],
  [0.16, 0, 1, 0.79],
];
const portraitDetails = [
  [0.225, 0.335, 0.76, 0.51],
  [0.185, 0.09, 0.97, 0.43],
  [0.1, 0.075, 0.9, 0.64],
  [0.118, 0.207, 0.805, 0.624],
  [0.015, 0.185, 0.43, 0.632],
  [0.265, 0.132, 0.785, 0.52],
  [0.162, 0.14, 0.813, 0.642],
  [0, 0.2, 1, 0.64],
];
function attachAmbient(scene, parent, index, rect) {
  const entrance = index===0;
  const surface = document.createElement(entrance ? 'div' : 'video');
  if (rect) {
    const [left,top,right,bottom] = rect;
    Object.assign(surface.style,{left:left*100+'%',top:top*100+'%',width:(right-left)*100+'%',height:(bottom-top)*100+'%'});
  }
  parent.append(surface);
  if (entrance) {
    surface.className = 'entrance-clouds';
    surface.hidden = true;
    scene.clouds = surface;
    return scene;
  }
  surface.muted = surface.defaultMuted = surface.loop = surface.playsInline = true;
  surface.preload = 'none';
  surface.className = 'ambient-film';
  surface.addEventListener('playing', () => surface.classList.add('ready'));
  scene.video = surface;
  return recoverAmbient(scene);
}

function playAmbient(scene) {
  const video = scene.video;
  if (!video || !scene.active || document.hidden || reduced.matches || !video.paused || scene.starting) return;
  scene.starting = true;
  video.play().catch(() => {}).finally(() => { scene.starting = false; });
}

function recoverAmbient(scene) {
  const {video} = scene;
  let videoFailures = 0;
  // Safari can pause muted video while its scene is covered by a transition.
  // The scene may stay active when it becomes visible again.
  video.addEventListener('pause', () => {
    if (scene.active) setTimeout(() => playAmbient(scene),100);
  });
  video.addEventListener('canplay', () => playAmbient(scene));
  video.addEventListener('error', () => {
    video.classList.remove('ready');
    if (++videoFailures > 2) return;
    setTimeout(() => {
      if (scene.active) { video.load(); playAmbient(scene); }
      else video.removeAttribute('src');
    },1500*videoFailures);
  });
  return scene;
}

function updateAmbient(scene, active, source) {
  if (scene.clouds) {
    if (scene.active !== active) scene.clouds.hidden = !active;
    scene.active = active;
    return;
  }
  if (scene.active === active) {
    if (active && scene.video.paused && performance.now()>=(scene.retryAfter || 0)) {
      scene.retryAfter = performance.now()+1000;
      playAmbient(scene);
    }
    return;
  }
  scene.active = active;
  const video = scene.video;
  if (!active) {
    video.pause();
    return;
  }
  if (!video.hasAttribute('src') || video.error) video.src = source;
  playAmbient(scene);
}

const scenes = stops.map(([name], index) => {
  let layer = world.querySelectorAll('.scene')[index];
  if (!layer) {
    layer = document.createElement('div');
    layer.className = 'scene';
    const img = new Image();
    img.alt = '';
    img.decoding = 'async';
    img.dataset.src = 'assets/theatre/retina/' + name + '.webp';
    layer.append(img);
    portraitHall.before(layer);
  }
  const image = layer.querySelector('img');
  image.decoding = 'async';
  let imageFailures = 0;
  image.addEventListener('error',() => {
    if (image.dataset.src) return;
    if (++imageFailures === 1) {
      image.closest('picture')?.querySelector('source')?.remove();
      image.removeAttribute('srcset');
      image.src = 'assets/theatre/'+name+'.webp?v=canvas2';
      return;
    }
    if (imageFailures > 2) return;
    setTimeout(() => { image.dataset.src = image.src; schedule(); },1500*imageFailures);
  });
  const scene=attachAmbient({name,layer,image,active:false},layer,index);
  image.addEventListener('load',()=>{
    if (!document.hidden && scene.staged && scene.video && !coveredGardenReturn() && !scene.video.hasAttribute('src') &&
        !portraitLayout.matches && !reduced.matches && !navigator.connection?.saveData) {
      scene.video.preload='metadata';
      scene.video.src=ambientFile(scene);
    }
    schedule();
  });
  return scene;
});
function ambientFile(scene) {
  return 'assets/theatre/cinema/'+scene.name+(scene.name==='sky' ? '.mp4?v=swing' : '.mp4');
}
function loadPainting(scene, priority = 'auto') {
  const {image,name} = scene;
  if (!image.dataset.src) return;
  const full = image.dataset.src;
  delete image.dataset.src;
  image.fetchPriority = priority;
  image.sizes = name==='auditorium' ? 'max(100vw, 200vh)' : 'max(100vw, 178vh)';
  image.srcset = 'assets/theatre/display/'+name+'-2048.jpg 2048w, assets/theatre/display/'+name+
    '-3072.jpg 3072w, '+full+' 3840w';
  image.src = full;
}
const film = document.createElement('div');
film.className = 'travel-frame';
shade.before(film);
let paintingHeightRatio;
let wideTicketBounds;
const clamp = n => Math.max(0, Math.min(1,n));
const smooth = n => n*n*(3-2*n);
let positions = [], mirrorExit, stageExit, introEnd, camera, previousTime = 0, frame = 0, activeTitle = -1;
function schedule() {
  if (!frame) frame = requestAnimationFrame(paint);
}
function measure() {
  const stageHeight = stage.clientHeight;
  introEnd = Math.max(1, journey.offsetHeight-stageHeight);
  const bottom = document.documentElement.scrollHeight-innerHeight;
  const biography = document.getElementById('about');
  positions = [0, backstage.offsetTop, biography.offsetTop];
  stageExit = positions[2]+biography.offsetHeight;
  mirrorExit = positions[1]+backstage.offsetHeight;
  for (const stop of stops.slice(3)) {
    const inset = stop[2] === '#contacts' ? 0 : stageHeight*.25;
    const y = document.querySelector(stop[2]).offsetTop-inset;
    positions.push(Math.max(positions.at(-1)+1, Math.min(bottom,y)));
  }
  const portrait = portraitLayout.matches;
  const width = world.clientWidth, height = world.clientHeight;
  const ratio = portrait ? 852/1846 : 16/9;
  const frameWidth = portrait ? width : Math.max(width,height*ratio);
  const frameHeight = portrait ? Math.max(height,frameWidth/ratio) : frameWidth/ratio;
  Object.assign(aperture.style,{width:frameWidth+'px',height:frameHeight+'px',
    left:(width-frameWidth)*.65+'px',top:(height-frameHeight)*.5+'px'});
  paintingHeightRatio = Math.max(1, width*2.1667/height);
  if (!portrait) {
    for (const [index,scene] of scenes.entries()) {
      const surface = scene.clouds || scene.video;
      const artWidth = 3840;
      const artHeight = index === 0 ? 1920 : 2161;
      const [left,top,right,bottom] = landscapeDetails[index];
      const x = left*artWidth, y = top*artHeight;
      const w = (right-left)*artWidth, h = (bottom-top)*artHeight;
      const scale = Math.max(width/artWidth,height/artHeight);
      // Match the still image's object-fit: cover and 65% horizontal position.
      surface.style.left = ((width-artWidth*scale)*.65+x*scale)+'px';
      surface.style.top = ((height-artHeight*scale)*.5+y*scale)+'px';
      surface.style.width = w*scale+'px';
      surface.style.height = h*scale+'px';
      if (index===0) {
        wideTicketBounds = {
          left:((width-artWidth*scale)*.65+.63*artWidth*scale)+'px',
          top:((height-artHeight*scale)*.5+.65*artHeight*scale)+'px',
          width:.37*artWidth*scale+'px',
          height:.35*artHeight*scale+'px'
        };
        const ticket = tickets.get('wide');
        if (ticket) Object.assign(ticket.style,wideTicketBounds);
      }
    }
  }
  schedule();
}

// The browser can fetch byte ranges and seek to nearby keyframes in either direction.
const passages = new Map();
// On a reversal reuse the compressed originals. Decoded surfaces are still
// released on exit. Keep the small motion maps for the return trip.
const recentPassages = new Map();
// Keep the prepared compressed originals for the return trip. Decoded
// frames and GPU surfaces still belong only to the shots around the camera.
const entranceFilms = new Map();
const preparation = document.querySelector('.route-preparation');
// The next film can take a whole refresh to register in Safari. Once the
// opening film has finished arriving, use the reader's pause at the entrance.
let mirrorWarmupPending=false;
function warmMirrorExit(opening) {
  if(preparation.open || mirrorWarmupPending || passages.has(1) || opening.shown!==0 || opening.bufferedFraction<1)return;
  mirrorWarmupPending=true;
  const start=()=>{
    mirrorWarmupPending=false;
    if(!preparation.open && camera===0 && scrollY===0 && !flight && !portraitLayout.matches && !reduced.matches &&
        !document.hidden && !navigator.connection?.saveData && passages.get(0)?.indexed===opening){
      preparePassage(1);
      loadPainting(scenes[1],'low');
    }
  };
  if(window.requestIdleCallback)requestIdleCallback(start,{timeout:250});
  else setTimeout(start,0);
}
let previousPassageView = 0;
let passageDirection = 1;
function coveredGardenReturn() {
  const take=passages.get(6)?.indexed;
  return take?.receivingReturn && camera>6 && camera<7 && previousSource===take.canvas && Number(film.style.opacity)===1;
}
function disposePassage(index,passage,remember=false) {
  if(remember && passage.map?.pixels && !navigator.connection?.saveData) {
    recentPassages.set(passage.url, {
      field:passage.map.pixels,
      film:passage.wide ? passage.indexed?.completeFilm() : undefined
    });
    if(recentPassages.size>moves.length)recentPassages.delete(recentPassages.keys().next().value);
  }
  passage.map?.dispose();
  passages.delete(index);
  if(!passages.size)cameraDecoder.close();
  clearTimeout(passage.watchdog);
  if (passage.indexed) passage.indexed.dispose();
  else {
    clearTimeout(passage.seekCheck);
    passage.download?.abort();
    if (passage.objectURL) URL.revokeObjectURL(passage.objectURL);
    passage.video.removeAttribute('src');
    passage.video.load();
  }
}
function preparePassage(index) {
  if (index < 0 || index >= moves.length) return;
  if (passages.has(index)) return passages.get(index);
  const portrait=portraitLayout.matches;
  const name=moves[index];
  const garden=name==='workshop-to-garden';
  const stream=portrait && portraitStreams[name];
  const portraitFolder=stream ? stream+'/stream' : garden ? 'portrait-garden' : 'scroll-cuts/tall';
  const folder=portrait ? portraitFolder : 'travel-hd';
  const root='assets/theatre/'+folder;
  const url=root+'/'+name+(portrait ? '.mp4' : '/passage.mp4');
  const passage={url,continuous:portrait && continuousShots.has(name),wide:!portrait,lastFrame:portrait ? 212 : 141,fps:portrait ? 60 : 24};
  if (portrait || garden) materialEffect.prepare(portrait ? portraitMaterials(name) : 'wide');
  passages.set(index,passage);
  if (window.VideoDecoder) {
    // Stream once on ordinary connections. Data Saver can fetch just the blocks it visits.
    const useRanges=portrait && !stream && Boolean(navigator.connection?.saveData);
    const capture=(canvas,point,frame)=>{
      return materialEffect.capture(canvas,point,frame,portrait || garden || !!passage.map?.pixels);
    };
    const saved=recentPassages.get(url);
    recentPassages.delete(url);
    const filmBytes=entranceFilms.get(url) || saved?.film;
    const tailFirst=!filmBytes && garden && !portrait && camera-index>=.7;
    passage.indexed=indexedPassage(name,schedule,root,url,useRanges,capture,tailFirst,filmBytes);
    passage.map=prepareCameraMap(name,portrait,schedule,saved?.field);
  } else nativePassage(passage);
  return passage;
}
async function nativePassage(passage) {
  const video = document.createElement('video');
  video.muted = true;
  video.playsInline = true;
  video.preload = 'auto';
  passage.video = video;
  passage.displayed = -1;
  function frameAvailable() {
    passage.displayed = video.currentTime;
    schedule();
  }
  video.addEventListener('loadedmetadata',schedule);
  video.addEventListener('loadeddata',frameAvailable);
  video.addEventListener('seeked',()=>{ passage.restarting=false; frameAvailable(); });
  video.addEventListener('error',schedule);
  // A decoder reset should not start a second network transfer in Safari.
  let original = !passage.wide && entranceFilms.get(passage.url);
  if (passage.continuous && !original && !navigator.connection?.saveData) {
    // iOS can defer range requests for a paused video in Low Power Mode.
    const controller = passage.download = new AbortController();
    try {
      const response = await fetchCameraFilm(passage.url,{signal:controller.signal});
      if (response.ok && response.status===200) {
        const bytes = new Uint8Array(await response.arrayBuffer());
        if (controller.signal.aborted) return;
        original = bytes;
        entranceFilms.set(passage.url,bytes);
      }
    } catch { /* Safari can still use its URL player. */ }
    if (controller.signal.aborted) return;
  }
  if (original) passage.objectURL = URL.createObjectURL(new Blob([original],{type:'video/mp4'}));
  video.src = passage.objectURL || passage.url;
  if (passage.continuous) video.load();
}

// The viewpoint is scrubbed. The small painted details use their own clock.
const aperture = document.createElement('div');
aperture.className = 'motion-aperture';
film.append(aperture);
const brushes = Array.from({length:2}, () => {
  const holder = document.createElement('div');
  holder.hidden = true;
  holder.className = 'motion-patch';
  const canvas = document.createElement('canvas');
  holder.append(canvas);
  aperture.append(holder);
  return canvas.getContext('2d');
});
let previousSource, previousPoint;
const materialEffect=paintedMaterials(aperture,()=>Number(film.style.opacity)>0 && !reduced.matches,()=>!!frame);
// Compile the shared camera shader while the entrance is already on screen.
requestAnimationFrame(() => {
  const prime = () => {
    if (!document.hidden && !reduced.matches && !navigator.connection?.saveData && window.VideoDecoder) materialEffect.prime();
  };
  if (window.requestIdleCallback) requestIdleCallback(prime,{timeout:850});
  else setTimeout(prime,80);
});
let visibleDetails=[], brushSource, brushPoint;
function showPassage(source,index,point,lastFrame,t,accuracy,map=null,decoder=null) {
  const portrait=portraitLayout.matches;
  const edge=smooth(clamp(Math.min(t,1-t)/(portrait ? .045 : .12)));
  const opacity=edge*accuracy;
  film.style.opacity=opacity;
  if (!opacity || point<0) { materialEffect.hide();return; }

  const changed=source!==previousSource || point!==previousPoint;
  const usesMatte=portrait || moves[index]==='workshop-to-garden';
  if (changed) {
    if (film.firstChild!==source) {
      if (film.firstChild!==aperture) film.firstChild.remove();
      film.prepend(source);
    }
    previousSource=source;
    previousPoint=point;
    visibleDetails=usesMatte ? [] : paintedMotion.cues(index,point/lastFrame,source.videoWidth || source.width,source.videoHeight || source.height);
  }

  const name=moves[index];
  const material=portrait ? portraitMaterials(name) : usesMatte ? 'wide' : null;
  const directional=portrait && (name==='mirror-to-sky' || name==='sky-to-archive');
  const reach=!portrait && materialEffect.opaque ? 2 : 1;
  const phase=Math.max(-reach,Math.min(reach,t*lastFrame-point));
  materialEffect.show(source,point,material,directional,map,phase,visibleDetails,decoder?.ensureCanvas,decoder?.currentFrame);
  if (materialEffect.opaque) {
    if(brushSource!==null) {
      for(const brush of brushes) brush.canvas.parentElement.hidden=true;
      brushSource=null;
    }
    return;
  }
  decoder?.ensureCanvas();
  if (brushSource!==source || brushPoint!==point) {
    paintedMotion.paint(brushes,source,visibleDetails);
    brushes.forEach(({canvas},i)=>{
      const holder=canvas.parentElement;
      const cue=visibleDetails.find(detail=>detail.slot===i);
      holder.hidden=!cue;
      if (!cue) return;
      holder.dataset.kind=cue.kind;
      Object.assign(holder.style,{left:cue.left*100+'%',top:cue.top*100+'%',
        width:cue.w*100+'%',height:cue.h*100+'%',opacity:cue.alpha});
    });
    brushSource=source;
    brushPoint=point;
  }
  if (visibleDetails.length) {
    const activeMap=materialEffect.position===null ? null : map;
    placePaintedDetails(brushes,visibleDetails,activeMap,point,Math.max(-1,Math.min(1,phase)),parseFloat(aperture.style.width)/source.width);
  }
}
// Give the first camera frames priority over the full-size dressing-room painting.
// Fetch the painting early if the film is late, and always before the arrival dissolve.
function openingFilmCoversMirror(fraction) {
  const take = passages.get(0);
  const decoder = take?.indexed;
  if (!decoder || decoder.failed || fraction>=.58) return false;
  if (fraction<.08) return true;
  return decoder.shown>=0 && Math.abs(decoder.shown/take.lastFrame-fraction)<=.08;
}
function renderPassage(index,t) {
  const passage = preparePassage(index);
  const indexed = passage.indexed;
  if (indexed && !indexed.failed) {
    const point = Math.round(t*passage.lastFrame);
    indexed.draw(point);
    // A hardware session can stop returning frames after Safari suspends the tab.
    // If the playhead is still stuck, switch to the same original in a local player.
    if (passage.continuous && !passage.watchdog && indexed.shown!==point && entranceFilms.has(passage.url)) {
      const before=indexed.shown;
      passage.watchdog=setTimeout(()=>{
        passage.watchdog=undefined;
        if (document.hidden || Math.floor(camera)!==index || passage.indexed!==indexed ||
            indexed.shown!==before || indexed.shown===indexed.wanted || camera===index) return;
        indexed.failed=true;
        schedule();
      },750);
    }
    // During a seek keep the last original frame until its replacement arrives.
    const accuracy = indexed.shown<0 ? 0 : passage.continuous ? 1 : clamp((.17-Math.abs(point-indexed.shown)/passage.lastFrame)/.085);
    showPassage(indexed.canvas,index,indexed.shown,passage.lastFrame,t,accuracy,passage.map,indexed);
    return;
  }
  if (indexed) {
    indexed.dispose();
    passage.map?.dispose();
    delete passage.map;
    delete passage.indexed;
    nativePassage(passage);
  }
  const {video,displayed} = passage;
  if (video.error || !Number.isFinite(video.duration) || (!passage.continuous && video.readyState<2)) {
    film.style.opacity='0';
    return;
  }
  const target = Math.min(video.duration-1/passage.fps,t*video.duration);
  // Upload the completed image before changing currentTime. During the next
  // seek WebKit can already report the target while still displaying the old frame.
  if (displayed<0) film.style.opacity='0';
  else {
    const accuracy = passage.continuous ? 1 : clamp((.85-Math.abs(target-displayed))/.45);
    showPassage(video,index,Math.round(Math.min(passage.lastFrame,displayed*passage.fps)),passage.lastFrame,t,accuracy);
  }
  if (!video.seeking && Math.abs(video.currentTime-target) > .5/passage.fps) {
    video.currentTime = target;
    if (passage.continuous) {
      clearTimeout(passage.seekCheck);
      passage.seekCheck = setTimeout(()=>{
        if (passages.get(index)!==passage || Math.floor(camera)!==index) return;
        // WebKit sometimes leaves a reattached, paused player in "seeking"
        // indefinitely. Restart the local blob only if the seek is still stuck.
        if (video.seeking && passage.objectURL && !passage.restarting) {
          passage.restarting = true;
          video.load();
          return;
        }
        if (!video.seeking && video.readyState>=2) passage.displayed = video.currentTime;
        schedule();
      },350);
    }
  }
}

const portraitRooms = [...world.querySelectorAll('.portrait-room')];
const portraitFilms = portraitRooms.map((room,index) =>
  attachAmbient({active:false},room.firstElementChild,index,portraitDetails[index])
);
function resumeVisibleFilms() {
  if (reduced.matches || document.hidden) return;
  for (const scene of [...scenes,...portraitFilms]) {
    playAmbient(scene);
  }
}
addEventListener('pointerdown',resumeVisibleFilms,{passive:true});
addEventListener('pageshow',resumeVisibleFilms);
const portraitBackdrop = document.createElement('div');
portraitBackdrop.className = 'portrait-backdrop';
world.prepend(portraitBackdrop);
// Each layout has a real cutout of its own ticket and a clean velvet plate underneath.
const tickets = new Map();
function prepareTicket(portrait) {
  const kind = portrait ? 'tall' : 'wide';
  if (tickets.has(kind) || reduced.matches) return;
  const plate = new Image(), ticket = new Image();
  plate.src = 'assets/theatre/tickets/'+kind+'-velvet.webp?v=float';
  ticket.src = 'assets/theatre/tickets/'+kind+'-82.webp';
  const wrap = document.createElement('div');
  wrap.className = 'theatre-ticket '+kind;
  if (!portrait && wideTicketBounds) Object.assign(wrap.style,wideTicketBounds);
  tickets.set(kind,wrap);
  Promise.all([plate.decode(),ticket.decode()]).then(() => {
    plate.alt = ticket.alt = '';
    wrap.append(plate,ticket);
    const parent = portrait ? portraitHall.firstElementChild : scenes[0].layer;
    parent.append(wrap);
  }).catch(() => tickets.delete(kind));
}

const curtain = document.createElement('canvas');
curtain.className = 'portrait-curtain';
curtain.width = 352;
curtain.height = 742;
curtain.hidden = true;
film.before(curtain);
const curtainContext = curtain.getContext('2d');
let curtainSheets, curtainFrame = -1;
function paintCurtain(enabled,progress) {
  if (!enabled || !curtainContext) {
    curtain.hidden = true;
    return;
  }
  if (!curtainSheets) {
    curtainSheets = [null,null];
    for (let index=0;index<curtainSheets.length;index++) {
      const image = new Image();
      image.decoding = 'async';
      image.src = 'assets/theatre/curtain/sweep-'+index+'.webp';
      image.decode().then(async () => {
        // Decode the entire atlas once, before the first stroke of the curtain.
        // Some WebKit versions otherwise decode the WebP again inside drawImage.
        try { curtainSheets[index] = await createImageBitmap(image); }
        catch { curtainSheets[index] = image; }
        schedule();
      }).catch(() => {});
    }
  }
  const frame = Math.round(clamp((progress-.09)/.81)*31);
  const sheet = curtainSheets[Math.floor(frame/16)];
  curtain.hidden = frame===0 || frame===31 || !sheet;
  if (curtain.hidden || frame===curtainFrame) return;
  const w=curtain.width,h=curtain.height,cell=frame%16;
  curtainContext.clearRect(0,0,w,h);
  curtainContext.drawImage(sheet,(cell%4)*w,Math.floor(cell/4)*h,w,h,0,0,w,h);
  curtainFrame = frame;
}
const preparedPortraits = new Map();
function preparePortrait(index, priority = 'auto') {
  if (index < 0 || index >= stops.length) return;
  let entry = preparedPortraits.get(index);
  if (entry && (!entry.retryAt || entry.attempts >= 3 || performance.now()<entry.retryAt)) return entry;
  const image = new Image();
  entry = {image,ready:false,attempts:(entry?.attempts || 0)+1};
  preparedPortraits.set(index,entry);
  image.decoding = 'async';
  image.fetchPriority = priority;
  image.src = 'assets/theatre/'+stops[index][0]+'-portrait.webp';
  image.decode().then(() => {
    image.alt = '';
    const painting = portraitRooms[index].firstElementChild;
    painting.style.setProperty('--portrait-art','url("'+image.src+'")');
    painting.prepend(image);
    portraitRooms[index].classList.add('decoded');
    entry.ready = true;
    schedule();
  }).catch(() => {
    entry.retryAt=performance.now()+3000;
    setTimeout(schedule,3100);
  });
  return entry;
}

// Once scrolling starts, use spare bandwidth for the next doorways in route order.
function warmPortraits(nearest) {
  const next = preparePortrait(nearest+1);
  if (!next?.ready || labelScroll <= 0 || navigator.connection?.saveData) return;
  if (nearest===0 && (passages.get(0)?.indexed?.bufferedFraction ?? 1)<.70) return;
  for (let index=nearest+2; index<=Math.min(nearest+3,stops.length-1); index++) {
    if (!preparePortrait(index,'low').ready) break;
  }
}

function hideRoom(room, hidden) {
  if (room.hidden !== hidden) room.hidden = hidden;
}

let lastPortrait, portraitPair = -1;

function routePosition(y) {
  let i=0;
  while (i < positions.length-2 && y >= positions[i+1]) i++;
  return i + Math.max(0,(y-positions[i])/(positions[i+1]-positions[i]));
}

function routeOffset(position) {
  const i = Math.min(positions.length-2, Math.floor(position));
  return positions[i] + (position-i)*(positions[i+1]-positions[i]);
}

let flight = null;
// A known route can run on Safari's video compositor without seeking a decoder per frame.
const afishaDuration = 8000; // Five rooms on an eight-second eased timeline.
const afishaFilm = document.createElement('video');
afishaFilm.className = 'afisha-flight';
afishaFilm.muted = afishaFilm.defaultMuted = afishaFilm.playsInline = true;
afishaFilm.preload = 'auto';
afishaFilm.setAttribute('aria-hidden','true');
shade.before(afishaFilm);
// Navigation to the foyer gives us the whole journey to fetch its next shot.
function preloadFoyerPassage() {
  if (!portraitLayout.matches || reduced.matches || navigator.connection?.saveData ||
      passages.has(5) || entranceFilms.has('assets/theatre/'+portraitStreams['foyer-to-workshop']+'/stream/foyer-to-workshop.mp4') ||
      document.getElementById('foyer-passage-preload')) return;
  const preload = document.createElement('link');
  preload.id = 'foyer-passage-preload';
  preload.rel = 'preload';
  preload.as = window.VideoDecoder ? 'fetch' : 'video';
  if (window.VideoDecoder) preload.crossOrigin = 'anonymous';
  preload.href = 'assets/theatre/'+portraitStreams['foyer-to-workshop']+'/stream/foyer-to-workshop.mp4';
  document.head.append(preload);
}
if (location.hash==='#meeting-formats' || location.hash==='#contacts') preloadFoyerPassage();
function prepareAfisha(metadataOnly=false) {
  if (portraitLayout.matches) { preloadFoyerPassage(); return; }
  if (reduced.matches || navigator.connection?.saveData) return;
  if (!metadataOnly || !afishaFilm.hasAttribute('src')) afishaFilm.preload=metadataOnly ? 'metadata' : 'auto';
  if (!afishaFilm.hasAttribute('src')) afishaFilm.src = 'assets/theatre/travel-hd/afisha.mp4';
}
// A visitor who stays in the hall gives Safari time to read the navigation
// film's header before the button is pressed. Manual scrolling owns the network first.
setTimeout(()=>{
  if (!preparation.open && !document.hidden && !portraitLayout.matches && !flight && camera===0 && passages.get(0)?.indexed?.shown===0) {
    prepareAfisha(true);
  }
},1200);
function leaveAfisha() {
  if (!flight?.movie && !flight?.waitingForFilm) return;
  flight.waitingForFilm = false;
  flight.movie = false;
  world.classList.remove('leaving-hall');
  afishaFilm.pause();
  afishaFilm.style.opacity = '0';
  schedule();
}
function joinAfisha() {
  if (!flight?.waitingForFilm) return;
  const gap = flight.elapsed-afishaFilm.currentTime*1000;
  if (Math.abs(gap)>450) {
    if (!flight.alignedOnce) {
      flight.alignedOnce=true;
      afishaFilm.currentTime=flight.elapsed/1000;
    } else leaveAfisha();
    return;
  }
  flight.waitingForFilm=false;
  flight.movie=true;
  flight.clockBias=gap;
  flight.joinedAt=flight.lastAdvance=performance.now();
  flight.lastMediaTime=afishaFilm.currentTime;
  schedule();
}
afishaFilm.addEventListener('playing',joinAfisha);
afishaFilm.addEventListener('error',leaveAfisha);
portraitLayout.addEventListener('change',leaveAfisha);
for (const link of document.querySelectorAll('a[href="#meeting-formats"]')) {
  for (const intent of ['pointerenter','focus','pointerdown']) {
    link.addEventListener(intent,()=>prepareAfisha(),{passive:true});
  }
}
function interruptFlight() {
  if (!flight) return;
  leaveAfisha();
  flight = null;
  schedule();
}

document.addEventListener('click', event => {
  const link = event.target.closest('a[href^="#"]');
  if (!link || event.defaultPrevented || event.button !== 0 || event.metaKey || event.ctrlKey ||
      event.shiftKey || event.altKey || reduced.matches) return;
  const destination = document.getElementById(link.hash.slice(1));
  if (!destination) return;
  event.preventDefault();
  const padding = parseFloat(getComputedStyle(document.documentElement).scrollPaddingTop) || 0;
  const stop = stops.findIndex(([, ,selector]) => selector === link.hash);
  const y = stop >= 0 ? positions[stop] : Math.max(0,Math.min(document.documentElement.scrollHeight-innerHeight,
    scrollY + destination.getBoundingClientRect().top - padding));
  const start = routePosition(scrollY), end = routePosition(y);
  leaveAfisha();
  const fromEntranceToAfisha = link.hash==='#meeting-formats' && start<.001 && camera<.001;
  flight = {start, end, cameraStart:camera ?? start, elapsed:0,
    duration:fromEntranceToAfisha ? afishaDuration : Math.min(8200,Math.max(450,Math.abs(end-start)*1450)), destination, hash:link.hash};
  if (link.hash==='#meeting-formats' || link.hash==='#contacts') preloadFoyerPassage();
  if (fromEntranceToAfisha && !portraitLayout.matches && !navigator.connection?.saveData) {
    prepareAfisha();
    if (!afishaFilm.error) {
      const route = flight;
      route.waitingForFilm=true;
      afishaFilm.style.opacity='.001';
      world.classList.add('leaving-hall');
      if (afishaFilm.currentTime > .2 || afishaFilm.ended) afishaFilm.currentTime = 0;
      if (afishaFilm.requestVideoFrameCallback) {
        afishaFilm.requestVideoFrameCallback(() => { if (flight===route) joinAfisha(); });
      }
      afishaFilm.play().catch(() => { if (flight === route) leaveAfisha(); });
    }
  }
  schedule();
});
for (const type of ['wheel','touchstart','pointerdown','popstate']) {
  addEventListener(type,interruptFlight,{passive:true});
}
addEventListener('keydown', event => {
  if (['Escape',' ','PageDown','PageUp','ArrowDown','ArrowUp','Home','End','Tab'].includes(event.key)) interruptFlight();
});
reduced.addEventListener('change',interruptFlight);

function paintPortraitRooms(view) {
  const enterMirror = smooth(clamp((view-.15)/.67));
  const enterSky = smooth(clamp((view-1.12)/.71));
  const enterArchive = Number(view>=2.5);
  const throughArch = smooth(clamp((view-3.46)/.38));
  const throughDoors = smooth(clamp((view-4.46)/.38));
  const doorZoom = 1 + 13*throughDoors*throughDoors;
  // Under the film keep exactly one full-size set. No inset rectangles,
  // giant scaled paintings or overlapping costumes if a frame is late.
  const inWorkshop = view>=5.5;
  const inGarden = view>=6.5 && !!preparedPortraits.get(7)?.ready;
  hideRoom(portraitHall, enterMirror === 1);
  hideRoom(portraitMirror, enterMirror === 0 || enterSky === 1);
  if (!portraitHall.hidden) {
    portraitHall.firstElementChild.style.transform = 'scale('+(1+.11*enterMirror)+')';
  }
  if (!portraitMirror.hidden) {
    portraitMirror.style.opacity = enterMirror;
    portraitMirror.firstElementChild.style.transform = 'scale('+(1+.08*(1-enterMirror)+.28*enterSky)+')';
  }
  hideRoom(portraitSky, enterSky === 0 || enterArchive === 1);
  if (!portraitSky.hidden) {
    portraitSky.style.opacity = enterSky;
    portraitSky.firstElementChild.style.transform = 'scale('+(1+.08*(1-enterSky)+.17*enterArchive)+')';
  }
  hideRoom(portraitArchive, enterArchive === 0 || throughArch === 1);
  if (!portraitArchive.hidden) {
    portraitArchive.style.opacity = enterArchive;
    portraitArchive.firstElementChild.style.transform = 'scale('+(1+.06*(1-enterArchive)+5.6*throughArch*throughArch)+')';
  }
  hideRoom(portraitRehearsal, throughArch === 0 || throughDoors === 1);
  if (!portraitRehearsal.hidden) {
    // The opening starts at the lit doorway on the right of the wardrobe.
    const rim = 1-throughArch;
    portraitRehearsal.style.clipPath = throughArch === 1 ? 'none' :
      'inset('+28*rim+'% 0 '+42*rim+'% '+89*rim+'% round '+8*rim+'% '+8*rim+'% 0 0)';
    portraitRehearsal.style.opacity = smooth(clamp(throughArch/.22));
    portraitRehearsal.firstElementChild.style.transform = 'scale('+(doorZoom+.1*rim)+')';
  }
  hideRoom(portraitFoyer, throughDoors === 0 || inWorkshop);
  if (!portraitFoyer.hidden) {
    // Project the painted door opening about the same pivot as the camera zoom.
    const left = Math.max(0,79.5-8.8*doorZoom);
    const right = Math.max(0,20.5-2.7*doorZoom);
    const top = Math.max(0,50+(-9.2-7.3*doorZoom)*paintingHeightRatio);
    const bottom = Math.max(0,50+(9.2-9.2*doorZoom)*paintingHeightRatio);
    portraitFoyer.style.clipPath = throughDoors === 1 ? 'none' :
      'inset('+top+'% '+right+'% '+bottom+'% '+left+'%)';
    portraitFoyer.style.opacity = smooth(clamp(throughDoors/.25));
    portraitFoyer.firstElementChild.style.transform = 'scale('+(1+.06*(1-throughDoors))+')';
  }
  hideRoom(portraitWorkshop, !inWorkshop || inGarden);
  hideRoom(portraitGarden, !inGarden);
  portraitFilms.forEach((scene,index) => {
    const visible = !portraitRooms[index].hidden && (index===0 || preparedPortraits.get(index)?.ready);
    updateAmbient(scene,Boolean(visible && !reduced.matches && !document.hidden),
      'assets/theatre/cinema/'+stops[index][0]+'-portrait.mp4');
  });
}

let lastPaintedScene, lastMediaRoom=-1, mediaTrim, lastScrollTime=0;
function trimPaintings(room) {
  if(room<5)materialEffect.releaseWideMatte();
  for(const [index,scene] of scenes.entries()){
    if(index===0 || Math.abs(room-index)<=1 || scene.active || scene.staged || scene===lastPaintedScene)continue;
    if(scene.image.hasAttribute('src') && !scene.image.dataset.src){
      scene.image.dataset.src='assets/theatre/retina/'+scene.name+'.webp';
      scene.image.removeAttribute('src');
      scene.image.removeAttribute('srcset');
    }
  }
}
function queueRoomTrim(room,delay) {
  clearTimeout(mediaTrim);
  mediaTrim=setTimeout(()=>{
    function release() {
      if(lastMediaRoom!==room || portraitLayout.matches || document.hidden || preparation.open)return;
      // Removing a responsive image can synchronously invalidate WebKit's
      // backing store just like draining a player. Defer both during a gesture.
      const remaining=220-(performance.now()-lastScrollTime);
      if(remaining>0 || flight){queueRoomTrim(room,flight ? 350 : remaining);return;}
      trimPaintings(room);
      const stale=scenes.find((scene,index)=>Math.abs(room-index)>1 && !scene.active && !scene.staged &&
        scene!==lastPaintedScene && scene.video?.hasAttribute('src'));
      if(!stale)return;
      // Safari can synchronously drain the decoder here. Release just one
      // player during a pause, then let the browser process fresh input.
      stale.video.removeAttribute('src');
      stale.video.classList.remove('ready');
      stale.video.load();
      queueRoomTrim(room,80);
    }
    if(window.requestIdleCallback)requestIdleCallback(release,{timeout:650});
    else release();
  },delay);
}
function releaseDistantMedia(room) {
  if(lastMediaRoom===room)return;
  lastMediaRoom=room;
  queueRoomTrim(room,200);
}

function paint(now) {
  frame=0;
  if (document.hidden) return;
  if (flight) {
    if (flight.waitingForFilm && flight.elapsed>1500) leaveAfisha();
    if (flight.movie) {
      const seconds = afishaFilm.currentTime;
      if (seconds > flight.lastMediaTime) flight.lastAdvance = now;
      flight.lastMediaTime = seconds;
      if (now-flight.lastAdvance > (seconds > .2 ? 500 : 2200)) leaveAfisha();
      else flight.elapsed = afishaFilm.ended ? flight.duration :
        seconds*1000 + flight.clockBias*clamp(1-(now-flight.joinedAt)/800);
    }
    if (!flight.movie) flight.elapsed += Math.max(0,Math.min(40,now-previousTime));
    const progress = clamp(flight.elapsed/flight.duration);
    const eased = smooth(progress);
    const position = flight.start+(flight.end-flight.start)*eased;
    labelScroll = routeOffset(position);
    scrollTo(0,labelScroll);
    camera = Math.min(stops.length-1,flight.cameraStart+(Math.min(stops.length-1,flight.end)-flight.cameraStart)*eased);
    if (progress < 1) schedule();
    else {
      leaveAfisha();
      if (location.hash !== flight.hash) history.pushState(null,'',flight.hash);
      if (!flight.destination.hasAttribute('tabindex')) flight.destination.tabIndex = -1;
      flight.destination.focus({preventScroll:true});
      flight = null;
    }
  }
  if (flight?.movie) {
    const seconds = flight.elapsed / 1000;
    afishaFilm.style.opacity = String(Math.max(.001,clamp((now-flight.joinedAt)/180)*clamp((flight.duration/1000-seconds)/.20)));
    if (now-flight.joinedAt>=180) film.style.opacity='0';
    const arrival = scenes[5];
    if (seconds > 1 && arrival.image.dataset.src) {
      loadPainting(arrival);
    }
    if (seconds > .35 && scenes[0].active) updateAmbient(scenes[0],false);
    // Stage the foyer beneath the opaque film before the final dissolve.
    if (seconds > 6 && !arrival.active && arrival.image.naturalWidth) {
      arrival.layer.style.visibility = 'visible';
      arrival.layer.style.opacity = '1';
      updateAmbient(arrival,true,'assets/theatre/cinema/foyer.mp4');
    }
    paintLabels(camera,camera-Math.floor(camera));
    previousTime = now;
    return;
  }
  if (!flight) labelScroll = startingAtEntrance ? 0 : scrollY;
  const raw = Math.min(stops.length-1,routePosition(labelScroll));
  // Use actual document scroll for reading, with the camera in the dressing
  // room until the letter passes. Button flights retain their continuous path.
  const readingRoom = Math.floor(raw);
  let manualView = raw;
  if (readingRoom===1 || readingRoom===2) {
    const exit = readingRoom===1 ? mirrorExit : stageExit;
    manualView = readingRoom+clamp((labelScroll-exit)/Math.max(1,positions[readingRoom+1]-exit));
  }
  const view = flight ? camera : reduced.matches ? Math.round(manualView) : manualView;
  const moving = Boolean(flight) || camera!==view;
  camera = view;
  previousTime=now;
  const portrait = portraitLayout.matches;
  const from=Math.min(stops.length-2,Math.floor(view));
  const fraction=clamp(view-from);
  const nearest = Math.round(view);
  if (!portrait) releaseDistantMedia(nearest);
  if (nearest===0) prepareTicket(portrait);
  paintCurtain(portrait && !reduced.matches && from===0,view);
  if (portrait) {
    if (portraitPair!==from) {
      portraitRooms.forEach((room,i) => room.classList.toggle('nearby',i===from || i===from+1));
      portraitPair=from;
    }
    // A fully painted room already covers the viewport. Draw a backup only across a missing asset.
    preparePortrait(from);
    if (fraction>0) preparePortrait(from+1);
    const needsBackup = !preparedPortraits.get(from)?.ready || (fraction>0 && !preparedPortraits.get(from+1)?.ready);
    if (needsBackup && lastPortrait) portraitBackdrop.style.backgroundImage = 'url("'+lastPortrait.src+'")';
    if (portraitBackdrop.hidden !== !needsBackup) portraitBackdrop.hidden = !needsBackup;
    const current = preparePortrait(nearest);
    if (current?.ready) {
      if ((!moving && world.dataset.backdrop !== stops[nearest][0]) || !world.classList.contains('portrait-base')) {
        world.dataset.backdrop = stops[nearest][0];
        lastPortrait = current.image;
      }
      world.classList.add('portrait-base');
      warmPortraits(nearest);
      if (fraction<.5) preparePortrait(nearest-1);
    }
  }
  const t=clamp((fraction-.18)/.64);
  const weights=smooth(t);
  // Keep ambient players running, but skip transforms safely behind the opaque film.
  const shot = passages.get(from);
  const covered = shot?.indexed && previousSource===shot.indexed.canvas &&
    film.style.opacity==='1' && fraction>(portrait ? .045 : .12) && fraction<(portrait ? .955 : .88) &&
    Math.abs(shot.indexed.shown/shot.lastFrame-fraction)<.08;

  if (portrait) {
    // At the two splices the video shares its composition with the room artwork.
    // Keep the live set registered underneath while the first/last frame fades.
    // Avoid rasterizing a 13x doorway behind an opaque original. Stage the
    // destination halfway through, retaining the full fallback if decoding lags.
    let backingView=covered ? nearest : view;
    if (shot && (shot.indexed?.shown>=0 || shot.displayed>=0)) {
      if (fraction<.045) backingView=from;
      if (fraction>.955) backingView=from+1;
    }
    paintPortraitRooms(backingView);
  }
  const baseReady = !portrait && scenes[from].image.complete && scenes[from].image.naturalWidth>0;
  const nextReady = !portrait && scenes[from+1].image.complete && scenes[from+1].image.naturalWidth>0;
  if (!portrait && baseReady) lastPaintedScene = scenes[from];
  if (!portrait && weights===1 && nextReady) lastPaintedScene = scenes[from+1];
  const backing = !portrait && !baseReady ? lastPaintedScene : null;
  const coveredReturn=!portrait && coveredGardenReturn();
  scenes.forEach((scene,index)=>{
    if (portrait) return;
    if (scene===backing) {
      scene.staged=true;
      updateAmbient(scene,false);
      scene.layer.style.zIndex='-1';
      scene.layer.style.opacity='1';
      scene.layer.style.visibility='visible';
      return;
    }
    if (scene.layer.style.zIndex) scene.layer.style.zIndex='';
    if (index!==from && index!==from+1 && !scene.staged && !scene.active) return;
    const visible=index===from || index===from+1;
    scene.staged=visible;
    const weight=index===from ? 1-weights : weights;
    scene.layer.classList.toggle('prepared',visible && !portrait && !reduced.matches);
    if (visible && scene.image.dataset.src && (camera>0 || index===0) &&
        !(from===0 && index===1 && openingFilmCoversMirror(fraction))) {
      loadPainting(scene,index===nearest ? 'high' : 'low');
    }
    if (visible && !reduced.matches && !covered) {
      const scale = index===from ? 1+.055*fraction+.065*weights : 1+.08*(1-weights);
      scene.layer.style.transform = scale===1 ? '' : 'scale('+scale+')';
    } else if (!visible && scene.layer.style.transform) scene.layer.style.transform='';
    if (!visible || !covered) scene.layer.style.opacity=visible ? String(index===from ? 1 : weights) : '0';
    scene.layer.style.visibility=visible ? 'visible' : 'hidden';
    const entrance = index===0;
    const warmMirror = index===1 && from===0 && (preparation.open || scene.active && entranceFilms.size>0);
    const animated = warmMirror || Math.abs(view-index)<.55 || weight>0;
    // Let the visible return film reach the playhead before starting a new
    // ambient player underneath it. Existing animations keep their clocks.
    const needsPlayer=scene.active || !coveredReturn || (index===from && fraction<.22);
    const active = visible && animated && needsPlayer && (entrance || scene.image.naturalWidth>0) && !reduced.matches;
    updateAmbient(scene,active,ambientFile(scene));
  });
  for (const [index,passage] of passages) {
    const ahead = (index-from)*passageDirection;
    const lookAhead = portrait && !navigator.connection?.saveData && ahead===2;
    if ((!preparation.open && !lookAhead && Math.abs(index-from)>1) || reduced.matches) {
      disposePassage(index,passage,!reduced.matches);
    }
  }
  if (reduced.matches || fraction===0 || fraction===1) {
    if (previousSource) { materialEffect.hide(); previousSource=undefined; }
    film.style.opacity='0';
  } else {
    renderPassage(from,fraction);
  }
  if (!reduced.matches) {
    const currentPassage=preparePassage(from);
    if (view===0 && !navigator.connection?.saveData && currentPassage.indexed && !currentPassage.indexed.failed) {
      currentPassage.indexed.draw(0);
      if(!portrait && !flight && !location.hash)warmMirrorExit(currentPassage.indexed);
    }
    if (view!==previousPassageView) passageDirection=Math.sign(view-previousPassageView);
    previousPassageView=view;
    if (!preparation.open && !navigator.connection?.saveData) {
      // Give the entrance film a head start on the first immediate swipe.
      const entranceNeedsBandwidth=portrait && from===0 && (currentPassage.indexed?.bufferedFraction ?? 1)<.70;
      const forwardThreshold=from===0 ? (entranceNeedsBandwidth ? .80 : .50) : .15;
      const approaching=passageDirection>0 ? fraction>forwardThreshold : fraction<.85;
      if (approaching && (!currentPassage.indexed?.receivingReturn || fraction<.25)) {
        preparePassage(from+passageDirection);
        if (portrait) preparePassage(from+2*passageDirection);
      }
    } else if (!preparation.open) {
      if (fraction>.65) preparePassage(from+1);
      if (fraction<.35) preparePassage(from-1);
    }
  }
  if (flightCheck) flightCheck(from,fraction);
  paintLabels(view,fraction);
}

// Opt-in on-device inspection. Counts stay in this tab and never leave the phone.
const flightCheck = location.search==='?flightcheck=1' && (() => {
  const panel=document.createElement('output');
  panel.style.cssText='position:fixed;top:58px;left:8px;z-index:9999;background:#111e;color:white;font:13px monospace;padding:5px;pointer-events:none;white-space:pre';
  document.body.append(panel);
  const counts=new Map();
  let lastView=0, status='Подготовка';
  // Exercise real scroll events, including the long reading sections.
  // Only the explicit diagnostic URL runs this test. A touch cancels it.
  let cancelled=false;
  window.addEventListener('touchstart',()=>{cancelled=true;},{once:true,passive:true});
  const run = async () => {
    const tick=()=>new Promise(requestAnimationFrame);
    while(preparation.open || !positions.length || document.hidden) await tick();
    if (reduced.matches || !portraitLayout.matches || cancelled) return;
    startingAtEntrance=false;
    for (const dir of [1,-1]) {
      status=dir>0?'Вниз':'Вверх';
      for(let i=dir>0?0:6; i>=0 && i<7; i+=dir){
        const low=i===1?mirrorExit:i===2?stageExit:positions[i],high=positions[i+1];
        const duration=continuousShots.has(moves[i])?4500:1400;
        let elapsed=0, last=await tick();
        while(elapsed<duration){
          if(cancelled || document.hidden || !portraitLayout.matches || reduced.matches)return;
          const t=elapsed/duration;
          scrollTo(0,low+(high-low)*(dir>0?t:1-t));
          const now=await tick();
          elapsed+=Math.min(75,now-last);
          last=now;
        }
        if(cancelled)return;
        scrollTo(0,dir>0?high:low);
        await tick();
      }
    }
    status='Готово';
    schedule();
  };
  window.addEventListener('load',()=>requestAnimationFrame(run),{once:true});
  return (i,t)=>{
    const shot=passages.get(i), q=shot?.indexed;
    const actual=q?.shown ?? Math.round((shot?.displayed ?? -1)*60);
    const target=Math.round(t*(shot?.lastFrame || 212));
    if(shot?.continuous && t>.1 && t<.9 && lastView!==i+t){
      const key=i+(i+t>lastView?'↓':'↑');
      const row=counts.get(key)||new Set();
      if (Number(film.style.opacity)>.98 && previousSource===(q?.canvas || shot.video) && actual>=0) row.add(actual);
      counts.set(key,row);
    }
    lastView=i+t;
    panel.textContent=status+' '+i+' '+(q?'decoder':'video')+' '+actual+'/'+target+' '+film.style.opacity.slice(0,4)+'\n'+
      Array.from(counts,([key,frames])=>key+frames.size).join(' ');
  };
})();
const progressBar = stage.querySelector('.progress b');
let progressScale, labelScroll = 0;
function paintLabels(view,fraction) {
  const title=Math.min(2,Math.round(view));
  if(title!==activeTitle) {
    titles.forEach((el,index)=>{el.classList.toggle('current',index===title);el.setAttribute('aria-hidden',String(index!==title));});
    activeTitle=title;
    locationLabel.textContent=stops[title][1];
  }
  titles[title].style.opacity=view<2 ? String(clamp(Math.abs(fraction-.5)/.13)) : '1';
  const scale = Math.max(.015,clamp(labelScroll/introEnd));
  if (scale!==progressScale) { progressBar.style.transform='scaleX('+scale+')'; progressScale=scale; }
}

// A running desktop shot can use the real scroll position in this refresh.
// Keep scene setup and arrival dissolves on the regular animation callback.
let lastManualTick;
addEventListener('scroll',()=>{
  lastScrollTime = performance.now();
  if (!portraitLayout.matches && !flight && !reduced.matches && !startingAtEntrance &&
      !document.hidden && materialEffect.opaque && film.style.opacity==='1') {
    const tick = document.timeline?.currentTime;
    const room = Math.floor(camera);
    const y = scrollY;
    if (tick!=null && tick!==lastManualTick && y>positions[room] && y<positions[room+1]) {
      lastManualTick = tick;
      if (frame) cancelAnimationFrame(frame);
      paint(lastScrollTime);
      return;
    }
  }
  schedule();
},{passive:true});
portraitLayout.addEventListener('change',() => {
  if(preparation.open) preparation.close();
  entranceFilms.clear();
  recentPassages.clear();
  entranceDownload?.controller.abort();
  entranceDownload=undefined;
  passages.forEach((passage,index) => disposePassage(index,passage));
  materialEffect.hide();
  previousSource=brushSource=undefined;
  film.style.opacity='0';
  if (portraitLayout.matches) {
    for (const scene of scenes) { updateAmbient(scene,false); scene.staged=false; scene.layer.style.visibility='hidden'; }
  } else {
    portraitPair = -1;
    world.classList.remove('portrait-base');
    portraitFilms.forEach(scene => updateAmbient(scene,false));
  }
  measure();
});
addEventListener('resize',measure);
let releaseTimer;
function releaseHiddenPassages() {
  if (!document.hidden || preparation.open) return;
  recentPassages.clear();
  materialEffect.release();
  passages.forEach((passage,index)=>disposePassage(index,passage));
  film.style.opacity='0';
  if (previousSource?.parentElement===film) previousSource.remove();
  previousSource=brushSource=undefined;
}
addEventListener('pagehide',releaseHiddenPassages);
addEventListener('pageshow',schedule);
document.addEventListener('visibilitychange',() => {
  clearTimeout(releaseTimer);
  if (document.hidden) {
    releaseTimer=setTimeout(releaseHiddenPassages,15000);
    for (const scene of [...scenes,...portraitFilms]) {
      if (scene.active) updateAmbient(scene,false);
    }
    if (flight?.waitingForFilm) leaveAfisha();
    if (flight?.movie) afishaFilm.pause();
  } else {
    previousTime=performance.now();
    if (flight?.movie) {
      flight.lastAdvance=previousTime;
      afishaFilm.play().catch(leaveAfisha);
    }
    schedule();
  }
});
reduced.addEventListener('change',() => {
  if(preparation.open) preparation.close();
  entranceFilms.clear();
  recentPassages.clear();
  measure();
});
// A cold desktop pass consumes about 37 MiB of original camera footage.
// Prepare it while the entrance is visible, before a gesture can outrun it.
async function prepareEntrance() {
  if (!window.VideoDecoder || !preparation.showModal || reduced.matches ||
      navigator.connection?.saveData || location.hash || scrollY || document.hidden) return;
  const portrait = portraitLayout.matches;
  const meter = preparation.querySelector('progress');
  const sequence = moves.map((_,i)=>i).filter(i=>!portrait || i<2 || continuousShots.has(moves[i]));
  meter.max = sequence.length;
  let next = 0, lastProgress = 0, lastByteAt = performance.now();
  const retry = preparation.querySelector('button');
  retry.addEventListener('click', () => location.reload());
  preparation.addEventListener('cancel', event => event.preventDefault());
  preparation.showModal();
  const monitor = setInterval(() => {
    let progress = 0;
    for (const passage of passages.values()) progress += passage.indexed?.bufferedFraction || 0;
    if (progress > lastProgress) {
      meter.value = lastProgress = progress;
      lastByteAt = performance.now();
    } else if (performance.now()-lastByteAt > 15000 && preparation.open) {
      retry.hidden = false;
    }
  }, 200);
  const close = () => { if (preparation.open) preparation.close(); };
  preparation.addEventListener('close', () => {
    clearInterval(monitor);
    window.removeEventListener('pagehide',close);
    queueRoomTrim(0,500);
    measure();
  }, {once:true});
  window.addEventListener('pagehide',close);
  async function loadShots() {
    while (preparation.open && next < meter.max) {
      const index = sequence[next++];
      const shot = preparePassage(index);
      const decoder = shot.indexed;
      if (!decoder) throw Error('Camera decoder unavailable');
      await decoder.ready;
      if (!preparation.open) return;
      const bytes = decoder.completeFilm();
      if (!bytes) throw Error('Camera footage unavailable');
      entranceFilms.set(shot.url,bytes);
      // Start the responsive arrival art before the dissolve needs it.
      if (portrait) preparePortrait(index+1);
      else loadPainting(scenes[index+1],'low');
    }
  }
  try {
    await Promise.all([loadShots(),loadShots(),loadShots()]);
    close();
  } catch {
    clearInterval(monitor);
    preparation.querySelector('p').textContent = 'Не удалось загрузить пролёты';
    retry.hidden = false;
  }
}
new ResizeObserver(measure).observe(document.querySelector('main'));
document.fonts.ready.then(measure);
measure();
prepareEntrance();

const reelPlayer = document.querySelector('.reel-player');
const reelVideo = reelPlayer.querySelector('video');
document.addEventListener('click',event=>{
  const link = event.target.closest('.reel, .lesson-buttons a');
  if (!link || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
  event.preventDefault();
  reelVideo.src = link.href;
  reelVideo.muted = false;
  reelPlayer.setAttribute('aria-label',link.getAttribute('aria-label') || link.textContent);
  reelPlayer.showModal();
  reelVideo.play().catch(()=>{}); // Native controls remain available if playback was interrupted.
});
reelPlayer.addEventListener('click',event=>{
  if (event.target===reelPlayer) reelPlayer.close();
});
reelPlayer.addEventListener('close',()=>{
  reelVideo.pause();
  reelVideo.removeAttribute('src');
  reelVideo.load();
});

for (const opener of document.querySelectorAll('.person-open')) {
  const dialog = document.getElementById(opener.getAttribute('aria-controls'));
  const video = dialog.querySelector('video');
  const play = dialog.querySelector('.person-film button');
  opener.addEventListener('click', () => {
    video.poster = video.dataset.poster;
    video.controls = false;
    play.hidden = false;
    dialog.showModal();
    dialog.scrollTop = 0;
  });
  play.addEventListener('click', () => {
    video.src = video.dataset.src;
    video.controls = true;
    play.hidden = true;
    video.focus({preventScroll:true});
    video.play().catch(() => {}); // Native controls allow another try.
  });
  dialog.addEventListener('click', event => {
    if (event.target === dialog) dialog.close();
  });
  dialog.addEventListener('close', () => {
    video.pause();
    video.removeAttribute('src');
    video.load();
  });
}
