const uid=window.userID;
const u={uid,emailVerified:true,displayName:uid,getIdToken:async()=>'test',getIdTokenResult:async()=>({claims:{email_verified:true}}),reload:async()=>{}};
const auth={currentUser:u,authStateReady:async()=>{}};
export const initializeApp=()=>({}),getApp=initializeApp,getApps=()=>[],getAuth=()=>auth,onAuthStateChanged=(a,f)=>{queueMicrotask(()=>f(u));return ()=>{}};
const data=()=>JSON.parse(localStorage.testDB||'{"publicPlayers":{"alpha":{"name":"Alpha"},"beta":{"name":"Beta"}},"usernames":{"beta":"beta","alpha":"alpha"}}');
const read=k=>k?k.split('/').reduce((a,b)=>a?.[b],data())??null:data();
const snap=(v,key)=>({key,val:()=>v,exists:()=>v!=null,forEach:f=>Object.entries(v||{}).forEach(([k,x])=>f(snap(x,k)))});
const subscriptions=new Set();
const notify=()=>subscriptions.forEach(f=>f());
window.addEventListener('storage',e=>{if(e.key==='testDB')notify()});
export const getDatabase=()=>({}),goOnline=()=>{},ref=(db,k='')=>k,serverTimestamp=()=>Date.now(),get=async k=>{if(k==='publicPlayers')throw Error('Unexpected full directory scan');return snap(read(k))},onValue=(k,cb)=>{let last;const f=()=>{let v=read(k),s=JSON.stringify(v);if(last!==s){last=s;cb(snap(v))}};subscriptions.add(f);queueMicrotask(f);return ()=>subscriptions.delete(f)};
export const update=async(k,obj)=>{const d=data();for(const [key,val] of Object.entries(obj)){const path=(k?k+'/':'').concat(key).split('/'),leaf=path.pop();let t=d;for(const item of path)t=t[item]??={};if(val===null)delete t[leaf];else t[leaf]=val}localStorage.testDB=JSON.stringify(d);queueMicrotask(notify)};
export const set=(k,v)=>update('',{[k]:v}),remove=k=>set(k,null),query=x=>x,orderByKey=query,orderByChild=query,equalTo=query,limitToFirst=query,startAfter=query,runTransaction=async(k,fn)=>{const next=fn(read(k));if(next!==undefined)await set(k,next);return {committed:next!==undefined,snapshot:snap(read(k))}};
export const push=(k,v)=>set(k+'/'+crypto.randomUUID(),v);
export function onChildAdded(k,cb){
 const seen=new Set();
 return onValue(k,s=>s.forEach(child=>{
 if(!seen.has(child.key)){seen.add(child.key);cb(child)}
 }));
}
