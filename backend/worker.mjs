import {relay} from "./voice.mjs";
import {pairSwiss,standings} from "./swiss.mjs";
import {planRound} from "./round-plan.mjs";
import {initialMatch,matchAccess} from "./match-access.mjs";
import {advanceScheduled,liveSwiss} from "./live-swiss.mjs";
import {teamApi,advanceTeamScheduled} from "./team-battle.mjs";
import {pushApi,cleanPush} from "./push.mjs";
import {ratingApi,cleanRatingProof} from "./rating-api.mjs";
import {roomKey,allowedRoom,notifyRoom} from "./realtime.mjs";
export {GameSignals} from "./realtime.mjs";
const VERSION="3.15.0";
async function signalAfterCommit(env,ctx,key){if(!env.GAME_SIGNALS||!key)return;const task=notifyRoom(env,key);if(typeof ctx?.waitUntil==="function")ctx.waitUntil(task);else await task;}
const importedSigningKeys=new WeakMap();
const OWNER_UID="kHg2ypHrxcc83bXX0awPMy8b10J3";
const ORIGIN="https://alisurchi133-eng.github.io";
function decode64(v){return Uint8Array.from(atob(v.replace(/-/g,"+").replace(/_/g,"/")),c=>c.charCodeAt(0))}
function decodeJSON(v){return JSON.parse(new TextDecoder().decode(decode64(v)))}
const jwksUrl="https://www.googleapis.com/service_accounts/v1/jwk/securetoken@system.gserviceaccount.com";
let keyCache, keyRequest;
async function signingKeys(){
if(keyCache?.expires>Date.now())return keyCache.keys;
if(!keyRequest)keyRequest=(async()=>{
const response=await fetch(jwksUrl);if(!response.ok)throw Error("Verification unavailable");
const {keys}=await response.json();
const lifetime=Number(response.headers.get("Cache-Control")?.match(/max-age=(\d+)/)?.[1]||0);
keyCache={keys,expires:Date.now()+lifetime*1000};
return keys;
})().finally(()=>{keyRequest=null});
return keyRequest;
}
async function verifyToken(request,env){
const auth=request.headers.get("Authorization")||"";if(!auth.startsWith("Bearer "))throw Error("Authentication required");
const parts=auth.slice(7).split(".");if(parts.length!==3)throw Error("Invalid token");
const header=decodeJSON(parts[0]),payload=decodeJSON(parts[1]),project=env.FIREBASE_PROJECT_ID,now=Math.floor(Date.now()/1000);
if(!project||header.alg!=="RS256"||typeof header.kid!=="string"||payload.aud!==project||payload.iss!==`https://securetoken.google.com/${project}`||typeof payload.exp!=="number"||payload.exp<=now||typeof payload.iat!=="number"||payload.iat>now||typeof payload.auth_time!=="number"||payload.auth_time>now||typeof payload.sub!=="string"||!payload.sub||payload.sub.length>128)throw Error("Invalid Firebase token");
const keys=await signingKeys(),jwk=keys.find(k=>k.kid===header.kid);if(!jwk)throw Error("Unknown signing key");
let key=importedSigningKeys.get(jwk);if(!key){key=await crypto.subtle.importKey("jwk",jwk,{name:"RSASSA-PKCS1-v1_5",hash:"SHA-256"},false,["verify"]);importedSigningKeys.set(jwk,key);}
if(!await crypto.subtle.verify("RSASSA-PKCS1-v1_5",key,decode64(parts[2]),new TextEncoder().encode(parts[0]+"."+parts[1])))throw Error("Invalid signature");
if(!payload.firebase?.sign_in_provider||payload.firebase.sign_in_provider==="anonymous")throw Error("Registered account required");
return {uid:payload.sub,expires:payload.exp*1000,email:typeof payload.email==='string'?payload.email.slice(0,320):null,isAdmin:payload.sub===OWNER_UID&&payload.email_verified===true,verified:payload.email_verified===true,name:typeof payload.name==="string"?payload.name.trim().slice(0,80)||"Player":"Player"};
}
export default {
async scheduled(_event,env,ctx){ctx.waitUntil(Promise.allSettled([advanceScheduled(env.DB),advanceTeamScheduled(env.DB),cleanPush(env.DB),cleanRatingProof(env.DB)]));},
async fetch(request,env,ctx){
const url=new URL(request.url),headers={"Content-Type":"application/json","Access-Control-Allow-Origin":ORIGIN,"Access-Control-Allow-Methods":"GET, POST, OPTIONS","Access-Control-Allow-Headers":"Content-Type, Authorization","Cache-Control":"no-store","X-Content-Type-Options":"nosniff"};
const json=(data,status=200)=>new Response(JSON.stringify(data),{status,headers});
if(request.method==="OPTIONS")return new Response(null,{status:204,headers:{...headers,"Access-Control-Max-Age":"600"}});
try{
if(url.pathname.startsWith("/api/realtime/")&&request.method==="GET"){
 if(request.headers.get("Origin")!==ORIGIN||request.headers.get("Upgrade")?.toLowerCase()!=="websocket"||!env.GAME_SIGNALS)return json({error:"Realtime unavailable"},403);
 const key=url.pathname.slice("/api/realtime/".length),protocols=(request.headers.get("Sec-WebSocket-Protocol")||"").split(",").map(s=>s.trim());
 const token=protocols.find(s=>s.startsWith("auth."))?.slice(5);
 const protocol=protocols.includes("shaband.v3")?"shaband.v3":protocols.includes("shaband.v2")?"shaband.v2":"shaband.v1";
 if(!roomKey(key)||!protocols.includes(protocol)||!token||token.length>8192)return json({error:"Invalid connection"},400);
 let user;try{user=await verifyToken(new Request(request.url,{headers:{Authorization:"Bearer "+token}}),env)}catch{return json({error:"Authentication failed"},401)}
 if(!user.verified||!await allowedRoom(env.DB,key,user.uid))return json({error:"Room unavailable"},403);
 return env.GAME_SIGNALS.get(env.GAME_SIGNALS.idFromName(key)).fetch(new Request("https://signal.internal/connect",{headers:{Upgrade:"websocket","Sec-WebSocket-Protocol":protocol,"X-Game-Key":key,"X-Game-User":user.uid,"X-Game-Expires":String(user.expires)}}));
}
if(request.method==="GET"&&["/","/health"].includes(url.pathname)){
// One D1 round trip, with both table groups read from the same schema snapshot.
const schema=await env.DB.prepare("SELECT name FROM sqlite_master WHERE type = 'table' AND name IN ('players','tournaments','participants','rounds','matches','moves','swiss_events','swiss_games','swiss_moves') ORDER BY name").all();
const tables=schema.results.map(t=>t.name).filter(name=>!name.startsWith('swiss_'));
const swissReady=schema.results.length-tables.length===3;
return json({application:"SHABAND - KRD",version:VERSION,realtime:!!env.GAME_SIGNALS,turbo:!!env.GAME_SIGNALS,delta:!!env.GAME_SIGNALS,backend:"online",database:"Cloudflare D1",databaseConnected:schema.success===true,tablesReady:tables.length===6,tables,firebaseProject:env.FIREBASE_PROJECT_ID,firebaseAuth:"verification_ready",firebaseAuthTested:false,pushConfigured:!!env.FCM_SERVICE_ACCOUNT,tournamentEngine:swissReady?"active":"pending",swissPairing:swissReady?"active":"pending",swissTablesReady:swissReady,fibPayments:"disabled",fibPayout:"disabled",minimumServiceFeePercent:15,timestamp:new Date().toISOString()});
}
if(url.pathname==="/api/voice/ice"&&request.method==="GET"){
 let user;try{user=await verifyToken(request,env)}catch{return json({error:"Authentication failed"},401)}
 if(!user.verified)return json({error:"Verified account required"},403);
 headers["Cache-Control"]="private, no-store";return json({server:await relay(env,user.uid)});
}
if(url.pathname==="/api/admin/access"&&request.method==="GET"){
 let user;try{user=await verifyToken(request,env)}catch{return json({error:"Authentication failed"},401)}
 return user.isAdmin?json({admin:true}):json({error:"Administrator required"},403);
}
if(url.pathname.startsWith("/api/rating/")){
 let user;try{user=await verifyToken(request,env)}catch{return json({error:"Authentication failed"},401)}
 if(!user.verified)return json({error:"Verified account required"},403);
 const result=await ratingApi(request,env,user,url.pathname.slice("/api/rating".length));
 return json(result.body,result.status);
}
if(url.pathname.startsWith("/api/push/")){
 const path=url.pathname.slice("/api/push".length);
 let user=null;
 if(path!=="/unregister"){
  try{user=await verifyToken(request,env)}catch{return json({error:"Authentication failed"},401)}
  if(!user.verified)return json({error:"Verified account required"},403);
 }
 try{const response=await pushApi(request,env,user,path);return json(response.body,response.status)}
 catch{return json({error:"Push service temporarily unavailable"},503)}
}
if(url.pathname.startsWith("/api/team/")&&["GET","POST"].includes(request.method)){
let user;try{user=await verifyToken(request,env)}catch{return json({error:"Authentication failed"},401)}
if(!user.verified)return json({error:"Verified account required"},403);
const result=await teamApi(request,env.DB,user,url.pathname.slice("/api/team".length));
if(request.method==="POST"&&result.status===200){const code=url.pathname.match(/^\/api\/team\/rooms\/([A-F0-9]{16})\//)?.[1];if(code)await signalAfterCommit(env,ctx,"team-"+code);}
return json(result.body,result.status);
}
if(url.pathname.startsWith("/api/swiss/live/")&&["GET","POST"].includes(request.method)){
let user;try{user=await verifyToken(request,env)}catch{return json({error:"Authentication failed"},401)}
if(!user.verified)return json({error:"Verified account required"},403);
const result=await liveSwiss(request,env.DB,user,url.pathname.slice("/api/swiss/live".length));
if(request.method==="POST"&&result.status===200){const id=url.pathname.match(/^\/api\/swiss\/live\/games\/(SH[0-9]{6}-[0-9]{1,2}-[0-9]{1,2})\//)?.[1];if(id)await signalAfterCommit(env,ctx,"swiss-"+id);}
return json(result.body,result.status);
}
if(url.pathname==="/api/me/avatar"&&["GET","POST"].includes(request.method)){
let user;try{user=await verifyToken(request,env)}catch{return json({error:"Authentication failed"},401)}
await env.DB.prepare("CREATE TABLE IF NOT EXISTS player_avatars (uid TEXT PRIMARY KEY, image TEXT, updated INTEGER NOT NULL)").run();
if(request.method==="GET"){
const row=await env.DB.prepare("SELECT image FROM player_avatars WHERE uid=?").bind(user.uid).first();
return json({avatar:row?.image??null,exists:!!row});
}
if(Number(request.headers.get("Content-Length")||0)>160000)return json({error:"Image too large"},413);
const raw=await request.text();if(raw.length>160000)return json({error:"Image too large"},413);
let body;try{body=JSON.parse(raw)}catch{return json({error:"Invalid JSON"},400)}
if(!body||!(body.avatar===null||(typeof body.avatar==="string"&&body.avatar.length<=150000&&/^data:image\/jpeg;base64,[A-Za-z0-9+/]+={0,2}$/.test(body.avatar))))return json({error:"Invalid avatar"},400);
await env.DB.prepare("INSERT INTO player_avatars(uid,image,updated) VALUES(?,?,?) ON CONFLICT(uid) DO UPDATE SET image=excluded.image,updated=excluded.updated").bind(user.uid,body.avatar,Date.now()).run();
return json({saved:true});
}
if(url.pathname==="/api/me"&&["GET","POST"].includes(request.method)){
let user;try{user=await verifyToken(request,env)}catch{return json({error:"Authentication failed"},401)}
await env.DB.prepare("INSERT INTO players (uid, display_name, rating, games_played) VALUES (?, ?, 1200, 0) ON CONFLICT(uid) DO NOTHING").bind(user.uid,user.name).run();
const player=await env.DB.prepare("SELECT uid, display_name, rating, games_played FROM players WHERE uid = ?").bind(user.uid).first();return json({authenticated:true,player});
}
if(url.pathname==="/api/swiss/preview"&&request.method==="POST"){
let user;try{user=await verifyToken(request,env)}catch{return json({error:"Authentication failed"},401)}
const body=await request.json(),players=body.players;
if(!Array.isArray(players)||players.length<2||players.length>44||players.some(p=>!p||typeof p.uid!=="string"||!p.uid||p.uid.length>128||!Number.isFinite(p.rating)||p.rating<100||p.rating>4000)||new Set(players.map(p=>p.uid)).size!==players.length)return json({error:"Invalid players"},400);
return json({preview:true,...pairSwiss(standings(players.map(p=>({uid:p.uid,rating:p.rating})),[]),1)});
}
if(url.pathname==="/api/swiss/standings"&&request.method==="POST"){
try{await verifyToken(request,env)}catch{return json({error:"Authentication failed"},401)}
const {players,results}=await request.json();
if(!Array.isArray(players)||players.length<2||players.length>44||!Array.isArray(results)||results.length>220||players.some(p=>!p||typeof p.uid!=="string"||!Number.isFinite(p.rating))||new Set(players.map(p=>p.uid)).size!==players.length)return json({error:"Invalid input"},400);
try{return json({preview:true,standings:standings(players.map(p=>({uid:p.uid,rating:p.rating})),results)})}catch{return json({error:"Invalid results"},400)}
}
if(url.pathname==="/api/swiss/round-preview"&&request.method==="POST"){
try{await verifyToken(request,env)}catch{return json({error:"Authentication failed"},401)}
try{
const body=await request.json();
const plan=planRound(body);
return json({preview:true,plan,matches:plan.status==="ready"?plan.pairs.map(p=>initialMatch(p,body.time)):[]});
}catch{return json({error:"Invalid round configuration"},400)}
}
return json({error:"Endpoint not found"},404);
}catch(error){console.error(error);return json({error:"Backend temporarily unavailable"},503)}
}};
