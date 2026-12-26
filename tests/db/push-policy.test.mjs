import {test} from 'node:test';
import assert from 'node:assert/strict';
import {createECDH,randomBytes} from 'node:crypto';
import {browserEndpointAllowed,inspectPushConfig,readPushConfig,dispatchAuthorized,classifyPushStatus,boundedTtl,deliverEncrypted} from '../../supabase/functions/_shared/push-policy.ts';

test('browser push endpoint exact hosts and private-network protection',()=>{
 for(const e of ['https://fcm.googleapis.com/fcm/send/fixture','https://updates.push.services.mozilla.com/wpush/v2/fixture','https://moz.push.services.mozilla.com/test','https://web.push.apple.com/fixture','https://db5.notify.windows.com/?token=fixture'])assert.equal(browserEndpointAllowed(e),true,e);
 for(const e of ['http://fcm.googleapis.com/','https://fcm.googleapis.com.evil.test/path','https://fcm.googleapis.com@evil.test/path','https://127.0.0.1/test','https://[::1]/test','https://web.push.apple.com:443/path','https://evil.notify.windows.com.evil.test/path','https://fcm.googleapis.com/path#frag','https://fcm.googleapis.com/a\\b','https://fcm.googleapis.com/a\nb','https://localhost/test','https://fcm.googleapis.com/'+('é'.repeat(1100))])assert.equal(browserEndpointAllowed(e),false,e);
});
test('delivery off by default, explicit enable and complete scoped secrets required',()=>{
 const p=createECDH('prime256v1');p.generateKeys();const priv=p.getPrivateKey();const fixed=Buffer.concat([Buffer.alloc(32-priv.length),priv]);
 const env={CHRONOPLAN_PUSH_ENABLED:'true',CHRONOPLAN_VAPID_PUBLIC_KEY:p.getPublicKey().toString('base64url'),CHRONOPLAN_VAPID_PRIVATE_KEY:fixed.toString('base64url'),CHRONOPLAN_VAPID_SUBJECT:'mailto:fixture@example.test',CHRONOPLAN_PUSH_CRON_SECRET:randomBytes(32).toString('hex')};
 assert.ok(readPushConfig(k=>env[k]));assert.equal(inspectPushConfig(k=>env[k]).state,'ready');
 const incorrect=createECDH('prime256v1');incorrect.generateKeys();
 const mismatched={...env,CHRONOPLAN_VAPID_PUBLIC_KEY:incorrect.getPublicKey().toString('base64url')};
 assert.deepEqual(inspectPushConfig(k=>mismatched[k]),{state:'invalid-vapid-keypair',config:null});
 assert.deepEqual(inspectPushConfig(k=>k==='CHRONOPLAN_VAPID_PRIVATE_KEY'?Buffer.alloc(32).toString('base64url'):env[k]),{state:'invalid-vapid-keypair',config:null});
 assert.deepEqual(inspectPushConfig(k=>k==='CHRONOPLAN_PUSH_ENABLED'?'false':env[k]),{state:'disabled',config:null});
 assert.deepEqual(inspectPushConfig(k=>k==='CHRONOPLAN_PUSH_CRON_SECRET'?undefined:env[k]),{state:'invalid-credentials',config:null});
 for(const key of Object.keys(env))assert.equal(readPushConfig(k=>k===key?undefined:env[k]),null,key);
 assert.equal(readPushConfig(k=>k==='CHRONOPLAN_VAPID_SUBJECT'?'file:///etc/passwd':env[k]),null);
 assert.equal(readPushConfig(k=>k==='CHRONOPLAN_PUSH_CRON_SECRET'?'weak':env[k]),null);
 assert.equal(dispatchAuthorized(env.CHRONOPLAN_PUSH_CRON_SECRET,env.CHRONOPLAN_PUSH_CRON_SECRET),true);
 assert.equal(dispatchAuthorized('x'.repeat(64),env.CHRONOPLAN_PUSH_CRON_SECRET),false);
 assert.equal(dispatchAuthorized(null,env.CHRONOPLAN_PUSH_CRON_SECRET),false);
 assert.equal(dispatchAuthorized('x','x'),false);
});
test('TTL and provider response categories',()=>{
 const now=Date.parse('2026-12-26T10:00:00Z');
 assert.equal(boundedTtl('2026-12-26T10:05:00Z',now),300);
 assert.equal(boundedTtl('2026-12-26T11:00:00Z',now),900);
 assert.equal(boundedTtl('2026-12-26T09:00:00Z',now),0);
 assert.equal(boundedTtl('invalid',now),0);
 assert.equal(classifyPushStatus(201),'sent');
 assert.equal(classifyPushStatus(302),'failed');
 assert.equal(classifyPushStatus(404),'expired');assert.equal(classifyPushStatus(410),'expired');
 assert.equal(classifyPushStatus(429),'retry');assert.equal(classifyPushStatus(503),'retry');
});
test('mocked delivery refuses redirects, refuses unsafe URLs, and never makes real network requests',async()=>{
 let invoked=0;
 const mock=async(url,init)=>{invoked++;assert.equal(url,'https://fcm.googleapis.com/fcm/send/fixture');assert.equal(init.redirect,'manual');assert.equal(init.method,'POST');assert.equal(init.headers.has('content-length'),false);return new Response(null,{status:302,headers:{Location:'https://127.0.0.1/secret'}})};
 assert.equal(await deliverEncrypted('https://127.0.0.1/secret',{},new Uint8Array([1]),mock),'discard');
 assert.equal(invoked,0);
 assert.equal(await deliverEncrypted('https://fcm.googleapis.com/fcm/send/fixture',{'Content-Length':'1'},new Uint8Array([1]),mock),'failed');
 assert.equal(invoked,1);
 const temporary=async()=>new Response(null,{status:429});
 assert.equal(await deliverEncrypted('https://web.push.apple.com/fixture',{},undefined,temporary),'retry');
 const expired=async()=>new Response(null,{status:410});
 assert.equal(await deliverEncrypted('https://web.push.apple.com/fixture',{},undefined,expired),'expired');
});
