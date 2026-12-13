import {mountRating,requestRating} from './rating-portal-v420.js';
import {getFirestore,doc,getDocFromServer} from 'https://www.gstatic.com/firebasejs/10.14.1/firebase-firestore.js';
import {syncRatings,deleteRatings} from './hybrid-rating.js';
import {readProfile,saveProfile,deleteProfile} from './hybrid-profile.js';
import {initializeApp} from 'https://www.gstatic.com/firebasejs/10.14.1/firebase-app.js';
import {getAuth,onAuthStateChanged,sendEmailVerification,reload,sendPasswordResetEmail,deleteUser,signInWithEmailAndPassword,createUserWithEmailAndPassword,GoogleAuthProvider,signInWithPopup,signOut,updateProfile,setPersistence,browserLocalPersistence} from 'https://www.gstatic.com/firebasejs/10.14.1/firebase-auth.js';
import {getDatabase,ref,get,set,update,remove,query,limitToLast} from 'https://www.gstatic.com/firebasejs/10.14.1/firebase-database.js';
const app=initializeApp({apiKey:'AIzaSyCdj2s2WbMqxE9ncWm3iO3irFrErLiiG7Y',authDomain:'hawler-hezariz-ea338.firebaseapp.com',projectId:'hawler-hezariz-ea338',databaseURL:'https://hawler-hezariz-ea338-default-rtdb.europe-west1.firebasedatabase.app'}),db=getDatabase(app),auth=getAuth(app),$=id=>document.getElementById(id);let user,level='beginner',epoch=0;const msg=t=>$('status').textContent=t;function line(id,t){const p=document.createElement('p');p.textContent=t;$(id).append(p)}const teamParams=new URLSearchParams(location.search),teamMode=teamParams.get('team')==='1';
if(!teamMode)mountRating(auth);
if(teamMode){
 const session={ready:auth.authStateReady(),get currentUser(){return auth.currentUser},watch:callback=>onAuthStateChanged(auth,callback),
 async email(email,password){await setPersistence(auth,browserLocalPersistence);return signInWithEmailAndPassword(auth,email,password)},
 async google(){await setPersistence(auth,browserLocalPersistence);return signInWithPopup(auth,new GoogleAuthProvider())}};
 window.__shabandAuthReady=Promise.resolve({session});
 window.shabandOpenInvites=async(mode,room,options)=>{const m=await import('./challenge-session-v412.js');await m.startChallenges(auth,db);return m.openChallenge(mode,room,options);};
 window.__shabandPersistentShell=true;
}
import('./challenge-session-v412.js').then(m=>m.startChallenges(auth,db)).catch(console.warn);
function openTeamFrame(u){
 if(!teamMode)return false;
 const frame=$('teamFrame'),panel=document.querySelector('main');
 if(!u||u.isAnonymous||!u.emailVerified){
  frame.hidden=true;frame.removeAttribute('src');panel.hidden=false;document.body.classList.remove('team-host');
  return false;
 }
 if(auth.currentUser?.uid!==u.uid)return false;
 panel.hidden=true;document.body.classList.add('team-host');frame.hidden=false;
 if(!frame.hasAttribute('src')){const q=new URLSearchParams({embedded:'1',v:'411'});const code=teamParams.get('room');if(code)q.set('room',code);frame.src='team-battle.html?'+q;}
 return true;
}
async function load(u){const e=++epoch;user=u;$('save').disabled=true;$('name').value='';level='beginner';if(openTeamFrame(u))return;const signedIn=!!u&&!u.isAnonymous;$('ownerAdminLink').hidden=!(signedIn&&u.uid==='kHg2ypHrxcc83bXX0awPMy8b10J3'&&u.emailVerified);$('ratingWelcomeLogin').hidden=signedIn;$('ratingWelcomeApply').hidden=!signedIn;if(teamMode)$('ratingWelcomeApply').href='profile.html?v=421#ratingImport';$('content').hidden=!u||u.isAnonymous;$('authPanel').hidden=!!u&&!u.isAnonymous;for(const id of ['ratings','training','history'])$(id).replaceChildren();if(!u||u.isAnonymous){msg('بۆ بەکارهێنانی پرۆفایل بچۆ ژوورەوە یان ئەکاونت دروست بکە');return;}msg('');showPhoto(u);syncPhoto(u).catch(err=>{if(e===epoch)msg('Cloud photo: '+err.message)});$('playerTitle').textContent=u.displayName||'SHABAND';$('email').textContent=u.email||'';$('verified').textContent=u.emailVerified?'ئیمەیل پشتڕاست کراوەتەوە':'ئیمەیل پشتڕاست نەکراوەتەوە';$('verify').hidden=u.emailVerified||!u.email;try{const p=await readProfile(app,u);if(e!==epoch)return;level=p?.level||'beginner';$('name').value=p?.displayName||u.displayName||'';$('playerTitle').textContent=$('name').value||'SHABAND';$('save').disabled=false;}catch(err){if(e===epoch)msg(err.message)}try{const d=await requestRating(u,'/me');if(e!==epoch)return;for(const m of ['rapid','blitz']){const r=d.ratings.find(x=>x.mode===m);line('ratings',m.toUpperCase()+' · Elo: '+(r?.rating??1200));}}catch(err){if(e!==epoch)return;line('ratings','ڕەیتینگی فەرمی بەردەست نییە');}
await syncRatings(app,u).catch(err=>{if(e===epoch)msg(err.message)});for(const m of ['rapid','blitz','untimed']){if(e!==epoch)return;try{const snap=await getDocFromServer(doc(getFirestore(app),'trainingRatings',u.uid,'modes',m));if(e!==epoch)return;line('training',m+' · Elo: '+(snap.exists()?snap.data().elo:'—')+' · Games: '+(snap.exists()?snap.data().games:0));}catch(err){if(e!==epoch)return;line('training',m+' · Cloud sync unavailable');}if(m==='untimed')continue;try{const h=await get(query(ref(db,'gameHistory/'+u.uid+'/'+m),limitToLast(20)));if(e!==epoch)return;const rows=[];h.forEach(c=>rows.push(c.val()));if(!rows.length)line('history',m+' · هێشتا مێژوو نییە');rows.reverse().forEach(v=>line('history',m+' · '+(v.opponent||'Player')+' · '+v.result+' · '+v.delta));}catch(err){if(e===epoch)msg(err.message)}}}async function historyApi(u,path,body){
 const response=await fetch('https://shaband-api.alisurchi133.workers.dev/api/swiss/live/'+path,{method:body===undefined?'GET':'POST',headers:{Authorization:'Bearer '+await u.getIdToken(),'Content-Type':'application/json'},body:body===undefined?undefined:JSON.stringify(body),cache:'no-store',signal:AbortSignal.timeout(10000)});
 const data=await response.json();if(!response.ok)throw Error(data.error||'Server unavailable');return data;
}
async function tournamentHistory(u){
 const panel=$('swissHistory');if(!panel)return;panel.replaceChildren();if(!u||u.isAnonymous||!u.emailVerified)return;
 const status=document.createElement('p');status.textContent='بارکردنی مێژووی پاڵەوانێتی…';panel.append(status);
 try{const data=await historyApi(u,'history');if(auth.currentUser?.uid!==u.uid||!status.isConnected)return;
 status.textContent=data.games.length?'دوایین '+data.games.length+' یاری':'هێشتا یاریی تەواوکراو نییە';
 for(const g of data.games){const card=document.createElement('article'),p=document.createElement('p');const color=g.white===u.uid?'w':'b';const result=g.result==='1/2-1/2'?'یەکسانی':(color==='w'?g.result==='1-0':g.result==='0-1')?'بردنەوە':'دۆڕان';p.textContent=[g.name,g.time,'خول '+g.round,result,g.reason].filter(Boolean).join(' · ');card.append(p);
 if(g.pgn){const details=document.createElement('details'),summary=document.createElement('summary'),pre=document.createElement('pre'),btn=document.createElement('button');summary.textContent='PGN';pre.textContent=g.pgn;pre.style.whiteSpace='pre-wrap';btn.textContent='کۆپی PGN';btn.onclick=async()=>{try{await navigator.clipboard.writeText(g.pgn);btn.textContent='کۆپی کرا'}catch{btn.textContent='کۆپی سەرکەوتوو نەبوو'}};details.append(summary,pre,btn);card.append(details);}
 const report=document.createElement('button');report.textContent='ڕاپۆرتکردنی یاری';report.onclick=async()=>{if(!confirm('گومان لە فێڵکردن هەیە؟ ڕاپۆرتەکە بۆ پشکنینی ئەدمین دەنێردرێت.'))return;report.disabled=true;try{await historyApi(u,'fair-play',{gameId:g.id,reason:'cheating'});report.textContent='ڕاپۆرت تۆمار کرا'}catch(e){report.disabled=false;msg(e.message)}};card.append(report);panel.append(card);}
 }catch(e){if(status.isConnected)status.textContent='مێژووی پاڵەوانێتی: '+e.message}
}
onAuthStateChanged(auth,u=>{load(u);tournamentHistory(u);});$('save').onclick=async()=>{try{const n=$('name').value.trim();if(!user||user.isAnonymous||!n||n.length>50)throw Error('ناوی دروست بنووسە');const u=user;await saveProfile(app,u,{displayName:n,level});if(auth.currentUser?.uid!==u.uid)return;if(u.emailVerified){const pub=ref(db,'publicPlayers/'+u.uid);if((await get(pub)).exists())await set(pub,{name:n});}if(auth.currentUser?.uid!==u.uid)return;$('playerTitle').textContent=n;msg('پاشەکەوت کرا')}catch(e){msg(e.message)}};$('verify').onclick=async()=>{try{await sendEmailVerification(user);msg('نامە نێردرا')}catch(e){msg(e.message)}};$('refresh').onclick=async()=>{try{await reload(user);await user.getIdToken(true);await load(auth.currentUser);await loadOwnUsername(auth.currentUser)}catch(e){msg(e.message)}};
$('reset').onclick=async()=>{try{if(!user?.email)throw Error('ئیمەیل نییە');await sendPasswordResetEmail(auth,user.email);msg('داواکاری ناردرا')}catch(e){msg(e.code||'هەڵە')}};
$('delete').onclick=async()=>{if(!user||!confirm('ئەکاونتی چوونەژوورەوە بسڕدرێتەوە؟ مێژووی یاری و نامەکان لەوانەیە بمێننەوە.'))return;try{await user.getIdToken(true);if(user.emailVerified){await remove(ref(db,'publicPlayers/'+user.uid));await remove(ref(db,'friendPresence/'+user.uid));}await avatarApi(user,{avatar:null});await deleteRatings(app,user);await deleteProfile(app,user);await remove(ref(db,'users/'+user.uid+'/profile'));for(const k of Object.keys(localStorage)){if(k.includes(user.uid)&&k.startsWith('shaband-'))localStorage.removeItem(k)}await deleteUser(user);msg('ئەکاونتی چوونەژوورەوە سڕایەوە')}catch(e){msg(e.code==='auth/requires-recent-login'?'دەرچۆ و دووبارە بچۆ ژوورەوە، پاشان هەوڵ بدە':'سڕینەوە سەرکەوتوو نەبوو')}};

