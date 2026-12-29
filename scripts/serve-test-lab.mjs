import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import {fileURLToPath} from 'node:url';
const portable=fileURLToPath(new URL('../builds/portable-root-unconfigured/',import.meta.url));
const built=fileURLToPath(new URL('../apps/web/dist/',import.meta.url));
const root=fs.existsSync(path.join(portable,'index.html'))?portable:built;
if(!fs.existsSync(path.join(root,'index.html'))){console.error('Build first: npm --prefix apps/web ci && npm --prefix apps/web run build');process.exit(1);}
const host='127.0.0.1',port=8080;
const mime={'.html':'text/html; charset=utf-8','.js':'text/javascript; charset=utf-8','.mjs':'text/javascript; charset=utf-8','.css':'text/css; charset=utf-8','.json':'application/json','.webmanifest':'application/manifest+json','.png':'image/png','.svg':'image/svg+xml','.woff2':'font/woff2','.wasm':'application/wasm','.ico':'image/x-icon'};
const server=http.createServer((req,res)=>{
 if(req.headers.host!==host+':'+port||!['GET','HEAD'].includes(req.method??'')){res.writeHead(403);res.end('Local test server only');return;}
 let f;try{const url=new URL(req.url,'http://'+host+':'+port);if(url.origin!=='http://'+host+':'+port)throw Error('origin');const rel=decodeURIComponent(url.pathname).replace(/^\/+/, '')||'index.html';f=path.resolve(root,rel);if(!f.startsWith(path.resolve(root)+path.sep))throw Error('path');}catch{res.writeHead(400);res.end('Invalid path');return;}
 fs.stat(f,(e,st)=>{if(e||!st.isFile()){res.writeHead(404);res.end('Not found');return;}res.writeHead(200,{'Content-Type':mime[path.extname(f)]??'application/octet-stream','Content-Length':st.size,'Cache-Control':'no-store','X-Content-Type-Options':'nosniff','Referrer-Policy':'no-referrer'});if(req.method==='HEAD'){res.end();return;}fs.createReadStream(f).on('error',()=>res.destroy()).pipe(res);});
});
server.on('error',e=>{console.error('Cannot start lab: '+e.message+'. Close any other local server using port 8080 and retry.');process.exitCode=1;});
server.listen(port,host,()=>console.log(`ChronoPlan V9 isolated Test Timetable Lab\nOpen http://${host}:${port}/#test-lab\nNo production credentials or data. Press Ctrl+C to stop.`));
