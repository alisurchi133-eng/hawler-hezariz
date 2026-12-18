import test from 'node:test';
import assert from 'node:assert/strict';
import worker from './worker.mjs';
import {DatabaseSync} from 'node:sqlite';

test('health checks both schema groups with one query, including partial installations',async()=>{
 const db=new DatabaseSync(':memory:');
 let calls=0;
 const DB={prepare(sql){calls++;return {all:async()=>({success:true,results:db.prepare(sql).all()})}}};
 const check=async(ready,swiss)=>{
  calls=0;
  const r=await worker.fetch(new Request('https://localhost/health'),{DB});
  const data=await r.json();
  assert.equal(r.status,200);
  assert.equal(calls,1);
  assert.equal(data.databaseConnected,true);
  assert.equal(data.tablesReady,ready);
  assert.equal(data.swissTablesReady,swiss);
  assert.ok(data.tables.every(t=>!t.startsWith('swiss_')));
 };
 try{
  await check(false,false);
  for(const name of ['players','tournaments','participants','rounds','matches','moves','other'])db.exec('CREATE TABLE '+name+' (id INTEGER)');
  await check(true,false);
  for(const name of ['swiss_games','swiss_moves','swiss_events'])db.exec('CREATE TABLE '+name+' (id INTEGER)');
  await check(true,true);
  db.exec('DROP TABLE players');
  await check(false,true);
 }finally{db.close()}
});
