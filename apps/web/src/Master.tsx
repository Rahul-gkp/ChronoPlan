import {useEffect,useState,useRef,Fragment} from 'react';
import {Plus,Save,Trash2,Archive,ArchiveRestore,Pencil,AlertTriangle,Building2,BookOpen,GraduationCap,Users,Layers,DoorOpen,Clock3,CalendarClock,CalendarCheck,ClipboardList,ArrowRight,Search,X,Route,ChevronRight,Tag,Check,Inbox,LoaderCircle,type LucideIcon} from 'lucide-react';
import {rows,saveRow,removeRow,relation,deleteRelation,type Row,type Master as Data} from './api';
import './master-ui.css';
import RoomSetup from './RoomSetup';
import {roomBuilding,roomBuildingKey,roomGroups} from './roomDirectory';
import {archiveImpact,directorySearch,isArchivalTable,setDirectoryActive,statusMatches,updateDirectoryRecord,type DirectoryStatus} from './masterDirectory';
type Field={key:string;label:string;type?:string;options?:{id:string;name:string}[];initial?:any;required?:boolean};
type Config={title:string;table:string;fields:Field[];relations?:{title:string;table:string;anchor:string;other:string;choices:{id:string;name:string;active?:boolean}[]}[]};
const name:Field[]=[{key:'name',label:'Name',required:true},{key:'code',label:'Code',required:true},{key:'active',label:'Active',type:'checkbox',initial:true}];
const label=(key:string,label:string,options:{id:string;name:string}[],required=true):Field=>({key,label,type:'select',options,required});
const num=(key:string,label:string,initial:number):Field=>({key,label,type:'number',initial});
const days=(key:string,label:string,initial:number[]):Field=>({key,label,type:'days',initial});
function configs(m:Data):Config[]{return [
 {title:'Branches',table:'branches',fields:[...name,{key:'open',label:'Open',type:'time',initial:'08:00'},{key:'close',label:'Close',type:'time',initial:'20:00'}]},
 {title:'Subjects',table:'subjects',fields:name},{title:'Courses',table:'courses',fields:name},
 {title:'Teachers',table:'teachers',fields:[...name,{key:'email',label:'Email',type:'email'},{key:'mobile',label:'Mobile'},days('weekly_offs','Weekly offs',[]),num('max_daily_lectures','Max daily lectures',6),num('max_weekly_lectures','Max weekly lectures',30),num('max_daily_minutes','Max daily minutes',540),num('max_consecutive','Max consecutive',4),num('min_break_minutes','Minimum break (min)',0),{key:'substitute_eligible',label:'Substitution eligible',type:'checkbox',initial:true}],relations:[{title:'Eligible subjects',table:'teacher_subjects',anchor:'teacher_id',other:'subject_id',choices:m.subjects},{title:'Eligible batches',table:'teacher_batches',anchor:'teacher_id',other:'batch_id',choices:m.batches},{title:'Assigned branches',table:'teacher_branches',anchor:'teacher_id',other:'branch_id',choices:m.branches}]},
 {title:'Batches',table:'batches',fields:[...name,label('branch_id','Branch',m.branches),label('course_id','Course',m.courses,false),num('strength','Strength',0),days('operating_days','Operating days',[1,2,3,4,5,6,7]),num('max_daily_classes','Max daily classes',6)],relations:[{title:'Subjects',table:'batch_subjects',anchor:'batch_id',other:'subject_id',choices:m.subjects}]},
 {title:'Classrooms',table:'classrooms',fields:[...name,label('branch_id','Branch',m.branches),{key:'building_name',label:'Building name (optional)'},num('capacity','Verified seating capacity',0)]},
 {title:'Time slots',table:'time_slots',fields:[{key:'label',label:'Label',required:true},label('branch_id','Branch',m.branches),{key:'start_time',label:'Start',type:'time',initial:'08:00'},{key:'end_time',label:'End',type:'time',initial:'09:20'},days('days','Days',[1,2,3,4,5,6,7])]},
 {title:'Session types',table:'session_types',fields:[...name.filter(x=>x.key!=='active'),{key:'color',label:'Colour',type:'color',initial:'#4F46E5'},...['teacher_required','room_required','batch_required','blocks_resources','counts_workload','student_visible'].map(k=>({key:k,label:k.replaceAll('_',' '),type:'checkbox',initial:k!=='room_required'}))]},
 {title:'Availability',table:'teacher_availability',fields:[label('teacher_id','Teacher',m.teachers),label('branch_id','Branch (optional)',m.branches,false),{key:'starts_at',label:'Start (IST)',type:'datetime-local',required:true},{key:'ends_at',label:'End (IST)',type:'datetime-local',required:true},label('state','State',['available','preferred','unavailable','reserved','approved_leave'].map(id=>({id,name:id.replace('_',' ')})))]},
 {title:'Lecture requirements',table:'batch_lecture_requirements',fields:[label('branch_id','Branch',m.branches),label('subject_id','Subject',m.subjects),num('count','Weekly lectures',1),num('duration_minutes','Duration (minutes)',80),num('priority','Priority',1)],relations:[{title:'Combined batches',table:'requirement_batches',anchor:'requirement_id',other:'batch_id',choices:m.batches}]},
 ]}
