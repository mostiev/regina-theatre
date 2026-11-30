const world = document.querySelector('.film-world');
const journey = document.querySelector('.journey');
const stage = journey.querySelector('.stage');
const titles = [...stage.querySelectorAll('.title')];
const locationLabel = stage.querySelector('.location');
const portraitLayout = matchMedia('(max-width:650px) and (orientation:portrait)');
const reduced = matchMedia('(prefers-reduced-motion: reduce)');
const stops = [
  ['auditorium', 'Зрительный зал'], ['mirror', 'Гримёрная'], ['sky', 'Сцена'],
  ['archive', 'Костюмерная', '#about'], ['rehearsal', 'Репетиционная', '#programs'],
  ['foyer', 'Фойе', '#events'], ['workshop', 'Бутафорская', '#shop'],
  ['garden', 'Зимний сад', '.finale']
];
const moves = ['hall-to-mirror','mirror-to-sky','sky-to-archive','archive-to-rehearsal','rehearsal-to-foyer','foyer-to-workshop','workshop-to-garden'];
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
  image.addEventListener('load',schedule);
  let imageFailures = 0;
  image.addEventListener('error',() => {
    if (++imageFailures === 1) {
      image.closest('picture')?.querySelector('source')?.remove();
      image.removeAttribute('srcset');
      image.src = 'assets/theatre/'+name+'.webp?v=canvas2';
      return;
    }
    if (imageFailures > 2) return;
    setTimeout(() => { image.dataset.src = image.src; schedule(); },1500*imageFailures);
  });
  return attachAmbient({name,layer,image,active:false},layer,index);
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
  image.decode().then(() => {
    if (scene.video && !scene.video.hasAttribute('src') && !portraitLayout.matches && !reduced.matches && !navigator.connection?.saveData) {
      scene.video.preload = 'metadata';
      scene.video.src = ambientFile(scene);
    }
  }).catch(() => {});
}
const film = document.createElement('div');
film.className = 'travel-frame';
shade.before(film);
let paintingHeightRatio;
const clamp = n => Math.max(0, Math.min(1,n));
const smooth = n => n*n*(3-2*n);
let positions = [], introEnd, camera, previousTime = 0, frame = 0, activeTitle = -1;
function schedule() {
  if (!frame) frame = requestAnimationFrame(paint);
}
function measure() {
  const height = stage.clientHeight;
  introEnd = Math.max(1, journey.offsetHeight-height);
  const bottom = document.documentElement.scrollHeight-innerHeight;
  positions = [0, introEnd*.5, introEnd];
  for (const stop of stops.slice(3)) {
    const y = document.querySelector(stop[2]).offsetTop-height*.25;
    positions.push(Math.max(positions.at(-1)+1, Math.min(bottom,y)));
  }
  paintingHeightRatio = Math.max(1, world.clientWidth*2.1667/world.clientHeight);
  if (!portraitLayout.matches) {
    const width = world.clientWidth, height = world.clientHeight;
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
      const ticket = index===0 && tickets.get('wide');
      if (ticket) {
        ticket.style.left = ((width-artWidth*scale)*.65+.63*artWidth*scale)+'px';
        ticket.style.top = ((height-artHeight*scale)*.5+.65*artHeight*scale)+'px';
        ticket.style.width = .37*artWidth*scale+'px';
        ticket.style.height = .35*artHeight*scale+'px';
      }
    }
  }
  schedule();
}