function photoKey(u){return 'shaband-avatar-v1:'+u.uid}
function showPhoto(u){$('avatar').src='icon-192.png';try{const v=localStorage.getItem(photoKey(u));if(v&&/^data:image\/jpeg;base64,/.test(v))$('avatar').src=v}catch{}}
let photoRevision=0,photoBusy=false;
async function avatarApi(u,body){
 const response=await fetch('https://shaband-api.alisurchi133.workers.dev/api/me/avatar',{method:body===undefined?'GET':'POST',headers:{Authorization:'Bearer '+await u.getIdToken(),'Content-Type':'application/json'},body:body===undefined?undefined:JSON.stringify(body),cache:'no-store',signal:AbortSignal.timeout(10000)});
 const data=await response.json();if(!response.ok)throw Error(data.error||'Cloud unavailable');return data;
}
async function syncPhoto(u){
 const n=++photoRevision;if(photoBusy)return;
 const data=await avatarApi(u);if(n!==photoRevision||auth.currentUser?.uid!==u.uid||photoBusy)return;
 if(data.exists){if(data.avatar)localStorage.setItem(photoKey(u),data.avatar);else localStorage.removeItem(photoKey(u));showPhoto(u)}
 else{const old=localStorage.getItem(photoKey(u));if(old&&old.length<=150000&&/^data:image\/jpeg;base64,/.test(old)){await avatarApi(u,{avatar:old});}}
}
$('photo').onchange=async()=>{const u=user,f=$('photo').files[0];if(!u||u.isAnonymous||!f||photoBusy)return;photoBusy=true;++photoRevision;try{if(!['image/png','image/jpeg','image/webp'].includes(f.type)||f.size>8000000)throw Error('وێنەی PNG/JPEG/WebP تا 8 MB هەڵبژێرە');const bmp=await createImageBitmap(f);const c=document.createElement('canvas');c.width=c.height=256;const side=Math.min(bmp.width,bmp.height);c.getContext('2d').drawImage(bmp,(bmp.width-side)/2,(bmp.height-side)/2,side,side,0,0,256,256);bmp.close();if(auth.currentUser?.uid!==u.uid)return;const avatar=c.toDataURL('image/jpeg',0.8);await avatarApi(u,{avatar});localStorage.setItem(photoKey(u),avatar);if(auth.currentUser?.uid===u.uid){showPhoto(u);msg('وێنە لە Cloud پاشەکەوت کرا')}}catch(e){msg(e.message)}finally{photoBusy=false;$('photo').value=''}};
$('removePhoto').onclick=async()=>{const u=user;if(!u||photoBusy)return;photoBusy=true;++photoRevision;try{await avatarApi(u,{avatar:null});localStorage.removeItem(photoKey(u));if(auth.currentUser?.uid===u.uid){showPhoto(u);msg('وێنە لە Cloud لابرا')}}catch(e){msg(e.message)}finally{photoBusy=false}};

