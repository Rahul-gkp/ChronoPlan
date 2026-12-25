import {appRelativePath} from './deploymentPaths';
export type PublicAppRoute={kind:'schedule'|'board';slug:string;token:string}|{kind:'invalid'};
/** Token routes are recognized only within this installation’s base scope. */
export function matchPublicRoute(base:string,pathname:string):PublicAppRoute|null{
 const rel=appRelativePath(base,pathname);
 const match=rel?.match(/^\/(schedule|board)\/([^/]+)\/([^/]+)\/?$/);
 if(!match)return null;
 try{
  const slug=decodeURIComponent(match[2]),token=decodeURIComponent(match[3]);
  if(!slug||!token||slug.includes('/')||token.includes('/'))return {kind:'invalid'};
  return {kind:match[1] as 'schedule'|'board',slug,token};
 }catch{return {kind:'invalid'}}
}
