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
// Original painting size followed by the animated rectangle in source pixels.
const detailRegions = {
  auditorium: [1774, 887, 1070, 168, 454, 316],
  mirror: [1672, 941, 954, 26, 692, 326],
  sky: [1672, 941, 776, 0, 896, 598],
  archive: [1672, 941, 160, 318, 496, 622],
  rehearsal: [1672, 941, 90, 0, 434, 672],
  foyer: [1672, 941, 854, 0, 386, 450],
  workshop: [1672, 941, 790, 0, 320, 392],
  garden: [1672, 941, 402, 0, 1270, 612],
};
const scenes = stops.map(([name], index) => {
  let layer = world.querySelectorAll('.scene')[index];
  if (!layer) {
    layer = document.createElement('div');
    layer.className = 'scene';
    const img = new Image();
    img.alt = '';
    img.decoding = 'async';
    img.dataset.src = 'assets/theatre/' + name + '.webp?v=canvas2';
    layer.append(img);
    portraitHall.before(layer);
  }
  const image = layer.querySelector('img');
  image.addEventListener('load',schedule);
  let imageFailures = 0;
  image.addEventListener('error',() => {
    if (++imageFailures > 2) return;
    setTimeout(() => { image.dataset.src = image.src; schedule(); },1500*imageFailures);
  });
  const video = document.createElement('video');
  video.muted = true;
  video.loop = true;
  video.playsInline = true;
  video.preload = 'none';
  video.className = 'ambient-film';
  video.addEventListener('playing', () => video.classList.add('ready'));
  const scene = {name,layer,image,video,active:false};
  let videoFailures = 0;
  video.addEventListener('error', () => {
    video.classList.remove('ready');
    if (++videoFailures > 2) return;
    setTimeout(() => {
      if (scene.active) { video.load(); video.play().catch(()=>{}); }
      else video.removeAttribute('src');
    },1500*videoFailures);
  });
  layer.append(video);
  return scene;
});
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
  paintingHeightRatio = Math.max(1, world.clientWidth*2.1667/world.clientHeight);
  if (!portraitLayout.matches) {
    const width = world.clientWidth, height = world.clientHeight;
    for (const {name,video} of scenes) {
      const [artWidth,artHeight,x,y,w,h] = detailRegions[name];
      const scale = Math.max(width/artWidth,height/artHeight);
      // Match the still image's object-fit: cover and 65% horizontal position.
      video.style.left = ((width-artWidth*scale)*.65+x*scale)+'px';
      video.style.top = ((height-artHeight*scale)*.5+y*scale)+'px';
      video.style.width = w*scale+'px';
      video.style.height = h*scale+'px';
    }
  }
  introEnd = Math.max(1, journey.offsetHeight-height);
  const bottom = document.documentElement.scrollHeight-innerHeight;
  positions = [0, introEnd*.5, introEnd];
  for (const stop of stops.slice(3)) {
    const y = document.querySelector(stop[2]).offsetTop-height*.25;
    positions.push(Math.max(positions.at(-1)+1, Math.min(bottom,y)));
  }
  schedule();
}

// The browser can fetch byte ranges and seek to nearby keyframes in either direction.
const passages = new Map();
function preparePassage(index) {
  if (index < 0 || index >= moves.length || portraitLayout.matches) return;
  if (passages.has(index)) return passages.get(index);
  if (window.VideoDecoder && !portraitLayout.matches) {
    const passage = {indexed:indexedPassage(moves[index],schedule)};
    passages.set(index,passage);
    return passage;
  }
  return nativePassage(index);
}
function nativePassage(index) {
  const video = document.createElement('video');
  video.muted = true;
  video.playsInline = true;
  video.preload = 'auto';
  const passage = {video, displayed:-1};
  passages.set(index,passage);
  video.addEventListener('loadeddata',schedule);
  video.addEventListener('seeked',() => { passage.displayed = video.currentTime; schedule(); });
  video.addEventListener('error',schedule);
  video.src = 'assets/theatre/travel/'+moves[index]+'/passage.mp4';
  return passage;
}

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
    passage = nativePassage(index);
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
const portraitBackdrop = document.createElement('div');
portraitBackdrop.className = 'portrait-backdrop';
world.prepend(portraitBackdrop);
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
  if (!next?.ready || scrollY <= 0 || navigator.connection?.saveData) return;
  for (let index=nearest+2; index<=Math.min(nearest+3,stops.length-1); index++) {
    if (!preparePortrait(index,'low').ready) break;
  }
}

