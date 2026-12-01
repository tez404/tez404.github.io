// Tez
import { profile, countView, getPresence, getFavorites } from './api.js';

const $ = selector => document.querySelector(selector);
const reduced = matchMedia('(prefers-reduced-motion: reduce)');
const icons = new Set(['discord','x','telegram','github','steam','roblox','spotify','eye','globe','chevron','code','clock','headphones','disc','gamepad']);
const icon = name => {
  if (!icons.has(name)) return '';
  const sprite = name === 'gamepad' ? 'gamepad' : 'icons';
  return '<svg aria-hidden="true"><use href="./media/' + sprite + '.svg#' + name + '"></use></svg>';
};
const el = (tag, text, className) => {
  const node = document.createElement(tag);
  if (text != null) node.textContent = text;
  if (className) node.className = className;
  return node;
};
function external(node, url) {
  node.href = url; node.target = '_blank'; node.rel = 'noopener noreferrer';
}
function iconNode(name) {
  const node = el('i'); node.innerHTML = icon(name); return node;
}

function renderProfile() {
  document.title = profile.nickname;
  document.querySelectorAll('[data-nick]').forEach(n => n.textContent = profile.nickname);
  let noticeTimer;
  for(const [name, url] of Object.entries(profile.socials)){
    const active = /^https:\/\//i.test(url);
    const item = el(active ? 'a' : 'button', null, 'social');
    item.append(iconNode(name.toLowerCase()));
    item.setAttribute('aria-label', name);
    item.title = name;
    if(active) external(item,url);
    else item.onclick = () => {
      const notice = $('#notice'); notice.textContent = name+' profile not linked.'; notice.hidden=false;
      clearTimeout(noticeTimer);noticeTimer=setTimeout(()=>notice.hidden=true,2700);
    };
    $('#socials').append(item);
  }
}
const br = 'America/Sao_Paulo';
const formatter = (opts, zone) => new Intl.DateTimeFormat('en-US',{...opts,timeZone:zone});
const timeOpts = {hour:'2-digit',minute:'2-digit',hourCycle:'h23'};
const brClock = formatter({...timeOpts, second:'2-digit'},br);
const readerClock = formatter(timeOpts);
const dateFmt = new Intl.DateTimeFormat("en-US",{weekday:"short",month:"short",day:"numeric",timeZone:br});
function updateClocks() {
  const now = new Date(), here = readerClock.format(now);
  const digits = s => s.split(':').slice(0,2).map(Number);
  const [h,m] = digits(brClock.format(now));
  // Use the date as well so the offset is correct across midnight.
  const parts = new Intl.DateTimeFormat('en-US',{timeZone:br,year:'numeric',month:'numeric',day:'numeric'}).formatToParts(now);
  const date = Object.fromEntries(parts.map(p=>[p.type,p.value]));
  const brWall = Date.UTC(+date.year,+date.month-1,+date.day,h,m);
  const localWall = Date.UTC(now.getFullYear(),now.getMonth(),now.getDate(),now.getHours(),now.getMinutes());
  const diff = Math.round((localWall-brWall)/60000), absolute = Math.abs(diff);
  $('#br-time').textContent=brClock.format(now); $('#local-time').textContent=here;
  $('#date').textContent=dateFmt.format(now);
  $('#diff').textContent=diff === 0 ? '' : '('+(diff<0?'-':diff>0?'+':'')+Math.floor(absolute/60)+'h'+(absolute%60?String(absolute%60).padStart(2,'0'):'')+')';
}