async function action(fn){try{await setPersistence(auth,browserLocalPersistence);await fn()}catch(e){msg(e.code||e.message)}}
$('loginForm').onsubmit=e=>{e.preventDefault();action(async()=>{await signInWithEmailAndPassword(auth,$('loginEmail').value.trim(),$('loginPassword').value);$('loginPassword').value='';})};
$('googleLogin').onclick=()=>action(()=>signInWithPopup(auth,new GoogleAuthProvider()));
$('forgot').onclick=()=>action(async()=>{const email=$('loginEmail').value.trim();if(!email)throw Error('ئیمەیل بنووسە');await sendPasswordResetEmail(auth,email);msg('ئەگەر ئەکاونت هەبێت نامە دەنێردرێت')});
$('registerForm').onsubmit=e=>{e.preventDefault();action(async()=>{const n=$('regName').value.trim(),pw=$('regPass').value;if(!n||pw!==$('regConfirm').value)throw Error('ناو و وشەی نهێنی بپشکنە');const {user:u}=await createUserWithEmailAndPassword(auth,$('regEmail').value.trim(),pw);await updateProfile(u,{displayName:n});await sendEmailVerification(u);await load(u);msg('ئەکاونت دروست کرا؛ ئیمەیلەکەت پشتڕاست بکەرەوە')})};
$('logout').onclick=()=>action(()=>signOut(auth));

