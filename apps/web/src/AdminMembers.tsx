import {useState,useEffect,useRef} from 'react';
import {UserPlus,Shield,Link2,Trash2,Search,Users,UserRound,Info,GraduationCap} from 'lucide-react';
import {rpc,rows,type Row} from './api';
import TeacherInvitePanel from './TeacherInvitePanel';
import ManagedTeacherLoginPanel from './ManagedTeacherLoginPanel';
import {EmptyState,humanize,Metric,PanelHeader,Pill,SectionHero} from './secondary-ui';

const roleOptions=['academic_manager','branch_manager','operator','teacher','viewer'];
export default function AdminMembers({o,report}:{o:string;report:(s:string)=>void}){
 const [members,setMembers]=useState<Row[]>([]),[teachers,setTeachers]=useState<Row[]>([]),[links,setLinks]=useState<Row[]>([]),[user,setUser]=useState(''),[role,setRole]=useState('operator'),[teacher,setTeacher]=useState(''),[busy,setBusy]=useState(''),[search,setSearch]=useState(''),[loading,setLoading]=useState(true),[loadError,setLoadError]=useState(false);
 const formRef=useRef<HTMLDivElement>(null),current=useRef({org:o,request:0});
 async function load(){
  const org=o,request=++current.current.request;setLoading(true);setLoadError(false);
  try{const [a,b,c]=await Promise.all([rows('organization_members',org),rows('teachers',org),rows('teacher_user_links',org)]);if(current.current.org===org&&current.current.request===request){setMembers(a);setTeachers(b);setLinks(c)}}catch(e){if(current.current.org===org&&current.current.request===request){setLoadError(true);report(String(e))}}finally{if(current.current.org===org&&current.current.request===request)setLoading(false)}
 }
 useEffect(()=>{current.current.org=o;setMembers([]);setTeachers([]);setLinks([]);setUser('');setRole('operator');setTeacher('');setBusy('');setSearch('');void load();return()=>{current.current.request++}},[o]);
 async function save(){
  if(busy||loading)return;setBusy('save');
  let memberSaved=false;
  try{
   const uid=user.trim();if(!/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(uid))throw Error('Enter the existing account UUID from its account page.');
   if(role==='teacher'&&teacher)await rpc('cp_save_teacher_member',{o,u:uid,t:teacher});
   else await rpc('cp_set_member',{o,u:uid,r:role});
   memberSaved=true;
   if(current.current.org===o){await load();report('Member saved');setUser('');setRole('operator');setTeacher('')}
  }catch(e){if(current.current.org===o){if(memberSaved){await load();report('Member role saved, but teacher linking failed. Review the member and retry linking: '+String(e))}else report(String(e))}}finally{if(current.current.org===o)setBusy('')}
 }
 function edit(m:Row){setUser(m.user_id);setRole(m.role);setTeacher(links.find(l=>l.user_id===m.user_id)?.teacher_id??'');requestAnimationFrame(()=>formRef.current?.scrollIntoView({behavior:'smooth',block:'start'}))}
 async function remove(m:Row){if(busy||!confirm('Remove this member from your organisation?'))return;setBusy(m.user_id);try{await rpc('cp_remove_member',{o,u:m.user_id});if(current.current.org===o){await load();report('Member removed');if(user===m.user_id){setUser('');setTeacher('');setRole('operator')}}}catch(e){if(current.current.org===o)report(String(e))}finally{if(current.current.org===o)setBusy('')}}
 const term=search.trim().toLowerCase();const matched=members.filter(m=>{const name=teachers.find(t=>t.id===links.find(l=>l.user_id===m.user_id)?.teacher_id)?.name??'';return !term||[m.user_id,humanize(m.role),name].join(' ').toLowerCase().includes(term)});
 const isUpdate=members.some(m=>m.user_id===user.trim());
 return <section className="cp-secondary">
  <SectionHero eyebrow="Access administration" title="Members & roles" description="Give existing accounts access to this organisation only. Manage permissions and link verified teacher accounts." icon={Shield}/>
  <div className="sec-metrics"><Metric icon={Users} label="Organisation members" value={(loading||loadError)&&!members.length?'—':members.length} tone="blue" caption="Accounts with access"/><Metric icon={Shield} label="Owners" value={(loading||loadError)&&!members.length?'—':members.filter(m=>m.role==='owner').length} tone="violet" caption="Protected owner role"/><Metric icon={GraduationCap} label="Teacher links" value={(loading||loadError)&&!members.length?'—':links.length} tone="mint" caption="Verified account assignments"/></div>
  {!loadError&&(members.length>0||!loading)&&<ManagedTeacherLoginPanel key={'managed-'+o} o={o} teachers={teachers} links={links} onChanged={load} report={report}/>}
  {!loading&&!loadError&&<TeacherInvitePanel key={o} o={o} teachers={teachers} links={links} report={report}/>}
  <div className="sec-panel" ref={formRef}><PanelHeader title={isUpdate?'Update member':'Add a member'} description="Ask the person to create their own account and share their account UUID. This operation does not email or create a password." icon={UserPlus}/>
   <form className="sec-form" onSubmit={e=>{e.preventDefault();void save()}}><label>Account UUID<input required value={user} onChange={e=>setUser(e.target.value)} placeholder="Existing user ID" autoComplete="off" spellCheck={false}/></label><label>Role<select aria-label="Role" value={role} onChange={e=>{setRole(e.target.value);if(e.target.value!=='teacher')setTeacher('')}}>{roleOptions.map(r=><option key={r} value={r}>{humanize(r)}</option>)}</select></label>{role==='teacher'&&<label className="sec-span">Link verified teacher<select aria-label="Link verified teacher" value={teacher} onChange={e=>setTeacher(e.target.value)}><option value="">Link later</option>{teachers.filter(t=>t.active).map(t=><option value={t.id} key={t.id}>{t.name} ({t.code})</option>)}</select></label>}
    <div className="sec-callout"><Info size={17}/><p>Branch manager and viewer access remains restricted until scoped permissions are configured. Never share an owner login.</p></div>
    <div className="sec-actions"><button disabled={!!busy||loading||loadError}><UserPlus size={17}/> {busy==='save'?'Saving member…':'Save member'}</button>{user&&<button className="secondary" type="button" disabled={!!busy} onClick={()=>{setUser('');setRole('operator');setTeacher('')}}>Clear</button>}</div>
   </form>
  </div>
  <div className="sec-panel"><PanelHeader title="Organisation members" description="Review assigned roles and teacher links. The owner account cannot be edited or removed here." icon={Users} actions={<Pill tone="neutral">{matched.length} shown</Pill>}/>
   <div className="sec-filter-line"><div className="sec-search"><Search size={17} aria-hidden="true"/><input value={search} onChange={e=>setSearch(e.target.value)} placeholder="Search role, account or teacher…" aria-label="Search organisation members"/></div></div>
   {loading&&!members.length?<EmptyState icon={Users} title="Loading members…" description="Checking organisation membership."/>:loadError&&!members.length?<EmptyState icon={Shield} title="Unable to load members" description="Retry before making changes." action={<button className="secondary" onClick={()=>void load()}>Try again</button>}/>:!matched.length?<EmptyState icon={Users} title={members.length?'No matching members':'No members to show'} description={members.length?'Try a different account UUID, role or teacher name.':'Existing members will appear here when available.'}/>:<div className="sec-member-grid" aria-busy={loading}>{matched.map(m=>{const linked=teachers.find(t=>t.id===links.find(l=>l.user_id===m.user_id)?.teacher_id);return <article key={m.user_id} className="sec-member"><div className="sec-member-account"><span className="sec-member-avatar"><UserRound size={17} aria-hidden="true"/></span><div><small>Account UUID</small><code>{m.user_id}</code></div></div><div><Pill tone={m.role==='owner'?'violet':m.role==='teacher'?'mint':'neutral'}>{humanize(m.role)}</Pill></div><div className="sec-member-teacher"><small>Linked teacher</small>{linked?linked.name+' ('+linked.code+')':'—'}</div><div className="sec-actions">{m.role==='owner'?<Pill tone="violet"><Shield size={12}/> Protected</Pill>:<><button className="secondary" disabled={!!busy||loading} onClick={()=>edit(m)}><Link2 size={15}/> Edit</button><button className="danger" disabled={!!busy||loading} onClick={()=>void remove(m)}><Trash2 size={15}/> {busy===m.user_id?'Removing…':'Remove'}</button></>}</div></article>})}</div>}
  </div>
 </section>;
}
