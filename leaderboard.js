import {initializeApp} from 'https://www.gstatic.com/firebasejs/10.14.1/firebase-app.js';
import {getAuth,onAuthStateChanged} from 'https://www.gstatic.com/firebasejs/10.14.1/firebase-auth.js';
import {requestRating,ratingLevel} from './rating-portal-v420.js';
const app=initializeApp({apiKey:'AIzaSyCdj2s2WbMqxE9ncWm3iO3irFrErLiiG7Y',authDomain:'hawler-hezariz-ea338.firebaseapp.com',projectId:'hawler-hezariz-ea338'}),auth=getAuth(app),$=id=>document.getElementById(id);
let mode='rapid',epoch=0;
async function load(){
 const e=++epoch,user=auth.currentUser;
 $('rows').replaceChildren();$('history').replaceChildren();$('mine').textContent='';
 if(!user?.emailVerified||user.isAnonymous){$('status').textContent='بە ئیمەیلی پشتڕاستکراوە بچۆ ژوورەوە';return;}
 $('status').textContent='بارکردن…';
 try{
  const d=await requestRating(user,'/leaderboard?mode='+mode);
  if(e!==epoch||auth.currentUser?.uid!==user.uid)return;
  d.rows.forEach((v,i)=>{const tr=document.createElement('tr');[i+1,v.name,v.rating+' · '+ratingLevel(v.rating),v.games].forEach(x=>{const td=document.createElement('td');td.textContent=x;tr.append(td)});$('rows').append(tr)});
  $('status').textContent=d.rows.length?'پلەبەندی یارییە ڕەیتینگدارەکان':'هێشتا یاریی ڕەیتینگداری تەواوکراو نییە';
  $('mine').textContent=d.mine?'Elo: '+d.mine.rating+' · Games: '+d.mine.games:'ڕەیتینگی دەستپێک: 1200';
  for(const h of d.history){const p=document.createElement('p');p.textContent=h.game_id+' · '+(h.delta>0?'+':'')+h.delta;$('history').append(p);}
  if(!d.history.length)$('history').textContent='هێشتا مێژوو نییە';
 }catch(e2){if(e===epoch)$('status').textContent=e2.message;}
}
for(const m of ['rapid','blitz'])$(m).onclick=()=>{mode=m;for(const n of ['rapid','blitz'])$(n).setAttribute('aria-pressed',String(n===m));load()};onAuthStateChanged(auth,load);
