(()=>{
 if(document.body.dataset.route!=='online')return;
 const net=document.createElement('span'),bar=document.createElement('div');
 net.id='shNet';bar.id='shEnd';bar.hidden=net.hidden=true;
 document.body.append(net,bar);
 const button=(label,fn)=>{const b=document.createElement('button');b.type='button';b.textContent=label;b.onclick=fn;bar.append(b);return b};
 const again=button('دووبارە',async()=>{
  if(!onlineState?.state.result||!room)return;
  const old=room,v=onlineState;
  again.disabled=true;
  try{
   if(incoming&&incoming.until>nowOnline()){openFriendArena(incoming.code);return}
   const code=Array.from(crypto.getRandomValues(new Uint8Array(16)),n=>n.toString(16).padStart(2,'0')).join('');
   const target=fb.ref(db,'timedRooms/'+code);
   await fb.set(target,{white:uid,wName:(side==='w'?v.wName:v.bName)||'Player',base:v.base,inc:v.inc,state:{pgn:'',ply:0,w:v.base,b:v.base,at:0,started:false,result:'',offer:''}});
   if(room!==old)return;
   await fb.push(ref('chat'),{uid,text:'↻',rematch:code,until:nowOnline()+60000});
   if(room!==old)return;
   again.textContent='چاوەڕوان بە…';
   const other=side==='w'?v.black:v.white;
   const stop=fb.onValue(target,s=>{
    if(room===old&&s.val()?.black===other)openFriendArena(code);
   });
   const timer=setTimeout(()=>{stop();again.disabled=false;again.textContent='دووبارە'},60000);
   off.push(()=>{stop();clearTimeout(timer)});
  }catch{again.disabled=false;status('داواکاری نەنێردرا، دووبارە هەوڵ بدەوە')}
 });
 button('پێداچوونەوە',()=>window.quickReview(S.g,side));
 button('دەرچوون',()=>{leave();location.replace('online.html')});
 let incoming,expiry,prior,connected=navigator.onLine,latency=0;
 window.rematchMessage=v=>{
  if(!/^[a-f0-9]{32}$/.test(v.rematch||'')||v.text!=='↻')return false;
  if(v.uid!==uid&&onlineState?.state.result&&v.until>nowOnline()&&v.until<=nowOnline()+65000){
   // If both challenge at once the original white player's offer wins.
   if(again.disabled&&side==='w')return true;
   incoming={code:v.rematch,until:v.until};again.textContent='قبوڵکردن ↻';again.disabled=false;
   clearTimeout(expiry);expiry=setTimeout(()=>{incoming=null;again.textContent='دووبارە'},v.until-nowOnline());
  }
  return true;
 };
 function network(){
  net.hidden=!onlineState?.state.started||!!onlineState.state.result;
  net.classList.toggle('bad',!connected||latency>400);
  net.textContent=!connected?'پەیوەندی پچڕا':latency?latency+' ms':'●';
 }
 window.showLatency=ms=>{latency=Math.round(ms);network()};
 let mode='',activityTimer,unavailable=false;
 function activity(next){
  if(next===mode||unavailable)return;
  mode=next;clearInterval(activityTimer);
  const path=fb.ref(db,'friendActivity/'+uid);
  const write=()=>fb.set(path,mode?{mode,at:fb.serverTimestamp()}:null).catch(()=>{unavailable=true;clearInterval(activityTimer)});
  if(mode)activityTimer=setInterval(write,30000);
  write();
 }
 window.arenaState=v=>{
  activity(v.state.result?'':v.state.started?'playing':'busy');
  if(prior!==room){
   prior=room;clearTimeout(expiry);incoming=null;again.disabled=false;again.textContent='دووبارە';
   off.push(fb.onValue(fb.ref(db,'.info/connected'),s=>{
    if(typeof s.val()!=='boolean')return;
    connected=s.val();network();if(connected)roomHeartbeat();
   }));
  }
  bar.hidden=!v.state.result;network();
  if(v.state.result){try{sessionStorage.removeItem('shaband-active-room:'+uid)}catch{}stopVoice()}
 };
 window.arenaLeft=()=>{if(mode)activity("");prior=null;bar.hidden=net.hidden=true;clearTimeout(expiry)};
 addEventListener('offline',()=>{connected=false;network()});
 addEventListener('pageshow',()=>{if(room&&fb){fb.goOnline(db);roomHeartbeat()}});
 document.addEventListener('visibilitychange',()=>{if(!document.hidden&&room&&fb){fb.goOnline(db);roomHeartbeat()}});
})();
