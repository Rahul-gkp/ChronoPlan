import {labeledRooms} from './roomDirectory';
import type {Master} from './api';
import type {ScheduleVersion,Session,SessionType,Teacher} from '../../../packages/shared-types';
import {addDay,isoDay,localTime,label,names,utcFromLocal,weekday} from './studioUtils';

/** A dedicated examination planner uses the same schedule entry and reservation
 * contract as ordinary classes. Type names/codes are explicit master settings. */
export function isExamType(t:SessionType):boolean {
 const text=(t.name+' '+t.code).toLowerCase().replace(/[_-]/g,' ');
 return /\b(exams?|examination[s]?|tests?|test series|crt|mrts|pre\s?board|mock|assessment[s]?|quiz(?:zes)?)\b/.test(text);
}
export const examTypeOptions=(m:Master)=>m.sessionTypes.filter(t=>isExamType(t)&&t.blocksResources);
export type ExamForm={
 title:string;typeId:string;branchId:string;subjectId:string;day:string;start:string;end:string;
 batchIds:string[];teacherIds:string[];roomIds:string[];status:'scheduled'|'cancelled';
};
export function draftCanEditExam(v:ScheduleVersion,e?:Session,role?:string):boolean{
 return v.state==='draft'&&(!role||['owner','academic_manager','operator'].includes(role))&&
 (!e||(!e.locked&&e.status!=='confirmed_completed'&&!e.actualStatus));
}
export function openExamForm(m:Master,v:ScheduleVersion,e?:Session,branchFilter='',
 dayFilter=''):ExamForm{
 if(e)return {title:e.title,typeId:e.typeId,branchId:e.branchId,subjectId:e.subjectId??'',
   day:isoDay(e.start,m.timezone),start:localTime(e.start,m.timezone).slice(11),end:localTime(e.end,m.timezone).slice(11),
   batchIds:[...e.batchIds],teacherIds:[...e.teacherIds],roomIds:[...e.roomIds],status:e.status==='cancelled'?'cancelled':'scheduled'};
 const branch=m.branches.find(b=>b.active&&b.id===branchFilter)??m.branches.find(b=>b.active);
 const day=dayFilter>=v.weekStart&&dayFilter<=addDay(v.weekStart,6)?dayFilter:v.weekStart;
 const slot=m.slots.find(s=>s.branchId===branch?.id&&s.days.includes(weekday(day) as never));
 return {title:'',typeId:examTypeOptions(m)[0]?.id??'',branchId:branch?.id??'',subjectId:'',day,
  start:slot?.startTime.slice(0,5)??branch?.open.slice(0,5)??'09:00',end:slot?.endTime.slice(0,5)??'',batchIds:[],teacherIds:[],roomIds:[],status:'scheduled'};
}
export const uniqueIds=(a:string[])=>Array.from(new Set(a));
export function capacitySummary(m:Master,batchIds:string[],roomIds:string[]){
 const students=uniqueIds(batchIds).reduce((s,id)=>s+(m.batches.find(b=>b.id===id)?.strength??0),0);
 const seats=uniqueIds(roomIds).reduce((s,id)=>s+(m.rooms.find(b=>b.id===id)?.capacity??0),0);
 return {students,seats,shortfall:Math.max(0,students-seats)};
}
export function examInvigilatorEligible(t:Teacher,f:ExamForm):boolean{
 return t.active&&t.branchIds.includes(f.branchId)&&(!f.subjectId||t.subjectIds.includes(f.subjectId))&&
 f.batchIds.every(b=>t.batchIds.includes(b))&&!t.weeklyOffs.includes(weekday(f.day) as never);
}
/** Validate the editor's own inputs, not the full timetable. The caller must
 * preview and apply via the authoritative draft transaction. */