let trackTime, lastPresence, lastFavorites;
const mmss = ms => Math.floor(ms/60000)+':'+String(Math.floor(ms/1000)%60).padStart(2,'0');
function tickTrack() {
  if (!trackTime) return;
  const {start,end}=trackTime, elapsed=Math.min(end-start,Math.max(0,Date.now()-start));
  $('#elapsed').textContent=mmss(elapsed); $('#bar').value=elapsed;
}
function activityCard({track, activity} = {}, state) {
  const clickable = track && /^[A-Za-z0-9]{22}$/.test(track.track_id);
  const card = el(clickable ? 'a' : 'div', null, 'track-current');
  if (clickable) external(card, 'https://open.spotify.com/track/' + track.track_id);

  const icon = iconNode(activity && [0, 5].includes(activity.type) ? 'gamepad' : 'headphones');
  card.append(icon);
  if (track && /^https:\/\//.test(track.album_art_url)) {
    const cover = el('img', null, 'cover-current');
    cover.alt = '';
    cover.onload = () => icon.replaceWith(cover);
    cover.src = track.album_art_url;
  }

  const status = {setup:'Discord not linked', error:'Activity unavailable'};
  const title = track?.song ?? activity?.name ?? status[state] ?? 'No activity';
  const detail = track
    ? [track.artist, track.album].filter(Boolean).join(' · ')
    : activity?.details;
  const info = el('div');
  info.append(el('strong', title));
  if (detail) info.append(el('small', detail));
  card.append(info);

  if (track?.timestamps?.end > track?.timestamps?.start) {
    trackTime = track.timestamps;
    const progress = el('div', null, 'progress');
    const elapsed = el('span');
    const bar = el('progress');
    elapsed.id = 'elapsed';
    bar.id = 'bar';
    bar.max = trackTime.end - trackTime.start;
    bar.setAttribute('aria-label', 'Track progress');
    progress.append(elapsed, bar, el('span', mmss(bar.max)));
    card.append(progress);
  }
  return card;
}

function renderPresence(data) {
  const key = JSON.stringify(data);
  if (key === lastPresence) return;
  lastPresence = key;
  trackTime = null;
  const cards = data.activities?.map(item => activityCard(item, data.state)) ?? [];
  document.querySelector('#presence').replaceChildren(...(cards.length ? cards : [activityCard(undefined, data.state)]));
  tickTrack();
}
function enableTilt(surface) {
  surface.addEventListener('pointermove', event => {
    if (event.pointerType !== 'mouse' || reduced.matches) return;
    const rect = surface.getBoundingClientRect();
    const x = ((event.clientX - rect.left) / rect.width - .5) * 28;
    const y = ((event.clientY - rect.top) / rect.height - .5) * -28;
    surface.style.setProperty('--rx', y + 'deg');
    surface.style.setProperty('--ry', x + 'deg');
  });
  for (const eventName of ['pointerleave', 'pointercancel']) {
    surface.addEventListener(eventName, () => {
      surface.style.removeProperty('--rx');
      surface.style.removeProperty('--ry');
    });
  }
}

