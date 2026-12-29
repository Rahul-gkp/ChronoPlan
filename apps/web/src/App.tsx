import {isManagedTeacher} from './teacherLogin';
import {lazy,Suspense,useCallback,useEffect,useRef,useState,type ComponentType} from 'react';
import type {Session as AuthSession} from '@supabase/supabase-js';
import {Activity,ArrowRight,BarChart3,Bell,Building2,CalendarDays,CalendarRange,CalendarPlus,ChevronDown,ChevronRight,Command,Database,FileUp,LayoutDashboard,LogOut,Menu,Monitor,Moon,PanelLeftClose,PanelLeftOpen,Search,Settings2,ShieldCheck,Sun,X,Workflow,ClipboardList,FileChartColumn,FileDown,History,UserCheck,HardDrive,Users,FlaskConical,ListChecks,Settings as SettingsIcon} from 'lucide-react';
import {db,configured,orgs,master,versions,rpc,type Org,type Master} from './api';
import {brandingStyle,safeBranding,type Branding} from './branding';
import {APP_BASE_PATH} from './runtimePaths';
import {matchPublicRoute} from './publicRoutes';
import {detachPushOnSignOut} from './pushClient';
import type {ScheduleVersion} from '../../../packages/shared-types';
import {AuthScreen,Brand,OfflineScreen,SetupRequired} from './Auth';
import Dashboard from './Dashboard';
import MasterView from './Master';
import Studio from './Studio';
import Settings from './Settings';
import {LocaleProvider,useLocale,LanguageToggle} from './v7Locale';
const ImportCenter=lazy(()=>import('./ImportCenter'));
const StudioReports=lazy(()=>import('./StudioReports'));
const StudioOperations=lazy(()=>import('./StudioOperations'));
const PublicSchedule=lazy(()=>import('./PublicSchedule'));
const PublicMasterSchedule=lazy(()=>import('./PublicMasterSchedule'));
const JoinTeacherInvite=lazy(()=>import('./JoinTeacherInvite'));
const ReceptionBoard=lazy(()=>import('./ReceptionBoard'));
const BoardLinks=lazy(()=>import('./BoardLinks'));
const TeacherSchedule=lazy(()=>import('./TeacherSchedule'));
const Notifications=lazy(()=>import('./Notifications'));
const AdminMembers=lazy(()=>import('./AdminMembers'));
const CalendarEvents=lazy(()=>import('./CalendarEvents'));
const V7Staged=lazy(()=>import('./V7Staged'));
const V8Weekly=lazy(()=>import('./V8Weekly'));
const V9Setup=lazy(()=>import('./V9Setup'));
const V9TestLab=lazy(()=>import('./V9TestLab'));
const V7Rules=lazy(()=>import('./V7Rules'));
const V7Exams=lazy(()=>import('./V7Exams'));
const V7Staff=lazy(()=>import('./V7Staff'));
const V7TeacherDesk=lazy(()=>import('./V7TeacherDesk'));
const V7BranchDesk=lazy(()=>import('./V7BranchDesk'));
const V7Finder=lazy(()=>import('./V7Finder'));
const V7DailyReports=lazy(()=>import('./V7DailyReports'));
const V7History=lazy(()=>import('./V7History'));
const V7Backup=lazy(()=>import('./V7Backup'));
const V7ExportDesigner=lazy(()=>import('./V7ExportDesigner'));
type Nav={key:string;label:string;icon:ComponentType<{size?:number}>;section:string};
const mainNav:Nav[]=[{key:'dashboard',label:'Overview',icon:LayoutDashboard,section:'Workspace'},{key:'studio',label:'Timetable Studio',icon:CalendarRange,section:'Scheduling'},{key:'weekly',label:'Generate Next Week',icon:CalendarPlus,section:'Scheduling'},{key:'staged',label:'Multi-stage generation',icon:Workflow,section:'Scheduling'},{key:'test-lab',label:'Test Timetable Lab',icon:FlaskConical,section:'Scheduling'},{key:'rules',label:'Scheduling rules',icon:Settings2,section:'Scheduling'},{key:'exams',label:'Examination planner',icon:ClipboardList,section:'Scheduling'},{key:'finder',label:'Free-slot finder',icon:Search,section:'Scheduling'},{key:'operations',label:'Academic operations',icon:Activity,section:'Scheduling'},{key:'calendar',label:'Academic calendar',icon:CalendarDays,section:'Scheduling'},{key:'autopilot-setup',label:'Autopilot setup',icon:ListChecks,section:'Management'},{key:'master',label:'Master data',icon:Database,section:'Management'},{key:'imports',label:'Import centre',icon:FileUp,section:'Management'},{key:'reports',label:'Reports',icon:BarChart3,section:'Management'},{key:'daily',label:'Daily class report',icon:FileChartColumn,section:'Management'},{key:'export',label:'Export designer',icon:FileDown,section:'Management'},{key:'history',label:'Version comparison',icon:History,section:'Management'},{key:'staff',label:'Staff requests',icon:UserCheck,section:'Administration'},{key:'backup',label:'Backup & recovery',icon:HardDrive,section:'Administration'},{key:'board',label:'Reception board',icon:Monitor,section:'Administration'},{key:'notifications',label:'Notifications',icon:Bell,section:'Administration'},{key:'settings',label:'Settings',icon:SettingsIcon,section:'Administration'},{key:'members',label:'Members & roles',icon:Users,section:'Administration'}];
const teacherNav:Nav[]=[{key:'teacher',label:'My timetable',icon:CalendarDays,section:'My workspace'},{key:'teacher-requests',label:'My requests',icon:CalendarRange,section:'My workspace'},{key:'notifications',label:'Notifications',icon:Bell,section:'My workspace'}];
const branchNav:Nav[]=[{key:'branch-desk',label:'Branch workspace',icon:Building2,section:'My workspace'},{key:'notifications',label:'Notifications',icon:Bell,section:'My workspace'}];
const restrictedNav:Nav[]=[{key:'access',label:'Workspace access',icon:ShieldCheck,section:'My workspace'},{key:'notifications',label:'Notifications',icon:Bell,section:'My workspace'}];
function getHash(){return location.hash.replace(/^#\/?/,'').split(/[?&]/)[0]||'dashboard'}
function Loader({label='Loading ChronoPlan…'}:{label?:string}){return <div className="centered"><div className="spinner"/><p>{label}</p></div>}
function slugify(s:string){return s.toLowerCase().trim().replace(/[^a-z0-9]+/g,'-').replace(/^-|-$/g,'').slice(0,63)}
function CreateOrganisation({create,cancel,report}:{create:(name:string,slug:string)=>Promise<void>;cancel?:()=>void;report:(s:string)=>void}){
 const [name,setName]=useState(''),[slug,setSlug]=useState(''),[edited,setEdited]=useState(false),[busy,setBusy]=useState(false),[error,setError]=useState('');
 return <div className="org-onboarding card"><Brand/><span className="eyebrow">STEP 1 · INDEPENDENT SETUP</span><h1>Create an organisation</h1><p>Choose a unique workspace for your institute. No demo teachers, batches or timetables are added.</p><form className="auth-form" onSubmit={async e=>{e.preventDefault();setBusy(true);setError('');try{if(!name.trim())throw Error('Enter the organisation name.');await create(name.trim(),slug);}catch(e){const s=e instanceof Error?e.message:String(e);setError(s);report(s)}finally{setBusy(false)}}}><label>Organisation name<input required value={name} maxLength={120} placeholder="Your institute name" onChange={e=>{setName(e.target.value);if(!edited)setSlug(slugify(e.target.value))}}/></label><label>Workspace code<input required minLength={2} maxLength={63} pattern="[a-z0-9][a-z0-9-]{1,62}" value={slug} placeholder="your-institute" onChange={e=>{setEdited(true);setSlug(slugify(e.target.value))}}/><small>Lowercase letters, numbers and hyphens. Used in public timetable links.</small></label>{error&&<p className="message error" role="alert">{error}</p>}<button disabled={busy}>{busy?'Creating workspace…':'Create organisation'}<ArrowRight size={18}/></button>{cancel&&<button type="button" className="secondary" onClick={cancel}>Cancel</button>}</form></div>
}
export default function App(){return <LocaleProvider><RootApp/></LocaleProvider>}
function RootApp(){
 const publicRoute=matchPublicRoute(APP_BASE_PATH,location.pathname);
 const [rootRoute,setRootRoute]=useState(getHash);
 useEffect(()=>{const cb=()=>setRootRoute(getHash());window.addEventListener('hashchange',cb);return()=>window.removeEventListener('hashchange',cb)},[]);
 if(!publicRoute&&rootRoute==='test-lab')return <div className="main-content" style={{maxWidth:1440,margin:'auto',padding:16}}><div className="toolbar" style={{marginBottom:16}}><button className="secondary" onClick={()=>{location.hash='dashboard';setRootRoute('dashboard')}}>← Return to ChronoPlan</button><span className="eyebrow">ISOLATED TEST WORKSPACE</span></div><Suspense fallback={<Loader label="Opening Test Timetable Lab…"/>}><V9TestLab/></Suspense></div>;
 if(publicRoute){
  if(!configured)return <SetupRequired/>;
  if(publicRoute.kind==='invalid')return <div className="centered-card card"><h1>Invalid public link</h1></div>;
  if(publicRoute.kind==='master-schedule')return <Suspense fallback={<Loader label="Loading master timetable…"/>}><PublicMasterSchedule slug={publicRoute.slug} token={publicRoute.token} week={new URLSearchParams(location.search).get('week')||undefined}/></Suspense>;
  if(publicRoute.kind==='board')return <Suspense fallback={<Loader label="Loading reception board…"/>}><ReceptionBoard slug={publicRoute.slug} token={publicRoute.token}/></Suspense>;
  return <Suspense fallback={<Loader label="Loading public timetable…"/>}><PublicSchedule slug={publicRoute.slug} token={publicRoute.token} week={new URLSearchParams(location.search).get('week')||undefined}/></Suspense>;
 }
 return configured?<AuthenticatedApp/>:<SetupRequired/>
}
function AuthenticatedApp(){
 const {t}=useLocale();
 const [session,setSession]=useState<AuthSession|null>(null),[authLoaded,setAuthLoaded]=useState(false),[recovery,setRecovery]=useState(false),[route,setRoute]=useState(getHash),[online,setOnline]=useState(navigator.onLine),[theme,setTheme]=useState(localStorage.getItem('cp-theme')==='dark'?'dark':'light');
 const [toast,setToast]=useState(''),[orgList,setOrgList]=useState<Org[]>([]),[orgId,setOrgId]=useState(''),[orgLoaded,setOrgLoaded]=useState(false),[orgError,setOrgError]=useState(''),[createOpen,setCreateOpen]=useState(false);
 const [roleInfo,setRoleInfo]=useState<{key:string;role:string|null}|null>(null),[snapshot,setSnapshot]=useState<{key:string;data:Master;versions:ScheduleVersion[]}|null>(null),[loadError,setLoadError]=useState(''),[collapsed,setCollapsed]=useState(true),[drawer,setDrawer]=useState(false),[palette,setPalette]=useState(false),[query,setQuery]=useState('');
 const [weeklyAuto,setWeeklyAuto]=useState(false),[studioTarget,setStudioTarget]=useState<{id:string;repair?:boolean}|null>(null);
 const [signingOut,setSigningOut]=useState(false),signingOutRef=useRef(false);
 const scopeKey=session&&orgId?session.user.id+':'+orgId:'';
 const role=roleInfo?.key===scopeKey?roleInfo.role:null;
 const roleResolved=roleInfo?.key===scopeKey;
 const editor=['owner','academic_manager','operator'].includes(role??'');
 const manager=['owner','academic_manager'].includes(role??'');
 const snap=snapshot?.key===scopeKey?snapshot:null;
 const org=orgList.find(x=>x.id===orgId);
 const [memberBrand,setMemberBrand]=useState<{key:string;value:Branding}|null>(null);
 const brand=editor?safeBranding(snap?.data.branding):memberBrand?.key===scopeKey?memberBrand.value:{};
 useEffect(()=>{let active=true;setMemberBrand(null);if(!editor&&roleResolved&&role&&scopeKey&&online)void rpc<Branding>('cp_get_branding',{o:orgId}).then(value=>{if(active)setMemberBrand({key:scopeKey,value:safeBranding(value)})}).catch(()=>{});return()=>{active=false}},[editor,roleResolved,role,scopeKey,orgId,online]);
 const seq=useRef(0),orgSeq=useRef(0),scopeRef=useRef(scopeKey),userRef=useRef(session?.user.id);scopeRef.current=scopeKey;userRef.current=session?.user.id;
 const report=useCallback((s:string)=>setToast(s),[]);
 useEffect(()=>{if(!toast)return;const timer=setTimeout(()=>setToast(''),6500);return()=>clearTimeout(timer)},[toast]);
 useEffect(()=>{document.documentElement.dataset.theme=theme;localStorage.setItem('cp-theme',theme)},[theme]);
 useEffect(()=>{const cb=()=>setOnline(navigator.onLine);const hash=()=>setRoute(getHash());window.addEventListener('online',cb);window.addEventListener('offline',cb);window.addEventListener('hashchange',hash);return()=>{window.removeEventListener('online',cb);window.removeEventListener('offline',cb);window.removeEventListener('hashchange',hash)}},[]);
 useEffect(()=>{if(!db)return;let active=true;void db.auth.getSession().then(({data,error})=>{if(!active)return;if(error)report(error.message);setSession(data.session);setAuthLoaded(true)}).catch(e=>{if(active){report(String(e));setAuthLoaded(true)}});const sub=db.auth.onAuthStateChange((event,s)=>{if(event==='PASSWORD_RECOVERY')setRecovery(true);setSession(s);setAuthLoaded(true);if(event==='SIGNED_OUT'){setRecovery(false);setOrgList([]);setOrgId('');setOrgLoaded(false);setRoleInfo(null);setSnapshot(null);setCreateOpen(false)}});return()=>{active=false;sub.data.subscription.unsubscribe()}},[report]);
 const loadOrgs=useCallback(async()=>{if(!session)return;const uid=session.user.id,n=++orgSeq.current;setOrgError('');try{const items=await orgs();if(userRef.current!==uid||n!==orgSeq.current)return;setOrgList(items);setOrgId(id=>items.some(o=>o.id===id)?id:items[0]?.id??'');setOrgLoaded(true)}catch(e){if(userRef.current===uid&&n===orgSeq.current){setOrgError(String(e));setOrgLoaded(true)}}},[session?.user.id]);
 useEffect(()=>{setOrgLoaded(false);setOrgError('');setCreateOpen(false);if(session&&online)void loadOrgs()},[session?.user.id,online,loadOrgs]);
 const loadRole=useCallback(async()=>{if(!scopeKey||!online)return;const key=scopeKey;setRoleInfo(null);setLoadError('');try{const r=await rpc<string|null>('cp_member_role',{o:orgId});if(scopeRef.current===key)setRoleInfo({key,role:r})}catch(e){if(scopeRef.current===key)setLoadError(String(e))}},[scopeKey,orgId,online]);
 useEffect(()=>{setSnapshot(null);if(scopeKey)void loadRole()},[scopeKey,loadRole]);
 const refresh=useCallback(async()=>{if(!scopeKey||!editor||!online)throw Error('Live editor access required');const key=scopeKey,n=++seq.current;try{const [data,vs]=await Promise.all([master(orgId),versions(orgId)]);if(scopeRef.current===key&&n===seq.current){setSnapshot({key,data,versions:vs});setLoadError('')}}catch(e){if(scopeRef.current===key&&n===seq.current)setLoadError(String(e));throw e}},[scopeKey,orgId,editor,online]);
 useEffect(()=>{if(editor)void refresh().catch(()=>{})},[editor,refresh]);
 const nav=editor?mainNav.filter(n=>(!['members','backup'].includes(n.key)||role==='owner')&&(!['master','autopilot-setup','settings','board','rules','staff','daily'].includes(n.key)||manager)):role==='teacher'?teacherNav:role==='branch_manager'?branchNav:restrictedNav;
 const active=nav.some(n=>n.key===route)?route:nav[0].key;
 function go(route:string,target?:{id:string;repair?:boolean}){setWeeklyAuto(false);setStudioTarget(route==='studio'&&target?target:null);setRoute(route);location.hash=route;setDrawer(false);setPalette(false);setQuery('')}
 useEffect(()=>{const fn=(e:KeyboardEvent)=>{if((e.ctrlKey||e.metaKey)&&e.key.toLowerCase()==='k'){e.preventDefault();setPalette(p=>!p)}if(e.key==='Escape'){setPalette(false);setDrawer(false)}};window.addEventListener('keydown',fn);return()=>window.removeEventListener('keydown',fn)},[]);
 async function signOut(){if(!db||signingOutRef.current)return;signingOutRef.current=true;setSigningOut(true);try{const warning=await detachPushOnSignOut();const {error}=await db.auth.signOut();if(error)report(error.message);else if(warning)report(warning)}catch(e){report(String(e))}finally{signingOutRef.current=false;setSigningOut(false)}}
 async function copyAccount(){if(!session)return;try{await navigator.clipboard.writeText(session.user.id);report('Account ID copied')}catch{report('Account ID: '+session.user.id)}}
 async function joinTeacher(id:string){await loadOrgs();setOrgId(id);setCreateOpen(false);go('teacher')}
 async function create(name:string,slug:string){const id=await rpc<string>('cp_create_organization',{n:name,s:slug});await loadOrgs();setOrgId(id);setCreateOpen(false);go('dashboard')}
 const themeButton=<button className="icon secondary theme-button" onClick={()=>setTheme(theme==='dark'?'light':'dark')} aria-label={theme==='dark'?'Use light mode':'Use dark mode'}>{theme==='dark'?<Sun size={19}/>:<Moon size={19}/>}</button>;
 const toastView=toast&&<div className="toast" role="status"><span>{toast}</span><button className="icon secondary" aria-label="Dismiss notification" onClick={()=>setToast('')}><X size={18}/></button></div>;
 if(signingOut)return <Loader label="Signing out and disconnecting reminders…"/>;
 if(!online)return <><OfflineScreen retry={()=>{if(navigator.onLine){setOnline(true);void loadOrgs()}else report('Your device is still offline.')}}/>{toastView}</>;
 if(!authLoaded)return <Loader/>;
 if(!session||recovery)return <><AuthScreen recovery={recovery} onRecoveryDone={()=>{setRecovery(false);history.replaceState(null,'',location.pathname);report('Password updated')}}/>{toastView}</>;
 if(!orgLoaded)return <Loader label="Loading your organisations…"/>;
 if(orgError)return <div className="centered"><div className="card centered-card"><Brand/><h1>Unable to load your organisations</h1><p role="alert" className="error">{orgError}</p><p>Confirm your Supabase migrations have run and your account has organisation access.</p><div className="toolbar"><button onClick={()=>void loadOrgs()}>Retry</button><button className="secondary" onClick={()=>void signOut()}>Sign out</button></div></div></div>;
 if(!orgList.length&&isManagedTeacher(session.user))return <div className="centered"><div className="card centered-card"><Brand/><h1>Teacher workspace unavailable</h1><p>Your teacher login is not currently linked to an active organisation. Contact your organisation owner for help.</p><button className="secondary" onClick={()=>void loadOrgs()}>Check access again</button><button onClick={()=>void signOut()}>Sign out</button></div></div>;
 if(!orgList.length||createOpen)return <><div className="org-landing"><header><Brand/><div className="toolbar">{themeButton}<button className="secondary" onClick={()=>void signOut()}><LogOut size={16}/> Sign out</button></div></header><Suspense fallback={<Loader label="Loading invitation form…"/>}><JoinTeacherInvite key={session.user.id} onJoined={joinTeacher} report={report}/></Suspense>{!orgList.length&&<div className="card join-workspace"><h2>Joining an existing organisation?</h2><p>Share your account ID with its owner. They can add this account to their organisation.</p><div className="inline-field"><input readOnly value={session.user.id} aria-label="Your account ID"/><button className="secondary" onClick={()=>void copyAccount()}>Copy ID</button></div><button className="secondary" onClick={()=>void loadOrgs()}>Check for organisation access</button></div>}<CreateOrganisation create={create} cancel={orgList.length?()=>setCreateOpen(false):undefined} report={report}/></div>{toastView}</>;
 if(!scopeKey||!org)return <Loader label="Selecting organisation…"/>;
 if(!roleResolved&&loadError)return <div className="centered"><div className="card centered-card"><h1>Unable to verify your role</h1><p className="error" role="alert">{loadError}</p><button onClick={()=>void loadRole()}>Try again</button><button className="secondary" onClick={()=>void signOut()}>Sign out</button></div></div>;
 if(!roleResolved)return <Loader label="Verifying workspace permissions…"/>;
 const sectionNames=[...new Set(nav.map(n=>n.section))];
 const content=()=>{
  if(active==='notifications')return <Notifications o={orgId} report={report}/>;
  if(active==='teacher'&&role==='teacher')return <TeacherSchedule o={orgId}/>;
  if(active==='teacher-requests'&&role==='teacher')return <V7TeacherDesk o={orgId} report={report}/>;
  if(active==='branch-desk'&&role==='branch_manager')return <V7BranchDesk o={orgId} report={report}/>;
  if(!editor)return <div className="card restricted"><div className="metric-icon amber"><ShieldCheck size={24}/></div><h1>Workspace access</h1><p>{role?'Your '+role.replaceAll('_',' ')+' role does not currently have an administrative timetable workspace.':'This user does not have a verified workspace role.'} Ask your organisation owner for the appropriate access.</p><button className="secondary" onClick={()=>void loadRole()}>Recheck access</button></div>;
  if(!snap){if(loadError)return <div className="card"><h2>Could not load timetable data</h2><p role="alert" className="error">{loadError}</p><button onClick={()=>void refresh().catch(e=>report(String(e)))}>Retry</button></div>;return <Loader label="Loading academic records…"/>}
  const props={o:orgId,m:snap.data,versions:snap.versions,refresh,report,role:role??undefined};
  if(active==='studio'){if(studioTarget&&!snap.versions.some(v=>v.id===studioTarget.id))return <div className="card"><p className="error" role="alert">The selected weekly version is unavailable in this workspace. Reload before editing.</p><div className="toolbar"><button onClick={()=>void refresh().catch(e=>report(String(e)))}>Reload versions</button><button className="secondary" onClick={()=>go('weekly')}>Return to weekly review</button><button className="secondary" onClick={()=>go('studio')}>Open Studio normally</button></div></div>;return <Studio {...props} initialVersionId={studioTarget?.id} initialMode={studioTarget?.repair?'repair':'fill'}/>;}
  if(active==='weekly')return <V8Weekly o={orgId} role={role??undefined} refresh={refresh} report={report} autoGenerate={weeklyAuto} onAutoConsumed={()=>setWeeklyAuto(false)} onConfigure={()=>go(manager?'autopilot-setup':'studio')} onStudio={(id,repair)=>go('studio',id?{id,repair}:undefined)}/>;
  if(active==='staged')return <V7Staged {...props}/>;
  if(active==='rules'&&manager)return <V7Rules {...props}/>;
  if(active==='exams')return <V7Exams {...props}/>;
  if(active==='finder')return <V7Finder {...props}/>;
  if(active==='daily'&&manager)return <V7DailyReports {...props}/>;
  if(active==='staff'&&manager)return <V7Staff {...props}/>;
  if(active==='backup'&&role==='owner')return <V7Backup {...props}/>;
  if(active==='history')return <V7History {...props}/>;
  if(active==='export')return <V7ExportDesigner {...props}/>;
  if(active==='operations')return <StudioOperations {...props}/>;
  if(active==='calendar')return <CalendarEvents o={orgId} m={snap.data} refresh={refresh} report={report} readOnly={!manager}/>;
  if(active==='autopilot-setup'&&manager)return <V9Setup {...props} onMaster={()=>go('master')} onRules={()=>go('rules')} onGenerate={()=>go('weekly')}/>;
  if(active==='master'&&manager)return <MasterView o={orgId} data={snap.data} refresh={refresh} report={report}/>;
  if(active==='imports')return <ImportCenter o={orgId} data={snap.data} versions={snap.versions} refresh={refresh} report={report} role={role??undefined}/>;
  if(active==='reports')return <StudioReports m={snap.data} versions={snap.versions}/>;
  if(active==='board'&&manager)return <BoardLinks o={orgId} m={snap.data} slug={org.slug} refresh={refresh} report={report} role={role!}/>;
  if(active==='settings'&&manager)return <Settings o={orgId} org={org} data={snap.data} refresh={refresh} report={report} role={role!}/>;
  if(active==='members'&&role==='owner')return <AdminMembers o={orgId} report={report}/>;
  return <Dashboard data={snap.data} versions={snap.versions} go={go} manager={manager} onGenerateNext={()=>{go('weekly');setWeeklyAuto(true)}}/>;
 };
 const activeNav=nav.find(n=>n.key===active);
 const accountLabel=isManagedTeacher(session.user)?(session.user.email?.split('@')[0]??'Teacher account'):(session.user.email??'Account');
 const accountInitials=accountLabel.split('@')[0].slice(0,2).toUpperCase();
 const switchOrganisation=(value:string)=>{if(value==='new'){setCreateOpen(true);setDrawer(false);return}setOrgId(value);go('dashboard')};
 return <div className={'app-shell '+(collapsed?'collapsed':'')} data-brand-accent={brand.accent?'true':undefined} style={brandingStyle(brand)}>
  <div className={'mobile-scrim '+(drawer?'show':'')} onClick={()=>setDrawer(false)}/>
  <aside id="workspace-sidebar" className={'sidebar '+(drawer?'mobile-open':'')}>
   <div className="sidebar-top"><Brand branding={brand}/><button title="Collapse sidebar" aria-label="Collapse sidebar" className="icon secondary desktop-collapse" onClick={()=>setCollapsed(true)}><PanelLeftClose size={18}/></button><button className="icon secondary mobile-close" onClick={()=>setDrawer(false)} aria-label="Close menu"><X size={20}/></button></div>
   <div className="rail-workspace"><span className="eyebrow">{t("YOUR WORKSPACE")}</span><strong title={org.name}>{org.name}</strong></div>
   <nav className="side-nav" aria-label="Workspace navigation">{sectionNames.map(group=><div className="nav-section" key={group}><div className="nav-group-label">{t(group)}</div>{nav.filter(n=>n.section===group).map(({icon:Icon,label,key})=><button className={active===key?'active':''} key={key} title={t(label)} aria-label={t(label)} onClick={()=>go(key)} aria-current={active===key?'page':undefined}><Icon size={21}/><span>{t(label)}</span>{active===key&&<i aria-hidden="true"/>}</button>)}</div>)}</nav>
   <div className="sidebar-bottom"><div className="account"><div className="avatar" aria-hidden="true">{accountInitials}</div><div className="account-info"><b title={accountLabel}>{accountLabel}</b><small>{role?.replaceAll('_',' ')??'No role'}</small></div></div>{!isManagedTeacher(session.user)&&<button className="secondary sign-out" title="Copy your account ID" aria-label="Copy account ID" onClick={()=>void copyAccount()}><ShieldCheck size={18}/><span>{t("Copy account ID")}</span></button>}<button className="secondary sign-out" title="Sign out" aria-label="Sign out" onClick={()=>void signOut()}><LogOut size={18}/><span>{t("Sign out")}</span></button></div>
  </aside>
  <div className="main-shell">
   <header className="topbar">
    <div className="topbar-left">
     <button className="icon secondary mobile-menu" aria-label="Open menu" aria-controls="workspace-sidebar" aria-expanded={drawer} onClick={()=>setDrawer(true)}><Menu size={21}/></button>
     {collapsed&&<button className="icon secondary desktop-expand" aria-label="Expand sidebar" aria-controls="workspace-sidebar" aria-expanded={!collapsed} onClick={()=>setCollapsed(false)}><PanelLeftOpen size={20}/></button>}
     <div className="workspace-picker">{brand.logo?<img className="workspace-brand-logo" alt="" src={brand.logo}/>:<Building2 size={17}/>}<select aria-label="Current organisation" value={orgId} onChange={e=>switchOrganisation(e.target.value)}>{orgList.map(o=><option key={o.id} value={o.id}>{o.id===orgId&&brand.appName?brand.appName:o.name}</option>)}<option value="new">+ Join / create organisation</option></select><ChevronDown size={15}/></div>
     <span className="breadcrumb"><ChevronRight size={14}/> <strong>{t(activeNav?.label??"")}</strong></span>
    </div>
    <div className="toolbar topbar-actions"><button className="search-trigger secondary" aria-label="Find a page" onClick={()=>{setPalette(true);setQuery('')}}><Search size={19}/><span>{t("Find a page")}</span><kbd>Ctrl K</kbd></button><span className="connection"><span className="pulse-dot"/> {t("Online")}</span><LanguageToggle/>{themeButton}<button className="icon secondary" aria-label="Open notifications" onClick={()=>go('notifications')}><Bell size={20}/></button></div>
   </header>
   <main key={scopeKey+':'+active} className="main-content"><Suspense fallback={<Loader label="Loading module…"/>}>{content()}</Suspense>{loadError&&snap&&<div className="message error" role="alert">Refreshing data failed: {loadError}</div>}</main>
  </div>
  <nav className="bottom-nav" aria-label="Mobile navigation">{(editor?nav.filter(n=>['dashboard','studio','master','reports'].includes(n.key)):nav).map(({key,label,icon:Icon})=><button key={key} aria-label={t(label)} aria-current={active===key?'page':undefined} className={active===key?'active':''} onClick={()=>go(key)}><Icon size={21}/><span>{t(label==='Timetable Studio'?'Studio':label==='Master data'?'Data':label)}</span></button>)}<button aria-label="More" aria-expanded={drawer} onClick={()=>setDrawer(true)}><Command size={20}/><span>{t("More")}</span></button></nav>
  {palette&&<div className="overlay" onClick={()=>setPalette(false)}><div className="command-palette card" role="dialog" aria-modal="true" aria-label="Find a page" onClick={e=>e.stopPropagation()}><div className="inline-field"><Search size={20}/><input autoFocus aria-label="Find a page" value={query} onChange={e=>setQuery(e.target.value)} placeholder="Type a page name…"/><button className="icon secondary" aria-label="Close page search" onClick={()=>setPalette(false)}><X size={19}/></button></div><div className="command-results">{nav.filter(n=>(n.label.toLowerCase().includes(query.toLowerCase())||t(n.label).toLowerCase().includes(query.toLowerCase()))).map(({key,label,icon:Icon})=><button className="secondary" key={key} onClick={()=>go(key)}><Icon size={19}/>{t(label)}<ArrowRight size={15}/></button>)}{!nav.some(n=>n.label.toLowerCase().includes(query.toLowerCase()))&&<p className="empty">No pages match your search.</p>}</div></div></div>}
  {toastView}
 </div>
}
