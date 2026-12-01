import { profile, countView, getPresence, getFavorites } from './api.js';

const POLL_INTERVAL_MS = 4_000;
const TICK_INTERVAL_MS = 1_000;
const MINUTE_MS = 60_000;
const SCROLL_DURATION_MS = 640;
const WHEEL_GESTURE_MS = 120;
const SAO_PAULO = 'America/Sao_Paulo';
const SVG_NS = 'http://www.w3.org/2000/svg';

const ICON_NAMES = new Set([
  'discord', 'x', 'telegram', 'github', 'steam', 'roblox', 'spotify',
  'eye', 'globe', 'chevron', 'code', 'clock', 'headphones', 'disc', 'gamepad',
]);

const TRACK_ID = /^[a-z\d]{22}$/i;
const SPOTIFY_TRACK_PATH = /^\/(?:intl-[a-z]{2}(?:-[a-z]{2})?\/)?track\/[a-z\d]{22}$/i;
const FIRST_PAGE_KEYS = new Set(['ArrowUp', 'PageUp', 'Home']);
const SECOND_PAGE_KEYS = new Set(['ArrowDown', 'PageDown', 'End']);
const PRESENCE_STATUS = new Map([
  ['setup', 'Discord not linked'],
  ['error', 'Activity unavailable'],
]);
const reducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)');
const select = selector => document.querySelector(selector);

function element(tag, { text, className } = {}) {
  const node = document.createElement(tag);
  if (text != null) node.textContent = text;
  if (className) node.className = className;
  return node;
}

function createIcon(name) {
  if (!ICON_NAMES.has(name)) return null;

  const sprite = name === 'gamepad' ? 'gamepad' : 'icons';
  const svg = document.createElementNS(SVG_NS, 'svg');
  const use = document.createElementNS(SVG_NS, 'use');

  svg.setAttribute('aria-hidden', 'true');
  use.setAttribute('href', './media/' + sprite + '.svg#' + name);
  svg.append(use);
  return svg;
}

function iconWrapper(name) {
  const wrapper = element('i');
  const svg = createIcon(name);
  if (svg) wrapper.append(svg);
  return wrapper;
}

function externalLink(link, url) {
  link.href = url;
  link.target = '_blank';
  link.rel = 'noopener noreferrer';
}

