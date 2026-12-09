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
export async function toggleDevice(uid){
 if(!uid)throw Error('سەرەتا بچۆ ژوورەوە');
 if(!supported())throw Error('لە iPhone شابەند بە Add to Home Screen زیاد بکە؛ براوسەرەکە دەبێت پشتگیری نۆتیفیکەیشن بکات.');
 if(deviceStatus(uid)==='enabled'){put(pref(uid),'0');await closeDevice(uid);return 'off';}
 // Permission prompt is invoked directly by a user clicking the button.
 let permission=Notification.permission;
 if(permission==='default')permission=await Notification.requestPermission();
 if(permission!=='granted')throw Error('ڕێگەپێدانی نۆتیفیکەیشن لە Settings ـی براوسەر چالاک بکە.');
 await worker();put(pref(uid),'1');return 'enabled';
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
  const seen=new Set(readSeen(uid,now));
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
