// Turbo transport: D1 and existing game APIs remain authoritative.
import {teamApi} from './team-battle.mjs';
import {liveSwiss} from './live-swiss.mjs';
import {statePacket} from './state-delta.mjs';
export function roomKey(key){return /^(team-[A-F0-9]{16}|swiss-SH[0-9]{6}-[0-9]{1,2}-[0-9]{1,2})$/.test(key)}
export async function allowedRoom(db,key,uid){
 if(!roomKey(key)||!uid)return false;
 if(key.startsWith('team-')){const row=await db.prepare("SELECT phase,data FROM team_rooms WHERE code=?").bind(key.slice(5)).first();return row?.phase==='playing'&&JSON.parse(row.data).members.some(m=>m.uid===uid);}
 const row=await db.prepare("SELECT status,data FROM swiss_games WHERE id=?").bind(key.slice(6)).first();
 if(row?.status!=='active')return false;const data=JSON.parse(row.data);return data.white_uid===uid||data.black_uid===uid;
}
export async function notifyRoom(env,key){if(!env.GAME_SIGNALS||!roomKey(key))return;try{await env.GAME_SIGNALS.get(env.GAME_SIGNALS.idFromName(key)).fetch('https://signal.internal/notify',{method:'POST'})}catch(e){console.warn('Realtime notify failed',e.message)}}
export function commandPath(key,action){
 if(!roomKey(key)||!['move','draw','acceptDraw','rejectDraw','resign','snapshot'].includes(action))return null;
 const base=key.startsWith('team-')?'/rooms/'+key.slice(5):'/games/'+key.slice(6);
 return action==='snapshot'?base:base+'/'+action;
}
export function parseCommand(message){
 if(typeof message!=='string'||message.length>2048)return null;
 let m;try{m=JSON.parse(message)}catch{return null}
 if(!m||typeof m!=='object'||Array.isArray(m)||m.type!=='command'||!Number.isSafeInteger(m.id)||m.id<1||!['move','draw','acceptDraw','rejectDraw','resign','snapshot'].includes(m.action))return null;
 if(m.action==='snapshot')return {id:m.id,action:m.action,input:{}};
 const i=m.input;if(!i||typeof i!=='object'||Array.isArray(i)||Object.keys(i).some(k=>!['from','to','promotion','ply','round'].includes(k)))return null;
 if(m.action==='move'&&(!/^[a-h][1-8]$/.test(i.from||'')||!/^[a-h][1-8]$/.test(i.to||'')||!Number.isSafeInteger(i.ply)||i.ply<0||(i.promotion!==undefined&&!['q','r','b','n'].includes(i.promotion))))return null;
 if(i.round!==undefined&&(!Number.isSafeInteger(i.round)||i.round<1))return null;
 return {id:m.id,action:m.action,input:i};
}
export class GameSignals{
 constructor(ctx,env){this.ctx=ctx;this.env=env;this.running=new Set();this.baselines=new WeakMap();}
 session(ws){const a=ws.deserializeAttachment();return a&&a.expires>Date.now()?a:null;}
 send(ws,data){try{ws.send(typeof data==='string'?data:JSON.stringify(data));}catch{try{ws.close(1011,'Signal failed')}catch{}}}
 sendView(ws,a,meta,state){if(a.protocol!=='shaband.v3'){this.send(ws,{...meta,state});return;}const prev=this.baselines.get(ws),seq=(prev?.seq||0)+1;const packet=statePacket(prev,state,seq);this.send(ws,{...meta,...packet});this.baselines.set(ws,{seq,state});}
 async invoke(a,action,input={}){
  const path=commandPath(a.key,action);if(!path||!a.uid)return {status:403,body:{error:'Room unavailable'}};
  const request=new Request('https://signal.internal'+path,{method:action==='snapshot'?'GET':'POST',...(action==='snapshot'?{}:{headers:{'Content-Type':'application/json'},body:JSON.stringify(input)})});
  const user={uid:a.uid,verified:true,isAdmin:false,name:'Player'};
  return a.key.startsWith('team-')?teamApi(request,this.env.DB,user,path):liveSwiss(request,this.env.DB,user,path);
 }
 async broadcast(exclude=null){
  const groups=new Map();
  for(const ws of this.ctx.getWebSockets()){
   if(ws===exclude)continue;const a=this.session(ws);if(!a){try{ws.close(1000,'Renew session')}catch{}continue;}
   if(!['shaband.v2','shaband.v3'].includes(a.protocol)){this.send(ws,'changed');continue;}
   const k=a.key+':'+a.uid;if(!groups.has(k))groups.set(k,{a,sockets:[]});groups.get(k).sockets.push(ws);
  }
  // A fresh, participant-scoped view; never broadcast another user's view.
  await Promise.all([...groups.values()].map(async({a,sockets})=>{try{const r=await this.invoke(a,'snapshot');for(const ws of sockets){if(!this.session(ws))continue;if(r.status===200)this.sendView(ws,a,{type:'state'},r.body);else this.send(ws,'changed');}}catch{for(const ws of sockets)this.send(ws,'changed')}}));
 }
 async fetch(req){const path=new URL(req.url).pathname;
  if(path==='/notify'&&req.method==='POST'){await this.broadcast();return new Response(null,{status:204});}
  if(path!=='/connect'||req.headers.get('Upgrade')?.toLowerCase()!=='websocket')return new Response('Not found',{status:404});
  if(this.ctx.getWebSockets().length>=32)return new Response('Room connection limit',{status:429});
  const requested=req.headers.get('Sec-WebSocket-Protocol'),protocol=['shaband.v2','shaband.v3'].includes(requested)?requested:'shaband.v1',key=req.headers.get('X-Game-Key'),uid=req.headers.get('X-Game-User'),expires=Math.min(Date.now()+300000,Number(req.headers.get('X-Game-Expires'))||0);
  if(!roomKey(key)||!uid||uid.length>128||expires<=Date.now())return new Response('Unauthorized',{status:403});
  const pair=new WebSocketPair();this.ctx.acceptWebSocket(pair[1]);pair[1].serializeAttachment({key,uid,protocol,expires,lastCommand:0});pair[1].send('ready');return new Response(null,{status:101,webSocket:pair[0],headers:{'Sec-WebSocket-Protocol':protocol}});
 }
 async webSocketMessage(ws,message){
  const a=this.session(ws);if(!a){ws.close(1000,'Renew session');return;}
  if(message==='ping'){this.send(ws,'pong');return;}
  const m=['shaband.v2','shaband.v3'].includes(a.protocol)?parseCommand(message):null;
  if(!m){ws.close(1008,'Unsupported message');return;}
  if(this.running.has(ws)||m.id<=a.lastCommand){this.send(ws,{type:'reply',id:m.id,status:409,error:'Command already pending or stale'});return;}
  const now=Date.now();if(a.lastAt&&now-a.lastAt<80){this.send(ws,{type:'reply',id:m.id,status:429,error:'Slow down'});return;}
  this.running.add(ws);ws.serializeAttachment({...a,lastCommand:m.id,lastAt:now});
  try{
   const r=await this.invoke(a,m.action,m.input);
   if(r.status===200)this.sendView(ws,a,{type:'reply',id:m.id,status:200},r.body);else this.send(ws,{type:'reply',id:m.id,status:r.status,error:r.body?.error||'Game request rejected'});
   if(r.status===200&&m.action!=='snapshot')await this.broadcast(ws);
  }catch(e){this.send(ws,{type:'reply',id:m.id,status:503,error:'Game sync unavailable; refresh state'});}
  finally{this.running.delete(ws);}
 }
 webSocketClose(ws,code){this.running.delete(ws);try{ws.close(code===1006?1000:code,'Closed')}catch{}}
 webSocketError(ws){this.running.delete(ws);try{ws.close(1011,'Socket error')}catch{}}
}