const usernameField=$('username'),usernameSave=$('saveUsername'),usernameStatus=$('usernameStatus');
async function loadOwnUsername(u){usernameField.value='';usernameField.disabled=true;usernameSave.disabled=true;usernameStatus.textContent='';if(!u||u.isAnonymous)return;if(!u.emailVerified){usernameStatus.textContent='ئیمەیل پشتڕاست بکەرەوە';return;}try{const snap=await get(ref(db,'playerUsernames/'+u.uid));if(auth.currentUser?.uid!==u.uid)return;const name=snap.val();usernameField.value=name?'@'+name:'';usernameField.disabled=!!name;usernameSave.disabled=!!name;usernameStatus.textContent=name?'Username تۆمار کراوە':'Username ـێک هەڵبژێرە';}catch(e){if(auth.currentUser?.uid!==u.uid)return;usernameStatus.textContent='Firebase Rules: '+e.message;}}
onAuthStateChanged(auth,loadOwnUsername);
usernameSave.onclick=async()=>{const u=auth.currentUser;if(!u||!u.emailVerified||u.isAnonymous)return;usernameSave.disabled=true;try{const name=usernameField.value.trim().replace(/^@/,'').toLowerCase();if(!/^[a-z0-9_]{3,24}$/.test(name))throw Error('3–24 پیتی ئینگلیزی، ژمارە یان _');const existing=await get(ref(db,'usernames/'+name));if(existing.exists())throw Error('ئەم Username ـە پێشتر گیراوە');const p=await readProfile(app,u).catch(()=>null);const display=String(p?.displayName||u.displayName||name).trim().slice(0,50)||name;if(auth.currentUser?.uid!==u.uid)throw Error('ئەکاونت گۆڕاوە');if(localStorage.getItem('shaband-hide:'+u.uid)&&!confirm('بۆ گەڕان بە Username پرۆفایلت گشتی بکرێت؟'))return;await set(ref(db,'publicPlayers/'+u.uid),{name:display});await update(ref(db),{['usernames/'+name]:u.uid,['playerUsernames/'+u.uid]:name});localStorage.removeItem('shaband-hide:'+u.uid);await loadOwnUsername(u);}catch(e){usernameStatus.textContent=e.message;}finally{if(!usernameField.disabled)usernameSave.disabled=false;}};

const sharingBox=$('shareHistory'),sharingStatus=$('shareHistoryStatus');
onAuthStateChanged(auth,async u=>{sharingBox.checked=false;sharingBox.disabled=true;sharingStatus.textContent='';if(!u||u.isAnonymous||!u.emailVerified)return;try{const snap=await get(ref(db,'profileSharing/'+u.uid));if(auth.currentUser?.uid!==u.uid)return;sharingBox.checked=snap.val()===true;sharingBox.disabled=false;}catch(e){if(auth.currentUser?.uid===u.uid)sharingStatus.textContent=e.message;}});
sharingBox.onchange=async()=>{const u=auth.currentUser;if(!u||u.isAnonymous||!u.emailVerified)return;const value=sharingBox.checked;sharingBox.disabled=true;try{await set(ref(db,'profileSharing/'+u.uid),value);if(auth.currentUser?.uid===u.uid)sharingStatus.textContent='پاشەکەوت کرا ✓';}catch(e){if(auth.currentUser?.uid===u.uid){sharingBox.checked=!value;sharingStatus.textContent=e.message;}}finally{if(auth.currentUser?.uid===u.uid)sharingBox.disabled=false;}};