// The browser can fetch byte ranges and seek to nearby keyframes in either direction.
const passages = new Map();
function preparePassage(index) {
  if (index < 0 || index >= moves.length || portraitLayout.matches) return;
  if (passages.has(index)) return passages.get(index);
  const root = world.clientWidth*devicePixelRatio>1500 && !navigator.connection?.saveData ?
    'assets/theatre/travel-hd' : 'assets/theatre/travel';
  if (window.VideoDecoder && !portraitLayout.matches) {
    const passage = {root,indexed:indexedPassage(moves[index],schedule,root)};
    passages.set(index,passage);
    return passage;
  }
  return nativePassage(index,root);
}
// Decode the entry frame before the camera arrives at the next doorway.
function warmPassage(index,point) {
  const passage = preparePassage(index);
  if (passage?.indexed?.shown === -1) passage.indexed.draw(point);
}
function nativePassage(index,root='assets/theatre/travel') {
  const video = document.createElement('video');
  video.muted = true;
  video.playsInline = true;
  video.preload = 'auto';
  const passage = {video, displayed:-1};
  passages.set(index,passage);
  video.addEventListener('loadeddata',schedule);
  video.addEventListener('seeked',() => { passage.displayed = video.currentTime; schedule(); });
  video.addEventListener('error',schedule);
  video.src = root+'/'+moves[index]+'/passage.mp4';
  return passage;
}

// A complete short clip is available locally before the camera seeks inside it.
const roomSeconds = 142/60;
const scrollClips = new Map();
let trimTimer;
let scrubClip, heldClip, scrubTime = 0, scrubView = 0, scrubRate = 0, backwards = false;

