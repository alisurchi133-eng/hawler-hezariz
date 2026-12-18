const assert=require('node:assert/strict');
const dims=[[320,568],[375,667],[390,844],[428,926],[768,1024],[1366,768],[844,390],[667,375],[568,320],[390,844]];
async function measure(p){
 return p.evaluate(()=>{
 const rect=id=>{const {x,y,width:w,height:h}=document.querySelector(id).getBoundingClientRect();return {x,y,w,h}};
 const board=rect('#bd'),all=['#bd','#clockTop','#clockBottom','#mv',document.querySelector('#sh443Bar')?'#sh443Bar':'#arenaActions','#shaband-audio',...(document.querySelector('#sh443Bar')?(document.querySelector('#challengeInboxButton')?.offsetWidth?['#challengeInboxButton']:[]):['.navrow'])];
 const problems=[];
 for(const [i,id] of all.entries()){
 const a=rect(id);
 if(!a.w||!a.h||a.x<-.5||a.y<-.5||a.x+a.w>innerWidth+.5||a.y+a.h>innerHeight+.5)problems.push([id,a]);
 for(const other of all.slice(i+1)){
 const b=rect(other);
 if(a.x<b.x+b.w&&b.x<a.x+a.w&&a.y<b.y+b.h&&b.y<a.y+a.h)problems.push([id,other,a,b]);
 }}
 for(const s of document.querySelectorAll('#bd [data-q]')){
 const a=s.getBoundingClientRect();
 if(Math.abs(a.width-board.w/8)>1||Math.abs(a.height-board.h/8)>1||document.elementFromPoint(a.x+a.width/2,a.y+a.height/2)?.closest('[data-q]')!==s){problems.push(s.dataset.q);break}
 }
 return {board,problems};
 });
}
async function sizes(p){
 for(const [width,height] of dims){
 await p.setViewportSize({width,height});await p.waitForTimeout(90);
 const {board,problems}=await measure(p);
 assert.equal(board.w,board.h);
 if(problems.length)console.log('layout',width,JSON.stringify(problems));
 if(process.env.SHOTS)await p.screenshot({path:'/tmp/'+(p.url().includes('friend-')?'f':'g')+width+'.png'});
 assert.deepEqual(problems,[]);
 }
}
module.exports={measure,sizes};
