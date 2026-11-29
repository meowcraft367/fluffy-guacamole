const origin = 'https://v2.dramafren.org';
const archive = `${origin}/series/`;
const $ = id => document.getElementById(id);
let generation = 0;
let current = [];

function route() {
  return new URLSearchParams(location.hash.slice(1));
}

function updateRoute(values) {
  const params = route();
  for (const [key, value] of Object.entries(values)) {
    if (value == null || value === '') params.delete(key);
    else params.set(key, String(value));
  }
  history.pushState(null, '', '#' + params);
}

function archivePage(url) {
  const address = new URL(url || archive, archive);
  if (address.origin !== origin || !/^\/series(?:\/page\/\d+)?\/?$/.test(address.pathname)) return archive;
  return address.href;
}

function parsePage(html, base) {
  const doc = new DOMParser().parseFromString(html, 'text/html');
  const cards = new Map();
  for (const link of doc.querySelectorAll('a[href]')) {
    const target = new URL(link.getAttribute('href'), base);
    if (target.origin !== origin || !/^\/series\/[^/]+\/?$/.test(target.pathname)) continue;
    const card = link.closest('article, .bsx, .bs, .series-card') || link;
    const text = card.textContent.replace(/\s+/g, ' ').trim();
    const heading = card.querySelector('h2,h3,h4,[class*="title"]');
    const image = card.querySelector('img');
    const title = (heading?.textContent || image?.alt || text)
      .replace(/^Completed\s*/i, '').replace(/\s*[-–—]\s*EP\s*\d+.*$/i, '').trim();
    if (!title) continue;
    cards.set(target.href, {
      url: target.href,
      title,
      status: /\bcompleted\b/i.test(text) ? 'Completed' : '',
      latestEpisode: Number(text.match(/\bEP\s*(\d+)\b/i)?.[1]) || 0,
      image: image?.getAttribute('data-src') || image?.getAttribute('data-lazy-src') || image?.getAttribute('src')
        ? new URL(image.getAttribute('data-src') || image.getAttribute('data-lazy-src') || image.getAttribute('src'), base).href : ''
    });
  }
  const links = [...doc.querySelectorAll('a[href]')];
  const findPage = pattern => links.find(link => pattern.test(link.textContent.trim()))?.getAttribute('href');
  return {
    items: [...cards.values()],
    next: findPage(/^(?:Next\s*[»›→]?|[»›])$/i),
    previous: findPage(/^(?:[«‹←]\s*)?Previous$|^[«‹]$/i)
  };
}

async function loadCatalog(url = route().get('page') || archive, query = route().get('q') || '') {
  const id = ++generation;
  $('watch').hidden = true;
  $('library').hidden = false;
  $('status').textContent = 'Loading completed dramas…';
  $('catalog').replaceChildren();
  $('pages').hidden = true;
  try {
    const address = archivePage(url);
    const response = await fetch(address, { headers: { Accept: 'text/html' } });
    if (!response.ok) throw new Error('Drama catalog could not be loaded.');
    const page = parsePage(await response.text(), address);
    if (id !== generation) return;
    current = page.items.filter(item => !query || item.title.toLowerCase().includes(query.toLowerCase()));
    $('status').textContent = current.length ? '' : 'No matching dramas found.';
    const grid = $('catalog');
    for (const item of current) grid.append(makeCard(item));
    $('previous').disabled = !page.previous;
    $('next').disabled = !page.next;
    $('pages').hidden = !page.previous && !page.next;
    $('previous').onclick = () => navigate(page.previous, query);
    $('next').onclick = () => navigate(page.next, query);
    if (!url && !query) updateRoute({ page: address });
  } catch {
    if (id === generation) $('status').textContent = 'The catalog could not be loaded. Check your connection and try again.';
  }
}

function navigate(url, query) {
  const target = archivePage(url);
  updateRoute({ page: target, q: query });
  loadCatalog(target, query);
}

