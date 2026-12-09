import {initializeApp,getApps,getApp} from 'https://www.gstatic.com/firebasejs/10.14.1/firebase-app.js';
import {getAuth,onAuthStateChanged} from 'https://www.gstatic.com/firebasejs/10.14.1/firebase-auth.js';
import {getDatabase,ref,get,set,remove,onValue,query,orderByKey,limitToFirst,serverTimestamp} from 'https://www.gstatic.com/firebasejs/10.14.1/firebase-database.js';
const config={apiKey:'AIzaSyCdj2s2WbMqxE9ncWm3iO3irFrErLiiG7Y',authDomain:'hawler-hezariz-ea338.firebaseapp.com',projectId:'hawler-hezariz-ea338',databaseURL:'https://hawler-hezariz-ea338-default-rtdb.europe-west1.firebasedatabase.app'};
let auth,db,boot;
export function startChallenges(existingAuth,existingDb){
 if(boot){if(existingAuth&&existingAuth!==auth||existingDb&&existingDb!==db)throw Error('Challenge session mismatch');return boot;}
 if(!existingAuth||!existingDb)throw Error('Existing game session required');
 auth=existingAuth;db=existingDb;
 boot=Promise.resolve().then(install);
 return boot;
}
export async function startStandalone(){
 if(boot)return boot;
 const app=getApps().some(x=>x.name==='[DEFAULT]')?getApp():initializeApp(config);
 return startChallenges(getAuth(app),getDatabase(app));
}
const names={friend:'یاری لەگەڵ هاوڕێ',champion:'فایزانی',team:'یاریی تیمی'};
let user=null,epoch=0,stop=null,beatTimer=null,clockOffset=0,items=[],dialog,body,summary,activePicker=0;
const el=(tag,txt)=>{const x=document.createElement(tag);if(txt)x.textContent=txt;return x};
const btn=(txt,fn)=>{const b=el('button',txt);b.type='button';b.onclick=async()=>{b.disabled=true;try{await fn()}catch(e){summary.textContent=e.message||String(e)}finally{if(b.isConnected)b.disabled=false}};return b};
const pair=(a,b)=>'friendPairs/'+[a,b].sort().join('/');
const now=()=>Date.now()+clockOffset;
const online=t=>typeof t==='number'&&Number.isFinite(t)&&now()-Number(t)<90000&&now()-Number(t)>=-10000;
function ui(){
 if(dialog)return;
 const style=el('style');style.textContent='#challengeDialog{position:fixed;inset:auto;top:50%;left:50%;transform:translate(-50%,-50%);margin:0;width:min(410px,calc(100% - 24px));max-height:78dvh;overflow:auto;color:#f4ead7;background:#302519;border:1px solid #8a6941;border-radius:18px;padding:16px;box-sizing:border-box;font:15px system-ui;direction:rtl;z-index:2147483000}#challengeDialog::backdrop{background:#0009}#challengeDialog button,#challengeInboxButton{font:inherit;font-weight:700;color:#f0e3c6;background:#3d6534;border:1px solid #8a9951;border-radius:9px;padding:9px;cursor:pointer}#challengeDialog button:disabled{opacity:.5}#challengeDialog article{display:flex;gap:7px;align-items:center;flex-wrap:wrap;padding:10px 0;border-bottom:1px solid #ffffff20}#challengeDialog article span{flex:1;overflow-wrap:anywhere}#challengeDialog p{font-size:13px;color:#e5bf60;overflow-wrap:anywhere}#challengeInboxButton{position:fixed;right:10px;bottom:max(12px,env(safe-area-inset-bottom));z-index:2147482000;background:#e5b94d;color:#24190d;padding:8px 12px}#challengeInboxButton[hidden]{display:none!important}';document.head.append(style);
 dialog=el('dialog');dialog.id='challengeDialog';const title=el('h3','هاوڕێکانم');title.id='challengeTitle';summary=el('p');body=el('div');dialog.append(title,summary,body,btn('داخستن',()=>dialog.close()));document.body.append(dialog);dialog.addEventListener('close',()=>activePicker++);
 const inbox=btn('🔔 چالێنج',()=>showInbox());inbox.id='challengeInboxButton';inbox.hidden=true;document.body.append(inbox);
}
function updateBadge(){ui();const count=items.filter(v=>now()-v.at<300000).length;const b=document.getElementById('challengeInboxButton');b.hidden=!count;b.textContent='🔔 چالێنج ('+count+')';}
function destination(mode,room){
 return mode==='team'?'profile.html?team=1&room='+encodeURIComponent(room):mode==='champion'?'champion.html?room='+encodeURIComponent(room):'friend.html?invite='+encodeURIComponent(room);
}
function showInbox(){ui();activePicker++;document.getElementById('challengeTitle').textContent='چالێنجەکان';summary.textContent='بانگهێشتی نوێ';body.replaceChildren();const u=user;
 for(const item of items.filter(v=>now()-v.at<300000)){const row=el('article'),label=el('span',names[item.mode]||names.friend);row.append(label);get(ref(db,'publicPlayers/'+item.sender)).then(s=>{label.textContent=(s.val()?.name||'هاوڕێ')+' · '+(names[item.mode]||names.friend)}).catch(()=>{});
 row.append(btn('قبوڵکردن',async()=>{if(auth.currentUser?.uid!==u?.uid)throw Error('Sign in required');if(now()-item.at>=300000)throw Error('بانگهێشت بەسەرچووە');if(!confirm('بانگهێشت قبوڵ بکەیت؟'))return;const current=await get(ref(db,'friendInvites/'+u.uid+'/'+item.sender));if(current.val()?.room!==item.room||current.val()?.at!==item.at)throw Error('بانگهێشت گۆڕاوە');if((document.body.classList.contains('live')||document.body.classList.contains('playing')||document.body.classList.contains('team-host'))&&!confirm('یاریی ئێستات بەجێبهێڵیت؟'))return;await remove(ref(db,'friendInvites/'+u.uid+'/'+item.sender));location.href=destination(item.mode,item.room);}),btn('ڕەتکردنەوە',async()=>{await remove(ref(db,'friendInvites/'+u.uid+'/'+item.sender));row.remove()}));body.append(row)}
 if(!body.children.length)body.append(el('p','هیچ چالێنجێکی نوێ نییە'));if(!dialog.open)dialog.showModal();
}
export async function openChallenge(mode,room,options={}){
 if(!boot)throw Error('Challenge connection not initialized');await boot;
 ui();if(!names[mode]||!(mode==='team'?/^[A-F0-9]{16}$/:/^[a-f0-9]{32}$/).test(room||''))throw Error('سەرەتا ژوور دروست بکە');
 await auth.authStateReady();const u=auth.currentUser;if(!u||u.isAnonymous)throw Error('بە هەمان ئەکاونتی شابەند بچۆ ژوورەوە');if(!u.emailVerified){await u.reload();await u.getIdToken(true);if(!u.emailVerified)throw Error('ئیمەیڵەکەت پشتڕاست بکەرەوە');}
 const checkRoom=()=>{if(typeof options.getRoom!=='function')return null;const current=options.getRoom();if(!current||current.code!==room||!current.members?.includes(u.uid))throw Error('تۆ ئەندامی ئەم ژوورە نیت');if(!current.open)throw Error('ژوور پڕە یان یاری دەستی پێکردووە');return current;};
 checkRoom();
 const e=++activePicker;document.getElementById('challengeTitle').textContent='هاوڕێکانم · '+names[mode];summary.textContent='گەڕان بەدوای هاوڕێ سەرهێڵەکان…';body.replaceChildren();if(!dialog.open)dialog.showModal();
 try{
 const blocks=(await get(ref(db,'playerBlocks/'+u.uid))).val()||{};
 const snap=await get(query(ref(db,'publicPlayers'),orderByKey(),limitToFirst(500))),rows=[];snap.forEach(c=>{if(c.key!==u.uid&&!blocks[c.key]&&!checkRoom()?.members.includes(c.key))rows.push([c.key,c.val()?.name||'Player'])});let count=0,readErrors=0;
 for(let i=0;i<rows.length;i+=12){
 const found=await Promise.all(rows.slice(i,i+12).map(async([id,name])=>{try{const p=await get(ref(db,pair(u.uid,id)));if(p.val()?.status!=='accepted')return null;const s=await get(ref(db,'friendPresence/'+id));return online(s.val())?{id,name}:null}catch(e){readErrors++;console.warn('Friend lookup',e.code||e.message);return null}}));
 if(e!==activePicker||auth.currentUser?.uid!==u.uid)return;
 for(const m of found.filter(Boolean)){count++;const row=el('article');row.append(el('span','🟢 '+m.name),btn('چالێنج',async()=>{if(auth.currentUser?.uid!==u.uid)throw Error('Sign in required');const current=checkRoom();if(current?.members.includes(m.id))throw Error('ئەم هاوڕێیە پێشتر لە ژوورەکەدایە');const value={room,at:serverTimestamp()};if(mode!=='friend')value.mode=mode;await set(ref(db,'friendInvites/'+m.id+'/'+u.uid),value);summary.textContent='بانگهێشت بۆ '+m.name+' نێردرا ✓';row.replaceChildren(el('span',m.name+' · بانگهێشت نێردرا ✓'));}));body.append(row)}
 }
 if(e!==activePicker)return;if(!count)body.append(el('p','هیچ هاوڕێیەکی سەرهێڵ لە لیستەکە نەدۆزرایەوە.'));summary.textContent=count+' هاوڕێی سەرهێڵ'+(rows.length>=499?' · 500 ناوی یەکەم پشکنران':'')+(readErrors?' · '+readErrors+' پشکنین سەرکەوتوو نەبوون':'');
 }catch(e){summary.textContent='هەڵە: '+e.message;}
}
function install(){
window.shabandOpenInvites=openChallenge;
ui();onValue(ref(db,'.info/serverTimeOffset'),s=>{clockOffset=Number(s.val())||0});
onAuthStateChanged(auth,u=>{const e=++epoch;clearInterval(beatTimer);stop?.();stop=null;user=null;items=[];updateBadge();if(!u||u.isAnonymous||!u.emailVerified)return;user=u;
 const beat=()=>{if(e===epoch)set(ref(db,'friendPresence/'+u.uid),serverTimestamp()).catch(()=>{});};beat();beatTimer=setInterval(()=>{beat();updateBadge()},25000);
 stop=onValue(ref(db,'friendInvites/'+u.uid),s=>{if(e!==epoch)return;items=[];s.forEach(c=>{const v=c.val(),mode=v.mode||'friend';if(names[mode]&&(mode==='team'?/^[A-F0-9]{16}$/:/^[a-f0-9]{32}$/).test(v.room||'')&&Number.isFinite(v.at))items.push({sender:c.key,room:v.room,mode,at:v.at});});updateBadge();},console.warn);
});

}