function scrollAllowed() {
  return !portraitLayout.matches && !reduced.matches && !navigator.connection?.saveData;
}
function prepareClip(index, reverse, priority, prime = false) {
  if (index<0 || index>=moves.length || !scrollAllowed()) return;
  const name = moves[index]+(reverse ? '-back' : '');
  const existing = scrollClips.get(name);
  if (existing) {
    if (prime || priority==='high') {
      existing.prime = true;
      if (existing.url && !existing.video.hasAttribute('src')) existing.video.src = existing.url;
    }
    return existing;
  }
  const video = document.createElement('video');
  video.muted = video.defaultMuted = video.playsInline = true;
  video.className = 'manual-film';
  video.preload = 'metadata';
  const controller = new AbortController();
  const clip = {video,index,reverse,controller,url:null,prime:prime || priority==='high',failed:false,rateTime:0,starting:false};
  scrollClips.set(name,clip);
  video.addEventListener('loadeddata',schedule);
  video.addEventListener('seeked',schedule);
  video.addEventListener('error',() => { if (!controller.signal.aborted) {clip.failed=true; schedule();} });
  shade.before(video);
  fetch('assets/theatre/travel-hd/scroll/'+name+'.mp4',{signal:controller.signal,priority})
    .then(response => { if (!response.ok) throw Error(response.status); return response.blob(); })
    .then(blob => {
      if (controller.signal.aborted) return;
      clip.url = URL.createObjectURL(blob);
      if (clip.prime) video.src = clip.url;
      schedule();
    }).catch(() => { if (!controller.signal.aborted) {clip.failed=true; schedule();} });
  return clip;
}
function trimScrollClips(index) {
  for (const [key,clip] of scrollClips) {
    if (clip===scrubClip || clip===heldClip || Math.abs(clip.index-index)<=2) continue;
    scrollClips.delete(key);
    clip.controller.abort();
    clip.video.pause();
    clip.video.removeAttribute('src');
    clip.video.load();
    clip.video.remove();
    if (clip.url) URL.revokeObjectURL(clip.url);
  }
}
function hideScrollFilm() {
  if (heldClip) { heldClip.video.style.opacity = '0'; heldClip.video.classList.remove('onstage'); heldClip = undefined; }
  if (scrubClip) { scrubClip.video.pause(); scrubClip.video.style.opacity = '0'; scrubClip.video.classList.remove('onstage'); }
  scrubTime = 0;
}
function scrubRooms(view, moving, now) {
  const change = view-scrubView;
  const dt = (now-scrubTime)/1000;
  if (Math.abs(change)>.00001) backwards = change<0;
  const index = Math.min(moves.length-1,Math.max(0,backwards ? Math.ceil(view)-1 : Math.floor(view)));
  const desired = prepareClip(index,backwards,'high');
  let clip = desired;
  // Keep scrubbing the already decoded doorway until its reverse matches the camera.
  if (scrubClip && scrubClip.index===index && scrubClip!==desired && !scrubClip.failed) {
    const next = desired.video;
    next.preload = 'auto';
    const alignedTime = roomSeconds*(backwards ? 1-view+index : view-index);
    if (next.readyState<2 || next.seeking || Math.abs(next.currentTime-alignedTime)>.13) {
      if (next.readyState>=1 && !next.seeking && Math.abs(next.currentTime-alignedTime)>.08)
        next.currentTime = Math.max(0,Math.min(next.duration-1/60,alignedTime));
      clip = scrubClip;
    }
  }
  if (!scrubTime) clip.video.classList.add('onstage');
  if (scrubClip!==clip) {
    if (heldClip) { heldClip.video.style.opacity = '0'; heldClip.video.classList.remove('onstage'); }
    if (scrubClip) scrubClip.video.pause();
    heldClip = scrubClip;
    scrubClip = clip;
    clip.video.classList.add('onstage');
    clip.video.preload = 'auto';
    clearTimeout(trimTimer);
    trimTimer = setTimeout(() => trimScrollClips(index),450);
  }
  if (scrubTime && dt>0 && dt<.15) {
    const measured = Math.abs(change)*roomSeconds/dt;
    scrubRate += (measured-scrubRate)*(1-Math.exp(-dt/.045));
  } else scrubRate = 0;
  scrubTime = now;
  scrubView = view;
  const fraction = view-index;
  const travel = backwards ? 1-fraction : fraction;
  if (clip.url || travel>.12) {
    const step = backwards ? -1 : 1;
    const next = prepareClip(index+step,backwards,'low',travel>.65);
    if (next?.url || !next) {
      prepareClip(index+2*step,backwards,'low');
      prepareClip(index,!backwards,'low');
    }
  }
  // At a room stop, prime the doorway for the first gesture in the other direction.
  if (!moving && Math.abs(view-Math.round(view))<.002 && view>0)
    prepareClip(Math.round(view)-1,true,'low',true);
  const edge = smooth(clamp(Math.abs(view-Math.round(view))/.12));
  if (heldClip) {
    const local = heldClip.video.currentTime/roomSeconds;
    const oldView = heldClip.index+(heldClip.reverse ? 1-local : local);
    heldClip.video.style.opacity = String(edge*smooth(clamp(1-Math.abs(view-oldView)/.13)));
  }
  const video = clip.video;
  if (!Number.isFinite(video.duration)) return;
  const target = Math.max(0,Math.min(video.duration-1/60,(clip.reverse ? 1-fraction : fraction)*roomSeconds));
  const drift = target-video.currentTime;
  if ((!moving && !change) || Math.abs(drift)>.28 || clip!==desired || clip.seekOnly) {
    if (!video.paused) video.pause();
    if (!video.seeking && Math.abs(drift)>1/60) video.currentTime = target;
  } else if (!video.seeking && scrubRate>.035) {
    const speed = Math.max(.125,Math.min(8,Math.round((scrubRate+drift*4)*8)/8));
    if (now-clip.rateTime>160 && Math.abs(speed-video.playbackRate)>.18) {
      video.playbackRate = speed;
      clip.rateTime = now;
    }
    if (video.paused && !clip.starting) {
      clip.starting = true;
      video.play().catch(e => { if (e.name!=='AbortError') clip.seekOnly=true; })
        .finally(() => { clip.starting=false; });
    }
  }
  const hasFrame = video.readyState>=2 || (video.seeking && Number(video.style.opacity)>0);
  const opacity = hasFrame ? edge*smooth(clamp((.44-Math.abs(drift))/.2)) : 0;
  video.style.opacity = String(opacity);
  if (heldClip && opacity>=edge && !video.seeking) {
    heldClip.video.style.opacity = '0';
    heldClip.video.classList.remove('onstage');
    heldClip = undefined;
  }
}
// Modern desktop browsers paint the requested HD pose in a dedicated worker.
let filmCamera;
function startFilmCamera(software = false) {
  if (!scrollAllowed() || filmCamera) return;
  if (!window.Worker || !window.VideoDecoder || !HTMLCanvasElement.prototype.transferControlToOffscreen) {
    prepareClip(0,false,'high');
    return;
  }
  const canvases = Array.from({length:2},() => {
    const canvas = document.createElement('canvas');
    canvas.width=1920;
    canvas.height=1080;
    canvas.className='strip-frame';
    return canvas;
  });
  const state = {canvases, width:1920, index:-1, shown:null, request:'', warmed:-1, failed:false, draws:0};
  filmCamera = state;
  function fallback(codecFailed = false) {
    if (filmCamera!==state) return;
    if (codecFailed===true && !software && scrollAllowed()) {
      stopFilmCamera();
      startFilmCamera(true);
      schedule();
      return;
    }
    state.failed = true;
    state.worker?.terminate();
    film.style.opacity = '0';
    schedule();
  }
  try {
    const surfaces = canvases.map(canvas => canvas.transferControlToOffscreen());
    const worker = state.worker = new Worker('camera-worker.js?v=film-planes');
    worker.onerror = fallback;
    worker.onmessage = ({data}) => {
      if (data.type === 'error') return fallback(data.decoder);
      state.index = data.index;
      state.shown = data.point;
      state.draws++;
      if (data.singlePlane) state.canvases[1].hidden=true;
      schedule();
    };
    worker.postMessage({type:'init', surfaces, names:moves, acceleration:software ? 'prefer-software' : 'prefer-hardware',
      root:new URL('assets/theatre/film',document.baseURI).href},surfaces);
  } catch { fallback(); }
}
function stopFilmCamera() {
  if (!filmCamera) return;
  filmCamera.worker?.terminate();
  filmCamera=undefined;
  film.replaceChildren();
  film.style.opacity='0';
}
function paintFilmCamera(from, fraction, now, moving) {
  const state = filmCamera;
  if (!state.request && fraction===0 && from===0) return false;
  if (state.shown!==null && film.firstChild !== state.canvases[0]) film.replaceChildren(...state.canvases);
  // If this device repeatedly misses its display deadline, keep one full HD
  // composite plane. The same film still runs in both directions at native resolution.
  if (moving && fraction>.08 && fraction<.92) {
    const delta=now-(state.lastTick ?? now);
    if (delta>40 && delta<800) state.pressure=(state.pressure || 0)+1;
    if (state.pressure>=2) state.singlePlane=true;
  }
  state.lastTick=now;
  const pose = fraction*141;
  const point = state.singlePlane ? Math.round(pose) : Math.min(140,Math.floor(pose));
  const request = from + '/' + point;
  if (request !== state.request) {
    const direction = state.position === undefined || from+fraction >= state.position ? 1 : -1;
    state.position = from+fraction;
    state.worker.postMessage({index:from,point,singlePlane:state.singlePlane});
    state.request = request;
    const neighbour = from + direction;
    if ((direction>0 ? fraction>.30 : fraction<.70) && neighbour>=0 && neighbour<moves.length && state.warmed!==neighbour) {
      state.warmed = neighbour;
      state.worker.postMessage({type:'warm',index:neighbour});
    }
  }
  // Interpolate adjacent painted frames at display refresh rate, including a slow drag.
  // Keeping alternate poses on separate planes avoids uploading both frames on every tick.
  if (state.shown!==null && !state.canvases[1].hidden) {
    const mix = clamp((from-state.index)*141+pose-state.shown);
    state.canvases[1].style.opacity = String(state.shown%2 ? 1-mix : mix);
  }
  const distance = state.shown===null ? Infinity : Math.abs(from+fraction-state.index-state.shown/141);
  const edge = smooth(clamp(Math.min(fraction,1-fraction)/.12));
  const opacity = edge*smooth(clamp((.16-distance)/.10));
  film.style.opacity = String(opacity);
  return opacity>.999;
}
requestAnimationFrame(() => requestAnimationFrame(() => { startFilmCamera(); schedule(); }));

