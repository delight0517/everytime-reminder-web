const bcEncoder=new TextEncoder();
const bcBytes=s=>bcEncoder.encode(s);
const bcB64=b=>{let s='';for(const c of new Uint8Array(b))s+=String.fromCharCode(c);return btoa(s).replace(/\+/g,'-').replace(/\//g,'_').replace(/=+$/,'')};
const bcUn64=s=>Uint8Array.from(atob(s.replace(/-/g,'+').replace(/_/g,'/')),c=>c.charCodeAt(0));
const bcRandom=()=>bcB64(crypto.getRandomValues(new Uint8Array(32)));
const bcHash=async s=>bcB64(await crypto.subtle.digest('SHA-256',bcBytes(s)));
const bcJson=(v,status=200,headers={})=>new Response(JSON.stringify(v),{status,headers:{'content-type':'application/json; charset=utf-8','cache-control':'no-store','x-content-type-options':'nosniff',...headers}});
const bcCookie=(name,value,age)=>name+'='+value+'; Path=/; HttpOnly; Secure; SameSite=Lax; Max-Age='+age;
const bcReadCookie=(req,name)=>{const pair=(req.headers.get('cookie')||'').split(';').map(x=>x.trim()).find(x=>x.startsWith(name+'='));return pair?pair.slice(name.length+1):''};
const bcRedirect=(to,cookies=[])=>{const h=new Headers({location:to,'cache-control':'no-store'});for(const c of cookies)h.append('set-cookie',c);return new Response(null,{status:302,headers:h})};
const bcNow=()=>Math.floor(Date.now()/1000);
const BC_GUEST_TTL=30*86400;
async function bcUser(req,db){
 const token=bcReadCookie(req,'__Host-bluecloud');if(!token)return null;
 const user=await db.prepare("SELECT u.id,u.email,u.kind,u.last_seen FROM sessions s JOIN users u ON u.id=s.user_id WHERE s.token_hash=? AND s.expires_at>? AND (u.kind<>'guest' OR u.last_seen>?)").bind(await bcHash(token),bcNow(),bcNow()-BC_GUEST_TTL).first();
 if(user?.kind==='guest'&&user.last_seen<bcNow()-3600)await db.prepare("UPDATE users SET last_seen=? WHERE id=? AND kind='guest'").bind(bcNow(),user.id).run();
 return user;
}
async function bcPruneGuests(db){
 const cutoff=bcNow()-BC_GUEST_TTL;
 const expired="SELECT id FROM users WHERE kind='guest' AND last_seen<=? ORDER BY id LIMIT 50";
 const sqls=[
  'DELETE FROM push_deliveries WHERE reminder_id IN (SELECT id FROM reminders WHERE user_id IN ('+expired+'))',
  'DELETE FROM reminders WHERE user_id IN ('+expired+')',
  'DELETE FROM push_subscriptions WHERE user_id IN ('+expired+')',
  'DELETE FROM cloud_states WHERE user_id IN ('+expired+')',
  'DELETE FROM sessions WHERE user_id IN ('+expired+')',
  'DELETE FROM users WHERE id IN ('+expired+')'
 ];
 if(db.batch)await db.batch(sqls.map(sql=>db.prepare(sql).bind(cutoff)));
 else for(const sql of sqls)await db.prepare(sql).bind(cutoff).run();
}
function bcSameOrigin(req){return req.headers.get('origin')===new URL(req.url).origin}
async function bcBody(req){if(Number(req.headers.get('content-length')||0)>250000)throw Error('Request too large');const s=await req.text();if(s.length>250000)throw Error('Request too large');return JSON.parse(s)}
function bcValidEndpoint(s){try{const u=new URL(s);return u.protocol==='https:'&&!u.username&&!u.password&&(!u.port||u.port==='443')&&(['fcm.googleapis.com','updates.push.services.mozilla.com','web.push.apple.com'].includes(u.hostname)||u.hostname.endsWith('.push.apple.com')||u.hostname.endsWith('.notify.windows.com'))}catch{return false}}
function bcConcat(...a){const n=a.reduce((s,b)=>s+b.byteLength,0),out=new Uint8Array(n);let i=0;for(const b of a){out.set(new Uint8Array(b),i);i+=b.byteLength}return out}
async function bcHkdf(key,salt,info,length){const k=await crypto.subtle.importKey('raw',key,'HKDF',false,['deriveBits']);return new Uint8Array(await crypto.subtle.deriveBits({name:'HKDF',hash:'SHA-256',salt,info},k,length*8))}
async function bcPush(sub,payload,env){
 const ua=bcUn64(sub.keys.p256dh),auth=bcUn64(sub.keys.auth);
 const peer=await crypto.subtle.importKey('raw',ua,{name:'ECDH',namedCurve:'P-256'},false,[]);
 const kp=await crypto.subtle.generateKey({name:'ECDH',namedCurve:'P-256'},true,['deriveBits']);
 const pub=new Uint8Array(await crypto.subtle.exportKey('raw',kp.publicKey));
 const shared=await crypto.subtle.deriveBits({name:'ECDH',public:peer},kp.privateKey,256);
 const ikm=await bcHkdf(shared,auth,bcConcat(bcBytes('WebPush: info\0'),ua,pub),32);
 const salt=crypto.getRandomValues(new Uint8Array(16));
 const cek=await bcHkdf(ikm,salt,bcBytes('Content-Encoding: aes128gcm\0'),16);
 const nonce=await bcHkdf(ikm,salt,bcBytes('Content-Encoding: nonce\0'),12);
 const key=await crypto.subtle.importKey('raw',cek,'AES-GCM',false,['encrypt']);
 const cipher=await crypto.subtle.encrypt({name:'AES-GCM',iv:nonce},key,bcConcat(bcBytes(JSON.stringify(payload)),new Uint8Array([2])));
 const header=new Uint8Array(5);new DataView(header.buffer).setUint32(0,4096);header[4]=pub.length;
 const aud=new URL(sub.endpoint).origin;
 const jwtHead=bcB64(bcBytes(JSON.stringify({typ:'JWT',alg:'ES256'})));
 const jwtBody=bcB64(bcBytes(JSON.stringify({aud,exp:bcNow()+3600,sub:new URL('/bluecloud.html',env.PUBLIC_ORIGIN).href})));
 const sk=await crypto.subtle.importKey('jwk',JSON.parse(env.VAPID_PRIVATE_JWK),{name:'ECDSA',namedCurve:'P-256'},false,['sign']);
 const sig=await crypto.subtle.sign({name:'ECDSA',hash:'SHA-256'},sk,bcBytes(jwtHead+'.'+jwtBody));
 return await fetch(sub.endpoint,{method:'POST',redirect:'error',headers:{Authorization:'vapid t='+jwtHead+'.'+jwtBody+'.'+bcB64(sig)+', k='+env.VAPID_PUBLIC_KEY,TTL:'3600','Content-Encoding':'aes128gcm','Content-Type':'application/octet-stream'},body:bcConcat(salt,header,pub,cipher)});
}
async function bcDispatch(env){
 if(!env.DB||!env.VAPID_PRIVATE_JWK||!env.VAPID_PUBLIC_KEY||!env.PUBLIC_ORIGIN)throw Error('Push not configured');
 await bcPruneGuests(env.DB);
 const now=bcNow(),lease=now+120;
 const lock=await env.DB.prepare('INSERT INTO dispatch_control(id,next_at) VALUES(1,?) ON CONFLICT(id) DO UPDATE SET next_at=excluded.next_at WHERE dispatch_control.next_at<=? RETURNING id').bind(now+60,now).first();
 if(!lock)return {processed:0,sent:0,failed:0};
 const claimed=await env.DB.prepare("UPDATE reminders SET lease_until=? WHERE id IN (SELECT id FROM reminders WHERE status='pending' AND due_at<=? AND lease_until<=? ORDER BY due_at LIMIT 50) RETURNING id,user_id,title,due_at").bind(lease,now,now).all();
 let sent=0,failed=0;
 for(const r of claimed.results||[]){
  const subs=await env.DB.prepare('SELECT id,subscription FROM push_subscriptions WHERE user_id=?').bind(r.user_id).all();
  let retry=false, delivered=false;
  for(const s of subs.results||[]){
   if(await env.DB.prepare('SELECT 1 FROM push_deliveries WHERE reminder_id=? AND subscription_id=?').bind(r.id,s.id).first()){delivered=true;continue}
   try{
    const res=await bcPush(JSON.parse(s.subscription),{title:'블루클라우드 리마인더',body:r.title,url:'/bluecloud.html'},env);
    if(res.status===404||res.status===410){await env.DB.prepare('DELETE FROM push_subscriptions WHERE id=? AND user_id=?').bind(s.id,r.user_id).run();continue}
    if(!res.ok)throw Error('Push failed');
    await env.DB.prepare('INSERT OR IGNORE INTO push_deliveries(reminder_id,subscription_id) VALUES(?,?)').bind(r.id,s.id).run();sent++;delivered=true;
   }catch{retry=true;failed++}
  }
  if(delivered&&!retry)await env.DB.prepare("UPDATE reminders SET status='sent',lease_until=0 WHERE id=? AND lease_until=?").bind(r.id,lease).run();
  else await env.DB.prepare('UPDATE reminders SET lease_until=? WHERE id=? AND lease_until=?').bind(now+240,r.id,lease).run();
 }
 return {processed:claimed.results?.length||0,sent,failed};
}
async function bcRoute(req,env){
 const url=new URL(req.url),p=url.pathname;
 if(!p.startsWith('/auth/google/')&&!p.startsWith('/api/bluecloud/'))return null;
 if(!env?.DB)return bcJson({error:'BlueCloud database unavailable'},503);
 const db=env.DB,now=bcNow();
 if(p==='/api/bluecloud/guest'&&req.method==='POST'){
  if(!bcSameOrigin(req))return bcJson({error:'Origin rejected'},403);
  const existing=await bcUser(req,db);if(existing)return bcJson({user:existing});
  await bcPruneGuests(db);
  const id=crypto.randomUUID(),token=bcRandom();
  await db.prepare("INSERT INTO users(id,google_sub,email,created_at,kind,last_seen) VALUES(?,?, '',?,'guest',?)").bind(id,'guest:'+id,now,now).run();
  await db.prepare('INSERT INTO sessions(token_hash,user_id,expires_at) VALUES(?,?,?)').bind(await bcHash(token),id,now+365*86400).run();
  return bcJson({user:{id,email:'',kind:'guest'}},201,{'set-cookie':bcCookie('__Host-bluecloud',token,365*86400)});
 }
 if(p==='/auth/google/start'&&req.method==='GET'){
  if(!env.GOOGLE_CLIENT_ID||!env.GOOGLE_CLIENT_SECRET||!env.PUBLIC_ORIGIN)return bcRedirect('/bluecloud.html?error=google_setup');
  const state=bcRandom(),verifier=bcRandom();
  await db.prepare('INSERT INTO oauth_states(state_hash,verifier,expires_at) VALUES(?,?,?)').bind(await bcHash(state),verifier,now+600).run();
  const dest=new URL('https://accounts.google.com/o/oauth2/v2/auth');
  for(const [k,v] of Object.entries({client_id:env.GOOGLE_CLIENT_ID,redirect_uri:new URL('/auth/google/callback',env.PUBLIC_ORIGIN).href,response_type:'code',scope:'openid email profile',state,code_challenge:await bcHash(verifier),code_challenge_method:'S256'}))dest.searchParams.set(k,v);
  return bcRedirect(dest.href,[bcCookie('__Host-bluecloud-oauth',state,600)]);
 }
 if(p==='/auth/google/callback'&&req.method==='GET'){
  const state=url.searchParams.get('state')||'',cookie=bcReadCookie(req,'__Host-bluecloud-oauth'),code=url.searchParams.get('code');
  if(!state||state!==cookie||!code||!env.GOOGLE_CLIENT_ID||!env.GOOGLE_CLIENT_SECRET||!env.PUBLIC_ORIGIN)return bcRedirect('/bluecloud.html?error=login',[bcCookie('__Host-bluecloud-oauth','',0)]);
  const st=await db.prepare('DELETE FROM oauth_states WHERE state_hash=? AND expires_at>? RETURNING verifier').bind(await bcHash(state),now).first();
  if(!st)return bcRedirect('/bluecloud.html?error=login',[bcCookie('__Host-bluecloud-oauth','',0)]);
  try{
   const token=await fetch('https://oauth2.googleapis.com/token',{method:'POST',body:new URLSearchParams({code,client_id:env.GOOGLE_CLIENT_ID,client_secret:env.GOOGLE_CLIENT_SECRET,redirect_uri:new URL('/auth/google/callback',env.PUBLIC_ORIGIN).href,grant_type:'authorization_code',code_verifier:st.verifier})});
   if(!token.ok)throw Error();const t=await token.json();
   const info=await fetch('https://openidconnect.googleapis.com/v1/userinfo',{headers:{Authorization:'Bearer '+t.access_token}});
   if(!info.ok)throw Error();const u=await info.json();
   if(!u.sub||!u.email||u.email_verified!==true)throw Error();
   const guest=await bcUser(req,db);
   const known=await db.prepare('SELECT id FROM users WHERE google_sub=?').bind(u.sub).first();
   if(guest?.kind==='guest'&&!known){
    await db.prepare("UPDATE users SET google_sub=?,email=?,kind='google',last_seen=? WHERE id=? AND kind='guest'").bind(u.sub,u.email,now,guest.id).run();
   }else{
    await db.prepare('INSERT INTO users(id,google_sub,email,created_at) VALUES(?,?,?,?) ON CONFLICT(google_sub) DO UPDATE SET email=excluded.email').bind(crypto.randomUUID(),u.sub,u.email,now).run();
   }
   const user=await db.prepare('SELECT id FROM users WHERE google_sub=?').bind(u.sub).first();
   const session=bcRandom();await db.prepare('INSERT INTO sessions(token_hash,user_id,expires_at) VALUES(?,?,?)').bind(await bcHash(session),user.id,now+2592000).run();
   return bcRedirect('/bluecloud.html',[bcCookie('__Host-bluecloud',session,2592000),bcCookie('__Host-bluecloud-oauth','',0)]);
  }catch{return bcRedirect('/bluecloud.html?error=login',[bcCookie('__Host-bluecloud-oauth','',0)])}
 }
 if(p==='/api/bluecloud/config'&&req.method==='GET')return bcJson({googleReady:!!(env.GOOGLE_CLIENT_ID&&env.GOOGLE_CLIENT_SECRET&&env.PUBLIC_ORIGIN),pushReady:!!(env.VAPID_PUBLIC_KEY&&env.VAPID_PRIVATE_JWK),schedulerReady:env.SCHEDULER_ENABLED==='true',vapidPublicKey:env.VAPID_PUBLIC_KEY||null});
 const user=await bcUser(req,db);
 if(!user)return bcJson({error:'로그인이 필요합니다.'},401);
 if(!['GET','HEAD'].includes(req.method)&&!bcSameOrigin(req))return bcJson({error:'Origin rejected'},403);
 if(p==='/api/bluecloud/me'&&req.method==='GET')return bcJson({user});
 if(p==='/api/bluecloud/logout'&&req.method==='POST'){
  await db.prepare('DELETE FROM sessions WHERE token_hash=?').bind(await bcHash(bcReadCookie(req,'__Host-bluecloud'))).run();
  return bcJson({ok:true},200,{'set-cookie':bcCookie('__Host-bluecloud','',0)});
 }
 if(p==='/api/bluecloud/state'&&req.method==='GET'){
  const row=await db.prepare('SELECT payload,version FROM cloud_states WHERE user_id=?').bind(user.id).first();
  return bcJson(row?{state:JSON.parse(row.payload),version:row.version}:{state:null,version:0});
 }
 if(p==='/api/bluecloud/state'&&req.method==='PUT'){
  let b;try{b=await bcBody(req)}catch{return bcJson({error:'Invalid JSON'},400)}
  if(!b.state||!Array.isArray(b.state.items)||b.state.items.length>500||!Number.isInteger(b.version)||b.version<0)return bcJson({error:'Invalid state'},400);
  const payload=JSON.stringify(b.state);let result;
  if(b.version===0)result=await db.prepare('INSERT OR IGNORE INTO cloud_states(user_id,payload,version) VALUES(?,?,1)').bind(user.id,payload).run();
  else result=await db.prepare('UPDATE cloud_states SET payload=?,version=version+1 WHERE user_id=? AND version=?').bind(payload,user.id,b.version).run();
  if(!result.meta?.changes)return bcJson({error:'다른 기기에서 변경되었습니다. 다시 불러오세요.'},409);
  return bcJson({version:b.version+1});
 }
 if(p==='/api/bluecloud/subscription'&&req.method==='POST'){
  let b;try{b=await bcBody(req)}catch{return bcJson({error:'Invalid JSON'},400)}
  const s=b.subscription;if(!s||!bcValidEndpoint(s.endpoint)||typeof s.keys?.p256dh!=='string'||typeof s.keys?.auth!=='string')return bcJson({error:'Invalid subscription'},400);
  try{if(bcUn64(s.keys.p256dh).length!==65||bcUn64(s.keys.auth).length!==16)throw Error()}catch{return bcJson({error:'Invalid keys'},400)}
  const id=await bcHash(s.endpoint);
  await db.prepare('INSERT INTO push_subscriptions(id,user_id,subscription,updated_at) VALUES(?,?,?,?) ON CONFLICT(id) DO UPDATE SET user_id=excluded.user_id,subscription=excluded.subscription,updated_at=excluded.updated_at').bind(id,user.id,JSON.stringify(s),now).run();
  return bcJson({ok:true});
 }
 if(p==='/api/bluecloud/subscription'&&req.method==='DELETE'){
  let b;try{b=await bcBody(req)}catch{return bcJson({error:'Invalid JSON'},400)}
  if(typeof b.endpoint!=='string')return bcJson({error:'Invalid endpoint'},400);
  await db.prepare('DELETE FROM push_subscriptions WHERE id=? AND user_id=?').bind(await bcHash(b.endpoint),user.id).run();return bcJson({ok:true});
 }
 if(p==='/api/bluecloud/test-push'&&req.method==='POST'){
  if(!env.VAPID_PRIVATE_JWK)return bcJson({error:'Push not configured'},503);
  const subs=await db.prepare('SELECT subscription FROM push_subscriptions WHERE user_id=? LIMIT 10').bind(user.id).all();
  let sent=0;for(const s of subs.results||[]){try{const r=await bcPush(JSON.parse(s.subscription),{title:'블루클라우드 테스트',body:'알림 연결이 정상입니다.',url:'/bluecloud.html'},env);if(r.ok)sent++}catch{}}
  return bcJson({sent});
 }
 if(p==='/api/bluecloud/reminders'&&req.method==='GET'){
  const r=await db.prepare('SELECT id,title,due_at,status FROM reminders WHERE user_id=? ORDER BY due_at DESC LIMIT 200').bind(user.id).all();return bcJson({reminders:r.results||[]});
 }
 if(p==='/api/bluecloud/reminders'&&req.method==='POST'){
  if(env.SCHEDULER_ENABLED!=='true')return bcJson({error:'예약 발송 서버가 아직 활성화되지 않았어요.'},503);
  let b;try{b=await bcBody(req)}catch{return bcJson({error:'Invalid JSON'},400)}
  if(typeof b.title!=='string'||!b.title.trim()||b.title.length>200||!Number.isSafeInteger(b.due_at)||b.due_at<now-60||b.due_at>now+31536000)return bcJson({error:'제목과 1년 이내의 미래 시각을 입력하세요.'},400);
  const id=crypto.randomUUID();await db.prepare('INSERT INTO reminders(id,user_id,title,due_at,created_at) VALUES(?,?,?,?,?)').bind(id,user.id,b.title.trim(),b.due_at,now).run();return bcJson({id},201);
 }
 if(p.startsWith('/api/bluecloud/reminders/')&&req.method==='DELETE'){
  const id=p.split('/').pop();await db.prepare("UPDATE reminders SET status='cancelled' WHERE id=? AND user_id=? AND status='pending'").bind(id,user.id).run();return bcJson({ok:true});
 }
 return bcJson({error:'Not found'},404);
}
