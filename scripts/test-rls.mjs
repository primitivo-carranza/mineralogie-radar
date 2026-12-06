import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
const packagePath = process.env.RADAR_PGLITE_MODULE || new URL('../reports/deps/pglite/dist/index.js',import.meta.url).href;
const {PGlite} = await import(packagePath);
const db = new PGlite();
const a = '10000000-0000-0000-0000-000000000001';
const b = '10000000-0000-0000-0000-000000000002';
const c = '10000000-0000-0000-0000-000000000003';
const sqlFile = file => readFile(new URL('../'+file,import.meta.url),'utf8');
const read = async sql => (await db.query(sql)).rows;
const role = async (name,user='') => {
  await db.exec("reset role; set role "+name+"; select set_config('request.jwt.claim.sub','"+user+"',false);");
};
try {
  await db.exec(`create role anon; create role authenticated;
    create schema auth; grant usage on schema auth to anon, authenticated;
    create table auth.users(id uuid primary key);
    create function auth.uid() returns uuid language sql stable as $$
      select nullif(current_setting('request.jwt.claim.sub',true),'')::uuid
    $$;
    insert into auth.users values ('${a}'),('${b}'),('${c}');`);
  await db.exec(await sqlFile('supabase/migrations/20261206080000_radar.sql'));
  const pub = await sqlFile('supabase/seed.sql');
  const priv = await sqlFile('private/seed.sql');
  await db.exec(pub);
  const baseline = (await read('select count(*)::int as n from public.catalog_history'))[0].n;
  await db.exec(pub);
  await db.exec(priv);
  await db.exec(priv);
  assert.equal((await read('select count(*)::int as n from public.catalog_history'))[0].n,baseline);
  assert.equal((await read('select count(*)::int as n from public.candidates'))[0].n,30);
  await db.exec(`insert into public.candidates(id,identity_key,profile) values
    ('p-999','historical-test-fixture','{"title":"Historical test fixture","identity":"historical","verified":"2026-12-06","sources":["https://example.org/fixture"]}')`);
  await db.exec(`insert into public.radar_members values ('${a}'),('${b}');`);
  await db.exec(`insert into public.radar_watchers values ('${b}');`);
  await role('anon');
  assert.ok((await read('select id from catalog_entities')).length>10);
  await assert.rejects(read('select * from candidates'),/permission denied/);
  await assert.rejects(read('select * from contact_records'),/permission denied/);
  await assert.rejects(read('select * from candidate_review'),/permission denied/);
  await role('authenticated',c);
  assert.equal((await read('select * from candidates')).length,0);
  assert.equal((await read('select * from contact_records')).length,0);
  await assert.rejects(db.exec(`insert into contact_records(owner_id,person_id) values ('${c}','p-001')`),/row-level security/);
  await role('authenticated',a);
  assert.equal((await read('select * from candidates')).length,31);
  await assert.rejects(db.exec("insert into candidate_review(url,title,source_id) values ('https://example.org/candidate','Candidate Example','uhh')"),/row-level security/);
  await assert.rejects(db.exec(`insert into contact_records(owner_id,person_id) values ('${b}','p-001')`),/row-level security/);
  await assert.rejects(db.exec(`insert into contact_records(owner_id,person_id) values ('${a}','p-999')`),/row-level security/);
  await db.exec(`insert into contact_records(owner_id,person_id,notes) values ('${a}','p-001','one')`);
  await db.exec(`insert into contact_records(owner_id,person_id,notes) values ('${a}','p-001','two') on conflict (owner_id,person_id)
    do update set owner_id=excluded.owner_id, person_id=excluded.person_id, notes=excluded.notes`);
  assert.equal((await read('select notes from contact_records'))[0].notes,'two');
  assert.equal((await read('select * from contact_history')).length,2);
  await role('authenticated',b);
  await db.exec("insert into candidate_review(url,title,source_id) values ('https://example.org/candidate','Candidate Example','uhh') on conflict(url) do nothing");
  await db.exec("insert into candidate_review(url,title,source_id) values ('https://example.org/candidate','Candidate Example','uhh') on conflict(url) do nothing");
  assert.equal((await read('select url from candidate_review')).length,1);
  assert.equal((await read('select * from contact_records')).length,0);
  assert.equal((await read('select * from contact_history')).length,0);
  assert.equal((await read("update contact_records set notes='unsafe' returning notes")).length,0);
  assert.equal((await read('delete from contact_records returning person_id')).length,0);
  await role('authenticated',a);
  await db.exec('delete from contact_records');
  assert.equal((await read('select * from contact_history')).length,3);
  await db.exec('reset role');
  await db.exec("delete from auth.users where id='"+a+"'");
  assert.equal((await read('select * from contact_history')).length,0);
  console.log('PostgreSQL: migración, 30 fichas, importación idempotente, RLS anónima, acceso autorizado, aislamiento mutuo e histórico OK.');
} finally { await db.close(); }
