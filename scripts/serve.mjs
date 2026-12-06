import { createServer } from 'node:http';
import { createReadStream } from 'node:fs';
import { stat } from 'node:fs/promises';
import { extname, resolve, sep } from 'node:path';
import { fileURLToPath } from 'node:url';
const root = resolve(fileURLToPath(new URL(process.argv.includes('--dist') ? '../dist/' : '../site/',import.meta.url)));
const types = {'.html':'text/html; charset=utf-8','.css':'text/css; charset=utf-8','.mjs':'text/javascript; charset=utf-8','.json':'application/json','.jpg':'image/jpeg'};
createServer(async (req,res)=>{
  try {
    const path = decodeURIComponent(new URL(req.url,'http://127.0.0.1').pathname);
    const file = resolve(root,'.'+ (path==='/' ? '/index.html' : path));
    if (!file.startsWith(root+sep) || !(await stat(file)).isFile()) throw new Error('404');
    res.writeHead(200,{'Content-Type':types[extname(file)]??'application/octet-stream','Cache-Control':'no-store','X-Content-Type-Options':'nosniff'});
    createReadStream(file).pipe(res);
  } catch {res.writeHead(404);res.end('Not Found');}
}).listen(Number(process.env.RADAR_PORT ?? 4173),'127.0.0.1',()=>console.log('http://127.0.0.1:'+(process.env.RADAR_PORT ?? 4173)));
