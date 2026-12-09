// FCM HTTP v1. Service-account JSON is read only from Cloudflare Secrets.
const DBURL='https://hawler-hezariz-ea338-default-rtdb.europe-west1.firebasedatabase.app';
const TTL=300000, DAY=86400000;
const enc=new TextEncoder();
const b64=v=>btoa(String.fromCharCode(...new Uint8Array(v))).replace(/=/g,'').replace(/\+/g,'-').replace(/\//g,'_');
const json64=v=>b64(enc.encode(JSON.stringify(v)));
const validUid=v=>typeof v==='string'&&/^[A-Za-z0-9_-]{1,128}$/.test(v);
const validToken=v=>typeof v==='string'&&v.length>=20&&v.length<=4096&&/^[A-Za-z0-9_:\-]+$/.test(v);
const validDevice=v=>typeof v==='string'&&/^[a-f0-9]{64}$/.test(v);
const result=(body,status=200)=>({body,status});
let cached,tokenFlight,configCache;
async function access(env){
 const secret=env.FCM_SERVICE_ACCOUNT;if(!secret)throw Error('Push service not configured');
 const sa=JSON.parse(secret);
 if(sa.project_id!==env.FIREBASE_PROJECT_ID||typeof sa.private_key!=='string'||typeof sa.client_email!=='string')throw Error('Invalid service account');
 if(cached?.secret===secret&&cached.expires>Date.now()+60000)return cached.token;
 if(!tokenFlight)tokenFlight=(async()=>{
  const now=Math.floor(Date.now()/1000);
  const unsigned=json64({alg:'RS256',typ:'JWT'})+'.'+json64({iss:sa.client_email,scope:'https://www.googleapis.com/auth/firebase.messaging https://www.googleapis.com/auth/firebase.database https://www.googleapis.com/auth/userinfo.email https://www.googleapis.com/auth/firebase.readonly',aud:'https://oauth2.googleapis.com/token',iat:now,exp:now+3600});
  const pk=Uint8Array.from(atob(sa.private_key.replace(/-----[^-]+-----|\s/g,'')),c=>c.charCodeAt(0));
  const key=await crypto.subtle.importKey('pkcs8',pk,{name:'RSASSA-PKCS1-v1_5',hash:'SHA-256'},false,['sign']);
  const assertion=unsigned+'.'+b64(await crypto.subtle.sign('RSASSA-PKCS1-v1_5',key,enc.encode(unsigned)));
  const response=await fetch('https://oauth2.googleapis.com/token',{method:'POST',body:new URLSearchParams({grant_type:'urn:ietf:params:oauth:grant-type:jwt-bearer',assertion})});
  if(!response.ok)throw Error('Push credentials rejected');
  const data=await response.json();if(!data.access_token)throw Error('No access token');
  cached={secret,token:data.access_token,expires:Date.now()+Number(data.expires_in||3600)*1000};return cached.token;
 })().finally(()=>{tokenFlight=null});
 return tokenFlight;
}
async function readRTDB(token,...parts){
 const response=await fetch(DBURL+'/'+parts.map(encodeURIComponent).join('/')+'.json',{headers:{Authorization:'Bearer '+token}});
 if(!response.ok)throw Error('Invitation verification unavailable');
 return response.json();
}
async function schema(db){
 await db.batch([
 db.prepare('CREATE TABLE IF NOT EXISTS push_devices (device TEXT PRIMARY KEY, uid TEXT NOT NULL, token TEXT UNIQUE NOT NULL, updated INTEGER NOT NULL)'),
 db.prepare('CREATE INDEX IF NOT EXISTS push_devices_uid ON push_devices(uid,updated)'),
 db.prepare('CREATE TABLE IF NOT EXISTS push_dispatch (sender TEXT NOT NULL,recipient TEXT NOT NULL,at INTEGER NOT NULL,created INTEGER NOT NULL,PRIMARY KEY(sender,recipient,at))'),
 db.prepare('CREATE INDEX IF NOT EXISTS push_dispatch_created ON push_dispatch(created)')
 ]);
}
async function deviceHash(device){return b64(await crypto.subtle.digest('SHA-256',enc.encode(device)))}
async function config(env){
 const project=env.FIREBASE_PROJECT_ID,manual=env.FCM_WEB_APP_ID;
 if(manual){if(!/^1:477535369764:web:[a-f0-9]+$/i.test(manual))throw Error('Invalid FCM_WEB_APP_ID');return {appId:manual,messagingSenderId:'477535369764'};}
 if(configCache?.project===project&&configCache.expires>Date.now())return configCache.value;
 const token=await access(env);
 const res=await fetch('https://firebase.googleapis.com/v1beta1/projects/'+encodeURIComponent(project)+'/webApps',{headers:{Authorization:'Bearer '+token}});
 if(!res.ok)throw Error('Firebase web app configuration unavailable');
 const list=await res.json();const apps=(list.apps||[]).filter(a=>a.state!=='DELETED'&&/^1:477535369764:web:[a-f0-9]+$/i.test(a.appId||''));
 if(apps.length!==1||list.nextPageToken)throw Error('Set FCM_WEB_APP_ID to the existing Firebase Web App ID');
 const value={appId:apps[0].appId,messagingSenderId:'477535369764'};
 configCache={project,value,expires:Date.now()+3600000};return value;
}
export function validInvite(invite,now){
 return !!invite&&Number.isFinite(invite.at)&&invite.at<=now+10000&&now-invite.at<TTL&&(['friend','champion','team'].includes(invite.mode||'friend'))&&((invite.mode==='team'?/^[A-F0-9]{16}$/:/^[a-f0-9]{32}$/).test(invite.room||''));
}
async function authorizedInvite(env,token,sender,recipient,now){
 const [invite,pair,blockA,blockB]=await Promise.all([readRTDB(token,'friendInvites',recipient,sender),readRTDB(token,'friendPairs',...[sender,recipient].sort()),readRTDB(token,'playerBlocks',sender,recipient),readRTDB(token,'playerBlocks',recipient,sender)]);
 if(!validInvite(invite,now)||pair?.status!=='accepted'||blockA||blockB)return null;
 const mode=invite.mode||'friend',code=invite.room;
 if(mode==='team'){
  const row=await env.DB.prepare('SELECT data FROM team_rooms WHERE code=?').bind(code).first();
  const r=row&&JSON.parse(row.data);
  if(!r||r.phase!=='lobby'||r.members.length>=2*r.size||!r.members.some(p=>p.uid===sender)||r.members.some(p=>p.uid===recipient))return null;
 }else if(mode==='champion'){
  const r=await readRTDB(token,'championRooms',code);
  if(!r?.members?.[sender]||r.members[recipient]||Object.keys(r.members).length>=10)return null;
 }else{
  const r=await readRTDB(token,'timedRooms',code);if(r?.white!==sender||r.black)return null;
 }
 return {...invite,mode};
}
export function messageFor(token,recipient,sender,invite,now){
 return {message:{token,data:{kind:'shaband-invite',tag:'shaband-invite:'+recipient+':'+sender+':'+invite.at,expires:String(invite.at+TTL)},webpush:{headers:{TTL:String(Math.max(0,Math.min(300,Math.ceil((invite.at+TTL-now)/1000))))}}}};
}
export async function pushApi(request,env,user,path){
 const db=env.DB,now=Date.now();
 if(path==='/config'&&request.method==='GET'){
  try{return result(await config(env))}catch{return result({error:'Firebase Web App ID unavailable; set FCM_WEB_APP_ID'},503)}
 }
 if(request.method!=='POST')return result({error:'Method not allowed'},405);
 if(Number(request.headers.get('Content-Length')||0)>8192)return result({error:'Request too large'},413);
 const raw=await request.text();if(raw.length>8192)return result({error:'Request too large'},413);
 let b;try{b=JSON.parse(raw)}catch{return result({error:'Invalid JSON'},400)}
 if(!b||typeof b!=='object')return result({error:'Invalid input'},400);
 await schema(db);
 if(path==='/unregister'){
  if(!validDevice(b.device))return result({error:'Invalid device'},400);
  await db.prepare('DELETE FROM push_devices WHERE device=?').bind(await deviceHash(b.device)).run();return result({removed:true});
 }
 if(!user?.verified)return result({error:'Verified account required'},403);
 if(path==='/register'){
  if(!validDevice(b.device)||!validToken(b.token))return result({error:'Invalid device or token'},400);
  const id=await deviceHash(b.device);
  await db.batch([db.prepare('DELETE FROM push_devices WHERE token=? AND device<>?').bind(b.token,id),
   db.prepare('INSERT INTO push_devices(device,uid,token,updated) VALUES(?,?,?,?) ON CONFLICT(device) DO UPDATE SET uid=excluded.uid,token=excluded.token,updated=excluded.updated').bind(id,user.uid,b.token,now),
   db.prepare('DELETE FROM push_devices WHERE uid=? AND device NOT IN (SELECT device FROM push_devices WHERE uid=? ORDER BY updated DESC,device LIMIT 10)').bind(user.uid,user.uid)]);
  return result({registered:true});
 }
 if(path!=='/invite')return result({error:'Not found'},404);
 if(!validUid(user.uid)||!validUid(b.recipient)||b.recipient===user.uid)return result({error:'Invalid recipient'},400);
 const token=await access(env),invite=await authorizedInvite(env,token,user.uid,b.recipient,now);
 if(!invite)return result({error:'No authorized invitation'},403);
 // Atomic claim prevents repeat sends and limits one sender to 20 dispatches/minute.
 const claim=await db.prepare('INSERT OR IGNORE INTO push_dispatch(sender,recipient,at,created) SELECT ?,?,?,? WHERE (SELECT COUNT(*) FROM push_dispatch WHERE sender=? AND created>?)<20 AND NOT EXISTS (SELECT 1 FROM push_dispatch WHERE sender=? AND recipient=? AND created>?)').bind(user.uid,b.recipient,invite.at,now,user.uid,now-60000,user.uid,b.recipient,now-15000).run();
 if(!claim.meta.changes)return result({sent:0,limited:true});
 const devices=await db.prepare('SELECT device,token FROM push_devices WHERE uid=? AND updated>? ORDER BY updated DESC LIMIT 10').bind(b.recipient,now-30*DAY).all();
 let sent=0,failed=0;
 await Promise.all(devices.results.map(async d=>{
  try{
   const resp=await fetch('https://fcm.googleapis.com/v1/projects/'+encodeURIComponent(env.FIREBASE_PROJECT_ID)+'/messages:send',{method:'POST',headers:{Authorization:'Bearer '+token,'Content-Type':'application/json'},body:JSON.stringify(messageFor(d.token,b.recipient,user.uid,invite,now))});
   if(resp.ok){sent++;return;}
   failed++;const detail=await resp.json().catch(()=>null);
   if(detail?.error?.details?.some(x=>x.errorCode==='UNREGISTERED'))await db.prepare('DELETE FROM push_devices WHERE device=? AND token=?').bind(d.device,d.token).run();
  }catch{failed++;}
 }));
 return result({sent,failed});
}
export async function cleanPush(db){
 await schema(db);
 await db.batch([db.prepare('DELETE FROM push_devices WHERE updated<?').bind(Date.now()-30*DAY),db.prepare('DELETE FROM push_dispatch WHERE created<?').bind(Date.now()-DAY)]);
}