const sectionInfo:Record<string,{icon:LucideIcon;tone:string;description:string;singular:string}>={
 branches:{icon:Building2,tone:'blue',description:'Campuses, operating hours and travel connections.',singular:'branch'},
 subjects:{icon:BookOpen,tone:'lavender',description:'The subjects your classes can be assigned.',singular:'subject'},
 courses:{icon:GraduationCap,tone:'green',description:'Academic programmes and course categories.',singular:'course'},
 teachers:{icon:Users,tone:'green',description:'Faculty profiles, workload and verified eligibility.',singular:'teacher'},
 batches:{icon:Layers,tone:'lavender',description:'Teaching groups, programme, branch and subject links.',singular:'batch'},
 classrooms:{icon:DoorOpen,tone:'amber',description:'Teaching spaces grouped by branch and building, with verified seating capacity.',singular:'classroom'},
 time_slots:{icon:Clock3,tone:'blue',description:'Flexible periods and branch-specific operating days.',singular:'time slot'},
 session_types:{icon:CalendarClock,tone:'rose',description:'Lecture, exam, special session and resource rules.',singular:'session type'},
 teacher_availability:{icon:CalendarCheck,tone:'green',description:'Date-specific availability, leave and preferences.',singular:'availability record'},
 batch_lecture_requirements:{icon:ClipboardList,tone:'amber',description:'Weekly lecture targets, combined batches and priorities.',singular:'lecture requirement'},
};
const dayNames=['Monday','Tuesday','Wednesday','Thursday','Friday','Saturday','Sunday'];
const fieldDisplay=(f:Field,value:any)=>{
 if(f.type==='checkbox')return value?'Yes':'No';
 if(f.type==='datetime-local'&&value){const d=new Date(value);if(!isNaN(d.getTime()))return d.toLocaleString('en-IN',{timeZone:'Asia/Kolkata',dateStyle:'medium',timeStyle:'short'})}
 if(f.type==='days'&&Array.isArray(value))return value.length?value.map((x:number)=>dayNames[x-1]?.slice(0,3)??x).join(', '):'None';
 return f.options?.find(a=>a.id===value)?.name??String(value??'—')
};
export default function MasterView({o,data,refresh,report}:{o:string;data:Data;refresh:()=>Promise<void>;report:(s:string)=>void}){
 const list=configs(data),[selected,setSelected]=useState('branches'),[items,setItems]=useState<Row[]>([]),[form,setForm]=useState<Row|null>(null),[linkRows,setLinkRows]=useState<Record<string,Row[]>>({}),[busy,setBusy]=useState(false),[loading,setLoading]=useState(true),[search,setSearch]=useState(''),[status,setStatus]=useState<DirectoryStatus>('active'),[confirmStatus,setConfirmStatus]=useState(false);
 const c=list.find(x=>x.table===selected)!,info=sectionInfo[selected],Icon=info.icon,archival=isArchivalTable(c.table);
 const editorRef=useRef<HTMLDivElement>(null),requestRef=useRef(0),statusActionRef=useRef<HTMLButtonElement>(null),confirmationRef=useRef<HTMLElement>(null);
 const [roomBranch,setRoomBranch]=useState(''),[roomBuildingFilter,setRoomBuildingFilter]=useState('');
 const [alias,setAlias]=useState(''),[aliases,setAliases]=useState<Row[]>([]);
 const [travelFrom,setTravelFrom]=useState(''),[travelTo,setTravelTo]=useState(''),[travelMinutes,setTravelMinutes]=useState(15);
 const load=async()=>{
  const id=++requestRef.current;
  setLoading(true);
  try{
   const [records,links]=await Promise.all([rows(c.table,o),Promise.all((c.relations??[]).map(async r=>[r.table,await rows(r.table,o)] as const))]);
   if(id===requestRef.current){setItems(records);setLinkRows(Object.fromEntries(links))}
  }catch(e){if(id===requestRef.current)report(String(e))}finally{if(id===requestRef.current)setLoading(false)}
 };
 useEffect(()=>{setForm(null);setSearch('');setStatus('active');setConfirmStatus(false);setItems([]);setLinkRows({});setAlias('');setRoomBranch('');setRoomBuildingFilter('');void load();return()=>{requestRef.current++}},[selected,o]);
 useEffect(()=>{let current=true;if(selected==='teachers')void rows('teacher_aliases',o).then(records=>{if(current)setAliases(records)}).catch(e=>{if(current)report(String(e))});else setAliases([]);return()=>{current=false}},[selected,o,form?.id]);
 useEffect(()=>{if(confirmStatus)confirmationRef.current?.querySelector('button')?.focus()},[confirmStatus]);
 const openEditor=(record:Row)=>{
  setForm(record);setAlias('');setConfirmStatus(false);
  if(typeof window!=='undefined'&&window.matchMedia('(max-width:1020px)').matches)requestAnimationFrame(()=>editorRef.current?.scrollIntoView({behavior:'smooth',block:'start'}))
 };
 function fresh(){openEditor({id:crypto.randomUUID(),...Object.fromEntries(c.fields.map(f=>[f.key,f.initial??(f.type==='checkbox'?false:'')])),...(selected==='classrooms'&&roomBranch?{branch_id:roomBranch}:{})})}
 async function save(){
  if(!form||confirmStatus||busy)return;setBusy(true);
  try{
   const v:Row={id:form.id};
   for(const f of c.fields){if(archival&&f.key==='active')continue;let x=form[f.key];if(f.key==='name'||f.key==='code'||f.key==='building_name')x=String(x??'').trim();if(f.required&&(x===''||x==null))throw Error(f.label+' is required');if(f.type==='select'&&x==='')x=null;if(f.type==='datetime-local'&&x&&String(x).length===16)x=x+':00+05:30';v[f.key]=x}
   if(c.table==='classrooms'){
    if(!Number.isInteger(v.capacity)||v.capacity<0||v.capacity>100000)throw Error('Enter a valid verified seating capacity, or 0 if unknown.');
    if(String(v.building_name).length>80)throw Error('Building name must be at most 80 characters.');
    if(selectedExists&&recordStatus&&v.capacity<=0)throw Error('Archive this classroom before clearing its verified capacity.');
   }
   if(isArchivalTable(c.table)){
    if(selectedExists){
     const {id,...fields}=v,stored=items.find(x=>x.id===id);
     const changes=Object.fromEntries(Object.entries(fields).filter(([key,val])=>JSON.stringify(val)!==JSON.stringify(stored?.[key])));
     if(Object.keys(changes).length)await updateDirectoryRecord(c.table,o,id,changes);
    }else{const activate=c.table!=='classrooms'||v.capacity>0;await saveRow(c.table,o,{...v,active:activate});v.active=activate;setStatus(activate?'active':'archived');setSearch('');if(c.table==='classrooms'){setRoomBranch('');setRoomBuildingFilter('')}}
   }else await saveRow(c.table,o,v);
   setForm(old=>old&&old.id===v.id?{...old,...v}:old);await load();await refresh();report('Saved '+info.singular+(c.table==='classrooms'&&v.active===false?' as archived; verify capacity before restoring.':''))
  }catch(e){report(String(e))}finally{setBusy(false)}
 }
 const update=(key:string,val:any)=>{if(!busy&&!confirmStatus)setForm(f=>({...f,[key]:val}))};
 const selectedExists=!!form&&items.some(x=>x.id===form.id);
 async function setTeacherAlias(value:string,add:boolean){
  if(!form||!value.trim())return;
  try{const f={teacher_id:form.id,alias:value.trim()};if(add)await relation('teacher_aliases',o,f);else await deleteRelation('teacher_aliases',o,f);setAlias('');setAliases(await rows('teacher_aliases',o));await refresh()}catch(e){report(String(e))}
 }
 async function setTravel(){
  if(!travelFrom||!travelTo||travelFrom===travelTo||travelMinutes<0){report('Choose two distinct branches and a non-negative travel time');return}
  try{const f={from_branch_id:travelFrom,to_branch_id:travelTo};await saveRow('branch_travel_times',o,{...f,minutes:travelMinutes});await refresh();report('Directional travel time saved')}catch(e){report(String(e))}
 }
 async function toggle(rel:NonNullable<Config['relations']>[number],id:string,checked:boolean){
  if(!form)return;try{const f={[rel.anchor]:form.id,[rel.other]:id};if(checked)await relation(rel.table,o,f);else await deleteRelation(rel.table,o,f);await load();await refresh()}catch(e){report(String(e))}
 }
 async function changeStatus(){
  if(!form||!isArchivalTable(c.table)||!selectedExists||busy||hasUnsavedChanges||typeof recordStatus!=='boolean')return;
  const active=!recordStatus;
  if(c.table==='classrooms'&&active&&Number(form.capacity)<=0){report('Enter verified positive seating capacity before restoring.');return}
  setBusy(true);try{
   await setDirectoryActive(c.table,o,form.id,active);
   setForm({...form,active});setConfirmStatus(false);
   setStatus(active?'active':'archived');setSearch('');
   await load();await refresh();report((active?'Restored ':'Archived ')+info.singular);
  }catch(e){report(String(e))}finally{setBusy(false)}
 }
 async function remove(){
  if(!form||archival||!confirm('Delete this record? Referenced records cannot be deleted.'))return;
  setBusy(true);try{await removeRow(c.table,o,form.id);setForm(null);await load();await refresh()}catch(e){report(String(e))}finally{setBusy(false)}
 }
 const filtered=items.filter(x=>(selected!=='classrooms'||((!roomBranch||x.branch_id===roomBranch)&&(!roomBuildingFilter||(roomBuildingFilter==='__unset__'?!roomBuilding(x):roomBuildingKey(x)===roomBuildingFilter))))&&(!archival||statusMatches(x,status))&&directorySearch(x,search,c.fields.map(f=>f.key),[
  ...c.fields.map(f=>f.options?.find(option=>option.id===x[f.key])?.name??''),
  ...(selected==='teachers'?aliases.filter(a=>a.teacher_id===x.id).map(a=>String(a.alias)):[]),
  ...(selected==='teachers'?data.teachers.find(t=>t.id===x.id)?.subjectIds.map(id=>data.subjects.find(s=>s.id===id)?.name??'')??[]:[]),
 ]));
 const statusLabel=(active:boolean)=>active?'Active':archival?'Archived':'Inactive';
 const recordStatus=items.find(x=>x.id===form?.id)?.active;
 const hasUnsavedChanges=selectedExists&&!!form&&c.fields.some(f=>f.key!=='active'&&JSON.stringify(form[f.key])!==JSON.stringify(items.find(x=>x.id===form.id)?.[f.key]));
 const metrics=[{table:'branches',count:data.branches.length,label:'Branches'},{table:'teachers',count:data.teachers.length,label:'Teachers'},{table:'batches',count:data.batches.length,label:'Batches'},{table:'classrooms',count:data.rooms.length,label:'Classrooms'}];
 const firstField=c.fields[0];
 const tableFields=selected==='classrooms'?c.fields:c.fields.slice(0,4);
 const groups=selected==='classrooms'?roomGroups(filtered,data.branches):[{key:'all',label:'',rows:filtered}];
 const buildings=[...new Map(items.filter(x=>!roomBranch||x.branch_id===roomBranch).map(x=>[roomBuildingKey(x),roomBuilding(x)])).entries()].filter(([k])=>!!k).sort((a,b)=>a[1].localeCompare(b[1]));
 const needsCapacity=selected==='classrooms'&&Number(form?.capacity??0)<=0;
 return <section className="master-view">
  <header className="page-head master-page-head">
   <div><span className="master-kicker">ACADEMIC DIRECTORY</span><h1>Master data</h1><p>Manage your independent academic directory and rules.</p></div>
   <button disabled={busy} onClick={fresh}><Plus size={17}/> Add {archival?info.singular:c.title.toLowerCase()}</button>
  </header>
  <div className="master-overview" aria-label="Directory overview">
   {metrics.map(metric=>{const m=sectionInfo[metric.table],MetricIcon=m.icon;return <button type="button" key={metric.table} className={'master-metric tone-'+m.tone+(selected===metric.table?' chosen':'')} aria-pressed={selected===metric.table} disabled={busy} onClick={()=>setSelected(metric.table)}>
    <span className="master-metric-icon"><MetricIcon size={17}/></span><span className="master-metric-copy"><small>{metric.label}</small><strong>{metric.count}</strong></span><ChevronRight className="master-metric-arrow" size={16}/>
   </button>})}
  </div>
  <nav aria-label="Master data categories" className="master-tabs">
   {list.map(x=>{const ItemIcon=sectionInfo[x.table].icon;return <button type="button" className={x.table===selected?'active':''} aria-current={x.table===selected?'page':undefined} key={x.table} disabled={busy} onClick={()=>setSelected(x.table)}><ItemIcon size={16}/>{x.title}</button>})}
  </nav>
  <div className={'master-split'+(form?' with-editor':'')}>
   <div className="card master-record-card">
    <div className="master-card-heading">
     <span className={'master-category-icon tone-'+info.tone}><Icon size={22}/></span>
     <div><span className="master-kicker">DIRECTORY</span><h2>{c.title}</h2><p>{info.description}</p></div>
     <span className="master-count">{loading?'Loading':items.length+' records'}</span>
    </div>
    <label className="master-search"><Search size={17}/><input aria-label={'Search '+c.title.toLowerCase()} placeholder={archival?'Search name, code or details':'Search '+c.title.toLowerCase()} value={search} onChange={e=>setSearch(e.target.value)}/>{search&&<button type="button" className="icon master-clear-search" aria-label="Clear search" onClick={()=>setSearch('')}><X size={16}/></button>}</label>
    {selected==='classrooms'&&<div className="room-directory-filters"><label>Branch filter<select aria-label="Classroom branch filter" value={roomBranch} onChange={e=>{setRoomBranch(e.target.value);setRoomBuildingFilter('')}}><option value="">All branches</option>{data.branches.map(b=><option key={b.id} value={b.id}>{b.name}</option>)}</select></label><label>Building filter<select aria-label="Classroom building filter" value={roomBuildingFilter} onChange={e=>setRoomBuildingFilter(e.target.value)}><option value="">All buildings</option><option value="__unset__">Building not set</option>{buildings.map(([key,title])=><option key={key} value={key}>{title}</option>)}</select></label><RoomSetup key={o} o={o} branches={data.branches} disabled={busy||loading} onCreated={async pending=>{setForm(null);setStatus(pending?'archived':'active');setSearch('');setRoomBranch('');setRoomBuildingFilter('');await load();await refresh()}} report={report}/></div>}
    {archival&&<div className="master-directory-controls"><div className="master-status-filter" role="group" aria-label="Record status">
     {(['active','archived','all'] as const).map(key=><button key={key} type="button" className={status===key?'active':'secondary'} aria-pressed={status===key} onClick={()=>setStatus(key)}>{key==='active'?'Active':key==='archived'?'Archived':'All'} <span>{items.filter(row=>statusMatches(row,key)).length}</span></button>)}
    </div><p>Archive and restore records without deleting timetable history.</p></div>}
    {loading&&!items.length?<div className="master-empty"><LoaderCircle size={25} className="master-loading"/><p role="status">Loading {c.title.toLowerCase()}…</p></div>:filtered.length?<>
     <div className="table-wrap master-desktop-table">
      <table><thead><tr>{tableFields.map(f=><th scope="col" key={f.key}>{f.key==='active'?'Status':f.label}</th>)}{archival&&<th scope="col">Action</th>}</tr></thead>
       <tbody>{groups.map(g=><Fragment key={g.key}>{g.label&&<tr className="room-group-heading"><th colSpan={tableFields.length+(archival?1:0)}>{g.label} · {g.rows.length} rooms</th></tr>}{g.rows.map(x=><tr className={'clickable'+(form?.id===x.id?' master-selected':'')} key={x.id} onClick={()=>{if(!busy)openEditor({...x})}}>
        {tableFields.map((f,i)=><td key={f.key}>{i===0?<button type="button" className="master-table-link" onClick={e=>{e.stopPropagation();if(!busy)openEditor({...x})}} aria-label={'Edit '+fieldDisplay(f,x[f.key])}>{fieldDisplay(f,x[f.key])}<ChevronRight size={14}/></button>:f.key==='active'?<span className={'master-status '+(x[f.key]?'is-active':'')}>{statusLabel(x[f.key])}</span>:selected==='classrooms'&&f.key==='capacity'&&!x.capacity?'Not verified':selected==='classrooms'&&f.key==='building_name'&&!roomBuilding(x)?'Not set':fieldDisplay(f,x[f.key])}</td>)}
       {archival&&<td><button type="button" className="secondary master-edit-action" onClick={e=>{e.stopPropagation();if(!busy)openEditor({...x})}} aria-label={'Edit details for '+x.name}><Pencil size={14}/> Edit</button></td>}
       </tr>)}</Fragment>)}</tbody>
      </table>
     </div>
     <div className="master-mobile-list" aria-label={c.title+' records'}>
      {groups.map(g=><Fragment key={g.key}>{g.label&&<h4 className="room-mobile-group">{g.label} · {g.rows.length} rooms</h4>}{g.rows.map(x=><button type="button" className={'master-record-item'+(form?.id===x.id?' master-selected':'')} key={x.id} disabled={busy} onClick={()=>openEditor({...x})} aria-label={'Edit '+fieldDisplay(firstField,x[firstField.key])}>
       <span className={'master-record-icon tone-'+info.tone}><Icon size={18}/></span>
       <span className="master-record-copy"><strong>{fieldDisplay(firstField,x[firstField.key])}</strong><span>{(selected==='classrooms'?[x.code,x.capacity?x.capacity+' seats':'Capacity not verified']:c.fields.slice(1,4).filter(f=>f.key!=='active').map(f=>fieldDisplay(f,x[f.key]))).join(' · ')}</span></span>
       {Object.prototype.hasOwnProperty.call(x,'active')&&<span className={'master-status '+(x.active?'is-active':'')}>{statusLabel(x.active)}</span>}
       {archival?<span className="master-mobile-edit"><Pencil size={14}/> Edit</span>:<ChevronRight size={16} className="master-record-arrow"/>}
      </button>)}</Fragment>)}
     </div>
    </>:<div className="master-empty">
     <span className={'master-empty-icon tone-'+info.tone}><Inbox size={28}/></span>
     <h3>{items.length&&archival&&!search&&status==='archived'?'No archived records':items.length?'No matching records':'No records'}</h3><p>{items.length?'Try another search or status filter.':'Add your first '+info.singular+' to the directory.'}</p>
     {items.length?<button className="secondary" onClick={()=>{setSearch('');setStatus('all');setRoomBranch('');setRoomBuildingFilter('')}}>Show all records</button>:<button className="secondary" onClick={fresh}><Plus size={16}/> Add {archival?info.singular:c.title.toLowerCase()}</button>}
    </div>}
    {!!items.length&&<p className="master-list-footer" aria-live="polite">{filtered.length} of {items.length} records</p>}
   </div>
   {form&&<div className="card master-editor" ref={editorRef}>
    <div className="master-editor-heading"><span className={'master-category-icon tone-'+info.tone}><Icon size={20}/></span><div><span className="master-kicker">{c.title.toUpperCase()}</span><h2>{archival?(selectedExists?'Edit '+info.singular:'New '+info.singular):selectedExists?'Edit record':'New record'}</h2>{selectedExists&&<p>{fieldDisplay(firstField,form[firstField.key])}</p>}</div><button className="secondary icon master-close" type="button" aria-label="Close editor" disabled={busy} onClick={()=>setForm(null)}><X size={18}/></button></div>
    {archival&&selectedExists&&<div className="master-record-state"><span className={'master-status '+(recordStatus?'is-active':'')}>{statusLabel(!!recordStatus)}</span><span>{recordStatus?'Available for new scheduling':'Retained for history. Restore to use in new scheduling.'}</span></div>}
    <form onSubmit={e=>{e.preventDefault();void save()}} className="form-grid master-form">
     {c.fields.filter(f=>!archival||f.key!=='active').map(f=>
      f.type==='days'?<fieldset className="master-days-field" key={f.key}><legend>{f.label}</legend><div className="days">{['M','T','W','T','F','S','S'].map((d,i)=>{const isOn=(form[f.key]??[]).includes(i+1);return <button type="button" key={i} disabled={busy||confirmStatus} aria-pressed={isOn} aria-label={dayNames[i]} className={isOn?'active':''} onClick={()=>update(f.key,isOn?form[f.key].filter((v:number)=>v!==i+1):[...(form[f.key]??[]),i+1])}>{d}</button>})}</div></fieldset>:
      <label key={f.key} className={f.type==='checkbox'?'master-toggle-field':''}>
       {f.label}{f.type==='checkbox'?<span className="master-toggle-control"><input type="checkbox" disabled={busy||confirmStatus} checked={!!form[f.key]} onChange={e=>update(f.key,e.target.checked)}/><span>{form[f.key]?'Enabled':'Disabled'}</span></span>:
       f.type==='select'?<select aria-label={f.label} disabled={busy||confirmStatus} required={f.required} value={form[f.key]??''} onChange={e=>update(f.key,e.target.value)}><option value="">Choose...</option>{f.options?.map(x=><option key={x.id} value={x.id}>{x.name}</option>)}</select>:
       <input type={f.type??'text'} disabled={busy||confirmStatus} required={f.required} min={selected==='classrooms'&&f.key==='capacity'?0:undefined} max={selected==='classrooms'&&f.key==='capacity'?100000:undefined} maxLength={f.key==='building_name'?80:undefined} value={f.type==='datetime-local'&&form[f.key]?String(form[f.key]).length===16?String(form[f.key]):new Date(new Date(form[f.key]).getTime()+330*60000).toISOString().slice(0,16):form[f.key]??''} onChange={e=>update(f.key,f.type==='number'?Number(e.target.value):e.target.value)}/>}
      </label>)}
     {selected==='classrooms'&&<div className="room-editor-note"><p>Codes must be unique within the selected branch, including different buildings. Enter the actual verified seat count.</p>{needsCapacity&&<p>{selectedExists?'Capacity is unknown. Verify it before activating or restoring this room.':'Capacity 0 creates an archived room. Set the real capacity before restoring it.'}</p>}</div>}
     <div className="master-form-actions"><button disabled={busy||confirmStatus}><Save size={16}/> {archival?(selectedExists?'Save changes':'Create '+info.singular):'Save record'}</button>{selectedExists&&archival?<button type="button" className="secondary master-archive-action" ref={statusActionRef} disabled={busy||confirmStatus||hasUnsavedChanges||loading||(!recordStatus&&needsCapacity)} onClick={()=>setConfirmStatus(true)}>{recordStatus?<Archive size={16}/>:<ArchiveRestore size={16}/>} {recordStatus?'Archive':'Restore'} {info.singular}</button>:selectedExists&&<button type="button" className="danger" disabled={busy} onClick={()=>void remove()}><Trash2 size={16}/> Delete</button>}</div>
    </form>
    {archival&&selectedExists&&hasUnsavedChanges&&!confirmStatus&&<p className="master-state-reminder">Save or discard edits before changing the record status.</p>}
    {confirmStatus&&selectedExists&&isArchivalTable(c.table)&&<section ref={confirmationRef} onKeyDown={e=>{if(e.key==='Escape'&&!busy){e.preventDefault();setConfirmStatus(false);requestAnimationFrame(()=>statusActionRef.current?.focus())}}} role="alertdialog" aria-modal="false" aria-label={(recordStatus?'Archive ':'Restore ')+info.singular} className="master-status-confirm"><h3><AlertTriangle size={18}/> {recordStatus?'Archive':'Restore'} {form.name}?</h3>
     {recordStatus?<><p>This does not delete the record, its existing sessions, or its links.</p><ul>{archiveImpact(c.table,form.id,data).map(text=><li key={text}>{text}</li>)}</ul></>:<p>This makes the record active again using its retained settings and links. Check scheduling eligibility, availability and requirements before generating a new timetable. Existing sessions will not be changed.</p>}
     <div className="master-confirm-actions"><button className="secondary" type="button" disabled={busy} onClick={()=>{setConfirmStatus(false);requestAnimationFrame(()=>statusActionRef.current?.focus())}}>Cancel</button><button type="button" disabled={busy} onClick={()=>void changeStatus()}>{recordStatus?'Confirm archive':'Confirm restore'}</button></div>
    </section>}
    {selectedExists&&(c.relations??[]).map(rel=>{
     const linked=(linkRows[rel.table]??[]).filter(l=>l[rel.anchor]===form.id).length;
     return <div key={rel.table} className="master-relation"><div className="master-relation-heading"><h3>{rel.title}</h3><span className="master-count">{linked} selected</span></div>{rel.choices.length?<div className="master-choice-list">{rel.choices.map(x=>{const checked=(linkRows[rel.table]??[]).some(l=>l[rel.anchor]===form.id&&l[rel.other]===x.id);return <label key={x.id}><input type="checkbox" disabled={confirmStatus||busy||(!checked&&x.active===false)} checked={checked} onChange={e=>void toggle(rel,x.id,e.target.checked)}/>{x.name}{x.active===false?' (archived/inactive)':''}</label>})}</div>:<p>Create those master records first.</p>}</div>
    })}
    {selectedExists&&selected==='teachers'&&<div className="master-relation"><div className="master-relation-heading"><h3><Tag size={17}/> Teacher aliases</h3><span className="master-count">{aliases.filter(a=>a.teacher_id===form.id).length}</span></div><p>Verify each alias. Similar names are not merged.</p><div className="master-alias-list">{aliases.filter(a=>a.teacher_id===form.id).map(a=><div className="master-alias-item" key={a.alias}><span>{a.alias}</span><button type="button" className="secondary" disabled={busy||confirmStatus} onClick={()=>void setTeacherAlias(a.alias,false)}>Remove</button></div>)}</div><div className="master-alias-add"><input aria-label="New alias" placeholder="New alias" value={alias} onChange={e=>setAlias(e.target.value)}/><button type="button" disabled={busy||confirmStatus} onClick={()=>void setTeacherAlias(alias,true)}>Add alias</button></div></div>}
   </div>}
  </div>
  {selected==='branches'&&<section className="card master-travel">
   <div className="master-card-heading"><span className="master-category-icon tone-blue"><Route size={22}/></span><div><span className="master-kicker">SCHEDULING RULE</span><h2>Branch travel times</h2><p>Direction matters. Set both paths when teachers travel both ways. Missing routes block same-day branch changes.</p></div><span className="master-count">{data.travel.length} routes</span></div>
   <div className="master-travel-form">
    <label>From branch<select value={travelFrom} onChange={e=>setTravelFrom(e.target.value)}><option value="">From branch</option>{data.branches.map(b=><option key={b.id} value={b.id}>{b.name}</option>)}</select></label>
    <label>To branch<select value={travelTo} onChange={e=>setTravelTo(e.target.value)}><option value="">To branch</option>{data.branches.map(b=><option key={b.id} value={b.id}>{b.name}</option>)}</select></label>
    <label>Travel minutes<input type="number" min="0" aria-label="Travel minutes" value={travelMinutes} onChange={e=>setTravelMinutes(Number(e.target.value))}/></label><button onClick={()=>void setTravel()}>Save route</button>
   </div>
   {data.travel.length?<div className="master-route-list" aria-label="Configured directional travel times">{data.travel.map(r=><div key={r.fromBranchId+r.toBranchId} className="master-route"><span>{data.branches.find(b=>b.id===r.fromBranchId)?.name}</span><ArrowRight size={15}/><span>{data.branches.find(b=>b.id===r.toBranchId)?.name}</span><span className="master-route-time"><Clock3 size={14}/>{r.minutes} min</span></div>)}</div>:<div className="master-travel-empty"><Route size={17}/> No travel routes configured yet.</div>}
  </section>}
 </section>
}
