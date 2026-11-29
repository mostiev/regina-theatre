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
const portraitWorkshop = world.querySelector('.portrait-workshop');
const portraitFoyer = world.querySelector('.portrait-foyer');
const portraitRehearsal = world.querySelector('.portrait-rehearsal');
const portraitArchive = world.querySelector('.portrait-archive');
const portraitSky = world.querySelector('.portrait-sky');
const portraitMirror = world.querySelector('.portrait-mirror');
const shade = world.querySelector('.shade');
const scenes = stops.map(([name], index) => {
  let layer = world.querySelectorAll('.scene')[index];
  if (!layer) {
    layer = document.createElement('div');
    layer.className = 'scene';
    const img = new Image();
    img.alt = '';
    img.decoding = 'async';
    img.dataset.src = 'assets/theatre/' + name + '.webp';
    layer.append(img);
    portraitHall.before(layer);
  }
  const image = layer.querySelector('img');
  const video = document.createElement('video');
  video.muted = true;
  video.loop = true;
  video.playsInline = true;
  video.preload = 'none';
  video.className = 'ambient-film';
  video.addEventListener('playing', () => video.classList.add('ready'));
  video.addEventListener('error', () => video.classList.remove('ready'));
  layer.append(video);
  return {name,layer,image,video,active:false};
});
const film = document.createElement('div');
film.className = 'travel-frame';
shade.before(film);
let paintingHeightRatio, tileWidth, tileHeight, cropX, cropY;
const cache = new Map();
const clamp = n => Math.max(0, Math.min(1,n));
const smooth = n => n*n*(3-2*n);
let positions = [], introEnd, camera, previousTime = 0, frame = 0, activeTitle = -1;
let lastDraw = '';
function schedule() {
  if (!frame) frame = requestAnimationFrame(paint);
}
function measure() {
  const height = stage.clientHeight;
  paintingHeightRatio = Math.max(1, world.clientWidth*2.1667/world.clientHeight);
  introEnd = Math.max(1, journey.offsetHeight-height);
  const bottom = document.documentElement.scrollHeight-innerHeight;
  positions = [0, introEnd*.5, introEnd];
  for (const stop of stops.slice(3)) {
    const y = document.querySelector(stop[2]).offsetTop-height*.25;
    positions.push(Math.max(positions.at(-1)+1, Math.min(bottom,y)));
  }
  const zoom = Math.max(film.clientWidth/1364,film.clientHeight/768);
  tileWidth = 1364*zoom;
  tileHeight = 768*zoom;
  cropX = (film.clientWidth-tileWidth)*.65;
  cropY = (film.clientHeight-tileHeight)*.5;
  film.style.setProperty('--sheet-width',tileWidth*2+'px');
  film.style.setProperty('--sheet-height',tileHeight+'px');
  lastDraw = '';
  schedule();
}

function sheet(move, page) {
  const key = move + '/' + page;
  if (cache.has(key)) {
    const cached = cache.get(key);
    cache.delete(key);
    cache.set(key,cached);
    return cached;
  }
  const image = new Image();
  image.decoding = 'async';
  cache.set(key,image);
  image.src = 'assets/theatre/travel/' + move + '/pair-' + page + '.jpg';
  if (cache.size > 20) cache.delete(cache.keys().next().value);
  image.decode().then(() => {
    image.dataset.decoded = 'yes';
    schedule();
  }).catch(() => {
    if (cache.get(key) === image) cache.delete(key);
  });
  return image;
}
const lastTravelFrame = 141;
const framesPerSheet = 2;
const lastPage = Math.floor(lastTravelFrame / framesPerSheet);
// Each H.264 access unit is independent, so a gesture can reverse immediately.
const packs = new Map();
const travelFile = portraitLayout.matches ? 'compact.avc' : 'frames.avc';
const surface = document.createElement('canvas');
surface.width = 1364;
surface.height = 768;
const context = surface.getContext('2d', {alpha:false});
let requestedKey = '', visibleMove = '', decoder, stamp = 0;
const pending = new Map();
if (window.VideoDecoder && context) {
  try {
    decoder = new VideoDecoder({
      output(frame) {
        const request = pending.get(frame.timestamp);
        pending.delete(frame.timestamp);
        if (request && request.move === visibleMove) {
          if (surface.width !== frame.displayWidth || surface.height !== frame.displayHeight) {
            surface.width = frame.displayWidth;
            surface.height = frame.displayHeight;
          }
          context.drawImage(frame,0,0);
          if (film.firstChild !== surface) film.replaceChildren(surface);
          film.style.opacity = request.opacity;
          lastDraw = request.key;
        }
        frame.close();
      },
      error() { decoder = null; pending.clear(); schedule(); }
    });
    decoder.configure({codec:'avc1.64102a',optimizeForLatency:true});
  } catch { decoder = null; }
}

