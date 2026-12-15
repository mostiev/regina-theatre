const lessons = [
  ['welcome', 'Приветственное видео', 108],
  ['tips', 'Рекомендации от тренера', 84],
  ['warmup', 'Разминка перед нейрогимнастикой', 250],
  ['aerobic-1', 'Аэробика. Занятие 1', 145],
  ['aerobic-2', 'Аэробика. Занятие 2', 210],
  ['chair', 'Кардио и нейрогимнастика на стуле', 397],
  ['neuro-1', 'Нейрогимнастика. Урок 1', 218],
  ['neuro-2', 'Нейрогимнастика. Урок 2', 153],
  ['neuro-3', 'Нейрогимнастика. Урок 3', 179],
  ['neuro-4', 'Нейрогимнастика. Урок 4', 156],
  ['gift', 'Урок в подарок', 270]
].map(([id, title, duration]) => ({id, title, duration}));

const select = selector => document.querySelector(selector);
const player = select('video');
const nativeHls = !!player.canPlayType('application/vnd.apple.mpegurl') && (!window.MediaSource || /Apple/.test(navigator.vendor));
const play = select('#play');
const done = select('#done');
const next = select('#next');
const storageKey = 'regina.movement.v1';
const unavailable = () => {
  select('#storage').textContent = 'В этом браузере отметки сохранятся только до закрытия страницы.';
};
let state = {times:{}, completed:{}};
try {
  const data = JSON.parse(localStorage.getItem(storageKey));
  if (data?.times && data.completed) state = data;
} catch { unavailable(); }
function save() {
  try { localStorage.setItem(storageKey, JSON.stringify(state)); }
  catch { unavailable(); }
}
const clock = seconds => Math.floor(seconds / 60) + ':' + String(seconds % 60).padStart(2, '0');
let current = Math.max(0, lessons.findIndex(item => item.id === state.last));
const quality = select('#quality');
const waiting = select('#waiting');
quality.value = ['hd','quick'].includes(state.quality) ? state.quality : 'auto';
let loadingLibrary = !nativeHls && !!window.MediaSource;
let stream = null;
let fallback = false;
let generation = 0;
const buttons = lessons.map((item, index) => {
  const row = document.createElement('li');
  const button = document.createElement('button');
  const number = document.createElement('b');
  number.textContent = index + 1;
  const text = document.createElement('span');
  text.textContent = item.title;
  text.append(document.createElement('small'));
  button.append(number, text);
  button.onclick = () => choose(index, true);
  row.append(button);
  select('ol').append(row);
  return button;
});
function update() {
  let count = 0;
  buttons.forEach((button, index) => {
    const item = lessons[index];
    const complete = !!state.completed[item.id];
    if (complete) count++;
    button.querySelector('small').textContent = clock(item.duration) + (complete ? ' · Пройдено ✓' : '');
    if (index === current) button.setAttribute('aria-current', 'true');
    else button.removeAttribute('aria-current');
  });
  const complete = !!state.completed[lessons[current].id];
  done.setAttribute('aria-pressed', String(complete));
  done.textContent = complete ? '✓ Пройдено · снять отметку' : 'Отметить как пройденное';
  select('#status').textContent = 'Пройдено ' + count + ' из ' + lessons.length;
  select('progress').max = lessons.length;
  select('progress').value = count;
}
function remember() {
  if (!player.hasAttribute('src') || !Number.isFinite(player.duration) || !player.currentTime || player.ended) return;
  const id = lessons[current].id;
  const time = Math.floor(player.currentTime);
  if (state.times[id] !== time) {
    state.times[id] = time;
    save();
  }
}
function choose(index, focus) {
  if (index !== current || !focus) {
    remember();
    player.pause();
    player.controls = false;
    current = index;
    const item = lessons[index];
    state.last = item.id;
    save();
    player.poster = 'assets/course/' + item.id + '.jpg';
    prepare();
    select('#position').textContent = 'Видео ' + (index + 1) + ' из ' + lessons.length + ' · ' + clock(item.duration);
    select('#title').textContent = item.title;
    select('#welcome').hidden = item.id !== 'welcome';
    next.hidden = index === lessons.length - 1;
    select('#error').hidden = true;
    const time = state.times[item.id];
    play.textContent = time ? 'Продолжить с ' + clock(time) : 'Смотреть видео';
    play.hidden = false;
    update();
  }
  if (focus) {
    select('#lesson').scrollIntoView({block:'nearest'});
    if (matchMedia('(max-width:930px),(max-height:650px)').matches) select('#lesson').scrollIntoView();
    (play.hidden ? player : play).focus({preventScroll:true});
  }
}
function prepare(direct = false) {
  if (loadingLibrary) {
    waiting.hidden = true;
    return;
  }
  const request = ++generation;
  stream?.destroy();
  stream = null;
  fallback = direct;
  const item = lessons[current];
  const mode = quality.value;
  const playlist = 'assets/course/stream/' + item.id + (mode === 'auto' ? '' : '-' + mode) + '.m3u8';
  const saver = navigator.connection?.saveData;
  waiting.hidden = true;
  select('#error').hidden = true;
  player.preload = saver ? 'metadata' : 'auto';
  if (!direct && nativeHls) {
    player.src = playlist;
  } else if (!direct && window.Hls?.isSupported()) {
    stream = new Hls({
      startLevel: 0, startPosition: state.times[item.id] || 0,
      maxBufferLength: saver ? 4 : 16, maxMaxBufferLength: 24,
      backBufferLength: 12, capLevelToPlayerSize: false,
      autoStartLoad: !saver, enableWorker: true
    });
    stream.on(Hls.Events.ERROR, (_, data) => {
      if (request === generation && data.fatal) retryDirect();
    });
    stream.loadSource(playlist);
    stream.attachMedia(player);
    return;
  } else {
    fallback = true;
    player.src = 'assets/course/' + (mode === 'hd' ? '' : 'quick/') + item.id + '.mp4?stream=1';
  }
  player.load();
}
function retryDirect() {
  if (fallback) return failed();
  const resume = play.hidden && !player.ended;
  remember();
  prepare(true);
  if (resume) start();
}
function start() {
  if (loadingLibrary) {
    play.hidden = true;
    waiting.hidden = false;
    return;
  }
  if (player.error || !select('#error').hidden) prepare();
  const request = generation;
  play.hidden = true;
  player.controls = true;
  waiting.hidden = player.readyState >= 3;
  player.focus({preventScroll:true});
  if (navigator.connection?.saveData) stream?.startLoad(state.times[lessons[current].id] || 0);
  player.play().catch(err => {
    if (err.name !== 'AbortError' && request === generation && player.paused) failed();
  });
}
function failed() {
  waiting.hidden = true;
  player.controls = false;
  play.textContent = 'Повторить';
  play.hidden = false;
  select('#error').hidden = false;
}
quality.onchange = () => {
  const resume = loadingLibrary ? play.hidden : !player.paused && !player.ended;
  remember();
  state.quality = quality.value;
  save();
  player.pause();
  prepare();
  if (resume) start();
  else if (!play.hidden) {
    const time = state.times[lessons[current].id];
    play.textContent = time ? 'Продолжить с ' + clock(time) : 'Смотреть видео';
  }
};
player.addEventListener('loadedmetadata', () => {
  const time = state.times[lessons[current].id];
  if (time > 0 && time < player.duration - 1) player.currentTime = time;
});
player.addEventListener('waiting', () => { waiting.hidden = player.paused || !play.hidden; });
for (const event of ['playing','canplay','pause','ended']) {
  player.addEventListener(event, () => { waiting.hidden = true; });
}
player.addEventListener('error', () => { if (player.error) retryDirect(); });
player.addEventListener('timeupdate', remember);
player.addEventListener('pause', remember);
window.addEventListener('pagehide', remember);
player.addEventListener('ended', () => {
  const id = lessons[current].id;
  state.completed[id] = true;
  delete state.times[id];
  save();
  update();
});
play.onclick = start;
player.onclick = () => { if (!player.controls && !play.hidden) start(); };
done.onclick = () => {
  const id = lessons[current].id;
  state.completed[id] = !state.completed[id];
  save();
  update();
};
next.onclick = () => choose(current + 1, true);
// Native HLS clients can start without downloading the compatibility player.
if (loadingLibrary) {
  const library = document.createElement('script');
  library.src = 'vendor/hls.light.min.js';
  const ready = () => {
    if (!loadingLibrary) return;
    loadingLibrary = false;
    prepare();
    if (play.hidden) start();
  };
  library.onload = library.onerror = ready;
  setTimeout(ready, 10000);
  document.head.append(library);
}
choose(current, false);
