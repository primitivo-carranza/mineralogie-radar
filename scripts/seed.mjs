import { readFile, mkdir, writeFile } from 'node:fs/promises';
const catalog = JSON.parse(await readFile(new URL('../site/data/catalog.json',import.meta.url)));
const base = new URL('../supabase/seed.sql',import.meta.url);
const quote = value => "'" + String(value).replaceAll("'","''") + "'";
const json = value => quote(JSON.stringify(value)) + '::jsonb';
function upsert(table, columns, rows, conflict, mutable = []) {
  if (!rows.length) return '';
  const update = mutable.map(key => key + '=excluded.' + key).join(',');
  return 'insert into public.' + table + '(' + columns.join(',') + ') values\n' +
    rows.map(row=>'  ('+row.join(',')+')').join(',\n') + '\non conflict (' + conflict + ') do ' +
    (update ? 'update set ' + update + ' where (' + mutable.map(key=>table+'.'+key).join(',') + ') is distinct from (' + mutable.map(key=>'excluded.'+key).join(',') + ')' : 'nothing') + ';\n';
}
const pub = [
  upsert('catalog_entities',['id','kind','title','city','record','verified'],catalog.records.map(r=>[quote(r.id),quote(r.kind),quote(r.title),quote(r.city),json(r),quote(r.verified)]),'id',['kind','title','city','record','verified']),
  upsert('catalog_relations',['from_id','to_id','relation'],catalog.relations.map(row=>row.map(quote)),'from_id,to_id,relation'),
  upsert('watch_sources',['id','name','url','category','enabled'],catalog.sources.map(s=>[quote(s.id),quote(s.name),quote(s.url),quote(s.category),s.enabled]),'id',['name','url','category','enabled'])
];
await writeFile(base,'begin;\n'+pub.join('\n')+'\ncommit;\n');
if (process.argv.includes('--private')) {
  const folder = new URL('../private/',import.meta.url);
  await mkdir(folder,{recursive:true});
  const candidates = JSON.parse(await readFile(new URL('candidates.json',folder)));
  const ids = new Set(), normalized = new Set();
  for (const candidate of candidates) {
    if (ids.has(candidate.id) || normalized.has(candidate.identityKey) || !/^p-\d{3,}$/.test(candidate.id) || !candidate.title) throw new Error('Ficha duplicada o inválida: '+candidate.id);
    ids.add(candidate.id);
    normalized.add(candidate.identityKey);
  }
  const priv = [
    upsert('candidates',['id','identity_key','profile'],candidates.map(({id,identityKey,relations,...profile})=>[quote(id),quote(identityKey),json(profile)]),'id',['identity_key','profile']),
    upsert('candidate_relations',['person_id','entity_id','relation'],candidates.flatMap(r=>(r.relations??[]).map(([id,relation])=>[r.id,id,relation].map(quote))),'person_id,entity_id,relation')
  ];
  await writeFile(new URL('seed.sql',folder),'begin;\n'+priv.join('\n')+'\ncommit;\n');
}