function prepareMove(move) {
  if (!decoder || !move || (portraitLayout.matches && moves.indexOf(move) < 6)) return;
  if (packs.has(move)) {
    const recent = packs.get(move);
    packs.delete(move);
    packs.set(move,recent);
    return recent;
  }
  const pack = {};
  packs.set(move,pack);
  if (packs.size > 3) packs.delete(packs.keys().next().value);
  fetch('assets/theatre/travel/'+move+'/'+travelFile).then(async response => {
    if (!response.ok) throw Error(response.status);
    const size = Number(response.headers.get('Content-Length'));
    if (!size || !response.body || response.headers.get('Content-Encoding')) {
      pack.bytes = new Uint8Array(await response.arrayBuffer());
      pack.loaded = pack.bytes.length;
    } else {
      pack.bytes = new Uint8Array(size);
      pack.loaded = 0;
      const reader = response.body.getReader();
      while (true) {
        const {done,value} = await reader.read();
        if (done) break;
        pack.bytes.set(value,pack.loaded);
        pack.loaded += value.length;
        if (!pack.offsets && pack.loaded >= (lastTravelFrame+2)*4) {
          pack.offsets = new Uint32Array(pack.bytes.buffer,0,lastTravelFrame+2);
        }
      }
    }
    pack.offsets = new Uint32Array(pack.bytes.buffer,0,lastTravelFrame+2);
    schedule();
  }).catch(() => { pack.failed = true; pack.bytes = pack.offsets = null; });
  return pack;
}

