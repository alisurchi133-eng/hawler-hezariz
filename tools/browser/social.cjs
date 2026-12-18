const {measure,sizes}=require('./geometry.cjs');
const {chromium}=require('playwright'),fs=require('fs'),assert=require('node:assert/strict');
(async()=>{
const b=await chromium.launch({executablePath:process.env.CHROMIUM_PATH,args:['--no-sandbox','--disable-gpu','--use-fake-device-for-media-stream','--use-fake-ui-for-media-stream','--allow-loopback-in-peer-connection','--disable-features=WebRtcHideLocalIpsWithMdns']});
const context=await b.newContext({viewport:{width:390,height:844}});
const base='http://127.0.0.1:8091/';
const mock=fs.readFileSync(__dirname+'/firebase-double.mjs','utf8');
await context.route('**/*',async r=>{
const url=r.request().url(),send=body=>r.fulfill({body,contentType:'application/javascript',headers:{'Access-Control-Allow-Origin':'*'}});
if(url.includes('gstatic.com'))return send(mock);
if(/(hybrid-profile|friend-profile-v413|hybrid-rating).js/.test(url))return send('export const readProfile=async()=>({displayName:window.userID}),syncRatings=async()=>({})');
return url.startsWith(base)?r.continue():r.abort()
});
const a=await context.newPage(),c=await context.newPage();
const button=(p,id,word)=>p.locator('#'+id+' button').filter({hasText:word}).first().click();
try{
for(const [p,id] of [[a,'alpha'],[c,'beta']]){
p.setDefaultTimeout(10000);p.on('pageerror',e=>console.log(id,e.message));p.on('console',m=>{if(m.type()==='error'&&!m.text().includes('Failed to load'))console.log(id,m.text().slice(0,170))});
if(process.env.TEST_VOICE)await p.addInitScript(()=>{window.RTCPeerConnection=class extends RTCPeerConnection{constructor(){super({iceServers:[]})}}});
await p.addInitScript(x=>window.userID=x,id);
await p.goto(base+'friends.html');
}
await a.fill('#search','@Beta');await a.click('#find');await button(a,'results','زیادکردنی');
await button(c,'pending','ڕەتکردنەوە');console.log('declined');
await button(a,'results','زیادکردنی');await button(c,'pending','قبوڵکردن');console.log('accepted');
await button(a,'friends','چالێنج');await a.waitForURL('**/friend.html?challenge=1');
await a.selectOption('#onlineTime',{label:'3+2'});await a.click('#inviteFriends');
await a.waitForFunction(()=>JSON.parse(localStorage.testDB).friendInvites?.beta?.alpha);console.log('sent');
await c.waitForSelector('#invites [data-expires]');await button(c,"invites","ڕەتکردنەوە");await a.waitForFunction(()=>JSON.parse(localStorage.testDB).challengeReceipts?.alpha?.beta?.status==="rejected");console.log("challenge rejected");await button(a,"challengeDialog","داخستن");await a.click("#inviteFriends");
await button(c,'invites','قبوڵکردن');
for(const p of [a,c]){await p.waitForURL(/friend-game\.html/,{waitUntil:'commit'});await p.waitForFunction(()=>typeof onlineState!=='undefined'&&onlineState?.state.started);assert.equal(await p.evaluate(()=>onlineState.base),180000)}
console.log('joined');
await sizes(a);
const before=await measure(a);
for(const selector of ['#sh443Bar button:first-child','#sh443Bar button:last-child']){
 await a.click(selector);
 assert.deepEqual((await measure(a)).board,before.board);
 await a.keyboard.press('Escape');
}
await a.evaluate(()=>document.querySelector('#opponentLine span').textContent='ناوی زۆر درێژ '.repeat(20));
assert.deepEqual(await measure(a),before);
for(const [p,from,to] of [[a,'e2','e4'],[c,'e7','e5']]){await p.waitForFunction(()=>!S.lock);await p.click('[data-q='+from+']');await p.click('[data-q='+to+']')}
await a.waitForFunction(()=>S.g.history().length===2);
assert.equal(await a.evaluate(()=>S.g.fen()),await c.evaluate(()=>S.g.fen()));console.log('positions match')
await c.click('[data-q=g8]');await c.click('[data-q=f6]');await c.waitForFunction(()=>pmQueue.length===1);
await c.evaluate(()=>document.querySelector('#bd').dispatchEvent(new PointerEvent('pointerdown',{pointerType:'touch',isPrimary:false})));
assert.equal(await c.evaluate(()=>pmQueue.length),0);
await c.click('[data-q=g8]');await c.click('[data-q=f6]');await c.waitForFunction(()=>pmQueue.length===1);await a.click('[data-q=g1]');await a.click('[data-q=f3]');await a.waitForFunction(()=>S.g.history().length===4);assert.equal(await a.evaluate(()=>S.g.history().join(' ')),'e4 e5 Nf3 Nf6');console.log('premove ok');
assert.deepEqual(await measure(a),before);
assert.equal(await a.locator('#mv span:last-child').innerText(),'Nf6');
assert.equal(await a.locator('#clockBottom').getAttribute('data-turn'),'yes');
assert.equal(await c.locator('#clockTop').getAttribute('data-turn'),'yes');
for(const [p,other,msg] of [[a,c,'سڵاو'],[c,a,'باشی؟']]){
 await p.click('#sh443Bar button:last-child');
 await p.fill('#chatText',msg);
 await p.click('#sendChat');
 await other.waitForFunction(t=>document.getElementById('chatLog').textContent.includes(t),msg);
 await p.keyboard.press('Escape');
 assert.deepEqual((await measure(p)).board,before.board);
}
console.log('chat OK');
if(process.env.TEST_VOICE==='offline'){
 for(const p of [a,c]){
 await p.evaluate(()=>document.getElementById('mic').click());
 await p.waitForFunction(()=>!pc&&!stream&&document.getElementById('friendArenaStatus').textContent.includes('تۆڕەکەت'));
 assert.deepEqual(await measure(p),before);
 }
 console.log('no audio route: microphone released');
}else if(process.env.TEST_VOICE){
 for(const p of [a,c])await p.evaluate(()=>document.getElementById('mic').click());
 for(const p of [a,c]){
 await p.waitForFunction(()=>pc?.connectionState==='connected');
 await p.waitForFunction(async()=>Array.from((await pc.getStats()).values()).some(x=>x.type==='inbound-rtp'&&x.kind==='audio'&&x.bytesReceived>0));
 }
 for(const p of [a,c])assert.equal(await p.evaluate(()=>{const track=stream.getTracks()[0];stopVoice();return track.readyState}),'ended');
 console.log('two-way synthetic audio OK');
}
await a.click('[data-q=f3]');await a.click('[data-q=e5]');
await c.waitForFunction(()=>S.g.history().length===5);
assert.ok((await a.locator('#playerLine .shTaken').innerText()).includes('+1'));
const beforeReload=await c.evaluate(()=>S.g.fen());
await c.goto(base+'online.html');await c.click('#resumeGame');await c.waitForFunction(()=>typeof onlineState!=='undefined'&&onlineState?.state.started);
assert.equal(await c.evaluate(()=>S.g.fen()),beforeReload);
console.log('capture and reconnect OK');
await c.evaluate(()=>onlineAction('resign'));
await c.waitForSelector('#shEnd:not([hidden])');
await button(c,'shEnd','پێداچوونەوە');await c.click('.shReplay button:text-is("ڕاهێنان")');
assert.equal(await c.locator('.shMini img').count(),32);
await c.keyboard.press('Escape');
await a.waitForSelector('#shEnd:not([hidden])');
await button(a,'shEnd','پێداچوونەوە');
await a.click('.shReplay button:text-is("سەرەتا")');
assert.equal(await a.locator('.shMini img').count(),32);
await a.click('.shReplay button:text-is("دواتر")');
await a.keyboard.press('Escape');
const old=a.url();
await button(a,'shEnd','دووبارە');
await button(c,'shEnd','قبوڵکردن');
for(const p of [a,c]){
 await p.waitForURL(url=>url.href!==old&&url.pathname.endsWith('friend-game.html'),{waitUntil:'commit'});
 await p.waitForFunction(()=>typeof onlineState!=='undefined'&&onlineState?.state.started&&onlineState.state.ply===0);
 assert.equal(await p.evaluate(()=>onlineState.inc),2000);
}
console.log('review and rematch OK');
const spectator=await context.newPage();
await spectator.addInitScript(()=>window.userID='viewer');
await spectator.goto(base+'friend.html');
await spectator.evaluate(()=>{
 window.watchPublic(cb=>{
  window.updatePublic=cb;
  cb({visibility:'public',white:'a',black:'b',members:{a:{name:'A'},b:{name:'B'}},state:{pgn:'1. e4 e5'}});
  return ()=>{window.unsubscribed=true};
 });
});
assert.equal(await spectator.locator('.shMini img').count(),32);
await spectator.evaluate(()=>window.updatePublic({visibility:'public',white:'a',black:'b',members:{},state:{pgn:'1. e4 d5 2. exd5'}}));
assert.equal(await spectator.locator('.shMini img').count(),31);
await spectator.keyboard.press('Escape');
await spectator.waitForFunction(()=>window.unsubscribed);
await spectator.close();
console.log('public spectator OK');
}catch(e){console.log(e.message.slice(0,420));for(const p of [a,c])console.log(p.url(),(await p.locator('body').innerText()).slice(0,420));process.exitCode=1}finally{await b.close()}
})()
