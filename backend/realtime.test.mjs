import test from 'node:test';import assert from 'node:assert/strict';import {roomKey,allowedRoom,notifyRoom,GameSignals,parseCommand,commandPath} from './realtime.mjs';
test('strict room keys',()=>{for(const k of ['team-0123456789ABCDEF','swiss-SH123456-1-2'])assert.equal(roomKey(k),true);for(const k of ['team-abc','swiss-SH123456-1-2/notify','../',''])assert.equal(roomKey(k),false)});
const db=row=>({prepare:()=>({bind:()=>({first:async()=>row})})});
test('membership checked for both kinds and finished games',async()=>{const team=db({phase:'playing',data:JSON.stringify({members:[{uid:'A'}]})});assert.equal(await allowedRoom(team,'team-0123456789ABCDEF','A'),true);assert.equal(await allowedRoom(team,'team-0123456789ABCDEF','B'),false);const game=db({status:'active',data:JSON.stringify({white_uid:'A',black_uid:'B'})});assert.equal(await allowedRoom(game,'swiss-SH123456-1-2','B'),true);assert.equal(await allowedRoom(game,'swiss-SH123456-1-2','C'),false);assert.equal(await allowedRoom(db({status:'finished'}),'swiss-SH123456-1-2','B'),false)});
test('fanout excludes expired connections and sends no state',async()=>{let messages=[],closed=0;const socket=expires=>({deserializeAttachment:()=>({expires}),send:m=>messages.push(m),close:()=>closed++});const server=new GameSignals({getWebSockets:()=>[socket(Date.now()+1000),socket(0)]});assert.equal((await server.fetch(new Request('https://internal/notify',{method:'POST'}))).status,204);assert.deepEqual(messages,['changed']);assert.equal(closed,1)});
test('notification failure does not fail committed mutation',async()=>{await notifyRoom({GAME_SIGNALS:{idFromName:k=>k,get:()=>({fetch:async()=>{throw Error('offline')}})}},'team-0123456789ABCDEF')});

test('turbo commands are restricted to the authenticated room and known fields',()=>{
 const key='swiss-SH123456-1-2';
 assert.equal(commandPath(key,'move'),'/games/SH123456-1-2/move');
 assert.equal(commandPath(key,'snapshot'),'/games/SH123456-1-2');
 assert.equal(commandPath(key,'join'),null);
 const move={type:'command',id:1,action:'move',input:{from:'e2',to:'e4',ply:0}};
 assert.deepEqual(parseCommand(JSON.stringify(move)),{id:1,action:'move',input:move.input});
 for(const m of [{...move,id:0},{...move,action:'ban'},{...move,input:{...move.input,uid:'other'}},{...move,input:{...move.input,ply:-1}},{...move,input:{...move.input,to:'x9'}}])assert.equal(parseCommand(JSON.stringify(m)),null);
});
test('socket result is scoped, duplicate commands rejected, participant views differ',async()=>{
 const make=uid=>({attachment:{key:'swiss-SH123456-1-2',uid,protocol:'shaband.v2',expires:Date.now()+10000,lastCommand:0},messages:[],deserializeAttachment(){return this.attachment},serializeAttachment(a){this.attachment=a},send(s){this.messages.push(JSON.parse(s))},close(){}});
 const a=make('A'),b=make('B');let moves=0;
 const server=new GameSignals({getWebSockets:()=>[a,b]},{});
 server.invoke=async(session,action)=>{if(action==='move')moves++;return {status:200,body:{color:session.uid==='A'?'w':'b',ply:1}}};
 const message=JSON.stringify({type:'command',id:1,action:'move',input:{from:'e2',to:'e4',ply:0}});
 await server.webSocketMessage(a,message);await server.webSocketMessage(a,message);
 assert.equal(moves,1);assert.equal(a.messages[0].state.color,'w');assert.equal(b.messages[0].state.color,'b');assert.equal(a.messages[1].status,409);
});
