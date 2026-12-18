import {deviceStatus,toggleDevice,syncDevice,closeDevice,registerPush,unregisterPush,dispatchPush,pushReady} from './challenge-notifications-v418.js';
import {initializeApp,getApps,getApp} from 'https://www.gstatic.com/firebasejs/10.14.1/firebase-app.js';
import {getAuth,onAuthStateChanged} from 'https://www.gstatic.com/firebasejs/10.14.1/firebase-auth.js';
import {getDatabase,ref,get,set,update,runTransaction,onValue,query,orderByKey,limitToFirst,serverTimestamp} from 'https://www.gstatic.com/firebasejs/10.14.1/firebase-database.js';
const config={apiKey:'AIzaSyCdj2s2WbMqxE9ncWm3iO3irFrErLiiG7Y',authDomain:'hawler-hezariz-ea338.firebaseapp.com',projectId:'hawler-hezariz-ea338',databaseURL:'https://hawler-hezariz-ea338-default-rtdb.europe-west1.firebasedatabase.app'};
let auth,db,boot;
export function startChallenges(existingAuth,existingDb){
 if(boot){if(existingAuth&&existingAuth!==auth||existingDb&&existingDb!==db)throw Error('Challenge session mismatch');return boot;}
 if(!existingAuth||!existingDb)throw Error('Existing game session required');
 auth=existingAuth;db=existingDb;
 boot=Promise.resolve().then(install);
 return boot;
}
async function resumeCard(u){
 document.getElementById('resumeGame')?.remove();
 if(!u||!location.pathname.endsWith('/online.html'))return;
 const key='shaband-active-room:'+u.uid,code=sessionStorage.getItem(key);
 if(!/^[a-f0-9]{32}$/.test(code||''))return;
 const v=(await get(ref(db,'timedRooms/'+code))).val();
 if(auth.currentUser?.uid!==u.uid||!v?.state.started||v.state.result||![v.white,v.black].includes(u.uid))return;
 const link=el('a','↻ گەڕانەوە بۆ یاری');link.className='online-card';link.id='resumeGame';
 link.style.gridColumn='1 / -1';link.href='friend-game.html?invite='+code;
 document.querySelector('a.online-card')?.parentElement.prepend(link);
}
export async function startStandalone(){
 if(boot)return boot;
 const app=getApps().some(x=>x.name==='[DEFAULT]')?getApp():initializeApp(config);
 return startChallenges(getAuth(app),getDatabase(app));
}
const names={friend:'یاری لەگەڵ هاوڕێ',champion:'فایزانی',team:'یاریی تیمی'};
let friendItems=[],outgoingFriends=[],stopFriends=null,stopReceipts=null,receipts=[],outgoing=[];
const outgoingKey=u=>'shaband-outgoing-challenges-v1:'+u;
function saveOutgoing(u){try{localStorage.setItem(outgoingKey(u),JSON.stringify(outgoing.slice(-40)))}catch{}}
function readOutgoing(u){try{const a=JSON.parse(localStorage.getItem(outgoingKey(u))||'[]');return Array.isArray(a)?a.filter(x=>x&&typeof x.to==='string'&&Number.isFinite(x.at)&&now()-x.at<86400000):[]}catch{return []}}
function matchReceipt(x,r){return x.to===r.to&&x.room===r.room&&x.mode===r.mode&&(x.exact?x.at===r.at:Math.abs(x.at-r.at)<=10000);}
function receiptSignature(){return receipts.map(x=>[x.to,x.at,x.status].join(':')).join('|')+'|'+outgoing.map(x=>[x.to,x.at].join(':')).join('|');}
function visibleReceipts(){return receipts.filter(x=>now()-x.answeredAt<86400000).sort((a,b)=>b.answeredAt-a.answeredAt);}
function visibleOutgoing(){return outgoing.filter(x=>!receipts.some(r=>matchReceipt(x,r))&&now()-x.at<300000);}
let user=null,epoch=0,stop=null,beatTimer=null,clockOffset=0,items=[],dialog,body,summary,activePicker=0,view='',inboxSignature='',openOnLoad=new URLSearchParams(location.search).get('inbox')==='1';
const el=(tag,txt)=>{const x=document.createElement(tag);if(txt)x.textContent=txt;return x};
const btn=(txt,fn)=>{const b=el('button',txt);b.type='button';b.onclick=async()=>{b.disabled=true;try{await fn()}catch(e){summary.textContent=e.message||String(e)}finally{if(b.isConnected)b.disabled=false}};return b};
const pair=(a,b)=>'friendPairs/'+[a,b].sort().join('/');
const now=()=>Date.now()+clockOffset;
const online=t=>typeof t==='number'&&Number.isFinite(t)&&now()-Number(t)<90000&&now()-Number(t)>=-10000;
function ui(){
 if(dialog)return;
 const style=el('style');style.textContent='#challengeDialog{position:fixed;inset:auto;top:50%;left:50%;transform:translate(-50%,-50%);margin:0;width:min(410px,calc(100% - 24px));max-height:78dvh;overflow:auto;color:#f4ead7;background:#302519;border:1px solid #8a6941;border-radius:18px;padding:16px;box-sizing:border-box;font:15px system-ui;direction:rtl;z-index:2147483000}#challengeDialog::backdrop{background:#0009}#challengeDialog button,#challengeInboxButton{font:inherit;font-weight:700;color:#f0e3c6;background:#3d6534;border:1px solid #8a9951;border-radius:9px;padding:9px;cursor:pointer}#challengeDialog button:disabled{opacity:.5}#challengeDialog article{display:flex;gap:7px;align-items:center;flex-wrap:wrap;padding:10px 0;border-bottom:1px solid #ffffff20}#challengeDialog article span{flex:1;overflow-wrap:anywhere}#challengeDialog p{font-size:13px;color:#e5bf60;overflow-wrap:anywhere}#challengeInboxButton{position:fixed;right:10px;bottom:max(12px,env(safe-area-inset-bottom));z-index:2147482000;background:#e5b94d;color:#24190d;padding:8px 12px}#challengeInboxButton[hidden]{display:none!important}';document.head.append(style);
 dialog=el('dialog');dialog.id='challengeDialog';const title=el('h3','هاوڕێکانم');title.id='challengeTitle';summary=el('p');body=el('div');dialog.append(title,summary,body,btn('داخستن',()=>dialog.close()));document.body.append(dialog);dialog.addEventListener('close',()=>{activePicker++;view='';});
 const inbox=btn('🔔 چالێنج',()=>showInbox());inbox.id='challengeInboxButton';inbox.hidden=true;document.body.append(inbox);const bell=document.getElementById('homeChallengeBell');if(bell)bell.onclick=showInbox;
}
const validItems=()=>items.filter(v=>Number.isFinite(v.at)&&now()-v.at<300000&&v.at<=now()+10000).sort((a,b)=>b.at-a.at);
function updateBadge(){
 ui();const pending=validItems(),count=pending.length+friendItems.length,b=document.getElementById('challengeInboxButton'),bell=document.getElementById('homeChallengeBell'),badge=document.getElementById('homeChallengeCount');
 b.hidden=!!bell||(!count&&!outgoingFriends.length&&!visibleReceipts().length&&!visibleOutgoing().length);b.textContent='🔔 ئاگاداری ('+count+')';
 if(bell){bell.classList.toggle('has-invites',!!count);bell.setAttribute('aria-label','بانگهێشتەکان ('+count+')');if(badge){badge.hidden=!count;badge.textContent=count>99?'99+':String(count)}}
 const signature=pending.map(i=>[i.sender,i.room,i.mode,i.at].join(':')).join('|')+'|'+friendItems.map(x=>x.id+':'+x.status).join(',')+'|'+outgoingFriends.map(x=>x.id).join(',')+'|'+(user?.uid||'')+'|'+receiptSignature();
 if(dialog.open&&view==='inbox'&&signature!==inboxSignature)renderInbox();
}
let nextRegister=0;
function syncNotifications(){const u=user,e=epoch;if(!u)return;if(deviceStatus(u.uid)==='enabled'&&Date.now()>=nextRegister){nextRegister=Date.now()+60000;void registerPush(u,false,()=>epoch===e&&auth.currentUser?.uid===u.uid).then(ok=>{if(ok&&epoch===e&&dialog.open&&view==='inbox')renderInbox();}).catch(e=>{console.warn('Push registration',e.message);if(epoch===e&&dialog.open&&view==='inbox')summary.textContent='Push: '+e.message;});}void syncDevice(u.uid,validItems(),now(),()=>epoch===e&&auth.currentUser?.uid===u.uid).catch(e=>console.warn('Challenge notifications',e));}
function destination(mode,room){
 return mode==='team'?'profile.html?team=1&room='+encodeURIComponent(room):mode==='champion'?'champion.html?room='+encodeURIComponent(room):'friend.html?invite='+encodeURIComponent(room);
}
function sameInvite(v,item){return !!v&&v.room===item.room&&v.at===item.at&&(v.mode||'friend')===item.mode;}
export async function resolveInvite(item,u,accept){
 ui();if(!u||auth.currentUser?.uid!==u.uid)throw Error('سەرەتا بچۆ ژوورەوە');
 if(now()-item.at>=300000)throw Error('بانگهێشت بەسەرچووە');
 if(accept&&(document.body.classList.contains('live')||document.body.classList.contains('playing')||document.body.classList.contains('team-host'))&&!confirm('یاریی ئێستات بەجێبهێڵیت؟'))return;
 const target=ref(db,'friendInvites/'+u.uid+'/'+item.sender);
 const current=await get(target);
 if(auth.currentUser?.uid!==u.uid)throw Error('Account changed');
 if(!sameInvite(current.val(),item))throw Error('بانگهێشت گۆڕاوە یان پێشتر وەڵام دراوەتەوە');
 let confirmed=false;
 try{await update(ref(db),{['friendInvites/'+u.uid+'/'+item.sender]:null,['challengeReceipts/'+item.sender+'/'+u.uid]:{room:item.room,mode:item.mode,at:item.at,status:accept?'accepted':'rejected',answeredAt:serverTimestamp()}});confirmed=true;}catch(e){if(!/permission.denied/i.test(String(e.code||e.message)))throw e;
 const result=await runTransaction(target,v=>sameInvite(v,item)&&auth.currentUser?.uid===u.uid&&now()-item.at<300000?null:undefined,{applyLocally:false});if(!result.committed)throw Error('بانگهێشت گۆڕاوە یان پێشتر وەڵام دراوەتەوە');}
 summary.textContent=confirmed?'وەڵام بۆ نێرەر نێردرا ✓':'وەڵام تۆمار کرا؛ ئاگاداری نێرەر پێویستی بە Firebase Rules ـی نوێ هەیە';
 if(accept&&auth.currentUser?.uid===u.uid)location.href=destination(item.mode,item.room);
}
function renderInbox(){
 const pending=validItems(),u=user;inboxSignature=pending.map(i=>[i.sender,i.room,i.mode,i.at].join(':')).join('|')+'|'+friendItems.map(x=>x.id+':'+x.status).join(',')+'|'+outgoingFriends.map(x=>x.id).join(',')+'|'+(u?.uid||'')+'|'+receiptSignature();
 document.getElementById('challengeTitle').textContent='🔔 ئاگاداری و داواکارییەکان';
 summary.textContent=u?(pending.length+' بانگهێشتی یاری · '+friendItems.length+' داواکاری هاوڕێیەتی'):'بە ئەکاونتی شابەند بچۆ ژوورەوە';
 body.replaceChildren();
 if(!u){const link=el('a','چوونەژوورەوە / پرۆفایل');link.href='profile.html';body.append(link);return;}
 for(const request of friendItems){
  const row=el('article'),label=el('span','داواکاری هاوڕێیەتی');row.append(label);
  get(ref(db,'publicPlayers/'+request.id)).then(s=>{if(label.isConnected&&auth.currentUser?.uid===u.uid)label.textContent=(s.val()?.name||'Player')+' · داواکاری هاوڕێیەتی'}).catch(()=>{});
  const resolve=async accept=>{if(auth.currentUser?.uid!==u.uid)throw Error('Sign in required');const key=pair(u.uid,request.id),v=(await get(ref(db,key))).val();if(v?.status!=='pending'||v.sender!==request.id)throw Error('داواکاری گۆڕاوە');const next=accept?{sender:request.id,status:'accepted'}:null;await update(ref(db),{[key]:next,['friendLinks/'+u.uid+'/'+request.id]:next,['friendLinks/'+request.id+'/'+u.uid]:next});};
  row.append(btn('✓ قبوڵکردن',()=>resolve(true)),btn('× ڕەتکردنەوە',()=>resolve(false)));body.append(row);
 }
 for(const request of outgoingFriends){
  const row=el('article'),label=el('span','داواکاری نێردراوە');row.append(label);
  get(ref(db,'publicPlayers/'+request.id)).then(s=>{if(label.isConnected&&auth.currentUser?.uid===u.uid)label.textContent=(s.val()?.name||'Player')+' · داواکاری نێردراوە'}).catch(()=>{});
  row.append(btn('هەڵوەشاندنەوە',async()=>{if(auth.currentUser?.uid!==u.uid)throw Error('Sign in required');const key=pair(u.uid,request.id),v=(await get(ref(db,key))).val();if(v?.status!=='pending'||v.sender!==u.uid)throw Error('داواکاری گۆڕاوە');await update(ref(db),{[key]:null,['friendLinks/'+u.uid+'/'+request.id]:null,['friendLinks/'+request.id+'/'+u.uid]:null});}));body.append(row);
 }
 for(const item of pending){
  const row=el('article'),label=el('span',names[item.mode]||names.friend);row.append(label);
  get(ref(db,'publicPlayers/'+item.sender)).then(s=>{if(label.isConnected&&auth.currentUser?.uid===u.uid)label.textContent=(s.val()?.name||'هاوڕێ')+' · '+(names[item.mode]||names.friend)}).catch(()=>{});
  const accept=btn('✓ قبوڵکردن · Accept',()=>resolveInvite(item,u,true)),reject=btn('× ڕەتکردنەوە · Reject',()=>resolveInvite(item,u,false));reject.style.background='#543029';row.append(accept,reject);body.append(row);
 }
 for(const item of visibleOutgoing()){const row=el('article');row.append(el('span',(item.name||'هاوڕێ')+' · '+names[item.mode]+' · چاوەڕوانی وەڵام'));row.append(btn('هەڵوەشاندنەوە',async()=>{if(auth.currentUser?.uid!==u.uid)throw Error('Sign in required');const target=ref(db,'friendInvites/'+item.to+'/'+u.uid);if(!item.exact)throw Error('Firebase Rules ـی نوێ پێویستە');const tx=await runTransaction(target,v=>sameInvite(v,item)?null:undefined,{applyLocally:false});if(!tx.committed)throw Error('بانگهێشت گۆڕاوە');outgoing=outgoing.filter(x=>x!==item);saveOutgoing(u.uid);renderInbox()}));body.append(row);}
 for(const item of visibleReceipts()){const row=el('article'),label=el('span',(names[item.mode]||'چالێنج')+' · '+(item.status==='accepted'?'✓ قبوڵ کرا':'× ڕەت کرایەوە'));row.append(label);get(ref(db,'publicPlayers/'+item.to)).then(v=>{if(label.isConnected&&auth.currentUser?.uid===u.uid)label.textContent=(v.val()?.name||'هاوڕێ')+' · '+label.textContent}).catch(()=>{});body.append(row);}
 if(!pending.length&&!friendItems.length&&!outgoingFriends.length&&!visibleOutgoing().length&&!visibleReceipts().length)body.append(el('p','هیچ بانگهێشتێکی نوێ نییە'));
 const status=deviceStatus(u.uid);
 const note=el('p',status==='unsupported'?'بۆ iPhone، شابەند لە Home Screen دابنێ. ئەم براوسەرە نۆتیفیکەیشنی سیستەم پشتگیری ناکات.':status==='denied'?'نۆتیفیکەیشن لە ڕێکخستنەکانی براوسەر بلۆک کراوە.':status==='enabled'?(pushReady(u.uid)?'Push چالاکە ✓ — تەنانەت کاتێک شابەند داخراوە.':'ڕێگەپێدان چالاکە؛ تۆمارکردنی Push هێشتا پشتڕاست نەکراوەتەوە.'):'بۆ وەرگرتنی نۆتیفیکەیشنی سیستەم، ڕێگەپێدان چالاک بکە.');
 body.append(note);
 if(status!=='unsupported'&&status!=='denied')body.append(btn(status==='enabled'?'🔕 ناچالاککردنی نۆتیفیکەیشن':'🔔 چالاککردنی نۆتیفیکەیشنی ئەم ئامێرە',async()=>{if(auth.currentUser?.uid!==u.uid)throw Error('سەرەتا بچۆ ژوورەوە');await toggleDevice(u.uid,u,()=>auth.currentUser?.uid===u.uid);if(view==='inbox'&&auth.currentUser?.uid===u.uid){renderInbox();syncNotifications();}}));
}
function showInbox(){ui();activePicker++;view='inbox';renderInbox();if(!dialog.open)dialog.showModal();}
export async function openChallenge(mode,room,options={}){
 if(!boot)throw Error('Challenge connection not initialized');await boot;
 ui();if(!names[mode]||!(mode==='team'?/^[A-F0-9]{16}$/:/^[a-f0-9]{32}$/).test(room||''))throw Error('سەرەتا ژوور دروست بکە');
 await auth.authStateReady();const u=auth.currentUser;if(!u||u.isAnonymous)throw Error('بە هەمان ئەکاونتی شابەند بچۆ ژوورەوە');if(!u.emailVerified){await u.reload();await u.getIdToken(true);if(!u.emailVerified)throw Error('ئیمەیڵەکەت پشتڕاست بکەرەوە');}
 const checkRoom=()=>{if(typeof options.getRoom!=='function')return null;const current=options.getRoom();if(!current||current.code!==room||!current.members?.includes(u.uid))throw Error('تۆ ئەندامی ئەم ژوورە نیت');if(!current.open)throw Error('ژوور پڕە یان یاری دەستی پێکردووە');return current;};
 checkRoom();
 const e=++activePicker;view='picker';document.getElementById('challengeTitle').textContent='هاوڕێکانم · '+names[mode];summary.textContent='گەڕان بەدوای هاوڕێکان…';body.replaceChildren();if(!dialog.open)dialog.showModal();
 try{
 const [blockSnap,linkSnap]=await Promise.all([get(ref(db,'playerBlocks/'+u.uid)),get(ref(db,'friendLinks/'+u.uid))]);const blocks=blockSnap.val()||{},links=linkSnap.val()||{};
 const memberIds=new Set(checkRoom()?.members||[]);
 const candidates=new Map();
 let readErrors=0,count=0;
 const targetId=options.targetId;
 if(targetId){
  if(targetId===u.uid||blocks[targetId]||memberIds.has(targetId))throw Error('ئەم چالێنجە بەردەست نییە');
  candidates.set(targetId,null);
 }else{
 for(const [id,v] of Object.entries(links))if(v?.status==='accepted'&&id!==u.uid&&!blocks[id]&&!memberIds.has(id))candidates.set(id,null);
 // Legacy pairs may not have been indexed yet. Keep the old discovery path as a fallback.
 if(options.legacy)try{const snap=await get(query(ref(db,'publicPlayers'),orderByKey(),limitToFirst(500)));snap.forEach(c=>{if(c.key!==u.uid&&!blocks[c.key]&&!memberIds.has(c.key)&&!candidates.has(c.key))candidates.set(c.key,c.val()?.name||'Player')});}catch(err){console.warn('Legacy directory',err.code);}
 }
 const rows=[...candidates];
 for(let i=0;i<rows.length;i+=12){
 if(e!==activePicker||auth.currentUser?.uid!==u.uid)return;
 const found=await Promise.all(rows.slice(i,i+12).map(async([id,oldName])=>{
  try{const p=await get(ref(db,pair(u.uid,id))),v=p.val();if(v?.status!=='accepted')return null;
  const [profile,presence,activity]=await Promise.allSettled([get(ref(db,'publicPlayers/'+id)),get(ref(db,'friendPresence/'+id)),get(ref(db,'friendActivity/'+id))]);
  const active=activity.status==='fulfilled'?activity.value.val():null;
  const playing=active&&online(active.at)?active.mode:null;

  const name=profile.status==='fulfilled'?profile.value.val()?.name:null;
  if(auth.currentUser?.uid===u.uid&&links[id]?.status!=='accepted')try{await update(ref(db),{['friendLinks/'+u.uid+'/'+id]:v,['friendLinks/'+id+'/'+u.uid]:v});}catch(err){console.warn('Legacy friend index',err.code);}
  return {id,playing,name:name||oldName||'هاوڕێ',online:presence.status==='fulfilled'&&online(presence.value.val())};
  }catch(err){readErrors++;console.warn('Friend lookup',err.code||err.message);return null}
 }));
 if(e!==activePicker||auth.currentUser?.uid!==u.uid)return;
 for(const m of found.filter(Boolean)){count++;const row=el('article');row.append(el('span',(m.playing==='playing'?'♟ لە یارییە · ':m.playing?'سەرقاڵە · ':m.online?'🟢 ':'⚪ ')+m.name),btn('چالێنج',async()=>{if(auth.currentUser?.uid!==u.uid)throw Error('Sign in required');const current=checkRoom();if(current?.members.includes(m.id))throw Error('ئەم هاوڕێیە پێشتر لە ژوورەکەدایە');const value={room,at:serverTimestamp()};if(mode!=='friend')value.mode=mode;if(outgoing.some(x=>x.to===m.id&&x.room===room&&now()-x.at<300000&&!receipts.some(r=>matchReceipt(x,r))))throw Error('بانگهێشت پێشتر نێردراوە');
 const target=ref(db,'friendInvites/'+m.id+'/'+u.uid),sentAt=now();await set(target,value);let at=sentAt,exact=false;try{const saved=(await get(target)).val();if(saved?.room===room&&Number.isFinite(saved.at)){at=saved.at;exact=true}}catch{}if(auth.currentUser?.uid===u.uid){outgoing=outgoing.filter(x=>x.to!==m.id);outgoing.push({to:m.id,room,mode,at,exact,name:m.name});saveOutgoing(u.uid);updateBadge();}summary.textContent='بانگهێشت بۆ '+m.name+' نێردرا ✓';row.replaceChildren(el('span',m.name+' · بانگهێشت نێردرا ✓'));try{const push=await dispatchPush(u,m.id);summary.textContent=push.sent?'بانگهێشت و Push نێردران ✓':'بانگهێشت نێردرا ✓ · Push: '+(push.limited?'چاوەڕوان بە':push.failed?'ناردن سەرکەوتوو نەبوو':'هیچ ئامێرێکی چالاک نییە');}catch(e){summary.textContent='بانگهێشت نێردرا ✓ · Push: '+e.message;}}));body.append(row);if(targetId===m.id&&options.sendDirect&&!m.playing&&e===activePicker)row.querySelector("button").click()}
 }
 if(e!==activePicker)return;if(!targetId&&!options.legacy)body.append(btn('گەڕان بەدوای هاوڕێ کۆنەکان',()=>openChallenge(mode,room,{...options,legacy:true})));
 if(!count)body.append(el('p','هیچ هاوڕێیەکی قبوڵکراو نەدۆزرایەوە.'));summary.textContent=count+' هاوڕێ · 🟢 Online / ⚪ Offline'+(readErrors?' · '+readErrors+' پشکنین سەرکەوتوو نەبوون':'');
 }catch(e){summary.textContent='هەڵە: '+e.message;}
}
function install(){
window.shabandOpenInvites=openChallenge;
ui();onValue(ref(db,'.info/serverTimeOffset'),s=>{clockOffset=Number(s.val())||0});
onAuthStateChanged(auth,u=>{
 const old=user,e=++epoch;clearInterval(beatTimer);stop?.();stop=null;stopFriends?.();stopFriends=null;stopReceipts?.();stopReceipts=null;user=null;items=[];friendItems=[];outgoingFriends=[];outgoing=[];receipts=[];
 if(old?.uid&&old.uid!==u?.uid){void closeDevice(old.uid).catch(console.warn);void unregisterPush(old.uid).catch(console.warn);}else if(!u)void unregisterPush().catch(console.warn);nextRegister=0;
 activePicker++;
 if(dialog.open&&view==='picker')dialog.close();
 resumeCard(u).catch(()=>{});
 if(!u||u.isAnonymous||!u.emailVerified){updateBadge();if(openOnLoad){openOnLoad=false;showInbox();}return;}
 user=u;outgoing=readOutgoing(u.uid);updateBadge();
 stopReceipts=onValue(ref(db,'challengeReceipts/'+u.uid),snap=>{if(e!==epoch)return;receipts=[];snap.forEach(c=>{const v=c.val();if(v&&['accepted','rejected'].includes(v.status)&&Number.isFinite(v.at)&&Number.isFinite(v.answeredAt))receipts.push({...v,to:c.key})});updateBadge();},err=>{if(e===epoch)console.warn('Challenge response rules',err.code)});
 stopFriends=onValue(ref(db,'friendLinks/'+u.uid),snap=>{if(e!==epoch)return;friendItems=[];outgoingFriends=[];snap.forEach(c=>{const v=c.val();if(v?.status!=='pending')return;if(v.sender===c.key)friendItems.push({id:c.key,status:v.status});else if(v.sender===u.uid)outgoingFriends.push({id:c.key,status:v.status});});updateBadge();},err=>{console.warn('Friend requests',err.code);});
 const beat=()=>{if(e===epoch)set(ref(db,'friendPresence/'+u.uid),serverTimestamp()).catch(()=>{});};
 beat();beatTimer=setInterval(()=>{beat();updateBadge();syncNotifications();},25000);
 stop=onValue(ref(db,'friendInvites/'+u.uid),s=>{
  if(e!==epoch)return;items=[];
  s.forEach(c=>{const v=c.val();if(!v||typeof v!=='object')return;const mode=v.mode||'friend';if(Object.prototype.hasOwnProperty.call(names,mode)&&(mode==='team'?/^[A-F0-9]{16}$/:/^[a-f0-9]{32}$/).test(v.room||'')&&Number.isFinite(v.at))items.push({sender:c.key,room:v.room,mode,at:v.at});});
  updateBadge();syncNotifications();if(openOnLoad){openOnLoad=false;showInbox();}
 },error=>{console.warn(error);if(openOnLoad){openOnLoad=false;showInbox();}if(dialog.open&&view==='inbox')summary.textContent='نەتوانرا بانگهێشتەکان بار بکرێن: '+(error.code||error.message);});

});

}
