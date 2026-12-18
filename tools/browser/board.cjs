const {measure,sizes}=require('./geometry.cjs');
const {chromium}=require('playwright'),assert=require('node:assert/strict');
(async()=>{
 const b=await chromium.launch({executablePath:process.env.CHROMIUM_PATH,args:['--no-sandbox','--disable-gpu']});
 try{
 for(const [width,height] of [[390,844],[1366,768]]){
 const p=await b.newPage({viewport:{width,height},hasTouch:width<500});p.setDefaultTimeout(4000)
 p.on('pageerror',e=>console.log('ERROR',p.url().split('/').pop(),e.message.slice(0,95)));
 p.on('response',r=>{if(r.status()===404)console.log('404',r.url().slice(0,90))});
 await p.route('**/*',r=>r.request().url().startsWith('http://127.0.0.1')?r.continue():r.abort());
 const base='http://127.0.0.1:8091/';
 for(const path of ['index','friend','puzzle','exam','learn','review','computer']){
 await p.goto(base+path+'.html');await p.waitForTimeout(110);
 console.log(width,path,await p.evaluate(()=>[document.documentElement.scrollWidth,document.querySelectorAll('#bd [data-q]').length,document.querySelectorAll('img[src*="piece-v488"]').length]))
 }
 await p.click('[data-v=free]');await p.click('[data-v=w]');await p.click('#setupStart');await p.waitForURL('**/game.html');
 await p.waitForTimeout(500);
 console.log(await p.evaluate(()=>[S.mode,S.lock,S.side,S.g.fen(),document.querySelector('#bd').getBoundingClientRect().toJSON()]));
 if(width===390)await sizes(p);
 const before=await measure(p);
 if(width===390){
 const session=await p.context().newCDPSession(p);
 await p.evaluate(()=>{
 const original=S.g;window.priorGame=original;S.g=new Chess();
 for(let i=0;i<10;i++)for(const m of ['Nf3','Nf6','Ng1','Ng8'])S.g.move(m);
 for(const m of ['f3','e5','g4','Qh4#'])S.g.move(m);
 render();
 });
 assert.deepEqual(await measure(p),before);
 assert.equal(await p.locator('#mv span').count(),44);
 assert.ok(await p.evaluate(()=>document.querySelector('#mv').scrollLeft>0&&document.querySelector('#shCheck').textContent.includes('شابەند')));
 await p.evaluate(()=>{S.g=window.priorGame;delete window.priorGame;render()});
 for(let i=0;i<5;i++){
 await p.evaluate(()=>{for(let j=0;j<200;j++){S.sel=j%2?null:'e2';render()}});
 await session.send('HeapProfiler.collectGarbage');
 console.log('renders',(i+1)*200,await session.send('Memory.getDOMCounters'),(await session.send('Runtime.getHeapUsage')).usedSize);
 assert.deepEqual(await measure(p),before);
 }
 }
 const box=async q=>{const {x,y,width,height}=await p.locator('[data-q='+q+']').boundingBox();return [x+width/2,y+height/2]};
 const A=await box('e2'),B=await box('e4');
 if(width<500){
 const c=await p.context().newCDPSession(p);
 for(const [type,[x,y]] of [['touchStart',A],['touchMove',B],['touchEnd',B]])await c.send('Input.dispatchTouchEvent',{type,touchPoints:type==='touchEnd'?[]:[{x,y}]})
 }else{await p.mouse.move(...A);await p.mouse.down();await p.mouse.move(...B,{steps:6});await p.mouse.up()}
 assert.deepEqual(await measure(p),before);
 console.log('moves',await p.evaluate(()=>S.g.history()));
 assert.equal(await p.evaluate(()=>S.g.history()[0]),"e4");assert.ok(await p.evaluate(()=>{shabandBoardStyle.apply("green");return Array.from(document.querySelectorAll("#bd img")).every(i=>i.src.includes("/chessnut/"))}));
 await p.close();
 }
 }finally{await b.close()}
})().catch(e=>{console.error(e);process.exitCode=1})