scenes[0].image.addEventListener('load',() => {
  if (portraitLayout.matches || reduced.matches || navigator.connection?.saveData) return;
  loadPainting(scenes[1],'low');
},{once:true});

let crossing;
function blendPassage(index,t,accuracy) {
  if (!crossing || crossing.index!==index) crossing={index,entry:t,start:null,skipped:false};
  if (crossing.start===null) {
    if (Math.abs(t-crossing.entry)>.22) crossing.skipped=true;
    if (accuracy>=.95 && !crossing.skipped) crossing.start=t;
  } else if (accuracy===0) crossing.skipped=true;
  // Never cut from a half-completed painted dissolve to an unrelated late video frame.
  const blend = crossing.start===null || crossing.skipped ? 0 :
    smooth(clamp(Math.min(Math.abs(t-crossing.start),t,1-t)/.12));
  film.style.opacity = String(accuracy*blend);
}
function renderPassage(index,t) {
  let passage = preparePassage(index);
  const indexed = passage.indexed;
  if (indexed && !indexed.failed) {
    const point = Math.round(t*141);
    indexed.draw(point);
    if (film.firstChild !== indexed.canvas) film.replaceChildren(indexed.canvas);
    const accuracy = indexed.shown<0 ? 0 : clamp((24-Math.abs(point-indexed.shown))/12);
    blendPassage(index,t,accuracy);
    return;
  }
  if (indexed) {
    indexed.dispose();
    passage = nativePassage(index,passage.root);
  }
  const {video,displayed} = passage;
  if (film.firstChild !== video) film.replaceChildren(video);
  if (video.error || !Number.isFinite(video.duration)) {
    blendPassage(index,t,0);
    return;
  }
  const target = Math.min(video.duration-1/24,t*video.duration);
  if (!video.seeking && Math.abs(video.currentTime-target) > 1/48) video.currentTime = target;
  // If a seek is late, the two live sets already crossfade underneath it.
  const accuracy = clamp((.85-Math.abs(target-displayed))/.45);
  blendPassage(index,t,accuracy);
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
  tickets.set(kind,wrap);
  Promise.all([plate.decode(),ticket.decode()]).then(() => {
    plate.alt = ticket.alt = '';
    wrap.append(plate,ticket);
    const parent = portrait ? portraitHall.firstElementChild : scenes[0].layer;
    parent.append(wrap);
    measure();
  }).catch(() => tickets.delete(kind));
}