function drawVideoFrame(move,point,t) {
  visibleMove = move;
  const pack = prepareMove(move);
  if (!pack?.offsets || pack.loaded < pack.offsets[point+1]) return false;
  const key = move+':'+point;
  const opacity = String(smooth(clamp(Math.min(t,1-t)/.12)));
  if (requestedKey === key) {
    if (lastDraw === key) film.style.opacity = opacity;
    return true;
  }
  if (pending.size >= 2) { schedule(); return true; }
  const data = pack.bytes.subarray(pack.offsets[point],pack.offsets[point+1]);
  pending.set(++stamp,{move,key,opacity});
  decoder.decode(new EncodedVideoChunk({type:'key',timestamp:stamp,data}));
  requestedKey = key;
  return true;
}
let previousMove, previousPoint, direction = 1;
function renderMove(move,t) {
  const point = Math.round(t * lastTravelFrame);
  if (drawVideoFrame(move,point,t)) return;
  const page = Math.floor(point / framesPerSheet);
  if (previousMove !== move || point !== previousPoint) {
    direction = previousMove === move ? Math.sign(point-previousPoint) : (t < .5 ? 1 : -1);
  }
  const image = sheet(move,page);
  for (const offset of [direction,2*direction,3*direction,4*direction,5*direction,6*direction,-direction]) {
    const neighbor = page + offset;
    if (neighbor >= 0 && neighbor <= lastPage) sheet(move,neighbor);
  }
  if (point !== previousPoint || move !== previousMove) {
    previousMove = move;
    previousPoint = point;
  }
  if (!image.dataset.decoded) {
    if (!lastDraw.startsWith(move+':')) film.style.opacity = 0;
    return;
  }
  const key = move + ':' + point;
  if (key !== lastDraw) {
    image.style.transform = 'translate3d('+(cropX-(point % framesPerSheet)*tileWidth)+'px,'+cropY+'px,0)';
    if (film.firstChild !== image) film.replaceChildren(image);
    lastDraw = key;
  }
  film.style.opacity = String(smooth(clamp(Math.min(t,1-t)/.12)));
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
for (const type of ['wheel','touchstart','pointerdown','popstate','resize']) {
  addEventListener(type,interruptFlight,{passive:true});
}
addEventListener('keydown', event => {
  if (['Escape',' ','PageDown','PageUp','ArrowDown','ArrowUp','Home','End','Tab'].includes(event.key)) interruptFlight();
});
reduced.addEventListener('change',interruptFlight);

function paint(now) {
  frame=0;
  if (flight) {
    // On a cold connection, buffer at a live set before entering its passage.
    const forward = flight.end >= flight.start;
    const segment = Math.min(moves.length-1, Math.max(0, Math.floor(camera ?? flight.start)));
    const local = (camera ?? flight.start)-segment;
    const approaching = forward ? local >= .11 && local < .18 : local <= .89 && local > .82;
    const pack = approaching ? prepareMove(moves[segment]) : null;
    const buffering = pack && !pack.failed && (!pack.offsets || pack.loaded < pack.offsets[lastTravelFrame+1]);
    if (!buffering) flight.bufferStart = 0;
    else if (!flight.bufferStart) flight.bufferStart = now;
    if (!buffering || now-flight.bufferStart > 8000) {
      flight.elapsed += Math.max(0,Math.min(32,now-previousTime));
    }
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
  const raw = Math.min(stops.length-1,routePosition(scrollY));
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
  const from=Math.min(stops.length-2,Math.floor(camera));
  const fraction=clamp(camera-from);
  const backdrop = scenes[Math.round(camera)].name;
  if (portraitLayout.matches && world.dataset.backdrop !== backdrop) {
    world.dataset.backdrop = backdrop;
    world.style.setProperty('--backdrop-image','url("assets/theatre/'+backdrop+'.webp")');
  }
  const t=clamp((fraction-.18)/.64);
  const weights=smooth(t);
  const portraitPassage = portraitLayout.matches && from < 6;
  const enterMirror = smooth(clamp((camera-.15)/.67));
  const enterSky = smooth(clamp((camera-1.12)/.71));
  const enterArchive = smooth(clamp((camera-2.06)/.55));
  const throughArch = smooth(clamp((camera-3.46)/.38));
  const throughDoors = smooth(clamp((camera-4.46)/.38));
  const doorZoom = 1 + 13*throughDoors*throughDoors;
  const foyerArch = smooth(clamp((camera-5.24)/.54));
  const archZoom = 1+12*foyerArch*foyerArch;
  const leaveWorkshop = smooth(clamp((camera-6.12)/.36));
  portraitHall.hidden = !portraitLayout.matches || enterMirror === 1;
  portraitMirror.hidden = !portraitLayout.matches || enterMirror === 0 || enterSky === 1;
  if (!portraitHall.hidden) {
    portraitHall.firstElementChild.style.transform = 'scale('+(1+.11*enterMirror)+')';
  }
  if (!portraitMirror.hidden) {
    portraitMirror.style.opacity = enterMirror;
    portraitMirror.firstElementChild.style.transform = 'scale('+(1+.08*(1-enterMirror)+.28*enterSky)+')';
  }
  portraitSky.hidden = !portraitLayout.matches || enterSky === 0 || enterArchive === 1;
  if (!portraitSky.hidden) {
    portraitSky.style.opacity = enterSky;
    portraitSky.firstElementChild.style.transform = 'scale('+(1+.08*(1-enterSky)+.17*enterArchive)+')';
  }
  portraitArchive.hidden = !portraitLayout.matches || enterArchive === 0 || throughArch === 1;
  if (!portraitArchive.hidden) {
    portraitArchive.style.opacity = enterArchive;
    portraitArchive.firstElementChild.style.transform = 'scale('+(1+.06*(1-enterArchive)+5.6*throughArch*throughArch)+')';
  }
  portraitRehearsal.hidden = !portraitLayout.matches || throughArch === 0 || throughDoors === 1;
  if (!portraitRehearsal.hidden) {
    // The opening starts at the lit doorway on the right of the wardrobe.
    const rim = 1-throughArch;
    portraitRehearsal.style.clipPath = throughArch === 1 ? 'none' :
      'inset('+28*rim+'% 0 '+42*rim+'% '+89*rim+'% round '+8*rim+'% '+8*rim+'% 0 0)';
    portraitRehearsal.style.opacity = smooth(clamp(throughArch/.22));
    portraitRehearsal.firstElementChild.style.transform = 'scale('+(doorZoom+.1*rim)+')';
  }
  portraitFoyer.hidden = !portraitLayout.matches || throughDoors === 0 || foyerArch === 1;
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
  portraitWorkshop.hidden = !portraitLayout.matches || foyerArch === 0 || leaveWorkshop === 1;
  if (!portraitWorkshop.hidden) {
    // Keep the reveal inside the far arch as its painted jambs move out of frame.
    const left = Math.max(0,59-7*archZoom);
    const right = Math.max(0,41-7*archZoom);
    const top = Math.max(0,50-5.3*archZoom*paintingHeightRatio);
    const bottom = Math.max(0,50-6*archZoom*paintingHeightRatio);
    const curve = 10*(1-foyerArch);
    portraitWorkshop.style.clipPath = foyerArch === 1 ? 'none' :
      'inset('+top+'% '+right+'% '+bottom+'% '+left+'% round '+curve+'% '+curve+'% 0 0)';
    portraitWorkshop.style.opacity = smooth(clamp(foyerArch/.23))*(1-leaveWorkshop);
    portraitWorkshop.firstElementChild.style.transform = 'scale('+(1+.06*(1-foyerArch)+.04*leaveWorkshop)+')';
  }
  scenes.forEach((scene,index)=>{
    const visible=index===from || index===from+1;
    const weight=index===from ? 1-weights : weights;
    if (Math.abs(index-camera)<1.75 && scene.image.dataset.src) {
      scene.image.src=scene.image.dataset.src;
      delete scene.image.dataset.src;
    }
    scene.layer.style.opacity=visible ? String(index===from ? 1 : weights) : '0';
    scene.layer.style.visibility=visible && weight>0 ? 'visible' : 'hidden';
    const active=visible && index===Math.round(camera) && (t<.17 || t>.83) && !(index<7 && portraitLayout.matches && camera<6.48) && !reduced.matches && !document.hidden;
    if(scene.video && scene.active!==active){
      scene.active=active;
      if(active) {
        if(!scene.video.hasAttribute('src')) scene.video.src='assets/theatre/'+scene.name+'-motion.mp4';
        scene.video.play().catch(()=>{});
      } else scene.video.pause();
    }

  });
  if (!reduced.matches) {
    prepareMove(moves[from]);
    if (fraction > .55) prepareMove(moves[from+1]);
    if (fraction < .45) prepareMove(moves[from-1]);
  }
  if (reduced.matches || t===0 || t===1) { visibleMove=''; requestedKey=''; }
  if(reduced.matches || portraitPassage) { visibleMove=''; requestedKey=''; film.style.opacity=0; }
  else if (t > 0 && t < 1) renderMove(moves[from],t);
  else {
    film.style.opacity = '0';
    // Warm the nearest end of the next passage while its painting is playing.
    if (!decoder) sheet(moves[from], t === 0 ? 0 : lastPage);
  }
  const title=Math.min(2,Math.round(camera));
  if(title!==activeTitle) {
    titles.forEach((el,index)=>{el.classList.toggle('current',index===title);el.setAttribute('aria-hidden',String(index!==title));});
    activeTitle=title;
    locationLabel.textContent=stops[title][1];
  }
  titles[title].style.opacity=camera<2 ? String(clamp(Math.abs(fraction-.5)/.13)) : '1';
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
