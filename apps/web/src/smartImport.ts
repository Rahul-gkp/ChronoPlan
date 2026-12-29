import type {Master} from './api';
import {codeNormalize,normalizedDate,normalizedTime,type ReviewRow} from './importCore';
type Match={id:string;name:string;code:string;active?:boolean;aliases?:string[]};
const hits=<T extends Match>(raw:string,options:T[])=>options.filter(o=>[o.id,o.code,o.name,...(o.aliases??[])].some(v=>codeNormalize(v)===codeNormalize(raw)));
const activeUnique=<T extends Match>(raw:string,options:T[])=>{const matches=hits(raw,options);return matches.length===1&&matches[0].active!==false?matches[0]:undefined};
function tokens<T extends Match>(raw:string,options:T[],header=false):T[]|undefined {
 const exact=hits(raw,options);
 if(exact.length)return exact.length===1&&exact[0].active!==false?exact:undefined;
 if(header){
  // Only explicit codes from known source decorations, not guesses from prefix or teacher names.
  const parenthetical=raw.match(/^\s*(?:\d+(?:st|nd|rd|th)\s*)?\(([A-Z0-9-]+)\)\s*(?:\(([A-Z])\))?\s*(?:(?:SIP|AB|CBSE|ICSE)|\((?:SIP|AB|CBSE|ICSE)\))?\s*$/i);
  if(parenthetical){const code=parenthetical[1]+(parenthetical[2]??'');const item=activeUnique(code,options);return item?[item]:undefined}
  const compound=raw.match(/^([A-Z0-9-]+)\s*\(([A-Z])\)$/i);
  if(compound){const item=activeUnique(compound[1]+compound[2],options);return item?[item]:undefined}
  const academic=raw.match(/^([A-Z0-9-]+)\s+20\d{2}-\d{2}$/i);
  if(academic){const item=activeUnique(academic[1],options);return item?[item]:undefined}
 }
 const parts=raw.split(/[+;,|]/).map(v=>v.trim());
 if(parts.length===1||parts.some(v=>!v))return undefined;
 const resolved=parts.flatMap(p=>tokens(p,options,header)??[undefined]);
 if(resolved.some(v=>!v))return undefined;
 return [...new Map((resolved as T[]).map(v=>[v.id,v])).values()];
}
const audit=(r:ReviewRow,fields:ReviewRow['fields'],note:string):ReviewRow=>{
 if(JSON.stringify(fields)===JSON.stringify(r.fields))return r;
 return {...r,fields,notes:[...r.notes,note],included:false,reviewed:false};
};
export function weekdayDate(week:string,day:number):string|undefined{
 const normalized=normalizedDate(week);if(!normalized||!Number.isInteger(day)||day<1||day>7)return;
 const d=new Date(normalized+'T00:00:00Z');if(d.getUTCDay()!==1)return;
 d.setUTCDate(d.getUTCDate()+day-1);return d.toISOString().slice(0,10);
}
export function proposeWeekDates(rows:ReviewRow[],week:string){
 const changes=rows.flatMap(r=>{const date=r.sourceDay?weekdayDate(week,r.sourceDay):undefined;const old=r.fields.date??'';return date&&date!==old?[{id:r.id,from:old||'(missing)',to:date,source:r.sourceDateText??''}]:[]});
 const byId=new Map(changes.map(x=>[x.id,x]));
 const target=rows.map(r=>{const c=byId.get(r.id);return c?audit(r,{...r.fields,date:c.to},'Applied weekday proposal: '+c.from+' → '+c.to+'; compare printed date and target week.'):r});
 return {rows:target,changes};
}
export function smartMap(rows:ReviewRow[],m:Master){
 const mapped=rows.map(r=>{
  const f={...r.fields};
  const branch=f.branch?activeUnique(f.branch,m.branches):undefined;
  const scoped=branch?m.batches.filter(b=>b.branchId===branch.id):m.batches;
  const bs=f.batch?tokens(f.batch,scoped,true):undefined;
  if(bs?.length){
   const uniqueBranches=[...new Set(bs.map(b=>b.branchId))];
   if(uniqueBranches.length===1&&(!f.branch||branch?.id===uniqueBranches[0])){
    const br=m.branches.find(b=>b.id===uniqueBranches[0]&&b.active);
    if(br){f.branch=br.code;f.batch=bs.map(b=>b.code).join(' + ')}
   }
  }
  const ts=f.teacher?tokens(f.teacher,m.teachers):undefined;
  if(ts?.length)f.teacher=ts.map(t=>t.code).join(' + ');
  // Single shared, already-verified subject across all teachers and batches only.
  // No subject inferred from a teacher code, raw exam title or subject prefix.
  const mappedBranch=f.branch?activeUnique(f.branch,m.branches):undefined;
  if(!r.marker&&!f.subject&&mappedBranch&&bs?.length&&ts?.length&&bs.every(b=>b.branchId===mappedBranch.id)&&ts.every(t=>t.branchIds.includes(mappedBranch.id)&&bs.every(b=>t.batchIds.includes(b.id)))){
   const candidates=m.subjects.filter(s=>s.active&&bs.every(b=>b.subjectIds.includes(s.id))&&ts.every(t=>t.subjectIds.includes(s.id)));
   if(candidates.length===1)f.subject=candidates[0].code;
  }
  return audit(r,f,'Suggested exact master-code mapping; verify each changed field before including.');
 });
 return {rows:mapped,changed:mapped.filter((r,i)=>r!==rows[i]).length};
}
export type MappingRule={key:string;from:string;to:string};
const allowed=new Set(['branch','batch','teacher','subject','room','type']);
export function applyMappingRules(rows:ReviewRow[],rules:MappingRule[]){
 return rows.map(r=>{const fields={...r.fields};for(const [key,val] of Object.entries(r.fields)){
   const rule=rules.find(x=>x.key===key&&allowed.has(key)&&x.from===val&&x.from&&x.to);
   if(rule)fields[key]=rule.to;
  }return audit(r,fields,'Applied saved exact replacement; confirm against current master data.');});
}
export function rememberRule(rules:MappingRule[],rule:MappingRule):MappingRule[]{
 if(!allowed.has(rule.key)||!rule.from.trim()||!rule.to.trim())return rules;
 return [...rules.filter(r=>r.key!==rule.key||r.from!==rule.from),rule].slice(-500);
}

/** Exact printed label and grid time pattern; no date/batch guessing. */
export function unresolvedTimeGroup(r:ReviewRow):string|undefined {
 if(r.fields.start&&r.fields.end)return;
 if(!r.raw)return;
 const split=r.raw.indexOf(' | Header: '),time=r.raw.indexOf(' | Time: ');
 if(split<0||time<split)return;
 return r.raw.slice(0,split)+' | Time: '+r.raw.slice(time+' | Time: '.length);
}
export function applyTimeGroup(rows:ReviewRow[],group:string,start:string,end:string){
 const a=normalizedTime(start),z=normalizedTime(end);if(!group||!a||!z||a>=z)return rows;
 return rows.map(r=>unresolvedTimeGroup(r)===group?audit(r,{...r.fields,start:a,end:z},'Manually supplied shared time range '+a+'–'+z+'; confirm each source cell.'):r);
}