const curtain = document.createElement('canvas');
curtain.className = 'portrait-curtain';
curtain.width = 352;
curtain.height = 742;
curtain.hidden = true;
shade.before(curtain);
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
  for (let index=nearest+2; index<=Math.min(nearest+3,stops.length-1); index++) {
    if (!preparePortrait(index,'low').ready) break;
  }
}

function hideRoom(room, hidden) {
  if (room.hidden !== hidden) room.hidden = hidden;
}

// Keep the painted doorway in place until the next room can actually be drawn.
let portraitPosition, lastPortrait, portraitPair = -1;
function portraitView(target, elapsed) {
  if (portraitPosition === undefined || reduced.matches) portraitPosition = target;
  const distance = target - portraitPosition;
  if (!distance) return target;
  const limit = elapsed*Math.max(.00165,Math.abs(distance)/150);
  const next = portraitPosition + Math.sign(distance)*Math.min(Math.abs(distance),limit);
  const incoming = preparePortrait(distance > 0 ? Math.ceil(next) : Math.floor(next));
  if (!incoming.ready && !(incoming.retryAt && incoming.attempts >= 3)) {
    return portraitPosition;
  }
  portraitPosition = next;
  if (portraitPosition !== target) schedule();
  return portraitPosition;
}

let lastRawPosition, lastScrollDirection, turnUntil = 0;
let movingTarget = 0;
let restTarget = null;
let resumeAnchor = null;
let settleTimer;