export function buildExamEntry(m:Master,v:ScheduleVersion,f:ExamForm,id:string,prior?:Session,role?:string):Session{
 if(!draftCanEditExam(v,prior,role))throw Error('Only unlocked, unreported draft examinations can be edited.');
 if(prior&&(!v.entries.some(s=>s.id===prior.id)||id!==prior.id||!m.sessionTypes.some(t=>t.id===prior.typeId&&isExamType(t))))throw Error('The original examination is no longer in this draft.');
 if(!prior&&v.entries.some(e=>e.id===id))throw Error('A session with this ID already exists.');
 if(!prior&&f.status==='cancelled')throw Error('Create a scheduled examination first.');
 const title=f.title.trim();
 if(!title||title.length>200)throw Error('Enter an examination name/reference, up to 200 characters.');
 const type=examTypeOptions(m).find(t=>t.id===f.typeId);
 if(!type)throw Error('Choose a configured examination type with resource blocking enabled.');
 const branch=m.branches.find(b=>b.active&&b.id===f.branchId);
 if(!branch)throw Error('Choose an active branch.');
 if(f.subjectId&&!m.subjects.some(s=>s.id===f.subjectId&&s.active))throw Error('Choose an active subject or a combined examination.');
 if(!/^\d{4}-\d\d-\d\d$/.test(f.day)||f.day<v.weekStart||f.day>addDay(v.weekStart,6))throw Error('Date must fall within the selected draft week.');
 if(!/^\d{2}:\d{2}$/.test(f.start)||!/^\d{2}:\d{2}$/.test(f.end))throw Error('Enter exact start and end times.');
 const start=utcFromLocal(f.day+'T'+f.start,m.timezone),end=utcFromLocal(f.day+'T'+f.end,m.timezone);
 if(!start||!end||Date.parse(end)<=Date.parse(start)||isoDay(start,m.timezone)!==f.day||isoDay(end,m.timezone)!==f.day)throw Error('Invalid or overnight examination interval.');
 if(f.start<branch.open.slice(0,5)||f.end>branch.close.slice(0,5))throw Error('The examination falls outside branch operating hours.');
 const batchIds=uniqueIds(f.batchIds),teacherIds=uniqueIds(f.teacherIds),roomIds=uniqueIds(f.roomIds);
 if(!batchIds.length)throw Error('Choose at least one participating batch.');
 if(type.teacherRequired&&!teacherIds.length&&f.status!=='cancelled')throw Error('This examination type requires at least one invigilator.');
 if((type.roomRequired||m.roomsRequired)&&!roomIds.length&&f.status!=='cancelled')throw Error('Classroom allocation is required.');
 if(batchIds.some(id=>!m.batches.some(b=>b.id===id&&b.active&&b.branchId===branch.id&&b.operatingDays.includes(weekday(f.day) as never)&&(!f.subjectId||f.status==='cancelled'||b.subjectIds.includes(f.subjectId)))))throw Error('Check the batch branch, operating day and subject eligibility.');
 if(teacherIds.some(id=>!m.teachers.some(t=>t.id===id&&examInvigilatorEligible(t,{...f,subjectId:f.status==='cancelled'?'':f.subjectId,batchIds:f.status==='cancelled'?[]:batchIds}))))throw Error('Check each invigilator’s branch, subject, batch eligibility and weekly off.');
 if(roomIds.some(id=>!m.rooms.some(r=>r.id===id&&r.active&&r.branchId===branch.id)))throw Error('All rooms must be active and in the selected branch.');
 const totals=capacitySummary(m,batchIds,roomIds);
 if(f.status!=='cancelled'&&roomIds.length&&totals.shortfall>0)throw Error('Combined room capacity is '+totals.shortfall+' seats short.');
 // Examinations reserve like classes but never claim a regular lecture target.
 return {id,branchId:branch.id,subjectId:f.subjectId||null,batchIds,teacherIds,roomIds,typeId:type.id,title,start,end,
  locked:false,status:f.status};
}
export function examEntries(m:Master,v:ScheduleVersion,branch='',day=''):Session[]{
 const ids=new Set(m.sessionTypes.filter(isExamType).map(t=>t.id));
 return v.entries.filter(e=>ids.has(e.typeId)&&(!branch||e.branchId===branch)&&(!day||isoDay(e.start,m.timezone)===day))
  .sort((a,b)=>Date.parse(a.start)-Date.parse(b.start)||a.title.localeCompare(b.title)||a.id.localeCompare(b.id));
}
export function examStatus(e:Session):string{
 if(e.status==='cancelled')return 'Cancelled';
 if(e.actualStatus==='confirmed_completed'||(!e.actualStatus&&e.status==='confirmed_completed'))return 'Confirmed completed';
 if(e.actualStatus==='reported_cancelled')return 'Cancellation reported';
 if(e.actualStatus==='timing_change_requested')return 'Timing change requested';
 return 'Scheduled';
}
export function examRow(m:Master,e:Session){
 return [isoDay(e.start,m.timezone),localTime(e.start,m.timezone).slice(11),localTime(e.end,m.timezone).slice(11),e.title,
  label(m.sessionTypes,e.typeId),label(m.branches,e.branchId),label(m.subjects,e.subjectId),names(m.batches,e.batchIds),
  names(labeledRooms(m.rooms),e.roomIds),names(m.teachers,e.teacherIds),examStatus(e)];
}
export function invigilationRows(m:Master,entries:Session[]){
 return entries.flatMap(e=>(e.teacherIds.length?uniqueIds(e.teacherIds):['']).map(id=>({exam:e,teacherId:id,teacher:id?label(m.teachers,id):'Unassigned'})))
  .sort((a,b)=>a.teacher.localeCompare(b.teacher)||Date.parse(a.exam.start)-Date.parse(b.exam.start)||a.exam.id.localeCompare(b.exam.id));
}
export const examinationHeaders=['Date','Start','End','Examination','Type','Branch','Subject','Batches','Rooms','Invigilators','Status'];
export const invigilationHeaders=['Invigilator','Date','Start','End','Examination','Type','Branch','Subject','Batches','Exam rooms','Status'];
export function invigilationRow(m:Master,duty:ReturnType<typeof invigilationRows>[number]){
 const row=examRow(m,duty.exam);
 return [duty.teacher,...row.slice(0,9),row[10]];
}
export function safeExamCsv(rows:(string|number)[][]){
 const q=(v:string|number)=>{
  const raw=String(v),safe=/^\s*[=+\-@]|^[\t\r\n]/.test(raw)?"'"+raw:raw;
  return '"'+safe.replaceAll('"','""')+'"';
 };
 return '\ufeff'+rows.map(row=>row.map(q).join(',')).join('\r\n');
}

