import {useEffect,useRef,useState} from 'react';
import {Check,Palette,Save} from 'lucide-react';
import {rpc} from './api';
import {safeBranding,validateBrandName,prepareBrandLogo,BRAND_ACCENTS,brandingStyle,type Branding} from './branding';
import {PanelHeader} from './secondary-ui';
import {Brand} from './Auth';
import './branding.css';
export default function BrandingSettings({o,branding,refresh,report,role}:{o:string;branding?:Branding;refresh:()=>Promise<void>;report:(s:string)=>void;role:string}){
 const saved=safeBranding(branding),[name,setName]=useState(saved.appName??''),[accent,setAccent]=useState(saved.accent??''),[logo,setLogo]=useState(saved.logo??''),[busy,setBusy]=useState(false),[error,setError]=useState('');
 const seq=useRef(0),fileRef=useRef<HTMLInputElement>(null);
 const manager=role==='owner'||role==='academic_manager';
 useEffect(()=>{seq.current++;setName(saved.appName??'');setAccent(saved.accent??'');setLogo(saved.logo??'');setBusy(false);setError('')},[o,saved.appName,saved.accent,saved.logo]);
 const changed=name.trim()!==(saved.appName??'')||accent!==(saved.accent??'')||logo!==(saved.logo??'');
 const valid=validateBrandName(name);const preview=safeBranding({appName:name,accent,logo});
 async function pick(file:File|undefined){if(!file||busy||!manager)return;const t=++seq.current;setError('');setBusy(true);try{const result=await prepareBrandLogo(file);if(t===seq.current)setLogo(result)}catch(e){if(t===seq.current)setError(String(e))}finally{if(t===seq.current)setBusy(false);if(fileRef.current)fileRef.current.value=''}}
 async function save(){if(!manager||busy||!valid||!changed)return;const t=++seq.current;setBusy(true);setError('');try{await rpc('cp_save_branding',{o,p:{appName:name.trim()||null,accent:accent||null,logo:logo||null}});if(t!==seq.current)return;try{await refresh();report('Organisation branding saved.')}catch{report('Branding saved. Refresh the workspace to view changes.')}}catch(e){if(t===seq.current)setError(String(e))}finally{if(t===seq.current)setBusy(false)}}
 return <section className="sec-panel branding-settings">
  <PanelHeader title="Branding & appearance" description="Customise this organisation only. The saved name and logo also appear on valid published timetable links." icon={Palette}/>
  <div className="branding-settings-grid"><div>
   <label>App name<input value={name} maxLength={64} disabled={!manager||busy} onChange={e=>setName(e.target.value)} placeholder="ChronoPlan"/></label><small>Leave blank to retain the default ChronoPlan name.</small>
   <fieldset disabled={!manager||busy} className="branding-accent-picker"><legend>Accent colour</legend><div>{BRAND_ACCENTS.map(c=><button key={c.value} type="button" className="branding-swatch" style={{background:c.value}} aria-label={c.name+' accent'} aria-pressed={accent===c.value} onClick={()=>setAccent(c.value)}>{accent===c.value&&<Check size={18}/>}</button>)}<button type="button" className="secondary" aria-pressed={!accent} onClick={()=>setAccent('')}>Default</button></div><small>Contrast-checked presets for light and dark themes.</small></fieldset>
   <label>Institute logo<input ref={fileRef} type="file" accept="image/png,image/jpeg,image/webp" disabled={!manager||busy} onChange={e=>void pick(e.target.files?.[0])}/></label>
   <small>PNG, JPG or WebP up to 2 MB. Resized for safe public display; SVG and external URLs are not accepted.</small>
   {logo&&<button className="secondary" disabled={busy||!manager} onClick={()=>setLogo('')}>Remove logo</button>}
  </div><div className="branding-preview" data-brand-accent="true" style={brandingStyle({...preview,accent:preview.accent||'#4F46E5'})}><div className="eyebrow">Preview</div><Brand branding={preview}/><button type="button" tabIndex={-1} aria-disabled="true" className="branding-demo">Primary button</button></div></div>
  {error&&<p className="error" role="alert">{error}</p>}{!valid&&<p className="error">Use a name of at most 64 characters without control characters.</p>}
  <div className="sec-actions"><button disabled={!manager||busy||!valid||!changed} onClick={()=>void save()}><Save size={16}/>{busy?'Working…':'Save branding'}</button><small>{changed?'Unsaved changes':'Saved organisation settings'}</small></div>
 </section>
}
