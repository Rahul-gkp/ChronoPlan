/** Build/runtime URL helpers. Base always has leading and trailing slash. */
export function normalizeBasePath(value?:string):string {
 const raw=(value??'').trim(),parts=raw.split('/').filter(Boolean);
 if(parts.some(p=>p==='.'||p==='..'||!/^[A-Za-z0-9._~-]+$/.test(p))||raw.includes('://')||raw.includes('\\'))throw new Error('VITE_BASE_PATH must be a slash-delimited path such as /ChronoPlan/.');
 return parts.length?'/'+parts.join('/')+'/':'/';
}
export function appPath(base:string,path=''):string{
 return normalizeBasePath(base)+path.replace(/^\/+/, '');
}
export function appRelativePath(base:string,pathname:string):string|null{
 const normalized=normalizeBasePath(base);
 if(pathname===normalized.slice(0,-1)||pathname===normalized)return '/';
 return pathname.startsWith(normalized)?'/'+pathname.slice(normalized.length):null;
}
export function appRootUrl(base:string,origin:string):string{
 const normalized=normalizeBasePath(base);
 // Preserve existing root deployment auth redirect URLs; project paths need trailing slash.
 return origin.replace(/\/$/,'')+(normalized==='/'?'':normalized);
}