function cameraTarget(raw, now) {
  if (raw !== lastRawPosition) {
    const jump = lastRawPosition === undefined || Math.abs(raw-lastRawPosition)>1;
    const direction = Math.sign(raw-lastRawPosition);
    const reversing = !jump && direction!==lastScrollDirection;
    if (reversing) turnUntil=now+180;
    if (jump) resumeAnchor=null;
    else if (restTarget!==null || (reversing && (raw-camera)*direction<0)) {
      // Release the previous visual offset over time. Repeated small reversals
      // must always converge back to the actual page position.
      resumeAnchor={time:now,offset:camera-lastRawPosition};
    }
    lastRawPosition=raw;
    lastScrollDirection=direction;
    movingTarget=raw;
    restTarget=null;
    clearTimeout(settleTimer);
    settleTimer=setTimeout(() => {
      resumeAnchor=null;
      restTarget=Math.round(movingTarget);
      schedule();
    },260);
  }
  if (restTarget!==null) return restTarget;
  if (!resumeAnchor) return movingTarget;
  const remaining=clamp(1-(now-resumeAnchor.time)/160);
  if (!remaining) { resumeAnchor=null; return movingTarget; }
  schedule();
  return Math.max(0,Math.min(stops.length-1,movingTarget+resumeAnchor.offset*smooth(remaining)));
}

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
function prepareAfisha() {
  if (portraitLayout.matches || reduced.matches || navigator.connection?.saveData) return;
  if (!afishaFilm.hasAttribute('src')) afishaFilm.src = 'assets/theatre/travel-hd/afisha.mp4';
}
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
for (const link of document.querySelectorAll('a[href="#events"]')) {
  for (const intent of ['pointerenter','focus','pointerdown']) {
    link.addEventListener(intent,prepareAfisha,{passive:true});
  }
}
function interruptFlight() {
  if (!flight) return;
  leaveAfisha();
  flight = null;
  lastRawPosition = undefined;
  restTarget = null;
  resumeAnchor = null;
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
  clearTimeout(settleTimer);
  restTarget = resumeAnchor = null;
  const secondsPerRoom = portraitLayout.matches ? 1 : 1.45;
  flight = {start, end, cameraStart:camera ?? start, elapsed:0,
    duration:Math.min(8200,Math.max(450,Math.abs(end-start)*secondsPerRoom*1000)), destination, hash:link.hash};
  if (link.hash === '#events' && start < .001 && camera < .001 && !portraitLayout.matches && !navigator.connection?.saveData) {
    flight.duration = afishaDuration;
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
  const enterArchive = smooth(clamp((view-2.06)/.55));
  const throughArch = smooth(clamp((view-3.46)/.38));
  const throughDoors = smooth(clamp((view-4.46)/.38));
  const doorZoom = 1 + 13*throughDoors*throughDoors;
  const foyerArch = smooth(clamp((view-5.24)/.54));
  const archZoom = 1+12*foyerArch*foyerArch;
  const enterGarden = preparedPortraits.get(7)?.ready ? smooth(clamp((view-6.18)/.62)) : 0;
  const workshopZoom = 1 + 12*enterGarden*enterGarden;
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
  hideRoom(portraitFoyer, throughDoors === 0 || foyerArch === 1);
  if (!portraitFoyer.hidden) {
    // Project the painted door opening about the same pivot as the camera zoom.
    const left = Math.max(0,79.5-8.8*doorZoom);
    const right = Math.max(0,20.5-2.7*doorZoom);
    const top = Math.max(0,50+(-9.2-7.3*doorZoom)*paintingHeightRatio);
    const bottom = Math.max(0,50+(9.2-9.2*doorZoom)*paintingHeightRatio);
    portraitFoyer.style.clipPath = throughDoors === 1 ? 'none' :
      'inset('+top+'% '+right+'% '+bottom+'% '+left+'%)';
    portraitFoyer.style.opacity = smooth(clamp(throughDoors/.25));
    portraitFoyer.firstElementChild.style.transform = 'scale('+(archZoom+.06*(1-throughDoors))+')';
  }
  hideRoom(portraitWorkshop, foyerArch === 0 || enterGarden === 1);
  if (!portraitWorkshop.hidden) {
    // Keep the reveal inside the far arch as its painted jambs move out of frame.
    const left = Math.max(0,59-7*archZoom);
    const right = Math.max(0,41-7*archZoom);
    const top = Math.max(0,50-5.3*archZoom*paintingHeightRatio);
    const bottom = Math.max(0,50-6*archZoom*paintingHeightRatio);
    const curve = 10*(1-foyerArch);
    portraitWorkshop.style.clipPath = foyerArch === 1 ? 'none' :
      'inset('+top+'% '+right+'% '+bottom+'% '+left+'% round '+curve+'% '+curve+'% 0 0)';
    portraitWorkshop.style.opacity = smooth(clamp(foyerArch/.23));
    portraitWorkshop.firstElementChild.style.transform = 'scale('+(workshopZoom+.06*(1-foyerArch))+')';
  }
  hideRoom(portraitGarden, enterGarden === 0);
  if (!portraitGarden.hidden) {
    // Project the miniature garden doorway around its centre in the workshop painting.
    const side = Math.max(0,50-8*workshopZoom);
    const top = Math.max(0,50+(18-7*workshopZoom)*paintingHeightRatio);
    const bottom = Math.max(0,50-(18+7*workshopZoom)*paintingHeightRatio);
    portraitGarden.style.clipPath = enterGarden === 1 ? 'none' :
      'inset('+top+'% '+side+'% '+bottom+'% '+side+'% round '+6*(1-enterGarden)+'% '+6*(1-enterGarden)+'% 0 0)';
    portraitGarden.style.opacity = smooth(clamp(enterGarden/.23));
    portraitGarden.firstElementChild.style.transform = 'scale('+(1+.08*(1-enterGarden))+')';
  }
  portraitFilms.forEach((scene,index) => {
    const visible = !portraitRooms[index].hidden && (index===0 || preparedPortraits.get(index)?.ready);
    updateAmbient(scene,Boolean(visible && !reduced.matches && !document.hidden),
      'assets/theatre/cinema/'+stops[index][0]+'-portrait.mp4');
  });
}

let lastPaintedScene, lastMediaRoom=-1, mediaTrim;
function releaseDistantMedia(room) {
  if (lastMediaRoom===room) return;
  lastMediaRoom=room;
  clearTimeout(mediaTrim);
  mediaTrim=setTimeout(() => {
    scenes.forEach((scene,index) => {
      const video=scene.video;
      if (Math.abs(room-index)<2 || scene.active || !video?.hasAttribute('src')) return;
      video.removeAttribute('src');
      video.classList.remove('ready');
      video.load();
    });
  },350);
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
      lastRawPosition = undefined;
    }
  }
  if (flight?.movie) {
    if (scrubTime) hideScrollFilm();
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
  const target=flight ? camera : reduced.matches ? Math.round(raw) : cameraTarget(raw,now);
  const elapsed=Math.min(60,Math.max(1,now-previousTime));
  previousTime=now;
  if(camera===undefined || reduced.matches) camera=target;
  else {
    const followTime = now<turnUntil ? 32 : 72;
    const step = (target-camera)*(1-Math.exp(-elapsed/(restTarget===null ? followTime : 205)));
    const normalSpeed = restTarget===null ? .00165 : .00058;
    const limit = elapsed*Math.max(normalSpeed,Math.abs(target-camera)/150);
    camera += Math.max(-limit, Math.min(limit,step));
  }
  if(Math.abs(camera-target)<.0004) camera=target;
  const portrait = portraitLayout.matches;
  if (!portrait) portraitPosition = undefined;
  const view = portrait ? portraitView(camera,elapsed) : camera;
  const moving = Boolean(flight) || camera!==target || view!==camera;
  const useStrip = !document.hidden && scrollAllowed() && filmCamera && !filmCamera.failed;
  let manual = !useStrip && !flight && scrollAllowed() && (view>0 || filmCamera?.failed);
  if (manual && !document.hidden) {
    scrubRooms(view,moving,now);
    manual = !scrubClip.failed;
  }
  if ((!manual || document.hidden) && scrubTime) hideScrollFilm();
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
  if (portrait) paintPortraitRooms(view);
  const covered = useStrip ? paintFilmCamera(from,fraction,now,moving) : manual && Number(scrubClip?.video.style.opacity)>.999;
  const baseReady = !portrait && scenes[from].image.complete && scenes[from].image.naturalWidth>0;
  const nextReady = !portrait && scenes[from+1].image.complete && scenes[from+1].image.naturalWidth>0;
  if (!portrait && baseReady) lastPaintedScene = scenes[from];
  if (!portrait && weights===1 && nextReady) lastPaintedScene = scenes[from+1];
  const backing = !portrait && !baseReady ? lastPaintedScene : null;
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
    if (visible && (camera>0 || index===0) && scene.image.dataset.src) {
      loadPainting(scene,index===nearest ? 'high' : 'low');
    }
    if (visible && !reduced.matches) {
      const scale = index===from ? 1+((manual || useStrip) ? .055*fraction+.065*weights : .12*weights) : 1+.08*(1-weights);
      scene.layer.style.transform = scale===1 ? '' : 'scale('+scale+')';
    } else if (!visible && scene.layer.style.transform) scene.layer.style.transform='';
    scene.layer.style.opacity=visible ? String(index===from ? 1 : weights) : '0';
    scene.layer.style.visibility=visible ? 'visible' : 'hidden';
    const entrance = index===0;
    const animated = Math.abs(view-index)<.55 || (weight>0 && !covered);
    const active = visible && animated && (entrance || scene.image.naturalWidth>0) && !reduced.matches;
    updateAmbient(scene,active,ambientFile(scene));
  });
  for (const [index,passage] of passages) {
    if (Math.abs(index-from)>1 || reduced.matches || portrait || manual || useStrip) {
      passages.delete(index);
      if (passage.indexed) passage.indexed.dispose();
      else {
        passage.video.removeAttribute('src');
        passage.video.load();
      }
    }
  }
  if (useStrip) {
    crossing=undefined;
  } else if (manual || reduced.matches || portrait || t<=0 || t>=1) {
    crossing=undefined;
    film.style.opacity='0';
    if (!manual && !reduced.matches && !portrait && view>0) warmPassage(from,t===0 ? 0 : 141);
  } else renderPassage(from,t);
  if (!useStrip && !manual && !reduced.matches && !portrait && view>0) {
    if (fraction>.15) preparePassage(from+1);
    if (fraction<.85) preparePassage(from-1);
  }
  paintLabels(view,fraction);
  if(camera!==target) schedule();
}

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

