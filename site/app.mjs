import { categories, labels, english } from './i18n.mjs';
import { escape as e, filterRecords, localDate, safeUrl, score, sourcesHtml } from './model.mjs';
import { download } from './export.mjs';
import { backend } from './backend.mjs';

const $ = selector => document.querySelector(selector);
const version = new URL(import.meta.url).searchParams.get('v');
const read = async path => {
  const url = new URL(path,document.baseURI);
  if (version) url.searchParams.set('v',version);
  const response = await fetch(url,{signal:AbortSignal.timeout(12000)});
  if (!response.ok) throw new Error(String(response.status));
  return response.json();
};
const main = $('#content');
const dialog = $('#details');
const languageIndex = {de:0,es:1,en:2};
const languageSelector = $('#language');
let lang = 'es';
try {
  const preference = localStorage.getItem('radar-language');
  if (Object.hasOwn(languageIndex,preference)) lang = preference;
} catch { /* The radar can run without browser storage. */ }
const pick = translations => translations?.[languageIndex[lang]] ?? '';
const t = key => (lang === 'en' ? english[key] : pick(labels[key] ?? categories[key])) || key;
const local = value => value && typeof value === 'object' ? value[lang] ?? value.es ?? value.de ?? '' : value ?? '';
const link = (url, name) => safeUrl(url) ? '<a href="' + e(safeUrl(url)) + '" target="_blank" rel="noopener noreferrer">' + e(name) + '</a>' : '';
const groups = [
  [['Entdecken','Explorar','Explore'], ['home','map','trips','fairs','quarries']],
  [['Verzeichnis','Directorio','Directory'], ['associations','institutions','museums','communities','bibliography','research']],
  [['Radar','Radar','Radar'], ['people','contacts','history','sources']]
];
const layers = ['mineralSites','fossilSites','mines','quarryLayer','museums','associations','fairs','trips'];
const privateRoutes = new Set(['people','contacts']);
const renderHeader = (key, subtitle = '') => '<div class="heading"><h1>' + e(t(key)) + '</h1>' + (subtitle ? '<p>' + e(subtitle) + '</p>' : '') + '</div>';
const notice = text => '<p class="notice">' + e(text) + '</p>';
const empty = () => '<p class="empty">' + e(t('empty')) + '</p>';
const dl = fields => '<dl>' + fields.map(([key,value]) => '<dt>' + e(t(key)) + '</dt><dd>' + (value || e(t('unknown'))) + '</dd>').join('') + '</dl>';
const exportButtons = () => ['csv','xlsx','json'].map(format => '<button data-export="' + format + '" aria-label="' + e(t('export') + ' ' + format.toUpperCase()) + '">' + format.toUpperCase() + '</button>').join('');
const options = (values, chosen) => values.map(value => '<option value="' + e(value) + '"' + (chosen === value ? ' selected' : '') + '>' + e(t(value)) + '</option>').join('');
let catalog, api, map, mapLibrary, backendRequest, weeklyRequest, people = [], pageRevision = 0;

