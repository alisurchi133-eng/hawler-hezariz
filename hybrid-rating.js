import {getFirestore,doc,runTransaction,deleteDoc} from 'https://www.gstatic.com/firebasejs/10.14.1/firebase-firestore.js';
const modes=['rapid','blitz','untimed'];
const key=(u,m)=>'shaband-trainingSession-v1:'+u.uid+':'+m;
const pendingKey=(u,m)=>key(u,m)+':pending';
const clean=r=>({elo:r.elo,games:r.games});
const same=(a,b)=>a?.elo===b?.elo&&a?.games===b?.games;
const target=(a,u,m)=>doc(getFirestore(a),'trainingRatings',u.uid,'modes',m);
const valid=r=>r&&Number.isSafeInteger(r.elo)&&r.elo>=100&&Number.isSafeInteger(r.games)&&r.games>=0;
function local(u,m){try{return JSON.parse(localStorage.getItem(key(u,m)))}catch{return null}}
// Existing cloud record wins on migration; never overwrite a newer record silently.
export async function syncRatings(a,u){if(!u||u.isAnonymous)return;await Promise.all(modes.map(async m=>{await flush(a,u,m);const old=local(u,m);const r=await runTransaction(getFirestore(a),async t=>{const d=target(a,u,m),s=await t.get(d);if(s.exists())return s.data();if(valid(old)){t.set(d,clean(old));return clean(old)}return null});if(valid(r)){const current=local(u,m);if(JSON.stringify(current)===JSON.stringify(old)){if(valid(old)&&JSON.stringify(old)!==JSON.stringify(r))localStorage.setItem(key(u,m)+':backup',JSON.stringify(old));localStorage.setItem(key(u,m),JSON.stringify(r));}}}));}
const locks=new Map();
function queue(u,m){const q=JSON.parse(localStorage.getItem(pendingKey(u,m))||'[]');if(!Array.isArray(q)||q.some(x=>!x||!valid(x.base)||!valid(x.next)||x.next.games!==x.base.games+1))throw Error('Training sync data invalid; pending results preserved');return q;}
async function flush(a,u,m){
 const k=pendingKey(u,m);if(locks.has(k))return locks.get(k);
 const job=(async()=>{while(true){const entry=queue(u,m)[0];if(!entry)return;
 await runTransaction(getFirestore(a),async t=>{const d=target(a,u,m),s=await t.get(d);if(s.exists()){const r=s.data();if(same(r,entry.next))return;if(!same(r,entry.base))throw Error('Training rating conflict; pending results preserved');}t.set(d,clean(entry.next))});
 const q=queue(u,m);if(q[0]?.id===entry.id){q.shift();localStorage.setItem(k,JSON.stringify(q));}
 }})();locks.set(k,job);try{await job}finally{locks.delete(k)}
}
export async function saveRating(a,u,m,base,next){if(!u||u.isAnonymous||!modes.includes(m)||!valid(base)||!valid(next)||next.games!==base.games+1)return;const q=queue(u,m);q.push({id:crypto.randomUUID(),base:clean(base),next:clean(next)});localStorage.setItem(pendingKey(u,m),JSON.stringify(q));await flush(a,u,m);}
export async function deleteRatings(a,u){await Promise.all(modes.map(async m=>{await flush(a,u,m);await deleteDoc(target(a,u,m));localStorage.removeItem(key(u,m));localStorage.removeItem(pendingKey(u,m));}));}
