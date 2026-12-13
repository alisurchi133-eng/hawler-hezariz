// Invalidation only. D1 and the authenticated REST API remain authoritative.
export function roomKey(key){return /^(team-[A-F0-9]{16}|swiss-SH[0-9]{6}-[0-9]{1,2}-[0-9]{1,2})$/.test(key)}
export async function allowedRoom(db,key,uid){
 if(!roomKey(key)||!uid)return false;
 if(key.startsWith('team-')){const row=await db.prepare("SELECT phase,data FROM team_rooms WHERE code=?").bind(key.slice(5)).first();return row?.phase==='playing'&&JSON.parse(row.data).members.some(m=>m.uid===uid);}
 const row=await db.prepare("SELECT status,data FROM swiss_games WHERE id=?").bind(key.slice(6)).first();
 if(row?.status!=='active')return false;const data=JSON.parse(row.data);return data.white_uid===uid||data.black_uid===uid;
}
export async function notifyRoom(env,key){if(!env.GAME_SIGNALS||!roomKey(key))return;try{await env.GAME_SIGNALS.get(env.GAME_SIGNALS.idFromName(key)).fetch('https://signal.internal/notify',{method:'POST'})}catch(e){console.warn('Realtime notify failed',e.message)}}
export class GameSignals{
 constructor(ctx,env){this.ctx=ctx;}
 async fetch(req){const path=new URL(req.url).pathname;
 if(path==='/notify'&&req.method==='POST'){for(const ws of this.ctx.getWebSockets()){try{if((ws.deserializeAttachment()?.expires||0)<=Date.now()){ws.close(1000,'Renew session');continue;}ws.send('changed')}catch{try{ws.close(1011,'Signal failed')}catch{}}}return new Response(null,{status:204});}
 if(path!=='/connect'||req.headers.get('Upgrade')?.toLowerCase()!=='websocket')return new Response('Not found',{status:404});
 if(this.ctx.getWebSockets().length>=32)return new Response('Room connection limit',{status:429});
 const pair=new WebSocketPair();this.ctx.acceptWebSocket(pair[1]);pair[1].serializeAttachment({expires:Date.now()+300000});pair[1].send('ready');return new Response(null,{status:101,webSocket:pair[0],headers:{'Sec-WebSocket-Protocol':'shaband.v1'}});
 }
 webSocketMessage(ws,message){if((ws.deserializeAttachment()?.expires||0)<=Date.now()){ws.close(1000,'Renew session');return;}if(message==='ping')ws.send('pong');else ws.close(1008,'Unsupported message');}
 webSocketClose(ws,code){try{ws.close(code===1006?1000:code,'Closed')}catch{}}
 webSocketError(ws){try{ws.close(1011,'Socket error')}catch{}}
}