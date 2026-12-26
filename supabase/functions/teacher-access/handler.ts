type Check={o:string;t:string;actor_id:string;expected_user:string|null};
type Commit=Check&{new_user:string;login:string};
type Dependencies={
 verify:(jwt:string)=>Promise<string|null>;
 check:(args:Check)=>Promise<boolean>;
 create:(email:string,password:string,metadata:Record<string,string|boolean>)=>Promise<string|null>;
 commit:(args:Commit)=>Promise<boolean>;
 quarantine:(uid:string)=>Promise<void>;
};
const uuid=(x:unknown):x is string=>typeof x==='string'&&/^[a-f\d]{8}-[a-f\d]{4}-[a-f\d]{4}-[a-f\d]{4}-[a-f\d]{12}$/i.test(x);
const randomHex=(bytes:number)=>Array.from(crypto.getRandomValues(new Uint8Array(bytes)),n=>n.toString(16).padStart(2,'0')).join('');
const error=(status:number,message:string)=>({status,body:{error:message}});
export async function handleTeacherAccess(req:Request,deps:Dependencies){
 const auth=req.headers.get('Authorization')??'';
 if(!auth.startsWith('Bearer ')||auth.length>12000)return error(401,'Authentication required');
 const actor=await deps.verify(auth.slice(7));
 if(!actor)return error(401,'Authentication required');
 const declared=Number(req.headers.get('Content-Length')??0);
 if(declared>4096)return error(413,'Request too large');
 const raw=await req.text();
 if(new TextEncoder().encode(raw).length>4096)return error(413,'Request too large');
 let input:Record<string,unknown>;try{input=JSON.parse(raw)}catch{return error(400,'Invalid request')}
 if(!input||typeof input!=='object'||Array.isArray(input)||Object.keys(input).some(k=>!['organizationId','teacherId','expectedUserId'].includes(k))
 ||!uuid(input.organizationId)||!uuid(input.teacherId)||(input.expectedUserId!==null&&!uuid(input.expectedUserId)))return error(400,'Invalid request');
 const args={o:input.organizationId,t:input.teacherId,actor_id:actor,expected_user:input.expectedUserId};
 if(!await deps.check(args))return error(403,'Teacher account cannot be managed here. Refresh the list and verify permissions.');
 const login='cp-'+randomHex(10);
 const password='Aa1!'+randomHex(16); // 128 random bits, satisfies typical complexity settings.
 const email=login+'@teachers.chronoplan.invalid';
 const uid=await deps.create(email,password,{chronoplan_managed:true,chronoplan_organization:args.o,chronoplan_teacher:args.t});
 if(!uid)return error(409,'Account could not be created. Please refresh and try again.');
 let committed=false;
 try{committed=await deps.commit({...args,new_user:uid,login})}catch{/* Unknown result: quarantine the fresh account, never return credentials */}
 if(!committed){
  try{await deps.quarantine(uid)}catch{/* Orphan has no membership; owner can replace a linked account if response was lost. */}
  return error(409,'Account setup was not confirmed. Refresh before retrying; no password has been issued.');
 }
 if(args.expected_user){try{await deps.quarantine(args.expected_user)}catch{/* Membership was revoked transactionally; token expiry remains an Auth concern. */}}
 return {status:200,body:{loginId:login,password,userId:uid}};
}
