import {initializeApp,getApps,getApp} from 'https://www.gstatic.com/firebasejs/10.14.1/firebase-app.js';
const API='https://shaband-api.alisurchi133.workers.dev/api/push';
const VAPID='BDspEcpz-oQbeshn-E0TmV5UQdHQrnt8Q1zIK7tY1gddDJ_HQsxhSuV2_cMs4leMRTJekBqBv_RGUxPzLNlLcHw';
let sdk,messaging,registeredUid,refreshAt=0,flight;
const deviceKey='shaband-push-device-v419',ownerKey='shaband-push-owner-v419';
let deviceWork=Promise.resolve();
function withDevice(fn){if(navigator.locks?.request)return navigator.locks.request('shaband-push-binding-v419',fn);const task=deviceWork.catch(()=>{}).then(fn);deviceWork=task;return task;}
function device(){let d=get(deviceKey);if(!/^[a-f0-9]{64}$/.test(d||'')){d=Array.from(crypto.getRandomValues(new Uint8Array(32)),x=>x.toString(16).padStart(2,'0')).join('');put(deviceKey,d);}return d;}
async function api(path,user,body){
 const headers={};if(user)headers.Authorization='Bearer '+await user.getIdToken();if(body)headers['Content-Type']='application/json';
 const response=await fetch(API+path,{method:body?'POST':'GET',headers,...(body?{body:JSON.stringify(body)}:{})});const value=await response.json();if(!response.ok)throw Error(value.error||'Push connection failed');return value;
}
export async function registerPush(user,force=false,isCurrent=()=>true){
 if(!user?.uid||deviceStatus(user.uid)!=='enabled')return false;
 if(!force&&registeredUid===user.uid&&get(ownerKey)===user.uid&&Date.now()-refreshAt<3600000)return true;
 if(flight){await flight.catch(()=>{});if(!isCurrent())return false;if(!force&&registeredUid===user.uid&&get(ownerKey)===user.uid&&Date.now()-refreshAt<3600000)return true;}
 const task=withDevice(async()=>{
  if(!isCurrent()||deviceStatus(user.uid)!=='enabled')return false;
  const conf=await api('/config',user);
  sdk=await import('https://www.gstatic.com/firebasejs/10.14.1/firebase-messaging.js');
  if(!await sdk.isSupported())throw Error('Web Push unsupported on this device');
  const name='shaband-push';const app=getApps().some(a=>a.name===name)?getApp(name):initializeApp({apiKey:'AIzaSyCdj2s2WbMqxE9ncWm3iO3irFrErLiiG7Y',projectId:'hawler-hezariz-ea338',...conf},name);
  messaging=sdk.getMessaging(app);
  const reg=await worker();const token=await sdk.getToken(messaging,{vapidKey:VAPID,serviceWorkerRegistration:reg});
  if(!token||!isCurrent()||deviceStatus(user.uid)!=='enabled')return false;
  const d=device();await api('/register',user,{device:d,token});put(ownerKey,user.uid);
  if(!isCurrent()||deviceStatus(user.uid)!=='enabled'){await api('/unregister',null,{device:d});put(ownerKey,'');return false;}
  registeredUid=user.uid;refreshAt=Date.now();return true;
 });flight=task;
 try{return await task}finally{if(flight===task)flight=null}
}
export async function unregisterPush(expectedUid=null){
 if(!expectedUid||registeredUid===expectedUid){registeredUid=null;refreshAt=0;}
 return withDevice(async()=>{const d=get(deviceKey),owner=get(ownerKey);if(d&&(!expectedUid||owner===expectedUid)){await api('/unregister',null,{device:d});put(ownerKey,'');}});
}
export function pushReady(uid){return registeredUid===uid&&get(ownerKey)===uid;}
export async function dispatchPush(user,recipient){return api('/invite',user,{recipient});}
// Device-local notification preferences. Invitations remain in authenticated Firebase.
const prefix='shaband-invite:';
const ttl=300000;
const pref=uid=>'shaband-notify-device:'+uid;
const seenKey=uid=>'shaband-notified:'+uid;
const tag=(uid,item)=>prefix+uid+':'+item.sender+':'+item.at;
const supported=()=>typeof Notification!=='undefined'&&'serviceWorker' in navigator&&typeof ServiceWorkerRegistration!=='undefined'&&'showNotification' in ServiceWorkerRegistration.prototype;
const get=(k)=>{try{return localStorage.getItem(k)}catch{return null}};
const put=(k,v)=>{try{localStorage.setItem(k,v)}catch{}};
let registration;
async function worker(){
 if(!supported())throw Error('ئەم براوسەرە پشتگیری نۆتیفیکەیشن ناکات');
 if(!registration)registration=(async()=>{
  const url=new URL('./sw.js',location.href);
  await navigator.serviceWorker.register(url);
  return navigator.serviceWorker.ready;
 })().catch(e=>{registration=null;throw e});
 return registration;
}
export function deviceStatus(uid){
 if(!supported())return 'unsupported';
 if(Notification.permission==='denied')return 'denied';
 return uid&&get(pref(uid))==='1'&&Notification.permission==='granted'?'enabled':'off';
}
export async function toggleDevice(uid,user,isCurrent=()=>true){
 if(!uid)throw Error('سەرەتا بچۆ ژوورەوە');
 if(!supported())throw Error('لە iPhone شابەند بە Add to Home Screen زیاد بکە؛ براوسەرەکە دەبێت پشتگیری نۆتیفیکەیشن بکات.');
 if(deviceStatus(uid)==='enabled'){put(pref(uid),'0');await closeDevice(uid);await unregisterPush(uid);return 'off';}
 // Permission prompt is invoked directly by a user clicking the button.
 let permission=Notification.permission;
 if(permission==='default')permission=await Notification.requestPermission();
 if(permission!=='granted')throw Error('ڕێگەپێدانی نۆتیفیکەیشن لە Settings ـی براوسەر چالاک بکە.');
 await worker();put(pref(uid),'1');try{await registerPush(user,true,isCurrent);}catch(e){throw Error('نۆتیفیکەیشنی ناو ئەپ چالاکە؛ Push: '+e.message);}return 'enabled';
}
function readSeen(uid,now){try{const list=JSON.parse(get(seenKey(uid))||'[]');return Array.isArray(list)?list.filter(v=>typeof v==='string'&&now-Number(v.split(':').at(-1))<ttl&&Number(v.split(':').at(-1))<=now+10000).slice(-100):[]}catch{return []}}
async function exclusive(uid,fn){if(navigator.locks?.request)return navigator.locks.request('shaband-notifications:'+uid,fn);return fn()}
export async function syncDevice(uid,items,now,isCurrent=()=>true){
 if(!uid||!supported()||Notification.permission!=='granted')return;
 const valid=items.filter(v=>Number.isFinite(v.at)&&now-v.at<ttl&&v.at<=now+10000),tags=new Set(valid.map(v=>tag(uid,v)));
 // Avoid duplicate OS notifications when several tabs/iframes watch the same inbox.
 await exclusive(uid,async()=>{
  if(!isCurrent())return;
  const reg=await worker();
  if(!isCurrent())return;
  const enabled=deviceStatus(uid)==='enabled';
  for(const n of await reg.getNotifications())if(n.tag.startsWith(prefix+uid+':')&&(!tags.has(n.tag)||!enabled))n.close();
  if(!enabled||!isCurrent())return;
  const seen=new Set(readSeen(uid,now));for(const n of await reg.getNotifications())if(tags.has(n.tag))seen.add(n.tag);
  for(const item of valid){
   if(!isCurrent()||deviceStatus(uid)!=='enabled')break;
   const id=tag(uid,item);
   if(seen.has(id))continue;
   const mode={friend:'یاری لەگەڵ هاوڕێ',champion:'فایزانی',team:'یاریی تیمی'}[item.mode]||'شەترەنج';
   await reg.showNotification('SHABAND · بانگهێشتی نوێ',{body:mode+' — بۆ قبوڵکردن یان ڕەتکردنەوە زەنگوڵەکە بکەرەوە.',icon:new URL('./icon-192.png',location.href).href,tag:id,renotify:false,data:{kind:'shaband-invite'}});
   seen.add(id);put(seenKey(uid),JSON.stringify([...seen].slice(-100)));
  }
 });
}
export async function closeDevice(uid){
 if(!uid||!supported()||Notification.permission!=='granted')return;
 const reg=await navigator.serviceWorker.getRegistration(new URL('./',location.href));
 if(reg)for(const n of await reg.getNotifications())if(n.tag.startsWith(prefix+uid+':'))n.close();
}
