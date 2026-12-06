import { createHash } from 'node:crypto';
import { readFile, mkdir, writeFile } from 'node:fs/promises';
import { localDate, normalize } from '../site/model.mjs';
import { backend } from '../site/backend.mjs';

const root = new URL('../', import.meta.url);
const read = async url => JSON.parse(await readFile(url,'utf8'));
const linkPattern = /<a\b[^>]*\bhref\s*=\s*(?:"([^"]+)"|'([^']+)')[^>]*>([\s\S]*?)<\/a>/gi;
const hash = text => createHash('sha256').update(text).digest('hex');
const textOnly = text => text.replace(/<!--[^]*?-->|<(script|style)\b[^>]*>[^]*?<\/\1>/gi,' ').replace(/<[^>]*>/g,' ')
  .replace(/&(amp|quot|nbsp|auml|ouml|uuml|szlig|Auml|Ouml|Uuml);/g,(_,name)=>({amp:'&',quot:'"',nbsp:' ',auml:'ä',ouml:'ö',uuml:'ü',szlig:'ß',Auml:'Ä',Ouml:'Ö',Uuml:'Ü'})[name])
  .replace(/\s+/g,' ').trim();
const classify = (url, label, category) => {
  const path = new URL(url).pathname;
  const hay = normalize(path + ' ' + label);
  if (category==='people' && /\/(mitarbeiter|personen|employees|mitarbeitende)\/(?!arbeitsgruppe)[^/]+\.html$/.test(path) && /\p{L}+\s+\p{L}+/u.test(label)) return 'candidate';
  if (/geotop|fundort|locality|kalkgrube|steinbruch/.test(hay)) return 'site';
  if (/\bmesse\b|mineralienborse|kongress|tagung|gem show/.test(hay)) return 'fair';
  if (/exkursion|field trip|excursion/.test(hay)) return 'trip';
  if (/\/(veranstaltungen|events)\/[^/]+\/?$/.test(path) || /vortrag|treffen/.test(hay)) return 'event';
  if (/publikation|journal|wissenschaft|\/doi\//.test(hay)) return 'publication';
  return null;
};
function canonical(url) {
  const value = new URL(url);
  value.hash = '';
  for (const key of [...value.searchParams.keys()]) if (/^(utm_|fbclid|gclid)/.test(key)) value.searchParams.delete(key);
  value.searchParams.sort();
  return value.href;
}
function candidateKey(title) {
  const clean = normalize(title).replace(/\b(?:prof|dr|habil|phd)\b\.?/g,' ').replace(/[^\p{L}, -]/gu,' ').trim();
  const parts = clean.split(',').map(part=>part.trim()).filter(Boolean);
  if (parts.length === 2) parts.reverse();
  return parts.join(' ').replace(/\s+/g,' ');
}
export function knownCandidate(item, candidates) {
  const key = candidateKey(item.title);
  const host = new URL(item.url).hostname.replace(/^www\./,'');
  return candidates.some(person => key === candidateKey(person.title)
    && person.sources?.some(url => new URL(url).hostname.replace(/^www\./,'') === host));
}
export function extractLinks(html, base, category) {
  const items = new Map();
  for (const match of html.matchAll(linkPattern)) {
    const title = textOnly(match[3]);
    if (title.length < 6 || title.length > 200) continue;
    try {
      const url = canonical(new URL((match[1]||match[2]).replaceAll('&amp;','&'),base));
      if (!url.startsWith('https://') || new URL(url).hostname !== new URL(base).hostname || url === canonical(base)) continue;
      const kind = classify(url,title,category);
      if (kind) items.set(url,{url,title,kind});
    } catch { /* malformed links are ignored */ }
  }
  return [...items.values()].slice(0,40);
}
async function fetchPage(url) {
  const res = await fetch(url,{headers:{'User-Agent':'MineralogieRadar/1.0 (+https://github.com/primitivo-carranza/mineralogie-radar)'},signal:AbortSignal.timeout(14000)});
  if (!res.ok) return { status:res.status, url:res.url, text:'' };
  const textual = /html|json|text|xml/.test(res.headers.get('content-type')||'');
  if (!textual) { await res.body?.cancel(); return {status:res.status,url:res.url,text:''}; }
  const reader = res.body.getReader(), decoder = new TextDecoder();
  let bytes=0, text='';
  try {
    while (bytes < 1_000_000) {
      const part = await reader.read();
      if (part.done) break;
      bytes += part.value.length;
      text += decoder.decode(part.value,{stream:true});
    }
    text += decoder.decode();
  } finally { await reader.cancel(); }
  return { status:res.status,url:res.url,text };
}
async function readCandidates() {
  const config = {
    supabaseUrl:process.env.RADAR_SUPABASE_URL,
    supabasePublishableKey:process.env.RADAR_SUPABASE_PUBLISHABLE_KEY
  };
  if (config.supabaseUrl || config.supabasePublishableKey || process.env.RADAR_WATCH_EMAIL || process.env.RADAR_WATCH_PASSWORD) {
    const api = backend(config);
    if (!api || !process.env.RADAR_WATCH_EMAIL || !process.env.RADAR_WATCH_PASSWORD) return { candidates:[], mode:'configuración incompleta' };
    try {
      await api.login(process.env.RADAR_WATCH_EMAIL,process.env.RADAR_WATCH_PASSWORD);
      return {candidates:(await api.people()).map(row=>row.profile),mode:'Supabase', api};
    } catch {
      await api.logout().catch(()=>{});
      return {candidates:[],mode:'Supabase inaccesible'};
    }
  }
  try { return {candidates:await read(new URL('private/candidates.json',root)),mode:'base local'}; }
  catch { return {candidates:[],mode:'sin base de candidatos conectada'}; }
}
const dateOffset = (date, days) => new Date(Date.parse(date) + days*86_400_000).toISOString().slice(0,10);
async function crossref(today) {
  const query = new URLSearchParams({filter:'from-index-date:'+dateOffset(today,-7),rows:'20',select:'DOI,title,type', 'query.bibliographic':'mineralogy palaeontology Germany Hamburg Schleswig Holstein'});
  const response = await fetchPage('https://api.crossref.org/works?'+query);
  if (response.status !== 200) return {status:response.status,items:[]};
  const items = JSON.parse(response.text).message.items.flatMap(row=> {
    if (!row.DOI || !row.title?.[0] || !['journal-article','dissertation','proceedings-article'].includes(row.type)) return [];
    return [{url:'https://doi.org/'+row.DOI.toLowerCase(),title:textOnly(row.title[0]),kind:'publication'}];
  });
  return {status:response.status,items};
}
async function run() {
  const output = new URL(process.argv.includes('--publish') ? 'site/data/' : 'reports/',root);
  const reported = await read(new URL('site/data/weekly.json',root)).catch(()=>null);
  const previous = await read(new URL('watch-state.json',output)).catch(()=>({hashes:{},seen:[]}));
  const catalog = await read(new URL('site/data/catalog.json',root));
  const {candidates,mode,api} = await readCandidates();
  const today = localDate();
  const candidateSources = [...new Set(candidates.flatMap(person=>person.sources??[]))];
  const known = new Set([...catalog.records.flatMap(row=>row.sources),...candidateSources].map(canonical));
  const batch = new Map();
  for (const source of catalog.sources.filter(row=>row.enabled && row.id!=='crossref')) batch.set(source.url,{...source,watch:true,public:true});
  for (const url of catalog.records.flatMap(row=>row.sources)) if (!batch.has(url)) batch.set(url,{url,watch:false,public:true});
  for (const url of candidateSources) if (!batch.has(url)) batch.set(url,{url,watch:false,public:false});
  const health = [], observations = [], hashes = {}, statuses = new Map(), pending = [...batch.values()];
  const worker = async () => {
    while (pending.length) {
      const source = pending.shift();
      let status = 0, changed = false;
      try {
        const response = await fetchPage(source.url);
        status = response.status;
        if (source.watch && response.text) {
          const links = extractLinks(response.text,response.url,source.category);
          hashes[source.id] = hash(JSON.stringify(links));
          changed = !!previous.hashes[source.id] && previous.hashes[source.id] !== hashes[source.id];
          observations.push(...links.map(item=>({...item,source:source.id})));
        }
      } catch { /* transient failures remain unverified */ }
      statuses.set(source.url,status);
      if (source.public) health.push({url:source.url,status,changed});
    }
  };
  await Promise.all(Array.from({length:5},worker));
  try {
    const research = await crossref(today);
    health.push({url:'https://api.crossref.org/works',status:research.status,changed:false});
    observations.push(...research.items.map(item=>({...item,source:'crossref'})));
  } catch { health.push({url:'https://api.crossref.org/works',status:0,changed:false}); }
  health.sort((a,b)=>a.url.localeCompare(b.url));
  const seen = new Set(previous.seen);
  const firstInRun = new Set(), fresh = [];
  for (const item of observations) {
    const url = canonical(item.url), key = hash(url);
    if (item.kind === 'candidate' && knownCandidate(item,candidates)) continue;
    if (!known.has(url) && !seen.has(key) && !firstInRun.has(key)) fresh.push(item);
    firstInRun.add(key);
  }
  const verified = candidates.filter(p=>p.sources?.some(url=>statuses.get(url)>=200 && statuses.get(url)<300)).length;
  const counts = Object.fromEntries(['candidate','trip','event','fair','site','publication'].map(key=>[key,fresh.filter(item=>item.kind===key).length]));
  const good = health.filter(row=>row.status>=200 && row.status<300).length;
  const newCandidates = fresh.filter(item=>item.kind==='candidate');
  let queueStatus = '';
  if (api) {
    try {
      const added = newCandidates.length ? await api.queue(newCandidates.map(item=>({url:item.url,title:item.title,source_id:item.source}))) : [];
      queueStatus = ' Perfiles incorporados a la cola privada: '+added.length+'.';
    } catch {
      queueStatus = ' Cola privada inaccesible. Se reintentará la incorporación de perfiles.';
      for (const item of newCandidates) firstInRun.delete(hash(canonical(item.url)));
    } finally { await api.logout().catch(()=>{}); }
  } else if (process.argv.includes('--publish')) {
    for (const item of newCandidates) firstInRun.delete(hash(canonical(item.url)));
  }
  const summary = 'Fuentes públicas accesibles: '+good+'/'+health.length+
    '. Enlaces nuevos para revisión: '+counts.candidate+' perfiles, '+counts.trip+' excursiones, '+counts.event+' eventos, '+counts.fair+
    ' ferias, '+counts.site+' lugares y '+counts.publication+' publicaciones. '+verified+'/'+candidates.length+
    ' fichas con al menos una fuente accesible ('+mode+'). Accesibilidad y coincidencias automáticas pendientes de revisión editorial.'+queueStatus;
  await mkdir(output,{recursive:true});
  const priority = item => {
    const text = normalize(item.title + ' ' + item.url);
    const city = catalog.coverage.findIndex(place=>text.includes(normalize(place)));
    return city < 0 ? catalog.coverage.length : city;
  };
  fresh.sort((a,b)=>priority(a)-priority(b)||a.title.localeCompare(b.title));
  const week = {date:today,summary,counts,health};
  const history = [week,...(reported?.history??[]).filter(row=>row.date!==today)].slice(0,26);
  const write = (target,data) => writeFile(new URL(target,output),JSON.stringify(data,null,2)+'\n');
  await write('weekly.json',{...week,history});
  if (good > 0) await write('watch-state.json',{hashes:{...previous.hashes,...hashes},seen:[...new Set([...seen,...firstInRun])].slice(-8000)});
  // Candidate URLs and names stay out of public artifacts. Only their aggregate counts are published.
  await write('review-public.json',fresh.filter(item=>item.kind!=='candidate'));
  if (!process.argv.includes('--publish')) {
    await mkdir(new URL('private/',root),{recursive:true});
    await writeFile(new URL('private/review-candidates.json',root),JSON.stringify(newCandidates,null,2)+'\n');
  }
  console.log(summary);
  if (!good) process.exitCode = 1;
}
if (process.argv[1]?.replaceAll('\\','/').endsWith('/watch.mjs')) await run();
