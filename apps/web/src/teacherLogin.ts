export const MANAGED_TEACHER_DOMAIN='teachers.chronoplan.invalid';
export function teacherLoginEmail(loginId:string){
 const id=loginId.trim().toLowerCase();
 if(!/^cp-[a-f0-9]{20}$/.test(id))throw Error('Enter the teacher login ID exactly as supplied by your administrator.');
 return id+'@'+MANAGED_TEACHER_DOMAIN;
}
export function isManagedTeacher(user:{app_metadata?:Record<string,unknown>}){return user.app_metadata?.chronoplan_managed===true}