function hideRoom(room, hidden) {
  if (room.hidden !== hidden) room.hidden = hidden;
}

// Keep the painted doorway in place until the next room can actually be drawn.
let portraitPosition, stagedRoom, lastPortrait;
let portraitVelocity = 0;
function portraitView(target, elapsed) {
  preparePortrait(Math.round(target));
  if (portraitPosition === undefined || reduced.matches) portraitPosition = target;
  const distance = target - portraitPosition;
  if (!distance) {
    portraitVelocity = 0;
    return target;
  }
  // Spread catch-up over several frames after a slow paint or a delayed image.
  const dt = elapsed > 36 ? 18 : elapsed;
  const direction = Math.sign(distance);
  const speed = Math.min(.0025,Math.max(0,portraitVelocity*direction)+.000006*dt);
  const step = direction*Math.min(Math.abs(distance),speed*dt);
  const next = portraitPosition + step;
  const incoming = preparePortrait(distance > 0 ? Math.ceil(next) : Math.floor(next));
  if (!incoming.ready && !(incoming.retryAt && incoming.attempts >= 3)) {
    portraitVelocity = 0;
    return portraitPosition;
  }
  portraitVelocity = step/dt;
  portraitPosition = next;
  if (portraitPosition !== target) schedule();
  return portraitPosition;
}

let lastRawPosition;
let movingTarget = 0;
let restTarget = null;
let resumeAnchor = null;
let settleTimer;

function remapFromRest(raw) {
  if (!resumeAnchor) return raw;
  const {start, view} = resumeAnchor;
  const forward = raw > start;
  const boundary = forward
    ? Math.min(stops.length - 1, Math.floor(start) + 1)
    : Math.max(0, Math.ceil(start) - 1);
  if ((forward && raw >= boundary) || (!forward && raw <= boundary)) {
    resumeAnchor = null;
    return raw;
  }
  return view + (boundary - view) * ((raw - start) / (boundary - start));
}

function cameraTarget(raw) {
  if (raw === lastRawPosition) return restTarget ?? movingTarget;
  const jump = lastRawPosition === undefined || Math.abs(raw - lastRawPosition) > 1;
  if (jump || reduced.matches) {
    resumeAnchor = null;
  } else if (restTarget !== null) {
    // Resume from the frame actually on screen, including interrupted settling.
    resumeAnchor = {start: lastRawPosition, view: camera};
  }
  lastRawPosition = raw;
  restTarget = null;
  movingTarget = remapFromRest(raw);
  clearTimeout(settleTimer);
  settleTimer = setTimeout(() => {
    restTarget = Math.round(movingTarget);
    schedule();
  }, 260);
  return movingTarget;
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
function interruptFlight() {
  if (!flight) return;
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
  clearTimeout(settleTimer);
  restTarget = resumeAnchor = null;
  flight = {start, end, cameraStart:camera ?? start, elapsed:0,
    duration:Math.min(5600,Math.max(450,Math.abs(end-start)*1000)), destination, hash:link.hash};
  schedule();
});
for (const type of ['wheel','touchstart','pointerdown','popstate']) {
  addEventListener(type,interruptFlight,{passive:true});
}
addEventListener('keydown', event => {
  if (['Escape',' ','PageDown','PageUp','ArrowDown','ArrowUp','Home','End','Tab'].includes(event.key)) interruptFlight();
});
reduced.addEventListener('change',interruptFlight);