function nav(route) {
  $('#nav').innerHTML = groups.map(([group,keys]) => '<p class="nav-group">' + e(pick(group)) + '</p>' + keys.map(key =>
    '<a href="#' + key + '"' + (key === route ? ' aria-current="page"' : '') + '><i aria-hidden="true">' + categories[key][2] + '</i>' + e(t(key)) + '</a>').join('')).join('');
  document.documentElement.lang = lang;
  $('#nav').setAttribute('aria-label',t('navigation'));
  $('#brand-name').textContent = t('brand');
  $('#language-label').textContent = t('language');
  languageSelector.value = lang;
  $('#nav-toggle').textContent = t('menu');
  $('#logout').textContent = t('logout');
  $('#logout').hidden = !api?.active();
  $('#skip').textContent = t('skip');
  $('#privacy-link').textContent = t('privacy');
}
function card(record, kind = record.kind) {
  const tagline = [record.city, kind === 'people' ? t(record.identity) : t(kind)].filter(Boolean).join(' · ');
  return '<article class="card"><span class="tag">' + e(tagline) + '</span><h3>' + e(record.title) + '</h3>' +
    (record.start ? '<p class="cardtime"><time>' + e(record.start) + '</time>' + (record.end !== record.start ? ' – ' + e(record.end) : '') + '</p>' : '') +
    '<p>' + e(local(record.description || record.role || record.specialty)) + '</p><button data-record="' + e(record.id) + '" data-kind="' + kind + '">' + e(t('details')) + '</button></article>';
}
const grid = records => records.length ? '<div class="card-grid">' + records.map(record => card(record)).join('') + '</div>' : empty();
function home() {
  const records = catalog.records;
  const stats = [['associations', records.filter(r=>r.kind==='associations').length], ['museums',records.filter(r=>r.kind==='museums').length], ['map',records.filter(r=>r.layers?.length).length],['sources',catalog.sources.filter(r=>r.enabled).length]];
  const upcoming = records.filter(r=>r.start && r.end >= localDate()).sort((a,b)=>a.start.localeCompare(b.start)).slice(0,3);
  main.innerHTML = '<section class="hero"><div class="hero-copy"><p class="eyebrow">' + e(t('region')) + '</p><h1>' + e(t('title')) + '</h1><p>' + e(t('intro')) +
    '</p><a class="button" href="#map">' + e(t('explore')) + ' ↗</a></div><figure><img src="./ammonite.jpg" alt=""><figcaption>Amaltheus margaritatus · Ernst Haeckel</figcaption></figure></section>' +
    '<section class="metrics">' + stats.map(([key,count])=>'<a class="metric" href="#'+key+'"><strong>'+count+'</strong><span>'+e(t(key))+'</span></a>').join('') +
    '</section><h2>' + e(t('upcoming')) + '</h2>' + grid(upcoming);
}
function directory(records, route) {
  const cities = [...new Set(records.map(r=>r.city).filter(Boolean))].sort((a,b)=>a.localeCompare(b,lang));
  const hasDates = records.some(r=>r.start);
  main.innerHTML = renderHeader(route, route === 'people' ? t('consent') : '') + '<div class="toolbar">' +
    '<label>' + e(t('search')) + '<input id="query" type="search"></label><label>' + e(t('city')) + '<select id="city"><option value="">' + e(t('all')) + '</option>' + options(cities,'') + '</select></label>' +
    (hasDates ? '<label>' + e(t('trips')) + '<select id="dates"><option value="">' + e(t('allDates')) + '</option>' + options(['upcoming','past'],'') + '</select></label>' : '') +
    (route === 'people' ? '<label>' + e(t('identity')) + '<select id="identity"><option value="">' + e(t('all')) + '</option>' + options(['confirmed','historical','unresolved'],'') + '</select></label>' : '') +
    exportButtons() + '</div><p class="count" id="count" role="status"></p><div id="results"></div>';
  let visible = [];
  const update = () => {
    visible = filterRecords(records,{query:$('#query').value,city:$('#city').value,date:$('#dates')?.value,today:localDate()});
    const identity = $('#identity')?.value;
    if (identity) visible = visible.filter(record => record.identity === identity);
    $('#count').textContent = visible.length + ' ' + t('results');
    $('#results').innerHTML = grid(visible);
  };
  main.querySelectorAll('input,select').forEach(input=>input.addEventListener('input',update));
  main.querySelectorAll('[data-export]').forEach(button=>button.onclick=()=>download(visible,button.dataset.export,'radar-'+route));
  update();
}
function openRecord(id, kind) {
  const record = (kind === 'people' ? people : catalog.records).find(row=>row.id === id);
  if (!record) return;
  const person = kind === 'people';
  const fields = [['ID',e(id)],['city',e(record.city)],['verified',e(record.verified)]];
  if (person) {
    for (const key of ['identity','institution','occupation','role','specialty','email','phone','fieldwork','interests','associations','contribution']) {
      fields.push([key,e(key === 'identity' ? t(record[key]) : local(record[key]))]);
    }
    fields.push(['website',link(record.website,t('website'))],['publications',(record.publications||[]).map(item=>link(item.url,item.title)).join('<br>')]);
  }
  if (record.layers?.length) fields.push(['GPS',e(record.lat+', '+record.lon)],['access',e(local(record.access))],['restraint',e(local(record.restriction))],['specimens',e(local(record.specimens))]);
  const scoring = person ? score(record.criteria) : null;
  $('#detail-content').innerHTML = '<div class="dialog-head"><h2 id="detail-title">' + e(record.title) + '</h2><form method="dialog"><button>' + e(t('close')) + '</button></form></div>' +
    (record.start ? '<p>' + e(record.start + (record.end !== record.start ? ' – ' + record.end : '')) + '</p>' : '') +
    (record.description ? '<p>' + e(local(record.description)) + '</p>' : '') +
    (record.photo?.file && /^\.\/photos\/[\w.-]+$/.test(record.photo.file) ? '<img class="portrait" src="'+e(record.photo.file)+'" alt="'+e(record.title)+'"><p>'+e(record.photo.credit)+'</p>' : '') + dl(fields) +
    (scoring ? '<h2>' + e(t('affinity')) + ' · ' + e(scoring.total ?? t('unknown')) + (scoring.total === null ? '' : '/100') + '</h2><p>' + e(t('coverage')) + ' ' + scoring.coverage +
    '%</p><p>' + e(t('consent')) + '</p><ul class="criteria">' + scoring.criteria.map(item=>'<li>' + e(t(item.key)) + ' (' + item.weight + '%) · ' +
      (item.value === null ? e(t('unknown')) : e(item.value + '/100 · ' + local(item.note)) + ' ' + link(item.source,t('sources'))) + '</li>').join('') +
    '</ul>' + (record.identity === 'confirmed' ? '<a class="button" href="#contacts/' + e(id) + '">' + e(t('contacts')) + '</a>' : '') : '') +
    '<h2>' + e(t('sources')) + '</h2>' + (record.sources?.length ? '<ul>' + sourcesHtml(record.sources) + '</ul>' : notice(t('unknown')));
  dialog.showModal();
}
function loadLeaflet() {
  mapLibrary ??= new Promise((resolve,reject)=>{
    const style = document.createElement('link');
    Object.assign(style,{rel:'stylesheet',href:'https://cdn.jsdelivr.net/npm/leaflet@1.9.4/dist/leaflet.css',integrity:'sha256-p4NxAoJBhIIN+hmNHrzRCf9tD/miZyoHS5obTRR9BMY=',crossOrigin:'anonymous'});
    document.head.append(style);
    const script = document.createElement('script');
    Object.assign(script,{src:'https://cdn.jsdelivr.net/npm/leaflet@1.9.4/dist/leaflet.js',integrity:'sha256-20nQCchB9co0qIjJZRGuk2/Z9VM+kNiyxNV1lvTlZBo=',crossOrigin:'anonymous'});
    script.onload=()=>resolve(window.L);
    script.onerror=()=>{ mapLibrary=null; reject(new Error('Leaflet')); };
    document.head.append(script);
  });
  return mapLibrary;
}
async function renderMap(revision) {
  const records = catalog.records.filter(r=>r.layers?.length);
  main.innerHTML = renderHeader('map',t('mapHint')) + '<div class="toolbar" id="map-layers" role="group" aria-label="'+e(t('layers'))+'">' +
    layers.map(key=>'<label class="layer"><input type="checkbox" value="'+key+'" checked> '+e(t(key))+'</label>').join('') +
    '<button id="activate-tiles">'+e(t('activateMap'))+'</button></div><div id="map" aria-label="'+e(t('map'))+'"></div><div id="map-results"></div>';
  const list = $('#map-results');
  let group, L;
  const update = () => {
    const enabled = new Set([...main.querySelectorAll('#map-layers :checked')].map(input=>input.value));
    const visible = records.filter(r=>r.layers.some(layer=>enabled.has(layer)));
    list.innerHTML = grid(visible);
    if (!group) return;
    group.clearLayers();
    for (const r of visible) {
      const marker = L.marker([r.lat,r.lon],{ title:r.title, alt:r.title, icon:L.divIcon({className:'map-pin',html:'<span aria-hidden="true">◆</span>',iconSize:[32,32],iconAnchor:[16,16]}) }).addTo(group);
      const popup = document.createElement('div');
      popup.innerHTML = '<strong>' + e(r.title) + '</strong><p>' + e(local(r.access)) + '</p><button data-record="' + e(r.id) + '" data-kind="' + e(r.kind) + '">' + e(t('details')) + '</button>';
      marker.bindPopup(popup);
    }
    if (visible.length) map.fitBounds(group.getBounds(),{maxZoom:12,padding:[35,35]});
  };
  $('#map-layers').addEventListener('change',update);
  update();
  $('#activate-tiles').onclick = async event => {
    const button = event.currentTarget;
    button.disabled = true;
    try {
      L = await loadLeaflet();
      if (revision !== pageRevision) return;
      map = L.map('map',{scrollWheelZoom:false}).setView([53.55,9.99],9);
      L.tileLayer('https://tile.openstreetmap.org/{z}/{x}/{y}.png',{maxZoom:19,attribution:'&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a>'}).addTo(map);
      group = L.featureGroup().addTo(map);
      update();
      button.remove();
    } catch {
      if (revision !== pageRevision) return;
      $('#map').innerHTML = notice(t('leafletError'));
      button.disabled = false;
    }
  };
}
function signIn(route) {
  main.innerHTML = renderHeader(route) + '<section class="panel"><h2>' + e(t('secure')) + '</h2>' + (!api ? notice(t('backendMissing')) :
    '<form id="login"><div class="form-grid"><label>' + e(t('email')) + '<input type="email" name="email" autocomplete="username" required></label><label>' + e(t('password')) +
    '<input type="password" name="password" autocomplete="current-password" required></label></div><button class="primary">'+e(t('login'))+'</button><p class="error" role="status"></p></form>') + '</section>';
  const form = $('#login');
  if (!form) return;
  form.onsubmit = async event => {
    event.preventDefault();
    const data = new FormData(form), button = form.querySelector('button');
    button.disabled = true;
    try { await api.login(data.get('email'),data.get('password')); await routePage(); }
    catch { form.querySelector('.error').textContent=t('authError'); }
    finally { button.disabled=false; }
  };
}
function renderContacts(contacts, selected) {
  const eligible = people.filter(row=>row.identity === 'confirmed');
  const person = eligible.some(row=>row.id===selected) ? selected : eligible[0]?.id;
  main.innerHTML = renderHeader('contacts',t('consent'));
  if (!person) { main.innerHTML += empty(); return; }
  const savedContacts = new Map(contacts.map(row=>[row.person_id,row]));
  const record = savedContacts.get(person) ?? {};
  const tracked = eligible.filter(row=>savedContacts.has(row.id));
  if (tracked.length) {
    main.insertAdjacentHTML('beforeend','<section class="panel"><details><summary>'+e(t('tracked'))+' ('+tracked.length+')</summary><ul class="follow-up-list">'+
      tracked.map(row=>{
        const contact=savedContacts.get(row.id);
        return '<li><a href="#contacts/'+e(row.id)+'">'+e(row.title)+'</a> · '+e(t(contact.state))+' · '+e(t(contact.willingness))+'</li>';
      }).join('')+'</ul></details></section>');
  }
  main.insertAdjacentHTML('beforeend','<section class="panel"><form id="contact"><div class="form-grid"><label>' + e(t('person')) +
    '<select name="person">' + eligible.map(row=>'<option value="'+e(row.id)+'"'+(row.id===person?' selected':'')+'>'+e(row.title)+'</option>').join('') +
    '</select></label><label>' + e(t('status')) + '<select name="state">' + options(['new','contacted','replied'],record.state ?? 'new') +
    '</select></label><label>' + e(t('willingness')) + '<select name="willingness">' + options(['undecided','yes','no'],record.willingness ?? 'undecided') +
    '</select></label></div><div class="form-grid">' + ['meetings','replies','next','notes'].map(key=>'<label>' + e(t(key)) + '<textarea name="'+key+'" maxlength="4000">'+e(record[key]??'')+'</textarea></label>').join('') +
    '</div><button class="primary">'+e(t('save'))+'</button> ' + (record.person_id ? '<button id="remove" type="button">'+e(t('remove'))+'</button>' : '') +
    '<p role="status" id="save-status"></p></form></section><div class="toolbar">'+exportButtons()+'</div>');
  const form = $('#contact');
  form.elements.person.onchange = event=>{ location.hash='contacts/'+event.target.value; };
  form.onsubmit = async event => {
    event.preventDefault();
    const data = Object.fromEntries(new FormData(form));
    delete data.person;
    const button = form.querySelector('button');
    button.disabled = true;
    try {
      await api.save({ ...data, owner_id:api.user(), person_id:person });
      const fresh = await api.contacts();
      if (!form.isConnected) return;
      renderContacts(fresh,person);
      $('#save-status').textContent=t('saved');
    } catch { if (form.isConnected) $('#save-status').textContent=t('loadError'); }
    finally { button.disabled=false; }
  };
  if ($('#remove')) $('#remove').onclick = async event => {
    if (!confirm(t('removeConfirm'))) return;
    const button = event.currentTarget;
    button.disabled = true;
    try { await api.remove(person); await routePage(); }
    catch { if (form.isConnected) $('#save-status').textContent=t('loadError'); }
    finally { button.disabled=false; }
  };
  main.querySelectorAll('[data-export]').forEach(button=>button.onclick=()=>download(contacts,button.dataset.export,'radar-private-contacts'));
}
async function renderSources(revision) {
  main.innerHTML = renderHeader('sources') + '<section class="panel"><h2>' + e(t('priority')) +
    '</h2><p>' + e(catalog.coverage.join(' · ')) + '</p></section><div class="toolbar"><a class="button" href="https://github.com/primitivo-carranza/mineralogie-radar/blob/main/site/data/catalog.json">' + e(t('editSource')) + '</a></div><div class="card-grid">' +
    catalog.sources.map(s=>'<article class="card"><span class="tag">'+e(t(s.category))+' · '+e(t(s.enabled?'active':'inactive'))+'</span><h3>'+link(s.url,s.name)+'</h3></article>').join('')+'</div>';
  if (!api?.active()) return;
  const queue = await api.review();
  if (revision !== pageRevision) return;
  main.insertAdjacentHTML('beforeend','<section class="panel"><h2>'+e(t('review'))+'</h2>'+
    (queue.length ? '<ul>'+queue.map(item=>'<li>'+link(item.url,item.title)+' · '+e(item.detected_at.slice(0,10))+'</li>').join('')+'</ul>' : empty())+'</section>');
}
function weeklySummary(week) {
  if (lang==='es') return '<p>'+e(week.summary)+'</p>';
  const accessible=week.health.filter(row=>row.status>=200&&row.status<300).length;
  const title=pick(['Erreichbare öffentliche Quellen','Fuentes públicas accesibles','Accessible public sources']);
  const kinds={candidate:'people',trip:'trips',event:'events',fair:'fairs',site:'map',publication:'publications'};
  const counts=Object.entries(kinds).map(([key,label])=>t(label)+' '+(week.counts?.[key]??0)).join(' · ');
  return '<p>'+e(title)+' '+accessible+'/'+week.health.length+'</p><p>'+e(counts)+'</p><details><summary>'+e(t('originalReport'))+
    '</summary><p lang="es">'+e(week.summary)+'</p></details>';
}
async function renderHistory(revision) {
  main.innerHTML = renderHeader('history') + '<section class="panel">' + catalog.history.map(item=>'<p><time>'+e(item.date)+'</time> · '+e(local(item.description))+'</p>').join('') + '</section>';
  weeklyRequest ??= read('./data/weekly.json').catch(()=>null);
  const weekly = await weeklyRequest;
  if (revision !== pageRevision) return;
  if (weekly) main.insertAdjacentHTML('beforeend','<section class="panel"><h2>'+e(t('weekly'))+'</h2>' +
    (weekly.history ?? [weekly]).map(week=>'<details><summary>'+e(week.date)+'</summary>'+weeklySummary(week)+
      '<ul>'+week.health.map(row=>'<li>'+link(row.url,new URL(row.url).hostname + new URL(row.url).pathname)+' · '+e(row.status || t('noResponse'))+'</li>').join('')+'</ul></details>').join('')+'</section>');
  if (api?.active()) {
    const items = await api.history();
    if (revision !== pageRevision) return;
    const actions = {INSERT:'inserted',UPDATE:'updated',DELETE:'deleted'};
    main.insertAdjacentHTML('beforeend','<section class="panel"><h2>'+e(t('contacts'))+'</h2>'+items.map(item=>'<p>'+e(item.occurred_at.slice(0,19))+' · '+e(item.person_id)+' · '+e(t(actions[item.action]))+'</p>').join('')+'</section>');
  }
}
function privacy() {
  const paragraphs = lang === 'en' ? [
    'The catalog provides public information with links to the original sources. Your browser saves your language preference.',
    'When you activate the map, your browser requests resources from jsDelivr and map tiles from OpenStreetMap. The private area uses Supabase Auth and keeps your session only while the page is open.',
    'Only the owner can access their follow-up records and exports. Candidate profiles are shared only with authorized accounts.',
    'Illustration: Amaltheus margaritatus, Ernst Haeckel, Kunstformen der Natur (plate 44). Public domain.'
  ] : lang === 'es' ? [
    'El catálogo ofrece información pública con enlaces a las fuentes originales. La preferencia de idioma se guarda en tu navegador.',
    'Al activar el mapa, el navegador solicita recursos a jsDelivr y teselas a OpenStreetMap. El área privada usa Supabase Auth y conserva la sesión solo mientras la página siga abierta.',
    'Los registros de seguimiento y sus exportaciones están reservados a su titular. Las fichas de candidatos se comparten solo entre cuentas autorizadas.',
    'Ilustración: Amaltheus margaritatus, Ernst Haeckel, Kunstformen der Natur (lám. 44). Dominio público.'
  ] : [
    'Der Katalog enthält öffentlich verfügbare Informationen mit Links zu den Originalquellen. Die Sprachwahl wird im Browser gespeichert.',
    'Nach Aktivierung der Karte lädt der Browser Ressourcen von jsDelivr und Kartenkacheln von OpenStreetMap. Der geschützte Bereich nutzt Supabase Auth und hält die Sitzung nur in der geöffneten Seite.',
    'Kontaktverfolgung und ihre Exporte stehen nur dem jeweiligen Kontoinhaber zur Verfügung. Kandidatenprofile sind für freigeschaltete Konten sichtbar.',
    'Illustration: Amaltheus margaritatus, Ernst Haeckel, Kunstformen der Natur (Tafel 44). Gemeinfrei.'
  ];
  main.innerHTML = renderHeader('privacy') + '<section class="panel legal">' + paragraphs.map(p=>'<p>'+e(p)+'</p>').join('') +
    '<p>'+link('https://commons.wikimedia.org/wiki/File:Haeckel_Amaltheus_margaritatus.jpg','Wikimedia Commons')+'</p></section>';
}
async function routePage() {
  if (!catalog) return;
  const revision = ++pageRevision;
  if (dialog.open) dialog.close();
  if (map) { map.remove(); map=null; }
  const [requested, person] = location.hash.slice(1).split('/');
  const route = requested && Object.hasOwn(categories,requested) ? requested : 'home';
  nav(route);
  try {
    if (route === 'home') home();
    else if (route === 'map') await renderMap(revision);
    else if (route === 'sources') await renderSources(revision);
    else if (route === 'history') await renderHistory(revision);
    else if (route === 'privacy') privacy();
    else if (privateRoutes.has(route)) {
      if (api === undefined) {
        main.innerHTML = renderHeader(route) + notice(t('loading'));
        backendRequest ??= read('./config.json').then(backend).catch(()=>null);
        api = await backendRequest;
        if (revision !== pageRevision) return;
        nav(route);
      }
      if (!api?.active()) { signIn(route); return; }
      main.innerHTML = renderHeader(route);
      const [profiles, contacts] = await Promise.all([api.people(),route === 'contacts' ? api.contacts() : []]);
      if (revision !== pageRevision) return;
      people = profiles.map(({id,profile})=>({...profile,id,kind:'people'}));
      if (route === 'people') directory(people,route);
      else renderContacts(contacts,person);
    } else {
      const records = catalog.records.filter(r=>r.kind === route || (route==='trips' && r.start) || (route==='institutions' && r.kind==='research'));
      directory(records,route);
    }
  } catch { if (revision === pageRevision) main.insertAdjacentHTML('beforeend',notice(t('loadError'))); }
}
$('#nav-toggle').onclick = event => {
  const open = $('#navigation').classList.toggle('open');
  event.currentTarget.setAttribute('aria-expanded',String(open));
};
$('#skip').onclick = event => { event.preventDefault(); main.focus(); };
languageSelector.onchange = () => {
  lang = languageSelector.value;
  try { localStorage.setItem('radar-language',lang); } catch { /* Language persists for the open page. */ }
  routePage();
};
main.addEventListener('click',event=>{
  const button = event.target.closest('[data-record]');
  if (button) openRecord(button.dataset.record,button.dataset.kind);
});
$('#logout').onclick = () => {
  people=[];
  void api.logout().catch(()=>{});
  void routePage();
};
window.addEventListener('hashchange',()=>{
  $('#navigation').classList.remove('open');
  $('#nav-toggle').setAttribute('aria-expanded','false');
  if (catalog) void routePage().then(()=>main.focus());
});
nav(location.hash.slice(1).split('/')[0] || 'home');
try {
  catalog=await read('./data/catalog.json');
  await routePage();
} catch {
  main.innerHTML=notice(t('loadError'))+'<button id="retry-start">'+e(t('retry'))+'</button>';
  $('#retry-start').onclick = () => location.reload();
}
