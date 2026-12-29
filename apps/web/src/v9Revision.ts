/** In-memory, same-week revision comparison. Ignore IDs alone, timestamps of fetches, and teacher actual status. */
export type RevisionEntry={id:string;title:string;start:string;end:string;subject:string|null;status:string;type?:string;branch:string;teachers?:string[];batches?:string[];rooms?:string[]};
export type RevisionDelta={addedOrChanged:string[];removedOrChanged:number};
const ordered=(v?:string[])=>[...(v??[])].sort();
const signature=(e:RevisionEntry)=>JSON.stringify([e.title,e.subject,e.start,e.end,e.status,e.type??'',e.branch,ordered(e.teachers),ordered(e.batches),ordered(e.rooms)]);
export function compareRevision(previous:RevisionEntry[],current:RevisionEntry[]):RevisionDelta{
 const old=new Map<string,number>();for(const e of previous){const s=signature(e);old.set(s,(old.get(s)??0)+1)}
 const addedOrChanged:string[]=[];for(const e of current){const s=signature(e),n=old.get(s)??0;if(n>0){if(n===1)old.delete(s);else old.set(s,n-1)}else addedOrChanged.push(e.id)}
 return {addedOrChanged,removedOrChanged:[...old.values()].reduce((a,b)=>a+b,0)};
}
