import test from 'node:test';
import assert from 'node:assert/strict';
import {Miniflare,convertV4MiniflareOptions} from 'miniflare';
import {ratingTables,ratingDelta,deltaSQL} from './rating-policy.mjs';
import {ratingApi} from './rating-api.mjs';
test('rating policy examples and SQL agree',async t=>{
 const rt=new Miniflare(convertV4MiniflareOptions({modules:true,script:'export default {}',d1Databases:['DB']}));t.after(()=>rt.dispose());
 const {DB}=await rt.getBindings();
 assert.deepEqual(ratingDelta(1500,2000,'1-0'),[20,-45]);
 assert.deepEqual(ratingDelta(2000,1500,'0-1'),[-45,20]);
 assert.deepEqual(ratingDelta(1500,1500,'1-0'),[8,-8]);
 for(const a of [100,800,1500,2000,4000])for(const b of [100,800,1500,2000,4000])for(const result of ['1-0','0-1','1/2-1/2']){
  const row=await DB.prepare('SELECT '+deltaSQL(String(a),String(b),result,'w')+' AS w,'+deltaSQL(String(a),String(b),result,'b')+' AS b').first();
  assert.deepEqual([row.w,row.b].map(n=>n||0),ratingDelta(a,b,result).map(n=>n||0));
 }
});
test('initial rating approval, evidence authorization and one-time claim',async t=>{
 const rt=new Miniflare(convertV4MiniflareOptions({modules:true,script:'export default {}',d1Databases:['DB']}));t.after(()=>rt.dispose());
 const {DB}=await rt.getBindings();
 const a={uid:'alice',email:'alice@example.test',verified:true},b={uid:'bob',email:'bob@example.test',verified:true},admin={uid:'admin',verified:true,isAdmin:true};
 const call=(u,path,body)=>ratingApi(new Request('https://example.test'+path,{method:body===undefined?'GET':'POST',body:body===undefined?undefined:JSON.stringify(body)}),{DB},u,path);
 const claim={username:'alice-chess',method:'screenshots',rapid:2000,blitz:1500,proof1:'data:image/jpeg;base64,AAAA',proof2:'data:image/jpeg;base64,AAAA'};
 assert.equal((await call(a,'/submit',claim)).status,200);
 assert.equal((await call(a,'/submit',claim)).status,409);
 assert.equal((await call(b,'/proof/alice')).status,403);
 const request=(await call(admin,'/requests')).body.requests[0];
 assert.equal((await call(admin,'/proof/alice')).body.proof1,claim.proof1);
 assert.equal((await call(admin,'/decide',{uid:'alice',created:request.created,decision:'approve',rapid:2000,blitz:1500,confirmed:true})).status,200);
 assert.equal((await call(admin,'/proof/alice')).status,404);
 assert.deepEqual((await call(a,'/me')).body.ratings,[{mode:'blitz',rating:1500,games:0},{mode:'rapid',rating:2000,games:0}]);
 assert.equal((await call(b,'/submit',claim)).status,409);
 assert.equal((await call(a,'/submit',claim)).status,409);
 await DB.prepare("INSERT INTO swiss_ratings(uid,mode,rating,games) VALUES('bob','rapid',1500,1)").run();
 await DB.prepare("INSERT INTO rating_review(game_id,mode,white_uid,black_uid,white_rating,black_rating,white_delta,black_delta,result,status,created) VALUES('game','rapid','bob','alice',1500,2000,20,-45,'1-0','pending',1)").run();
 assert.equal((await call(admin,'/review',{game_id:'game',decision:'approve',confirmed:true})).status,200);
 assert.equal((await call(admin,'/review',{game_id:'game',decision:'approve',confirmed:true})).status,409);
 assert.equal((await call(a,'/me')).body.ratings.find(x=>x.mode==='rapid').rating,1955);
 assert.equal((await call(b,'/me')).body.ratings[0].rating,1520);
});
