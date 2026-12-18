const {chromium}=require('playwright'),fs=require('fs'),assert=require('node:assert/strict');
(async()=>{
const b=await chromium.launch({executablePath:process.env.CHROMIUM_PATH,args:['--no-sandbox','--disable-gpu']});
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
await p.addInitScript(x=>window.userID=x,id);
await p.goto(base+'friends.html');
}
await a.fill('#search','@Beta');await a.click('#find');await button(a,'results','زیادکردنی');
await button(c,'pending','ڕەتکردنەوە');console.log('declined');
await button(a,'results','زیادکردنی');await button(c,'pending','قبوڵکردن');console.log('accepted');
await button(a,'friends','چالێنج');await a.waitForURL('**/friend.html?challenge=1');
await a.selectOption('#onlineTime',{label:'3+2'});await a.click('#inviteFriends');
await button(a,'challengeDialog','چالێنج');console.log('sent');
await c.waitForSelector('#invites [data-expires]');await button(c,"invites","ڕەتکردنەوە");await a.waitForFunction(()=>JSON.parse(localStorage.testDB).challengeReceipts?.alpha?.beta?.status==="rejected");console.log("challenge rejected");await button(a,"challengeDialog","داخستن");await a.click("#inviteFriends");await button(a,"challengeDialog","چالێنج");
await button(c,'invites','قبوڵکردن');
for(const p of [a,c]){await p.waitForURL(/friend-game\.html/,{waitUntil:'commit'});await p.waitForFunction(()=>typeof onlineState!=='undefined'&&onlineState?.state.started);assert.equal(await p.evaluate(()=>onlineState.base),180000)}
console.log('joined');
for(const [p,from,to] of [[a,'e2','e4'],[c,'e7','e5']]){await p.waitForFunction(()=>!S.lock);await p.click('[data-q='+from+']');await p.click('[data-q='+to+']')}
await a.waitForFunction(()=>S.g.history().length===2);
assert.equal(await a.evaluate(()=>S.g.fen()),await c.evaluate(()=>S.g.fen()));console.log('positions match')
await c.click('[data-q=g8]');await c.click('[data-q=f6]');await c.waitForFunction(()=>pmQueue.length===1);await a.click('[data-q=g1]');await a.click('[data-q=f3]');await a.waitForFunction(()=>S.g.history().length===4);assert.equal(await a.evaluate(()=>S.g.history().join(' ')),'e4 e5 Nf3 Nf6');console.log('premove ok')
}catch(e){console.log(e.message.slice(0,420));for(const p of [a,c])console.log(p.url(),(await p.locator('body').innerText()).slice(0,420));process.exitCode=1}finally{await b.close()}
})()