/** User-entered exam/resource names remain exactly as entered. */
const examinationHindi:Record<string,string>={
 'Examination planner':'परीक्षा योजना','Academic operations':'शैक्षणिक संचालन',
 'Schedule combined exams, reserve classrooms and assign invigilators with the same server-side checks as the timetable.':'संयुक्त परीक्षाएँ बनाएँ, कक्ष आरक्षित करें और समय सारणी के समान सर्वर जाँच के साथ निरीक्षक नियुक्त करें।',
 'Export CSV':'CSV निर्यात','Print / PDF':'प्रिंट / पीडीएफ','New examination':'नई परीक्षा','Week of':'सप्ताह',
 'No timetable versions':'समय सारणी संस्करण नहीं हैं','Create a weekly draft in Timetable Studio before scheduling examinations.':'परीक्षा बनाने से पहले समय सारणी स्टूडियो में साप्ताहिक ड्राफ्ट बनाएँ।',
 'Open Timetable Studio':'समय सारणी स्टूडियो खोलें','Scheduled examinations':'निर्धारित परीक्षाएँ','In the selected scope':'चयनित दायरे में',
 'Invigilation assignments':'निरीक्षण कार्य','One duty per assigned teacher and exam':'प्रत्येक नियुक्त शिक्षक और परीक्षा के लिए एक कार्य',
 'Unassigned invigilators':'निरीक्षक रहित परीक्षाएँ','Exams without a teacher assignment':'बिना शिक्षक नियुक्ति की परीक्षाएँ',
 'Examination schedule':'परीक्षा समय सारणी','Select a timetable version, date and branch. Published or approved versions are read-only.':'समय सारणी संस्करण, तिथि और शाखा चुनें। प्रकाशित या स्वीकृत संस्करण केवल देखने के लिए हैं।',
 'Timetable version':'समय सारणी संस्करण','Branch':'शाखा','All branches':'सभी शाखाएँ','Date':'तिथि','Entire week':'पूरा सप्ताह',
 'View':'दृश्य','Examination timetable':'परीक्षा समय सारणी','Invigilation duty list':'निरीक्षण कार्य सूची',
 'This view is read-only. Use Timetable Studio to create or clone an editable draft to make changes.':'यह दृश्य केवल देखने के लिए है। परिवर्तन करने के लिए स्टूडियो में संपादन योग्य ड्राफ्ट बनाएँ या प्रतिलिपि बनाएँ।',
 'Configure an examination session type in Master Data (e.g. Major test or MRTS) with resource blocking enabled before scheduling new exams.':'नई परीक्षा निर्धारित करने से पहले मास्टर डेटा में संसाधन आरक्षण वाली परीक्षा श्रेणी बनाएँ (जैसे MRTS)।',
 'Edit examination':'परीक्षा संपादित करें','Create examination':'परीक्षा बनाएँ','Close editor':'संपादक बंद करें',
 'Review capacity and eligibility, then preview and apply. No publication or cancellation occurs without your explicit draft change.':'क्षमता और पात्रता जाँचें, पूर्वावलोकन करें और लागू करें। स्पष्ट ड्राफ्ट परिवर्तन के बिना प्रकाशन या रद्दीकरण नहीं होगा।',
 'The draft revision changed or this exam is no longer editable. Close the editor and select it again.':'ड्राफ्ट बदल गया है या परीक्षा संपादन योग्य नहीं है। संपादक बंद कर पुनः चुनें।',
 'Examination name / reference':'परीक्षा का नाम / संदर्भ','Examination type':'परीक्षा श्रेणी','Choose blocking type':'संसाधन आरक्षित करने वाली श्रेणी चुनें',
 'Choose branch':'शाखा चुनें','Changing branch clears selected resources.':'शाखा बदलने पर चयनित संसाधन हट जाते हैं।','Subject':'विषय','Combined / no single subject':'संयुक्त / एकल विषय नहीं',
 'Examination date':'परीक्षा तिथि','Start time':'प्रारंभ समय','End time':'समाप्ति समय','Draft schedule status':'ड्राफ्ट स्थिति',
 'Scheduled':'निर्धारित','Cancelled (release reservations)':'रद्द (आरक्षण हटाएँ)','Participating batches':'शामिल बैच','Classrooms':'कक्ष',
 'Invigilators':'निरीक्षक','No active options for this branch.':'इस शाखा में सक्रिय विकल्प नहीं हैं।','students':'विद्यार्थी','selected seats':'चयनित सीटें','seats short':'सीटें कम','Room allocation required.':'कक्ष आवंटन आवश्यक है।',
 'All selected rooms and invigilators are reserved for the entire exam. The current eligibility and workload rules apply. Invigilators must be assigned to every selected batch; room-specific seat and duty assignments are not tracked.':'सभी चयनित कक्ष और निरीक्षक पूरी परीक्षा के लिए आरक्षित हैं। पात्रता और कार्यभार के नियम लागू होंगे। निरीक्षक प्रत्येक चयनित बैच में नियुक्त होने चाहिए; कक्ष-विशिष्ट सीट और कार्य सूची अलग से नहीं रखी जाती।',
 'The proposed draft cancellation releases reserved resources. It does not change a published timetable.':'ड्राफ्ट में प्रस्तावित रद्दीकरण आरक्षित संसाधन हटाता है। यह प्रकाशित समय सारणी नहीं बदलता।',
 'Checking…':'जाँच हो रही है…','Preview and validate examination':'पूर्वावलोकन और जाँच करें','Server validation passed':'सर्वर जाँच सफल','Server validation blocked this proposal':'सर्वर जाँच ने प्रस्ताव रोका',
 'Apply examination to draft':'परीक्षा ड्राफ्ट में लागू करें','Each examination is one session with all participating resource associations.':'हर परीक्षा सभी चयनित संसाधनों के साथ एक सत्र है।',
 'Each row is a teacher duty for an examination, not a room-specific assignment. Cancelled duties are marked.':'प्रत्येक पंक्ति परीक्षा में शिक्षक का कार्य है, कक्ष-विशिष्ट नियुक्ति नहीं। रद्द कार्य चिह्नित हैं।',
 'No examinations match':'कोई परीक्षा मेल नहीं खाती','Select another date/version or create an examination in an editable draft.':'अलग तिथि/संस्करण चुनें या संपादन योग्य ड्राफ्ट में परीक्षा बनाएँ।',
 'Start':'प्रारंभ','End':'समाप्ति','Examination':'परीक्षा','Type':'श्रेणी','Batches':'बैच','Rooms':'कक्ष','Status':'स्थिति','Invigilator':'निरीक्षक','Exam rooms':'परीक्षा कक्ष','Actions':'कार्रवाई','Edit':'संपादित करें',
 'Locked':'लॉक','Actual status recorded':'वास्तविक स्थिति दर्ज','Read-only':'केवल देखें','Cancelled':'रद्द','Confirmed completed':'पूरी हुई','Cancellation reported':'रद्दीकरण सूचित','Timing change requested':'समय परिवर्तन अनुरोधित','Unassigned':'अनियुक्त',
 'Draft':'ड्राफ्ट','Published':'प्रकाशित','Under Review':'समीक्षा में','Approved':'स्वीकृत','Archived':'संग्रहित','Revised':'संशोधित','Generating':'निर्माणाधीन',
};
export function examTranslate(locale:string,value:string){return locale==='hi'?(examinationHindi[value]??value):value;}