addEventListener('scroll',schedule,{passive:true});
portraitLayout.addEventListener('change',() => {
  if (portraitLayout.matches) {
    for (const scene of scenes) { updateAmbient(scene,false); scene.staged=false; scene.layer.style.visibility='hidden'; }
    stopFilmCamera();
  } else {
    portraitPair = -1;
    world.classList.remove('portrait-base');
    portraitFilms.forEach(scene => updateAmbient(scene,false));
    startFilmCamera();
  }
  measure();
});
addEventListener('resize',measure);
document.addEventListener('visibilitychange',() => {
  if (document.hidden) {
    for (const scene of [...scenes,...portraitFilms]) {
      if (scene.active) updateAmbient(scene,false);
    }
    if (scrubTime) hideScrollFilm();
    stopFilmCamera();
    if (flight?.waitingForFilm) leaveAfisha();
    if (flight?.movie) afishaFilm.pause();
  } else {
    startFilmCamera();
    previousTime=performance.now();
    if (flight?.movie) {
      flight.lastAdvance=previousTime;
      afishaFilm.play().catch(leaveAfisha);
    }
    schedule();
  }
});
reduced.addEventListener('change',() => {
  if (reduced.matches) stopFilmCamera();
  else startFilmCamera();
  measure();
});
new ResizeObserver(measure).observe(document.querySelector('main'));
document.fonts.ready.then(measure);
measure();

const reelPlayer = document.querySelector('.reel-player');
const reelVideo = reelPlayer.querySelector('video');
document.querySelector('.reel-strip').addEventListener('click',event=>{
  const link = event.target.closest('.reel');
  if (!link || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
  event.preventDefault();
  reelVideo.src = link.href;
  reelVideo.muted = false;
  reelPlayer.setAttribute('aria-label',link.getAttribute('aria-label'));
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