function renderFavorites(tracks) {
  const signature=JSON.stringify(tracks);
  if(signature===lastFavorites)return;
  lastFavorites=signature;
  const cards=tracks.filter(t=>/^https:\/\/open\.spotify\.com\/(?:intl-[a-z]{2}(?:-[a-z]{2})?\/)?track\/[a-zA-Z0-9]{22}(?:[?#]|$)/i.test(t.url)).map(track=>{
    const a=el('a',null,'favorite');external(a,track.url);a.title=track.title+'   '+track.artist;
    const img=el('img');img.alt='';img.src=track.cover;
    img.onerror=()=>{img.onerror=null;img.src='./media/record.svg'};
    const tile=el('div',null,'favorite-tile');
    tile.append(img,el('strong',track.title),el('small',track.artist));
    a.append(tile);return a;
  });
  $('#favorites').replaceChildren(...cards);
}
function poll(task) {
  let busy=false;
  async function run() {
    if(busy || document.hidden)return;
    busy=true;try{await task()}finally{busy=false}
  }
  run();setInterval(run,4000);document.addEventListener('visibilitychange',run);
}

function setupPages() {
  const pages=$('#pages'),sections=[...document.querySelectorAll('.screen')],dots=[...document.querySelectorAll('.dots a')];
  let frame = 0;
  let target = null;
  let lastWheel = -Infinity;
  const stop = () => {
    cancelAnimationFrame(frame);
    target = null;
    pages.style.scrollSnapType = '';
  };
  function go(index) {
    if (target === index) return;
    stop();
    const start = pages.scrollTop;
    const end = sections[index].offsetTop;
    if (reduced.matches || Math.abs(end - start) < 1) {
      pages.scrollTop = end;
      return;
    }
    target = index;
    pages.style.scrollSnapType = 'none';
    const begin = performance.now();
    function step(now) {
      const t = Math.min(1, (now - begin) / 640);
      const progress = 1 - (1 - t) ** 3;
      pages.scrollTop = start + (end - start) * progress;
      if (t < 1) frame = requestAnimationFrame(step);
      else stop();
    }
    frame = requestAnimationFrame(step);
  }
  document.querySelector(".scroll-hint").onclick = event => { event.preventDefault(); go(1); };
  function syncHints(){ sections.forEach(section => section.toggleAttribute('data-resting', Math.abs(pages.scrollTop-section.offsetTop)<8)); }
  pages.addEventListener('scroll',syncHints,{passive:true}); syncHints();
  dots.forEach((dot, index) => {
    dot.onclick = event => { event.preventDefault(); go(index); };
  });
  pages.addEventListener('wheel', event => {
    if (event.ctrlKey || Math.abs(event.deltaX) > Math.abs(event.deltaY) || !event.deltaY) return;
    if (sections.some(section => section.offsetHeight > pages.clientHeight + 2)) return;
    event.preventDefault();
    const now = performance.now();
    const freshGesture = now - lastWheel > 120;
    lastWheel = now;
    if (freshGesture) go(event.deltaY > 0 ? 1 : 0);
  }, { passive: false });
  pages.addEventListener('touchstart', stop, { passive: true });
  document.addEventListener('keydown', event => {
    if (event.altKey || event.ctrlKey || event.metaKey) return;
    const index = { ArrowDown: 1, PageDown: 1, End: 1, ArrowUp: 0, PageUp: 0, Home: 0 }[event.key];
    if (index !== undefined) { event.preventDefault(); go(index); }
  });
  const observer=new IntersectionObserver(entries=>{for(const entry of entries)if(entry.isIntersecting){
    dots.forEach((a,i)=>{if(sections[i]===entry.target)a.setAttribute('aria-current','page');else a.removeAttribute('aria-current')});
  }},{root:pages,threshold:.55});sections.forEach(s=>observer.observe(s));
  if(location.hash==='#musica')go(1);
}

function setupMedia() {
  const video=$('#landscape'),audio=$('#ambience');
  function motion(){if(reduced.matches || document.hidden){video.pause();return}
    if(!video.getAttribute('src'))return;
    video.play().catch(()=>{});
  }
  fetch(profile.backgroundVideo, { method: 'HEAD' }).then(response => { if (response.ok) { video.src = profile.backgroundVideo; motion(); } }).catch(() => {});
  reduced.addEventListener('change',motion);document.addEventListener('visibilitychange',motion);
  fetch(profile.backgroundAudio, { method: 'HEAD' }).then(response => { if (response.ok) { audio.src = profile.backgroundAudio; unlock(); } }).catch(() => {});
  audio.volume = .28;
  function unlock(){if(!audio.getAttribute('src'))return;audio.play().then(()=>{document.removeEventListener('pointerdown',unlock);document.removeEventListener('keydown',unlock)}).catch(()=>{})}
  document.addEventListener('pointerdown',unlock);document.addEventListener('keydown',unlock);
}

async function start() {
  const response=await fetch('./page.html');
  if (!response.ok) throw new Error('Page unavailable');
  $('#app').innerHTML=await response.text();$('#app').setAttribute('aria-busy','false');
  document.querySelectorAll('[data-icon]').forEach(n=>n.innerHTML=icon(n.dataset.icon));
  renderProfile();updateClocks();setInterval(()=>{updateClocks();tickTrack()},1000);
  setupPages();setupMedia();
  document.querySelectorAll('.dev, .social').forEach(enableTilt);
  countView().then(value=>$('#views').textContent=value.toLocaleString('en-US')).catch(()=>$('.views').title='View count unavailable');
  poll(async()=>{try{renderPresence(await getPresence())}catch{renderPresence({state:'error'})}});
  poll(async()=>{try{renderFavorites(await getFavorites())}catch{if(!lastFavorites)$('#favorites').textContent='Favorites unavailable.'}});
}
start().catch(() => { $('#app').textContent = 'Could not load the page.'; });
