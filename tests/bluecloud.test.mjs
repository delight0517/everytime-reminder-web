import test from 'node:test';
import assert from 'node:assert/strict';
import {DatabaseSync} from 'node:sqlite';
import {readFileSync} from 'node:fs';
import {createECDH,hkdfSync,createDecipheriv} from 'node:crypto';
import worker from '../dist/server/index.js';
class DB {
 constructor(){this.db=new DatabaseSync(':memory:');for(const file of ['0000_bluecloud.sql','0001_guest_accounts.sql'])for(const sql of readFileSync(new URL('../drizzle/'+file,import.meta.url),'utf8').split('--> statement-breakpoint'))this.db.exec(sql)}
 prepare(sql){return {bind:(...args)=>({first:async()=>this.db.prepare(sql).get(...args)||null,all:async()=>({results:this.db.prepare(sql).all(...args)}),run:async()=>({meta:{changes:Number(this.db.prepare(sql).run(...args).changes)}})})}}
}
const origin='https://example.test',db=new DB();
const vapid=await crypto.subtle.generateKey({name:'ECDSA',namedCurve:'P-256'},true,['sign','verify']);
const b64=b=>Buffer.from(b).toString('base64url');
const env={DB:db,PUBLIC_ORIGIN:origin,SCHEDULER_ENABLED:'true',DISPATCH_OWNER_EMAIL:'owner@example.test',GOOGLE_CLIENT_ID:'test',GOOGLE_CLIENT_SECRET:'test',VAPID_PRIVATE_JWK:JSON.stringify(await crypto.subtle.exportKey('jwk',vapid.privateKey)),VAPID_PUBLIC_KEY:b64(await crypto.subtle.exportKey('raw',vapid.publicKey))};
const req=(path,method='GET',body,cookie,orig=origin)=>worker.fetch(new Request(origin+path,{method,headers:{...(cookie?{cookie}:{}),...(method!=='GET'?{origin:orig,'content-type':'application/json'}:{})},...(body!==undefined?{body:JSON.stringify(body)}:{})}),env);
async function login(name){const r=await req('/auth/google/start');const u=new URL(r.headers.get('location'));const cookie=r.headers.get('set-cookie').split(';')[0];const cb=await req('/auth/google/callback?state='+u.searchParams.get('state')+'&code='+name,'GET',undefined,cookie);assert.equal(cb.headers.get('location'),'/bluecloud.html');return cb.headers.getSetCookie().find(x=>x.startsWith('__Host-bluecloud=')).split(';')[0]}
test('Google sign-in, isolated state, CSRF, encrypted push and dispatch',async()=>{
 const original=globalThis.fetch;let pushed=null;
 globalThis.fetch=async (url,opts)=>{const u=String(url);if(u==='https://oauth2.googleapis.com/token')return Response.json({access_token:opts.body.get('code')});if(u==='https://openidconnect.googleapis.com/v1/userinfo'){const id=opts.headers.Authorization.split(' ').at(-1);return Response.json({sub:id,email:id+'@example.test',email_verified:true})}if(u==='https://fcm.googleapis.com/fcm/send/test'){pushed=Buffer.from(opts.body);assert.match(opts.headers.Authorization,/^vapid t=/);return new Response('',{status:201})}throw Error('Unexpected fetch '+u)};
 try{
  assert.equal((await req('/api/bluecloud/state')).status,401);
  const a=await login('alice'),b=await login('bob');
  assert.equal((await req('/api/bluecloud/state','PUT',{state:{items:[{name:'여권'}]},version:0},a,'https://evil.test')).status,403);
  assert.equal((await req('/api/bluecloud/state','PUT',{state:{items:[{name:'여권'}]},version:0},a)).status,200);
  assert.equal((await req('/api/bluecloud/state','PUT',{state:{items:[]},version:0},a)).status,409);
  assert.equal((await (await req('/api/bluecloud/state','GET',undefined,b)).json()).state,null);
  const ua=createECDH('prime256v1');ua.generateKeys();const auth=crypto.getRandomValues(new Uint8Array(16));
  const sub={endpoint:'https://fcm.googleapis.com/fcm/send/test',keys:{p256dh:b64(ua.getPublicKey()),auth:b64(auth)}};
  assert.equal((await req('/api/bluecloud/subscription','POST',{subscription:sub},a)).status,200);
  assert.equal((await req('/api/bluecloud/reminders','POST',{title:'수업 준비',due_at:Math.floor(Date.now()/1000)},a)).status,201);
  const dispatch=()=>worker.fetch(new Request(origin+'/mcp',{method:'POST',headers:{'content-type':'application/json','oai-authenticated-user-email':'owner@example.test'},body:JSON.stringify({jsonrpc:'2.0',id:1,method:'tools/call',params:{name:'dispatch_due_reminders',arguments:{}}})}),env);
  const result=await (await dispatch()).json();assert.equal(result.result.structuredContent.sent,1);assert.ok(pushed);
  const salt=pushed.subarray(0,16),len=pushed[20],pub=pushed.subarray(21,21+len),cipher=pushed.subarray(21+len);
  const shared=ua.computeSecret(pub);const ikm=hkdfSync('sha256',shared,auth,Buffer.concat([Buffer.from('WebPush: info\0'),ua.getPublicKey(),pub]),32);
  const cek=hkdfSync('sha256',Buffer.from(ikm),salt,Buffer.from('Content-Encoding: aes128gcm\0'),16);
  const nonce=hkdfSync('sha256',Buffer.from(ikm),salt,Buffer.from('Content-Encoding: nonce\0'),12);
  const dec=createDecipheriv('aes-128-gcm',Buffer.from(cek),Buffer.from(nonce));dec.setAuthTag(cipher.subarray(-16));
  const plain=Buffer.concat([dec.update(cipher.subarray(0,-16)),dec.final()]);assert.equal(plain.at(-1),2);assert.equal(JSON.parse(plain.subarray(0,-1)).body,'수업 준비');
  assert.equal((await (await dispatch()).json()).result.structuredContent.sent,0);
  assert.equal((await req('/api/bluecloud/logout','POST',{},a)).status,200);
  assert.equal((await req('/api/bluecloud/state','GET',undefined,a)).status,401);
 }finally{globalThis.fetch=original}
});
test('guest accounts are isolated, reusable, and expire after inactivity',async()=>{
 const a=await req('/api/bluecloud/guest','POST',{}),b=await req('/api/bluecloud/guest','POST',{});
 assert.equal(a.status,201);assert.equal(b.status,201);
 const au=(await a.json()).user,bu=(await b.json()).user;assert.notEqual(au.id,bu.id);assert.equal(au.kind,'guest');
 const ac=a.headers.get('set-cookie').split(';')[0],bc=b.headers.get('set-cookie').split(';')[0];
 assert.equal((await (await req('/api/bluecloud/guest','POST',{},ac)).json()).user.id,au.id);
 assert.equal((await req('/api/bluecloud/guest','POST',{},undefined,'https://evil.test')).status,403);
 assert.equal((await req('/api/bluecloud/state','PUT',{state:{items:[{name:'여권'}]},version:0},ac)).status,200);
 assert.equal((await (await req('/api/bluecloud/state','GET',undefined,bc)).json()).state,null);
 db.db.prepare('UPDATE users SET last_seen=? WHERE id=?').run(Math.floor(Date.now()/1000)-31*86400,au.id);
 assert.equal((await req('/api/bluecloud/me','GET',undefined,ac)).status,401);
 await req('/api/bluecloud/guest','POST',{});
 assert.equal(db.db.prepare('SELECT id FROM users WHERE id=?').get(au.id),undefined);
 assert.equal(db.db.prepare('SELECT user_id FROM cloud_states WHERE user_id=?').get(au.id),undefined);
});
