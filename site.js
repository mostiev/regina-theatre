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
  image.decode().then(schedule).catch(() => {});
}
const theatreFilm=createTheatreFilm();
const desktopCamera = createDesktopCamera();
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
  paintingHeightRatio = world.clientWidth*(13/6)/world.clientHeight;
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
      scene.artLeft=(width-artWidth*scale)*.65;
      scene.artTop=(height-artHeight*scale)*.5;
      Object.assign(scene.image.style,{left:scene.artLeft+'px',top:scene.artTop+'px',
        width:artWidth*scale+'px',height:artHeight*scale+'px'});
      // Match the still image's object-fit: cover and 65% horizontal position.
      scene.detailLeft=(width-artWidth*scale)*.65+x*scale;
      surface.style.left=scene.detailLeft+'px';
      scene.detailTop=(height-artHeight*scale)*.5+y*scale;
      surface.style.top=scene.detailTop+'px';
      surface.style.width = w*scale+'px';
      surface.style.height = h*scale+'px';
      const ticket = index===0 && tickets.get('wide');
      if (ticket) {
        scene.ticketLeft=(width-artWidth*scale)*.65+.63*artWidth*scale;
        ticket.style.left=scene.ticketLeft+'px';
        scene.ticketTop=(height-artHeight*scale)*.5+.65*artHeight*scale;
        ticket.style.top=scene.ticketTop+'px';
        ticket.style.width = .37*artWidth*scale+'px';
        ticket.style.height = .35*artHeight*scale+'px';
      }
    }
  }
  schedule();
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
  ticket.src = 'assets/theatre/tickets/'+(portrait ? 'tall-82' : 'wide-82-shadow')+'.webp';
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
let portraitPosition, lastPortrait, portraitPair = -1, portraitCovered=false;
let portraitRetireTimer=0;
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
function interruptFlight(event) {
  if (!flight) return;
  if ((event?.type==='pointerdown' || event?.type==='touchstart') &&
      event.target.closest?.('a[href^="#"]')?.hash===flight.hash) return;
  theatreFilm.endFlight();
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
  if (flight?.destination===destination) return;
  const padding = parseFloat(getComputedStyle(document.documentElement).scrollPaddingTop) || 0;
  const stop = stops.findIndex(([, ,selector]) => selector === link.hash);
  const y = stop >= 0 ? positions[stop] : Math.max(0,Math.min(document.documentElement.scrollHeight-innerHeight,
    scrollY + destination.getBoundingClientRect().top - padding));
  const start = routePosition(scrollY), end = routePosition(y);
  clearTimeout(settleTimer);
  restTarget = resumeAnchor = null;
  const secondsPerRoom = portraitLayout.matches ? 1 : 1.45;
  flight = {start, end, cameraStart:camera ?? start, elapsed:0,
    duration:Math.min(8200,Math.max(450,Math.abs(end-start)*secondsPerRoom*1000)), destination, trigger:link, hash:link.hash};
  const landing=Math.max(0,Math.min(stops.length-1,Math.round(end)));
  if (portraitLayout.matches) preparePortrait(landing,'low');
  else loadPainting(scenes[landing],'low');
  theatreFilm.beginFlight(flight);
  schedule();
});
for (const link of document.querySelectorAll('nav a[href="#events"]')) {
  for (const type of ['pointerenter','focus']) link.addEventListener(type,theatreFilm.prepareFlight,{passive:true});
}
// Read just the Afisha movie's metadata during an idle visit to the hall.
addEventListener('load',() => {
  const warmFlight=() => {
    if (scrollY<2 && !document.hidden && !navigator.connection?.saveData) theatreFilm.prepareFlight();
  };
  if (window.requestIdleCallback) requestIdleCallback(warmFlight,{timeout:1800});
  else setTimeout(warmFlight,900);
},{once:true});
for (const type of ['wheel','touchstart','touchmove','pointerdown','popstate']) {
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

let lastMediaRoom=-1, mediaTrim;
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
// A wheel gesture selects a room. The projection runs on the media clock,
// including the tail of a gesture, while document scrolling stays native.
let desktopGesture;
function desktopDestination(raw) {
  if (!desktopGesture) desktopGesture={raw,extreme:raw,direction:0,room:Math.round(raw)};
  const gesture=desktopGesture;
  const delta=raw-gesture.raw;
  if (!delta) return gesture.room;
  const direction=Math.sign(delta);
  if (direction===gesture.direction || !gesture.direction ||
      Math.abs(raw-gesture.extreme)>.035) {
    if (direction!==gesture.direction) gesture.extreme=raw;
    else gesture.extreme=direction>0 ? Math.max(gesture.extreme,raw) : Math.min(gesture.extreme,raw);
    gesture.direction=direction;
    const room=direction>0 ? Math.ceil(raw-.16) : Math.floor(raw+.16);
    gesture.room=Math.max(0,Math.min(stops.length-1,room));
  }
  gesture.raw=raw;
  return gesture.room;
}
function paint(now) {
  frame=0;
  if (document.hidden) return;
  const navigating=Boolean(flight);
  if (flight) {
    flight.elapsed=theatreFilm.elapsed(flight,flight.elapsed+Math.max(0,Math.min(40,now-previousTime)));
    const progress = clamp(flight.elapsed/flight.duration);
    const eased = smooth(progress);
    const position = flight.start+(flight.end-flight.start)*eased;
    labelScroll = routeOffset(position);
    scrollTo(0,labelScroll);
    camera = Math.min(stops.length-1,flight.cameraStart+(Math.min(stops.length-1,flight.end)-flight.cameraStart)*eased);
    if (progress < 1) schedule();
    else {
      if (location.hash !== flight.hash) history.pushState(null,'',flight.hash);
      if (!flight.destination.hasAttribute('tabindex')) flight.destination.tabIndex = -1;
      flight.destination.focus({preventScroll:true});
      theatreFilm.endFlight();
      flight = null;
      lastRawPosition = undefined;
    }
  }
  if (!flight) labelScroll = startingAtEntrance ? 0 : scrollY;
  const raw = Math.min(stops.length-1,routePosition(labelScroll));
  if (!portraitLayout.matches) {
    previousTime=now;
    const manual=!navigating && !reduced.matches && !startingAtEntrance;
    if (manual) camera=theatreFilm.projectRoom(desktopDestination(raw),camera ?? raw,now);
    else {
      desktopGesture=undefined;
      theatreFilm.endProjection();
      camera=navigating ? camera : raw;
    }
    if (camera<1) prepareTicket(false);
    desktopCamera.render(camera,desktopGesture?.room);
    paintLabels(camera,camera-Math.floor(camera));
    return;
  }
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
  const view=theatreFilm.ready() ? (portraitPosition=camera) : portraitView(camera,elapsed);
  const moving=Boolean(flight) || camera!==target || view!==camera;
  const from=Math.min(stops.length-2,Math.floor(view));
  const fraction=clamp(view-from);
  const nearest=Math.round(view);
  if (theatreFilm.render(from,fraction,preparedPortraits.get(nearest)?.ready)) {
    if (!portraitCovered) {
      portraitCovered=true;
      portraitRetireTimer=setTimeout(()=>{
        for (const scene of portraitFilms) if (scene.active) updateAmbient(scene,false);
        portraitRetireTimer=0;
      },160);
      paintCurtain(false,0);
    }
    // Keep the landing painting ready behind the travelling shot.
    preparePortrait(nearest);
    paintLabels(view,fraction);
    if (moving) schedule();
    return;
  }
  if (portraitRetireTimer) {clearTimeout(portraitRetireTimer);portraitRetireTimer=0;}
  portraitCovered=false;
  if (nearest===0) prepareTicket(true);
  const liveRoom=theatreFilm.ready() && !flight;
  paintCurtain(!liveRoom && !reduced.matches && from===0,view);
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
  paintPortraitRooms(liveRoom ? nearest : view);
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
  const opacity=view<2 ? String(clamp(Math.abs(fraction-.5)/.13)) : '1';
  if (titles[title].style.opacity!==opacity) titles[title].style.opacity=opacity;
  const scale = Math.max(.015,clamp(labelScroll/introEnd));
  if (scale!==progressScale) { progressBar.style.transform='scaleX('+scale+')'; progressScale=scale; }
}

addEventListener('scroll',schedule,{passive:true});
portraitLayout.addEventListener('change',() => {
  desktopGesture=undefined;
  if (portraitRetireTimer) {clearTimeout(portraitRetireTimer);portraitRetireTimer=0;}
  portraitCovered=false;
  desktopCamera.reset();
  if (portraitLayout.matches) {
    for (const scene of scenes) { updateAmbient(scene,false); scene.staged=false; scene.layer.style.visibility='hidden'; }
  } else {
    portraitPair = -1;
    world.classList.remove('portrait-base');
    portraitFilms.forEach(scene => updateAmbient(scene,false));
    portraitPosition=undefined;
    paintCurtain(false,0);
  }
  measure();
});
addEventListener('resize',measure);
document.addEventListener('visibilitychange',() => {
  if (document.hidden) {
    desktopCamera.suspend();
    for (const scene of [...scenes,...portraitFilms]) {
      if (scene.active) updateAmbient(scene,false);
    }
  } else {
    previousTime=performance.now();
    schedule();
  }
});
reduced.addEventListener('change',() => { desktopCamera.reset(); measure(); });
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