function makeCard(item) {
  const card = document.createElement('button');
  card.className = 'card';
  card.type = 'button';
  const poster = document.createElement('span');
  poster.className = 'poster';
  const image = document.createElement('img');
  image.loading = 'lazy';
  image.alt = '';
  image.src = item.image;
  image.onerror = () => image.remove();
  poster.append(image);
  const copy = document.createElement('span');
  copy.className = 'card-copy';
  const title = document.createElement('span');
  title.className = 'card-title';
  title.textContent = item.title;
  const meta = document.createElement('span');
  meta.className = 'card-meta';
  meta.innerHTML = '<span class="status-tag">Completed</span>' + (item.latestEpisode ? ` <span>Episode ${item.latestEpisode}</span>` : '');
  copy.append(title, meta);
  card.append(poster, copy);
  card.onclick = () => openSeries(item);
  return card;
}

async function getSeries(url) {
  const pageUrl = new URL(url);
  if (pageUrl.origin !== origin || !/^\/series\/[^/]+\/?$/.test(pageUrl.pathname)) throw new Error('Invalid series.');
  const response = await fetch(pageUrl);
  if (!response.ok) throw new Error('This series could not be loaded.');
  const doc = new DOMParser().parseFromString(await response.text(), 'text/html');
  const links = [...doc.querySelectorAll('a[href]')].flatMap(link => {
    const match = link.textContent.trim().match(/^EP(?:ISODE)?\s*(\d{1,3})\b/i);
    const url = new URL(link.getAttribute('href'), pageUrl);
    return match && url.origin === origin && url.pathname.startsWith('/watch/') ? [{number:Number(match[1]), url:url.href}] : [];
  });
  const unique = [...new Map(links.map(item => [item.number,item])).values()].sort((a,b)=>a.number-b.number);
  if (unique.length) return unique;
  const single = pageUrl.pathname.replace(/^\/series\//,'/watch/');
  return [{number:1,url:new URL(single,pageUrl).href}];
}

async function openSeries(item, selected) {
  const id = ++generation;
  $('library').hidden = true;
  $('watch').hidden = false;
  $('title').textContent = item.title;
  $('episodes').replaceChildren();
  $('play-status').textContent = 'Loading episodes…';
  try {
    const episodes = await getSeries(item.url);
    if (id !== generation) return;
    $('title').textContent = new DOMParser().parseFromString(await (await fetch(item.url)).text(), 'text/html').querySelector('h1')?.textContent || item.title;
    for (const episode of episodes) {
      const button = document.createElement('button');
      button.type = 'button'; button.textContent = episode.number;
      button.setAttribute('aria-label','Episode '+episode.number);
      button.onclick = () => playEpisode(episode, id);
      $('episodes').append(button);
    }
    await playEpisode(episodes.find(ep=>ep.number===selected) || episodes[0],id);
  } catch (error) { $('play-status').textContent = error.message; }
}

async function playEpisode(episode,id) {
  $('play-status').textContent = 'Loading episode '+episode.number+'…';
  for (const button of $('episodes').children) button.toggleAttribute('aria-current',Number(button.textContent)===episode.number);
  try {
    const response = await fetch(episode.url);
    if (!response.ok) throw new Error();
    const doc = new DOMParser().parseFromString(await response.text(),'text/html');
    const frames = [...doc.querySelectorAll('iframe')].map(frame=>frame.getAttribute('data-src')||frame.getAttribute('src')).filter(Boolean).map(src=>new URL(src,episode.url)).filter(url=>url.protocol==='https:');
    const player=$('player'); player.replaceChildren();
    if (!frames.length) throw new Error();
    const frame=document.createElement('iframe'); frame.title='Episode video'; frame.allow='fullscreen; autoplay; encrypted-media; picture-in-picture'; frame.allowFullscreen=true; frame.src=frames[0]; player.append(frame);
    $('play-status').textContent='Episode '+episode.number;
  } catch { if(id===generation) $('play-status').textContent='The video provider did not allow this episode to load here.'; }
}

window.addEventListener('hashchange',()=>{
  const params=route();
  if(params.has('series')) {
    const item={url:params.get('series'),title:params.get('title')||''};
    openSeries(item,Number(params.get('ep'))||undefined);
  } else loadCatalog(params.get('page')||archive,params.get('q')||'');
});
$('search').onsubmit=event=>{event.preventDefault();navigate(route().get('page')||archive,$('query').value.trim());updateRoute({q:$('query').value.trim()});};
$('brand').onclick=event=>{event.preventDefault();location.hash='completed';loadCatalog(archive,'');};
loadCatalog();
