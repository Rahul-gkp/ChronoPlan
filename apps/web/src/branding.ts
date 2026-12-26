import type {CSSProperties} from 'react';
export const BRAND_ACCENTS=[
 {name:'Indigo',value:'#4F46E5',hover:'#4338CA',light:'#EEEDFF',dark:'#BAC5FF',darkSoft:'#333961'},
 {name:'Blue',value:'#1D4ED8',hover:'#1E40AF',light:'#E5EEFF',dark:'#A9C7FF',darkSoft:'#243D61'},
 {name:'Teal',value:'#0F766E',hover:'#115E59',light:'#DFF6F1',dark:'#81E4D1',darkSoft:'#284A47'},
 {name:'Amber',value:'#92400E',hover:'#78350F',light:'#FFF0D5',dark:'#FFD28D',darkSoft:'#523B28'},
 {name:'Rose',value:'#BE185D',hover:'#9D174D',light:'#FCE7F3',dark:'#FBAACD',darkSoft:'#54304A'},
] as const;
export const BRAND_LOGO_LIMIT=200000;
export type Branding={appName?:string;accent?:string;logo?:string};
const LOGO_PATTERN=/^data:image\/(png|jpeg|webp);base64,([A-Za-z0-9+/]+={0,2})$/;
/** Reject all network URLs, SVG/HTML, oversize or invalid raster signatures.
 * Never render raw organization JSON into HTML/CSS or fetch a logo URL. */
export function validLogo(value:unknown):value is string{
 if(typeof value!=='string'||value.length>BRAND_LOGO_LIMIT)return false;
 const match=LOGO_PATTERN.exec(value);if(!match||match[2].length%4!==0)return false;
 try{const data=atob(match[2].slice(0,16));const sig=(...codes:number[])=>codes.every((c,i)=>data.charCodeAt(i)===c);
  return match[1]==='png'?sig(137,80,78,71,13,10,26,10):match[1]==='jpeg'?sig(255,216,255):data.slice(0,4)==='RIFF'&&data.slice(8,12)==='WEBP';
 }catch{return false}
}
export function safeBranding(raw:unknown):Branding{
 if(!raw||typeof raw!=='object'||Array.isArray(raw))return {};
 const row=raw as Record<string,unknown>,name=typeof row.appName==='string'?row.appName.trim():'';
 return {...(name&&name.length<=64&&!/[\u0000-\u001F\u007F]/.test(name)?{appName:name}:{}),
  ...(BRAND_ACCENTS.some(x=>x.value===row.accent)?{accent:row.accent as string}:{}),...(validLogo(row.logo)?{logo:row.logo}:{})};
}
export function brandingStyle(raw:unknown):CSSProperties|undefined{
 const brand=safeBranding(raw),accent=BRAND_ACCENTS.find(x=>x.value===brand.accent);if(!accent)return undefined;
 return {'--cp-brand-primary':accent.value,'--cp-brand-hover':accent.hover,'--cp-brand-soft-light':accent.light,
  '--cp-brand-ink-dark':accent.dark,'--cp-brand-soft-dark':accent.darkSoft} as CSSProperties;
}
export function validateBrandName(name:string){const clean=name.trim();return clean.length<=64&&!/[\u0000-\u001F\u007F]/.test(clean)}
export async function prepareBrandLogo(file:File){
 if(!['image/png','image/jpeg','image/webp'].includes(file.type)||file.size===0||file.size>2*1024*1024)throw Error('Choose a PNG, JPG or WebP image up to 2 MB.');
 // Inspect the file signature before decoding. Disallow other formats even if renamed.
 const bytes=new Uint8Array(await file.slice(0,12).arrayBuffer());const matches=(...codes:number[])=>codes.every((c,i)=>bytes[i]===c);
 const valid=file.type==='image/png'?matches(137,80,78,71,13,10,26,10):file.type==='image/jpeg'?matches(255,216,255):
  String.fromCharCode(...bytes.slice(0,4))==='RIFF'&&String.fromCharCode(...bytes.slice(8,12))==='WEBP';
 if(!valid)throw Error('The selected file is not a supported raster image.');
 const url=URL.createObjectURL(file);
 try{
  const image=new Image();image.src=url;await image.decode();
  if(!image.naturalWidth||!image.naturalHeight||image.naturalWidth>4096||image.naturalHeight>4096)throw Error('Logo dimensions must be at most 4096 × 4096 pixels.');
  // Re-encoding the raster removes metadata and animated frames.
  const canvas=document.createElement('canvas');const ctx=canvas.getContext('2d');if(!ctx)throw Error('Image conversion is unavailable.');
  for(const max of [256,192,128]){const scale=Math.min(1,max/Math.max(image.naturalWidth,image.naturalHeight));canvas.width=Math.max(1,Math.round(image.naturalWidth*scale));canvas.height=Math.max(1,Math.round(image.naturalHeight*scale));ctx.drawImage(image,0,0,canvas.width,canvas.height);
   const data=canvas.toDataURL('image/webp',.88);if(validLogo(data))return data;
  }
  throw Error('Image is too large after conversion. Choose a simpler logo.');
 }finally{URL.revokeObjectURL(url)}
}