function httpsUrl(value) {
  if (typeof value !== 'string' || !/^https:\/\//i.test(value)) return null;

  try {
    const url = new URL(value);
    return url.protocol === 'https:' ? url : null;
  } catch {
    return null;
  }
}

function renderProfile(socials, notice) {
  document.title = profile.nickname;
  for (const node of document.querySelectorAll('[data-nick]')) {
    node.textContent = profile.nickname;
  }

  let noticeTimer;
  const links = Object.entries(profile.socials).map(([name, value]) => {
    const url = httpsUrl(value);
    const item = element(url ? 'a' : 'button', { className: 'social' });
    item.append(iconWrapper(name.toLowerCase()));
    item.setAttribute('aria-label', name);
    item.title = name;

    if (url) {
      externalLink(item, url.href);
    } else {
      item.type = 'button';
      item.addEventListener('click', () => {
        notice.textContent = name + ' profile not linked.';
        notice.hidden = false;
        clearTimeout(noticeTimer);
        noticeTimer = setTimeout(() => {
          notice.hidden = true;
        }, 2_700);
      });
    }

    return item;
  });

  socials.append(...links);
}

function formatOffset(minutes) {
  if (!minutes) return '';

  const absolute = Math.abs(minutes);
  const hours = Math.floor(absolute / 60);
  const remainder = absolute % 60;
  const suffix = remainder ? String(remainder).padStart(2, '0') : '';

  return '(' + (minutes < 0 ? '-' : '+') + hours + 'h' + suffix + ')';
}

function setupClocks({ brTime, localTime, date, difference }) {
  const timeOptions = { hour: '2-digit', minute: '2-digit', hourCycle: 'h23' };
  const brClock = new Intl.DateTimeFormat('en-US', {
    ...timeOptions,
    second: '2-digit',
    timeZone: SAO_PAULO,
  });
  const localClock = new Intl.DateTimeFormat('en-US', timeOptions);
  const brDate = new Intl.DateTimeFormat('en-US', {
    weekday: 'short',
    month: 'short',
    day: 'numeric',
    timeZone: SAO_PAULO,
  });
  const brWallClock = new Intl.DateTimeFormat('en-US', {
    ...timeOptions,
    year: 'numeric',
    month: 'numeric',
    day: 'numeric',
    timeZone: SAO_PAULO,
  });

  let lastMinute;

  return function updateClocks(now) {
    brTime.textContent = brClock.format(now);

    const minute = Math.floor(now.getTime() / MINUTE_MS);
    if (minute === lastMinute) return;
    lastMinute = minute;

    const parts = Object.fromEntries(
      brWallClock.formatToParts(now).map(({ type, value }) => [type, Number(value)]),
    );
    const brWall = Date.UTC(parts.year, parts.month - 1, parts.day, parts.hour, parts.minute);
    const localWall = Date.UTC(
      now.getFullYear(), now.getMonth(), now.getDate(), now.getHours(), now.getMinutes(),
    );

    localTime.textContent = localClock.format(now);
    date.textContent = brDate.format(now);
    difference.textContent = formatOffset((localWall - brWall) / MINUTE_MS);
  };
}

function formatDuration(ms) {
  const seconds = Math.floor(ms / 1_000);
  return Math.floor(seconds / 60) + ':' + String(seconds % 60).padStart(2, '0');
}

function createTrackProgress(timestamps) {
  if (timestamps?.start == null || timestamps.end == null) return null;

  const start = Number(timestamps.start);
  const end = Number(timestamps.end);
  const duration = end - start;
  if (!Number.isFinite(duration) || duration <= 0) return null;

  const view = element('div', { className: 'progress' });
  const elapsed = element('span', { className: 'track-elapsed' });
  const bar = element('progress', { className: 'track-bar' });
  bar.max = duration;
  bar.value = 0;
  bar.setAttribute('aria-label', 'Track progress');
  view.append(elapsed, bar, element('span', { text: formatDuration(duration) }));

  return { view, elapsed, bar, start, duration };
}

function createActivityCard({ track, activity } = {}, state) {
  const trackId = track?.track_id;
  const hasLink = typeof trackId === 'string' && TRACK_ID.test(trackId);
  const card = element(hasLink ? 'a' : 'div', { className: 'track-current' });
  if (hasLink) externalLink(card, 'https://open.spotify.com/track/' + trackId);

  const isPlaying = activity?.type === 0 || activity?.type === 5;
  const fallback = iconWrapper(isPlaying ? 'gamepad' : 'headphones');
  card.append(fallback);

  const coverUrl = httpsUrl(track?.album_art_url);
  if (coverUrl) {
    const cover = element('img', { className: 'cover-current' });
    cover.alt = '';
    cover.addEventListener('load', () => fallback.replaceWith(cover), { once: true });
    cover.src = coverUrl.href;
  }

  const title = track?.song ?? activity?.name ?? PRESENCE_STATUS.get(state) ?? 'No activity';
  const detail = track
    ? [track.artist, track.album].filter(Boolean).join(' · ')
    : activity?.details;

  const info = element('div');
  info.append(element('strong', { text: title }));
  if (detail) info.append(element('small', { text: detail }));
  card.append(info);

  const progress = createTrackProgress(track?.timestamps);
  if (progress) card.append(progress.view);

  return { card, progress };
}

function setupPresence(container) {
  let signature;
  let activeTracks = [];

  function updateProgress(now) {
    for (const { start, duration, elapsed, bar } of activeTracks) {
      const position = Math.min(duration, Math.max(0, now - start));
      const label = formatDuration(position);
      if (elapsed.textContent !== label) elapsed.textContent = label;
      if (bar.value !== position) bar.value = position;
    }
  }

  function render(data) {
    const nextSignature = JSON.stringify(data);
    if (nextSignature === signature) return;

    const activities = data.activities?.length ? data.activities : [undefined];
    const cards = [];
    const nextTracks = [];

    for (const activity of activities) {
      const { card, progress } = createActivityCard(activity, data.state);
      cards.push(card);
      if (progress) nextTracks.push(progress);
    }

    // Preserve the existing CSS hooks on the first timed card.
    if (nextTracks.length) {
      nextTracks[0].elapsed.id = 'elapsed';
      nextTracks[0].bar.id = 'bar';
    }

    container.replaceChildren(...cards);
    activeTracks = nextTracks;
    signature = nextSignature;
    updateProgress(Date.now());
  }

  return { render, updateProgress };
}

function createFavoriteCard(track, url) {
  const link = element('a', { className: 'favorite' });
  externalLink(link, url.href);
  link.title = track.title + '   ' + track.artist;

  const image = element('img');
  image.alt = '';
  image.addEventListener('error', () => {
    image.src = './media/record.svg';
  }, { once: true });
  image.src = track.cover || './media/record.svg';

  const tile = element('div', { className: 'favorite-tile' });
  tile.append(
    image,
    element('strong', { text: track.title }),
    element('small', { text: track.artist }),
  );
  link.append(tile);
  return link;
}

function setupFavorites(container) {
  let signature;

  function render(tracks) {
    const nextSignature = JSON.stringify(tracks);
    if (nextSignature === signature) return;

    const cards = [];
    for (const track of tracks) {
      const url = httpsUrl(track.url);
      if (
        url?.origin === 'https://open.spotify.com' &&
        !url.username && !url.password &&
        SPOTIFY_TRACK_PATH.test(url.pathname)
      ) {
        cards.push(createFavoriteCard(track, url));
      }
    }

    container.replaceChildren(...cards);
    signature = nextSignature;
  }

  function showError() {
    if (signature === undefined) container.textContent = 'Favorites unavailable.';
  }

  return { render, showError };
}

function poll(load, render, onError) {
  let pending = false;

  async function run() {
    if (pending || document.hidden) return;
    pending = true;

    try {
      render(await load());
    } catch {
      onError();
    } finally {
      pending = false;
    }
  }

  void run();
  setInterval(run, POLL_INTERVAL_MS);
  document.addEventListener('visibilitychange', run);
}

function enableTilt(surface) {
  let frame = null;
  let pointerX;
  let pointerY;

  function reset() {
    if (frame !== null) cancelAnimationFrame(frame);
    frame = null;
    surface.style.removeProperty('--rx');
    surface.style.removeProperty('--ry');
  }

  function updateTilt() {
    frame = null;
    if (reducedMotion.matches) return;

    const { top, left, width, height } = surface.getBoundingClientRect();
    if (!width || !height) return;

    const x = ((pointerX - left) / width - 0.5) * 28;
    const y = ((pointerY - top) / height - 0.5) * -28;
    surface.style.setProperty('--rx', y + 'deg');
    surface.style.setProperty('--ry', x + 'deg');
  }

  surface.addEventListener('pointermove', event => {
    if (event.pointerType !== 'mouse' || reducedMotion.matches) return;

    pointerX = event.clientX;
    pointerY = event.clientY;
    if (frame === null) frame = requestAnimationFrame(updateTilt);
  });

  surface.addEventListener('pointerleave', reset);
  surface.addEventListener('pointercancel', reset);
  reducedMotion.addEventListener('change', reset);
}

function setupPages(pages) {
  if (!pages) return;

  const sections = [...document.querySelectorAll('.screen')];
  const dots = [...document.querySelectorAll('.dots a')];
  if (!sections.length) return;

  let frame = null;
  let targetIndex = null;
  let lastWheel = -Infinity;

  function stop() {
    if (frame === null) return;

    cancelAnimationFrame(frame);
    frame = null;
    targetIndex = null;
    pages.style.scrollSnapType = '';
  }

  function go(index) {
    const section = sections[index];
    if (!section || targetIndex === index) return;

    stop();
    const start = pages.scrollTop;
    const end = section.offsetTop;

    if (reducedMotion.matches || Math.abs(end - start) < 1) {
      pages.scrollTop = end;
      return;
    }

    targetIndex = index;
    pages.style.scrollSnapType = 'none';
    const begin = performance.now();

    function step(now) {
      const time = Math.min(1, (now - begin) / SCROLL_DURATION_MS);
      const eased = 1 - (1 - time) ** 3;
      pages.scrollTop = start + (end - start) * eased;

      if (time < 1) frame = requestAnimationFrame(step);
      else stop();
    }

    frame = requestAnimationFrame(step);
  }

  function bindNavigation(link, index) {
    if (!link || !sections[index]) return;

    link.addEventListener('click', event => {
      event.preventDefault();
      go(index);
    });
  }

  bindNavigation(select('.scroll-hint'), 1);
  dots.forEach(bindNavigation);

  function syncHints() {
    const top = pages.scrollTop;
    for (const section of sections) {
      section.toggleAttribute('data-resting', Math.abs(top - section.offsetTop) < 8);
    }
  }

  pages.addEventListener('scroll', syncHints, { passive: true });
  syncHints();

  pages.addEventListener('wheel', event => {
    if (sections.length < 2 || event.ctrlKey || !event.deltaY ||
        Math.abs(event.deltaX) > Math.abs(event.deltaY)) return;

    if (sections.some(section => section.offsetHeight > pages.clientHeight + 2)) return;

    event.preventDefault();

    const now = performance.now();
    const freshGesture = now - lastWheel > WHEEL_GESTURE_MS;
    lastWheel = now;
    if (freshGesture) go(event.deltaY > 0 ? 1 : 0);
  }, { passive: false });

  pages.addEventListener('touchstart', stop, { passive: true });
  reducedMotion.addEventListener('change', () => {
    if (!reducedMotion.matches || targetIndex === null) return;

    const index = targetIndex;
    stop();
    go(index);
  });

  document.addEventListener('keydown', event => {
    const source = event.target;
    if (event.defaultPrevented || event.altKey || event.ctrlKey || event.metaKey ||
        (source instanceof HTMLElement && (
          source.isContentEditable || source.closest('input, textarea, select, [role="textbox"]')
        ))) return;

    let index;
    if (FIRST_PAGE_KEYS.has(event.key)) index = 0;
    else if (SECOND_PAGE_KEYS.has(event.key)) index = 1;
    else return;

    if (!sections[index]) return;
    event.preventDefault();
    go(index);
  });

  if ('IntersectionObserver' in window) {
    const observer = new IntersectionObserver(entries => {
      for (const entry of entries) {
        if (!entry.isIntersecting) continue;

        dots.forEach((dot, index) => {
          if (sections[index] === entry.target) dot.setAttribute('aria-current', 'page');
          else dot.removeAttribute('aria-current');
        });
      }
    }, { root: pages, threshold: 0.55 });

    sections.forEach(section => observer.observe(section));
  }

  if (location.hash === '#musica') go(1);
}

function setupVideo(video, source) {
  if (!video || !source) return;

  video.muted = true;
  video.playsInline = true;

  function syncPlayback() {
    if (reducedMotion.matches || document.hidden) {
      video.pause();
      return;
    }

    if (!video.paused) return;
    video.play().catch(error => {
      if (error.name !== 'AbortError') {
        console.warn('Não foi possível reproduzir o vídeo de fundo:', error);
      }
    });
  }

  video.addEventListener('error', () => {
    console.error('Erro ao carregar o vídeo de fundo:', video.error);
  });
  video.addEventListener('canplay', syncPlayback);
  reducedMotion.addEventListener('change', syncPlayback);
  document.addEventListener('visibilitychange', syncPlayback);

  video.src = source;
  syncPlayback();
}

function setupAudio(audio, source) {
  if (!audio || !source) return;

  function removeUnlockListeners() {
    document.removeEventListener('pointerdown', unlock);
    document.removeEventListener('keydown', unlock);
  }

  function unlock() {
    // A tentativa precisa acontecer durante o gesto para respeitar o autoplay.
    audio.play().then(removeUnlockListeners).catch(() => {});
  }

  audio.volume = 0.28;
  audio.addEventListener('error', removeUnlockListeners, { once: true });

  document.addEventListener('pointerdown', unlock);
  document.addEventListener('keydown', unlock);
  audio.src = source;
  unlock();
}

async function renderViewCount(counter, wrapper) {
  try {
    const value = await countView();
    counter.textContent = value.toLocaleString('en-US');
  } catch {
    if (wrapper) wrapper.title = 'View count unavailable';
  }
}

async function start(app) {
  const response = await fetch('./page.html');
  if (!response.ok) throw new Error('Page unavailable');

  app.innerHTML = await response.text();

  for (const node of document.querySelectorAll('[data-icon]')) {
    const svg = createIcon(node.dataset.icon);
    node.replaceChildren(...(svg ? [svg] : []));
  }

  renderProfile(select('#socials'), select('#notice'));

  const updateClocks = setupClocks({
    brTime: select('#br-time'),
    localTime: select('#local-time'),
    date: select('#date'),
    difference: select('#diff'),
  });
  const presence = setupPresence(select('#presence'));
  const favorites = setupFavorites(select('#favorites'));

  function tick() {
    if (document.hidden) return;

    const now = new Date();
    updateClocks(now);
    presence.updateProgress(now.getTime());
  }

  tick();
  setInterval(tick, TICK_INTERVAL_MS);
  document.addEventListener('visibilitychange', tick);

  setupPages(select('#pages'));
  setupVideo(select('#landscape'), profile.backgroundVideo);
  setupAudio(select('#ambience'), profile.backgroundAudio);
  document.querySelectorAll('.dev, .social').forEach(enableTilt);

  void renderViewCount(select('#views'), select('.views'));
  poll(getPresence, presence.render, () => presence.render({ state: 'error' }));
  poll(getFavorites, favorites.render, favorites.showError);
  app.setAttribute('aria-busy', 'false');
}

const app = select('#app');
if (app) {
  start(app).catch(error => {
    console.error('Could not initialize the page:', error);
    app.textContent = 'Could not load the page.';
    app.setAttribute('aria-busy', 'false');
  });
}
