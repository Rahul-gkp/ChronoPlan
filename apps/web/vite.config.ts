import {defineConfig,loadEnv,type Plugin} from 'vite';
import react from '@vitejs/plugin-react';
import {normalizeBasePath} from './src/deploymentPaths';

/** GitHub Pages serves a custom 404 for unknown routes. Preserve the intended
 * public schedule or reception board path/query and keep fragments (including auth tokens) out of
 * the redirect query. The index bootstrap validates/restores the route. */
function githubPagesFallback(base:string):Plugin{
 return {name:'chronoplan-github-pages-fallback',apply:'build',generateBundle(){
  const html=`<!doctype html><html lang="en"><head><meta charset="UTF-8"><meta name="viewport" content="width=device-width, initial-scale=1"><meta name="referrer" content="no-referrer"><title>ChronoPlan | Opening timetable</title><script>
(function(){
 var base=${JSON.stringify(base)};
 var path=window.location.pathname;
 var relative=path.indexOf(base)===0?path.slice(base.length):"";
 if (/^(?:schedule|board|master-schedule)\\/[^/]+\\/[^/]+\\/?$/.test(relative)){
  window.location.replace(base+"?__cp_path="+encodeURIComponent(path+window.location.search)+window.location.hash);
 }
}());
</script></head><body style="font-family:system-ui,sans-serif;padding:2rem"><h1>ChronoPlan</h1><p>Opening your timetable, or this page could not be found.</p><a href="${base}">Open ChronoPlan</a></body></html>`;
  this.emitFile({type:'asset',fileName:'404.html',source:html});
  this.emitFile({type:'asset',fileName:'.nojekyll',source:''});
 }};
}
export default defineConfig(({mode})=>{
 const env=loadEnv(mode,process.cwd(),'VITE_');
 const base=normalizeBasePath(process.env.VITE_BASE_PATH??env.VITE_BASE_PATH);
 const pages=(process.env.VITE_GITHUB_PAGES??env.VITE_GITHUB_PAGES)==='1';
 return {base,plugins:[react(),...(pages?[githubPagesFallback(base)]:[])],build:{target:'es2022'}};
});
