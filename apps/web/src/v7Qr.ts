import qrcode from './vendor/qrcode-generator.js';
import {matchPublicRoute} from './publicRoutes';

export function publicQrPayload(link:string,origin:string,base:string):string{
 const url=new URL(link),allowed=new URL(origin);
 const route=matchPublicRoute(base,url.pathname);
 if(url.origin!==allowed.origin||!['https:','http:'].includes(url.protocol)||url.username||url.password||url.hash||url.search||
   !route||route.kind==='invalid'||!['schedule','master-schedule'].includes(route.kind))throw new Error('Only this installation’s enabled public timetable links can be encoded.');
 return url.href;
}
export function qrMatrix(value:string):boolean[][]{
 const qr=qrcode(0,'M');qr.addData(value,'Byte');qr.make();
 return Array.from({length:qr.getModuleCount()},(_,r)=>Array.from({length:qr.getModuleCount()},(_,c)=>qr.isDark(r,c)));
}
export function qrPath(matrix:boolean[][]):{size:number;d:string}{
 // Four white modules on every edge (quiet zone). Use compact row runs rather than unsafe HTML injection.
 const d:string[]=[];
 matrix.forEach((row,y)=>{for(let x=0;x<row.length;){if(!row[x]){x++;continue}const start=x;while(x<row.length&&row[x])x++;d.push(`M${start+4} ${y+4}h${x-start}v1h-${x-start}z`)}});
 return {size:matrix.length+8,d:d.join('')};
}
export function qrSvg(matrix:boolean[][]):string{
 const {size,d}=qrPath(matrix);
 return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${size} ${size}" width="400" height="400" shape-rendering="crispEdges"><rect width="${size}" height="${size}" fill="#fff"/><path d="${d}" fill="#000"/></svg>`;
}
