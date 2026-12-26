import type {GenerationResult} from '../../../packages/shared-types';
import './automation.css';
export const qualityLabels:Record<string,string>={coverage:'Coverage',balance:'Workload balance',distribution:'Subject distribution',idle:'Teacher idle efficiency',travel:'Travel efficiency',classroom:'Classroom usage',preferred:'Preferred times',stability:'Stability'};
type Scored=GenerationResult&{alternativeProfile?:string;quality?:{score:number;components?:Record<string,number>;applicable?:Record<string,boolean>;teacherIdleMinutes?:number;teacherTravelMinutes?:number}};
export default function AlternativeComparison({results,index,onSelect}:{results:Scored[];index:number;onSelect:(index:number)=>void}){
 if(!results.length)return null;
 const components=Object.keys(qualityLabels).filter(key=>results.some(r=>r.quality?.components?.[key]!=null));
 return <div className="alternative-comparison" aria-label="Compare generation options"><h3>{results.length>1?'Compare generated schedules':'Proposed schedule score'}</h3>
 <div className="table-wrap"><table><thead><tr><th scope="col">Measure</th>{results.map((r,i)=><th scope="col" key={i} className={index===i?'chosen-option':''}>Option {i+1}<small>{r.alternativeProfile||r.status}</small></th>)}</tr></thead><tbody>
 <tr><th scope="row">Quality score /100</th>{results.map((r,i)=><td key={i}><strong>{r.quality?.score??'—'}</strong></td>)}</tr>
 <tr><th scope="row">Sessions</th>{results.map((r,i)=><td key={i}>{r.entries.length}</td>)}</tr>
 <tr><th scope="row">Missing lectures</th>{results.map((r,i)=><td key={i}>{r.unmet.reduce((n,u)=>n+u.count,0)}</td>)}</tr>
 <tr><th scope="row">Hard conflicts</th>{results.map((r,i)=><td key={i}>{r.conflicts.length}</td>)}</tr>
 {components.map(key=><tr key={key}><th scope="row">{qualityLabels[key]} /100</th>{results.map((r,i)=><td key={i}>{r.quality?.applicable?.[key]===false?'N/A':r.quality?.components?.[key]??'—'}</td>)}</tr>)}
 {results.some(r=>typeof r.quality?.teacherTravelMinutes==='number')&&<tr><th scope="row">Travel minutes</th>{results.map((r,i)=><td key={i}>{r.quality?.teacherTravelMinutes??'—'}</td>)}</tr>}
 {results.some(r=>typeof r.quality?.teacherIdleMinutes==='number')&&<tr><th scope="row">Idle minutes</th>{results.map((r,i)=><td key={i}>{r.quality?.teacherIdleMinutes??'—'}</td>)}</tr>}
 {results.length>1&&<tr><th scope="row">Review option</th>{results.map((_,i)=><td key={i}><button type="button" className={i===index?'':'secondary'} aria-pressed={i===index} onClick={()=>onSelect(i)}>{i===index?'Selected':`Select ${i+1}`}</button></td>)}</tr>}
 </tbody></table></div><p className="automation-small">Options use the same score weights; hard conflicts and missing lectures are separate from the quality score.</p>
 {/* Retain a keyboard-friendly select and existing integration test entry point. */}
 {results.length>1&&<label>Generated alternative<select aria-label="Generated alternative" value={index} onChange={e=>onSelect(Number(e.target.value))}>{results.map((r,i)=><option key={i} value={i}>Option {i+1} · {r.entries.length} sessions · {r.unmet.reduce((n,u)=>n+u.count,0)} missing</option>)}</select></label>}
 </div>
}
