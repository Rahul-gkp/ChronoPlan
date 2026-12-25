import {normalizeBasePath,appPath,appRelativePath,appRootUrl} from './deploymentPaths';
export const APP_BASE_PATH=normalizeBasePath(import.meta.env.BASE_URL);
export const pathInApp=(path='')=>appPath(APP_BASE_PATH,path);
export const relativeToApp=(pathname:string)=>appRelativePath(APP_BASE_PATH,pathname);
export const authRedirectUrl=()=>appRootUrl(APP_BASE_PATH,window.location.origin);
export const urlInApp=(path='')=>new URL(pathInApp(path),window.location.origin).href;
