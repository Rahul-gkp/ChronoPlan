/** Deliberate live-staging interlock. Nothing in this module performs I/O. */
export const SMOKE_SLUG = /^cp-smoke-[a-z0-9]{8,32}-[ab]$/;
const REF = /^[a-z0-9]{20}$/;
function need(env,key){const v=env[key];if(typeof v!=='string'||!v.trim())throw new Error('Missing '+key);return v.trim()}
export function stagingConfig(env){
 const ref=need(env,'CP_STAGING_PROJECT_REF');
 if(!REF.test(ref))throw new Error('CP_STAGING_PROJECT_REF must be a hosted Supabase project reference');
 let url;
 try{url=new URL(need(env,'CP_STAGING_URL'))}catch{throw new Error('CP_STAGING_URL must be the hosted project HTTPS URL')}
 if(url.protocol!=='https:'||url.hostname!==ref+'.supabase.co'||url.port||url.username||url.password||url.search||url.hash||url.pathname!=='/')
  throw new Error('CP_STAGING_URL must exactly match https://CP_STAGING_PROJECT_REF.supabase.co');
 if(need(env,'CP_STAGING_PURPOSE')!=='dedicated-chronoplan-staging')
  throw new Error('A dedicated ChronoPlan staging project is required');
 if(need(env,'CP_STAGING_CONFIRM')!=='RUN-CHRONOPLAN-SMOKE:'+ref)
  throw new Error('Explicit staging-project confirmation is required');
 const blocked=(env.CP_STAGING_BLOCKED_REFS??'').split(',').map(x=>x.trim()).filter(Boolean);
 if(blocked.some(x=>!REF.test(x)))throw new Error('Invalid CP_STAGING_BLOCKED_REFS entry');
 if(blocked.includes(ref))throw new Error('Refusing explicitly blocked/production project reference');
 const key=need(env,'CP_STAGING_KEY');
 if(!/^sb_publishable_[A-Za-z0-9_-]{16,}$/.test(key)){
  // Legacy public anon JWTs only. Do not accept a service-role or user JWT.
  let claims;
  try{const parts=key.split('.');if(parts.length!==3||parts.some(p=>!p||!/^[A-Za-z0-9_-]+$/.test(p)))throw new Error();claims=JSON.parse(Buffer.from(parts[1],'base64url').toString('utf8'))}catch{}
  if(!claims||claims.role!=='anon'||(claims.ref&&claims.ref!==ref)||!Number.isFinite(claims.exp)||claims.exp*1000<=Date.now())
   throw new Error('CP_STAGING_KEY must be a non-expired legacy anon JWT for this project or a publishable key; secret/service role is refused');
 }
 const users=['A','B'].map(role=>{
  const email=need(env,'CP_STAGING_ACCOUNT_'+role+'_EMAIL').toLowerCase();
  const expected=new RegExp('^chronoplan-smoke-'+role.toLowerCase()+'(?:[+._-][a-z0-9._+-]+)?@[a-z0-9.-]+\\.[a-z]{2,}$');
  if(!expected.test(email))throw new Error('Use a dedicated fictional login chronoplan-smoke-'+role.toLowerCase()+'@your-test-domain (or suffixed alias)');
  const password=env['CP_STAGING_ACCOUNT_'+role+'_PASSWORD'];
  if(typeof password!=='string'||password.length<8)throw new Error('Missing dedicated test password for account '+role);
  return {email,password};
 });
 if(users[0].email===users[1].email)throw new Error('Two distinct test accounts required');
 const mode=env.CP_STAGING_MODE??'full';
 if(!['full','db-only'].includes(mode))throw new Error('CP_STAGING_MODE must be full or db-only');
 const cleanup=env.CP_STAGING_REVOKE_LINKS_ON_EXIT??'no';
 if(!['yes','no'].includes(cleanup))throw new Error('CP_STAGING_REVOKE_LINKS_ON_EXIT must be yes or no');
 return {ref,url:url.origin,key,users,mode,cleanup:cleanup==='yes'};
}
export function verifyTestOrganizations(rows){
 if(!Array.isArray(rows)||rows.some(r=>!r||!SMOKE_SLUG.test(r.slug??'')))
  throw new Error('This login has a non-smoke organization. Refusing to write with a real/unknown organization membership.');
}

/** Called only after explicit environment gate and test-user sign-in.
 * The separate stage-only SQL marker must explicitly allow each user/ref. */
export async function verifyServerMarker(client,ref){
 let allowed=false;
 try{allowed=await client.rpc('cp_staging_smoke_allowed',{p_ref:ref})}catch{}
 if(allowed!==true)throw new Error('Refusing writes: this project has no matching stage-only marker for the signed-in test account. See the staging runbook.');
}