function paint(now) {
  frame=0;
  if (flight) {
    flight.elapsed += Math.max(0,Math.min(40,now-previousTime));
    const progress = clamp(flight.elapsed/flight.duration);
    const eased = smooth(progress);
    const position = flight.start+(flight.end-flight.start)*eased;
    scrollTo(0,routeOffset(position));
    camera = Math.min(stops.length-1,flight.cameraStart+(Math.min(stops.length-1,flight.end)-flight.cameraStart)*eased);
    if (progress < 1) schedule();
    else {
      if (location.hash !== flight.hash) history.pushState(null,'',flight.hash);
      if (!flight.destination.hasAttribute('tabindex')) flight.destination.tabIndex = -1;
      flight.destination.focus({preventScroll:true});
      flight = null;
      lastRawPosition = undefined;
    }
  }
  const raw = Math.min(stops.length-1,routePosition(startingAtEntrance ? 0 : scrollY));
  const target=flight ? camera : reduced.matches ? Math.round(raw) : cameraTarget(raw);
  const elapsed=Math.min(60,Math.max(1,now-previousTime));
  previousTime=now;
  if(camera===undefined || reduced.matches) camera=target;
  else {
    const step = (target-camera)*(1-Math.exp(-elapsed/(restTarget === null ? 120 : 205)));
    const limit = elapsed*(restTarget === null ? .00165 : .00058);
    camera += Math.max(-limit, Math.min(limit,step));
  }
  if(Math.abs(camera-target)<.0004) camera=target;
  const portrait = portraitLayout.matches;
  if (!portrait) portraitPosition = stagedRoom = undefined;
  const view = portrait ? portraitView(camera,elapsed) : camera;
  const moving = Boolean(flight) || camera!==target || view!==camera;
  world.classList.toggle('camera-moving',moving);
  const from=Math.min(stops.length-2,Math.floor(view));
  const fraction=clamp(view-from);
  const nearest = Math.round(view);
  if (portrait) {
    // Change the compositor's working set between doorways, while one painting fills the screen.
    const stageIndex = Math.floor(view);
    if (stagedRoom !== stageIndex) {
      stagedRoom = stageIndex;
      portraitRooms.forEach((room,index)=>room.classList.toggle('nearby',Math.abs(index-stageIndex)<=1));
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
  } else {
    world.classList.remove('portrait-base');
    const image = scenes[nearest].image;
    if (image.naturalWidth) {
      world.style.backgroundImage = 'url("'+image.src+'")';
      world.dataset.backdrop = '';
    }
  }
  const t=clamp((fraction-.18)/.64);
  const weights=smooth(t);
  const enterMirror = smooth(clamp((view-.15)/.67));
  const enterSky = smooth(clamp((view-1.12)/.71));
  const enterArchive = smooth(clamp((view-2.06)/.55));
  const throughArch = smooth(clamp((view-3.46)/.38));
  const throughDoors = smooth(clamp((view-4.46)/.38));
  const doorZoom = 1 + 13*throughDoors*throughDoors;
  const foyerArch = smooth(clamp((view-5.24)/.54));
  const archZoom = 1+12*foyerArch*foyerArch;
  const enterGarden = portrait && preparedPortraits.get(7)?.ready ? smooth(clamp((view-6.18)/.62)) : 0;
  const workshopZoom = 1 + 12*enterGarden*enterGarden;
  hideRoom(portraitHall, !portraitLayout.matches || enterMirror === 1);
  hideRoom(portraitMirror, !portraitLayout.matches || enterMirror === 0 || enterSky === 1);
  if (!portraitHall.hidden) {
    portraitHall.firstElementChild.style.transform = 'scale('+(1+.11*enterMirror)+')';
  }
  if (!portraitMirror.hidden) {
    portraitMirror.style.opacity = enterMirror;
    portraitMirror.firstElementChild.style.transform = 'scale('+(1+.08*(1-enterMirror)+.28*enterSky)+')';
  }
  hideRoom(portraitSky, !portraitLayout.matches || enterSky === 0 || enterArchive === 1);
  if (!portraitSky.hidden) {
    portraitSky.style.opacity = enterSky;
    portraitSky.firstElementChild.style.transform = 'scale('+(1+.08*(1-enterSky)+.17*enterArchive)+')';
  }
  hideRoom(portraitArchive, !portraitLayout.matches || enterArchive === 0 || throughArch === 1);
  if (!portraitArchive.hidden) {
    portraitArchive.style.opacity = enterArchive;
    portraitArchive.firstElementChild.style.transform = 'scale('+(1+.06*(1-enterArchive)+5.6*throughArch*throughArch)+')';
  }
  hideRoom(portraitRehearsal, !portraitLayout.matches || throughArch === 0 || throughDoors === 1);
  if (!portraitRehearsal.hidden) {
    // The opening starts at the lit doorway on the right of the wardrobe.
    const rim = 1-throughArch;
    portraitRehearsal.style.clipPath = throughArch === 1 ? 'none' :
      'inset('+28*rim+'% 0 '+42*rim+'% '+89*rim+'% round '+8*rim+'% '+8*rim+'% 0 0)';
    portraitRehearsal.style.opacity = smooth(clamp(throughArch/.22));
    portraitRehearsal.firstElementChild.style.transform = 'scale('+(doorZoom+.1*rim)+')';
  }
  hideRoom(portraitFoyer, !portraitLayout.matches || throughDoors === 0 || foyerArch === 1);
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
  hideRoom(portraitWorkshop, !portraitLayout.matches || foyerArch === 0 || enterGarden === 1);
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
  scenes.forEach((scene,index)=>{
    if (portrait && !scene.active) return;
    const visible=index===from || index===from+1;
    const weight=index===from ? 1-weights : weights;
    if (!portrait && Math.abs(index-camera)<1.75 && scene.image.dataset.src) {
      scene.image.src=scene.image.dataset.src;
      delete scene.image.dataset.src;
    }
    if (!portrait && visible && !reduced.matches) {
      const scale = index===from ? 1+.12*weights : 1+.08*(1-weights);
      scene.layer.style.transform = scale===1 ? '' : 'scale('+scale+')';
    } else if (scene.layer.style.transform) scene.layer.style.transform='';
    scene.layer.style.opacity=visible ? String(index===from ? 1 : weights) : '0';
    scene.layer.style.visibility=visible && weight>0 ? 'visible' : 'hidden';
    const active=visible && weight>0 && scene.image.naturalWidth>0 && !portrait && !reduced.matches && !document.hidden;
    if(scene.video && scene.active!==active){
      scene.active=active;
      if(active) {
        if(!scene.video.hasAttribute('src')) scene.video.src='assets/theatre/details/'+scene.name+'.mp4?v=canvas2';
        scene.video.play().catch(()=>{});
      } else scene.video.pause();
    }

  });
  for (const [index,passage] of passages) {
    if (Math.abs(index-from)>1 || reduced.matches || portrait) {
      passages.delete(index);
      if (passage.indexed) passage.indexed.dispose();
      else {
        passage.video.removeAttribute('src');
        passage.video.load();
      }
    }
  }
  if (reduced.matches || portrait || t<=0 || t>=1) {
    crossing=undefined;
    film.style.opacity='0';
    if (!reduced.matches && !portrait) preparePassage(from);
  } else renderPassage(from,t);
  if (!reduced.matches && !portrait) {
    if (fraction>.25) preparePassage(from+1);
    if (fraction<.75) preparePassage(from-1);
  }
  const title=Math.min(2,Math.round(view));
  if(title!==activeTitle) {
    titles.forEach((el,index)=>{el.classList.toggle('current',index===title);el.setAttribute('aria-hidden',String(index!==title));});
    activeTitle=title;
    locationLabel.textContent=stops[title][1];
  }
  titles[title].style.opacity=view<2 ? String(clamp(Math.abs(fraction-.5)/.13)) : '1';
  journey.style.setProperty('--progress',Math.max(.015,clamp(scrollY/introEnd)));
  if(camera!==target) schedule();
}

addEventListener('scroll',schedule,{passive:true});
addEventListener('resize',measure);
document.addEventListener('visibilitychange',schedule);
reduced.addEventListener('change',measure);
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
