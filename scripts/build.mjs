import { cp, mkdir, writeFile } from 'node:fs/promises';
import { backend } from '../site/backend.mjs';
const folder = new URL('../dist/',import.meta.url);
const source = new URL('../site/',import.meta.url);
const config = {
  supabaseUrl:process.env.RADAR_SUPABASE_URL ?? '',
  supabasePublishableKey:process.env.RADAR_SUPABASE_PUBLISHABLE_KEY ?? ''
};
if ((config.supabaseUrl || config.supabasePublishableKey) && !backend(config)) throw new Error('Configuración pública de Supabase inválida');
await mkdir(folder,{recursive:true});
for (const name of ['index.html','styles.css','ammonite.jpg','app.mjs','i18n.mjs','model.mjs','export.mjs','backend.mjs','.nojekyll']) {
  await cp(new URL(name,source),new URL(name,folder));
}
await mkdir(new URL('data/',folder),{recursive:true});
await cp(new URL('data/catalog.json',source),new URL('data/catalog.json',folder));
await cp(new URL('data/weekly.json',source),new URL('data/weekly.json',folder)).catch(error=>{ if(error.code!=='ENOENT') throw error; });
await writeFile(new URL('config.json',folder),JSON.stringify(config,null,2)+'\n');
