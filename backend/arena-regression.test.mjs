import test from 'node:test';
import assert from 'node:assert/strict';
import {newGame,play,heartbeat,expire,deadline} from './live-game.mjs';
const fresh=(time='3+2',i=0)=>newGame({white:'a'+i,black:'b'+i},time,1000);
test('late packets cannot change a completed result',()=>{
 const end=play(fresh(),'b','resign',{},1200).match;
 assert.deepEqual(play(end,'w','move',{from:'e2',to:'e4',ply:0},1300).match,end);
 assert.deepEqual(expire(end,900000),end);
});
test('reconnect boundaries and simultaneous disconnect',()=>{
 for(const [time,limit] of [['3+2',30000],['5+3',30000],['10+0',60000]]){
 const m=heartbeat(heartbeat(fresh(time),'w',1000),'b',1000);
 assert.equal(deadline(m),1000+limit);
 assert.equal(heartbeat(m,'b',1000+limit).result,'1/2-1/2');
 const back=heartbeat(m,'b',999+limit);
 assert.equal(heartbeat(back,'w',1000+limit).result,'0-1');
 }
});
test('200 interleaved games, stale positions, increments and mate',()=>{
 const games=Array.from({length:200},(_,i)=>fresh('3+2',i));
 for(const [ply,uci] of ['f2f3','e7e5','g2g4','d8h4'].entries()){
 for(const [i,m] of games.entries()){
 const move={ply,from:uci.slice(0,2),to:uci.slice(2)};
 const t=2000+1000*ply;
 assert.equal(play(m,m.turn,'move',{...move,ply:ply-1},t).status,409);
 const next=play(m,m.turn,'move',move,t).match;
 assert.equal(next.white_uid,'a'+i);
 assert.equal(next.ply,ply+1);
 games[i]=next;
 }}
 for(const m of games){assert.equal(m.result,'0-1');assert.equal(m.white_time_ms,182000);assert.equal(m.black_time_ms,182000)}
});
