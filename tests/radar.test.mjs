import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { filterRecords, score, weights, localDate, safeUrl, sourcesHtml } from '../site/model.mjs';
import { csv, workbook } from '../site/export.mjs';
import { backend } from '../site/backend.mjs';
import { categories, labels, english } from '../site/i18n.mjs';
import { extractLinks, knownCandidate } from '../scripts/watch.mjs';
const catalog = JSON.parse(await readFile(new URL('../site/data/catalog.json',import.meta.url)));
test('public IDs, references, source registry, metadata and coordinates are consistent', () => {
  const ids = new Set(catalog.records.map(r=>r.id));
  assert.equal(ids.size,catalog.records.length);
  assert.equal(new Set(catalog.records.map(r=>[r.kind,r.title,r.city].join('|'))).size,ids.size);
  assert.equal(new Set(catalog.sources.map(r=>r.id)).size,catalog.sources.length);
  assert.equal(new Set(catalog.sources.map(r=>r.url)).size,catalog.sources.length);
  for (const [from,to] of catalog.relations) assert.ok(ids.has(from)&&ids.has(to)&&from!==to);
  for (const r of catalog.records) {
    assert.ok(r.title && r.description.de && r.description.es && r.description.en && r.sources.length);
    assert.ok(r.sources.every(safeUrl));
    assert.match(r.verified,/^\d{4}-\d{2}-\d{2}$/);
    if (r.start) assert.ok(r.start<=r.end);
    if (r.layers) {
      assert.ok(Number.isFinite(r.lat)&&Math.abs(r.lat)<=90&&Number.isFinite(r.lon)&&Math.abs(r.lon)<=180);
      assert.ok(r.access.es&&r.access.de&&r.restriction.es&&r.restriction.de&&r.specimens.es&&r.specimens.de);
      assert.ok(r.access.en&&r.restriction.en&&r.specimens.en);
    }
    for (const key of ['profile','criteria','email','phone','meetings','notes','willingness']) assert.ok(!(key in r));
  }
});
test('every interface label and route has a translation in all three languages', () => {
  for (const [key, translations] of Object.entries({...categories,...labels})) {
    assert.ok(translations[0]&&translations[1]&&english[key],key);
  }
});
test('unknown scoring evidence stays unknown without inflating the result', () => {
  assert.equal(Object.values(weights).reduce((a,b)=>a+b),100);
  assert.equal(score().total,null);
  const known = {value:100,source:'https://example.org/',note:'Proof'};
  const partial = score({field:known,affinity:{...known,source:'javascript:alert(1)'},science:{...known,value:50}});
  assert.equal(partial.coverage,35);
  assert.equal(partial.total,30);
  assert.equal(partial.criteria.find(x=>x.key==='affinity').value,null);
});
test('combined search, city and date filtering uses Berlin calendar dates', () => {
  assert.equal(localDate(new Date('2027-06-26T22:01:00Z')),'2027-06-27');
  assert.equal(localDate(new Date('2027-01-26T22:01:00Z')),'2027-01-26');
  const records = filterRecords(catalog.records,{query:'excursion t10',city:'Hamburg',date:'upcoming',today:'2027-06-27'});
  assert.deepEqual(records.map(r=>r.id),['hh-2027']);
  assert.equal(filterRecords(records,{date:'past',today:'2027-06-27'}).length,0);
});
test('links and CSV cells encode untrusted content', () => {
  assert.equal(safeUrl('javascript:alert(1)'),'');
  assert.equal(safeUrl('https://user:pass@example.org'),'');
  assert.equal(sourcesHtml(['javascript:alert(1)']),'');
  assert.match(csv([{data:' =1+1',label:'a"b'}]),/"' =1\+1","a""b"/);
});
test('Excel export generates an OOXML ZIP with typed strings', async () => {
  const bytes = Buffer.from(await workbook([{title:'Ammonit & Trilobit', value:'=2+2'}]).arrayBuffer());
  assert.equal(bytes.readUInt32LE(0),0x04034b50);
  assert.equal(bytes.readUInt32LE(bytes.length-22),0x06054b50);
  assert.match(bytes.toString(),/<c t="inlineStr"><is><t xml:space="preserve">Ammonit &amp; Trilobit/);
  assert.doesNotMatch(bytes.toString(),/<f>/);
});
test('candidate discovery deduplicates links and limits observations to the reviewed domain', () => {
  const html='<a href="/personen/person.html?utm_source=a">Person Eins</a><a href="/personen/person.html#bio">Person Eins</a><a href="https://else.test/events/dates/">Andere Termine</a>';
  assert.deepEqual(extractLinks(html,'https://institut.test/','people'),[{url:'https://institut.test/personen/person.html',title:'Person Eins',kind:'candidate'}]);
});
test('known candidate names on the same institutional site do not reenter the review queue', () => {
  const known = [{title:'Gerhard Schmiedl',sources:['https://www.geo.uni-hamburg.de/geologie/personen/']}];
  assert.equal(knownCandidate({title:'Prof. Dr. Gerhard Schmiedl',url:'https://geo.uni-hamburg.de/geologie/personen/schmiedl.html'},known),true);
  assert.equal(knownCandidate({title:'Schmiedl, Prof. Dr. Gerhard',url:'https://www.geo.uni-hamburg.de/geologie/personen/schmiedl.html'},known),true);
  assert.equal(knownCandidate({title:'Gerhard Schmiedl',url:'https://other.example.org/personen/schmiedl.html'},known),false);
});
test('rejects missing project credentials, service keys and non-Supabase domains', () => {
  assert.equal(backend({supabaseUrl:'https://demo.supabase.co',supabasePublishableKey:'sb_secret_x'}),null);
  assert.equal(backend({supabaseUrl:'https://demo.supabase.co.attacker.test',supabasePublishableKey:'sb_publishable_x'}),null);
  assert.ok(backend({supabaseUrl:'https://demo.supabase.co',supabasePublishableKey:'sb_publishable_x'}));
});
test('a successful PostgREST upsert can return an empty HTTP 201 response', async (t) => {
  const api=backend({supabaseUrl:'https://demo.supabase.co',supabasePublishableKey:'sb_publishable_x'});
  const fetch=t.mock.method(globalThis,'fetch');
  fetch.mock.mockImplementationOnce(async()=>Response.json({access_token:'fixture',expires_at:Math.floor(Date.now()/1000)+3600,user:{id:'fixture'}}),0);
  fetch.mock.mockImplementationOnce(async()=>Response.json(true),1);
  fetch.mock.mockImplementationOnce(async()=>new Response(null,{status:201}),2);
  await api.login('fixture@example.org','fixture');
  assert.equal(await api.save({owner_id:'fixture',person_id:'p-001'}),null);
  assert.equal(fetch.mock.callCount(),3);
});
