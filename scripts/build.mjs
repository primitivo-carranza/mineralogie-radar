import { createHash } from 'node:crypto';
import { cp, mkdir, readFile, writeFile } from 'node:fs/promises';
import { backend } from '../site/backend.mjs';
const folder = new URL('../dist/',import.meta.url);
const source = new URL('../site/',import.meta.url);
const config = {
  supabaseUrl:process.env.RADAR_SUPABASE_URL ?? '',
  supabasePublishableKey:process.env.RADAR_SUPABASE_PUBLISHABLE_KEY ?? ''
};
if ((config.supabaseUrl || config.supabasePublishableKey) && !backend(config)) throw new Error('Configuración pública de Supabase inválida');
await mkdir(folder,{recursive:true});
await mkdir(new URL('data/',folder),{recursive:true});
const modules = ['bootstrap.mjs','app.mjs','i18n.mjs','model.mjs','export.mjs','backend.mjs'];
const names = ['index.html','styles.css',...modules,'data/catalog.json','data/weekly.json'];
const contents = new Map(await Promise.all(names.map(async name => {
  const data = await readFile(new URL(name,source),'utf8').catch(error => {
    if (name!=='data/weekly.json' || error.code!=='ENOENT') throw error;
    return JSON.stringify({history:[]});
  });
  return [name,data];
})));
contents.set('config.json',JSON.stringify(config,null,2)+'\n');
const version = createHash('sha256').update(JSON.stringify([...contents])).digest('hex').slice(0,16);
const resource = /(['"])(\.\/[\w.-]+\.(?:mjs|css))\1/g;
for (const [name,data] of contents) {
  const output = name==='index.html' || modules.includes(name)
    ? data.replace(resource,(_,quote,path)=>quote+path+'?v='+version+quote)
    : data;
  await writeFile(new URL(name,folder),output);
}
for (const name of ['ammonite.jpg','.nojekyll']) await cp(new URL(name,source),new URL(name,folder));
