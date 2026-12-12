const BASE='https://shaband-api.alisurchi133.workers.dev/api/rating';
export async function requestRating(user,path,body){
 if(!user||user.isAnonymous)throw Error('سەرەتا بچۆ ژوورەوە');
 const send=async(force=false)=>{
  const token=await user.getIdToken(force);
  const headers={Authorization:'Bearer '+token};
  if(body!==undefined)headers['Content-Type']='application/json';
  const controller=new AbortController(),timer=setTimeout(()=>controller.abort(),20000);
  try{return await fetch(BASE+path,{method:body===undefined?'GET':'POST',headers,cache:'no-store',signal:controller.signal,body:body===undefined?undefined:JSON.stringify(body)});}
  catch(e){throw Error('پەیوەندی بە سێرڤەری ڕەیتینگ سەرکەوتوو نەبوو؛ ئینتەرنێت بپشکنە و دووبارە دۆخ نوێ بکەرەوە.');}
  finally{clearTimeout(timer);}
 };
 let res=await send();
 if(res.status===401)res=await send(true);
 let data;try{data=await res.json();}catch{throw Error('وەڵامی سێرڤەر هەڵەیە ('+res.status+')');}
 if(!res.ok)throw Error(data.error||'Rating service unavailable ('+res.status+')');
 return data;
}
export function ratingLevel(n){
 if(n<800)return 'سەرەتایی';
 if(n<1200)return 'فێرخواز';
 if(n<1600)return 'یاریزان';
 if(n<2000)return 'پێشکەوتوو';
 if(n<2200)return 'بەهێز';
 if(n<2400)return 'پسپۆڕ';
 if(n<2600)return 'مامۆستا';
 if(n<2800)return 'مامۆستای باڵا';
 if(n<3000)return 'یاریزانی پلەبەرز';
 if(n<3500)return 'Elite';
 return 'SHABAND Legend';
}
function username(input){
 const raw=input.trim();if(/^[A-Za-z0-9_-]{3,40}$/.test(raw))return raw;
 let url;try{url=new URL(raw)}catch{throw Error('ناو یان لینکی Chess.com بنووسە');}
 if(url.protocol!=='https:'||!['www.chess.com','chess.com'].includes(url.hostname)||url.username||url.password||url.port)throw Error('لینکی Chess.com هەڵەیە');
 const m=url.pathname.match(/^\/member\/([A-Za-z0-9_-]{3,40})\/?$/i);if(!m)throw Error('لینکی /member/ بەکاربهێنە');return m[1];
}
async function evidence(file){
 if(!file||!['image/jpeg','image/png','image/webp'].includes(file.type)||file.size>12000000)throw Error('وێنەی JPEG/PNG/WebP تا 12 MB هەڵبژێرە');
 const bitmap=await createImageBitmap(file);
 try{
  const canvas=document.createElement('canvas'),factor=Math.min(1,1600/Math.max(bitmap.width,bitmap.height));
  canvas.width=Math.max(1,Math.round(bitmap.width*factor));canvas.height=Math.max(1,Math.round(bitmap.height*factor));
  const ctx=canvas.getContext('2d');ctx.fillStyle='#fff';ctx.fillRect(0,0,canvas.width,canvas.height);ctx.drawImage(bitmap,0,0,canvas.width,canvas.height);
  for(let q=.88;q>=.45;q-=.08){const data=canvas.toDataURL('image/jpeg',q);if(data.length<=260000)return data;}
  throw Error('وێنە زۆر گەورەیە؛ بەشی پێویست Crop بکە');
 }finally{bitmap.close();}
}
const el=(tag,t)=>{const n=document.createElement(tag);if(t)n.textContent=t;return n;};
const button=(t,fn,output)=>{const b=el('button',t);b.type='button';b.onclick=async()=>{b.disabled=true;try{await fn()}catch(e){output.textContent=e.message}finally{if(b.isConnected)b.disabled=false}};return b;};
export function mountRating(auth){
 const root=document.getElementById('ratingImport');if(!root)return;
 const form=document.getElementById('ratingClaimForm'),status=document.getElementById('ratingClaimStatus'),stats=document.getElementById('officialRatings'),method=document.getElementById('ratingMethod'),proof2=document.getElementById('ratingProof2'),name=document.getElementById('ratingUsername'),withdraw=document.getElementById('ratingWithdraw');
 let generation=0;
 method.onchange=()=>{proof2.required=method.value==='screenshots';proof2.parentElement.hidden=!proof2.required;name.placeholder=proof2.required?'Chess.com username':'https://www.chess.com/member/...';};method.onchange();
 async function refresh(u){
  const e=++generation;const welcome=document.getElementById('ratingWelcome');if(welcome)welcome.hidden=!!u&&!u.isAnonymous;form.hidden=true;withdraw.hidden=true;stats.replaceChildren();status.textContent='';
  if(!u?.emailVerified||u.isAnonymous){form.reset();method.onchange();status.textContent='ئیمەیلی شابەند پشتڕاست بکەرەوە';return;}
  status.textContent='بارکردن…';
  try{
   const d=await requestRating(u,'/me');if(e!==generation||auth.currentUser?.uid!==u.uid)return;
   for(const m of ['rapid','blitz']){const r=d.ratings.find(x=>x.mode===m);stats.append(el('p',m.toUpperCase()+' · '+(r?.rating??1200)+' Elo · '+ratingLevel(r?.rating??1200)+' · '+(r?.games??0)+' یاری'));}
   for(const p of d.pending)stats.append(el('small','چاوەڕوانی پشکنین · '+p.mode+' · '+(p.delta>0?'+':'')+p.delta));
   const c=d.claim;if(welcome)welcome.hidden=c?.status==='approved';status.textContent=c?({pending:'چاوەڕوانی پەسەندکردنی ئەدمین',approved:'Chess.com پشتڕاست کراوەتەوە: '+c.username,rejected:'داواکاری ڕەتکرایەوە',withdrawn:'داواکاری هەڵوەشێندرایەوە',expired:'بەڵگە بەسەرچووە'}[c.status]||c.status)+(c.note?' · '+c.note:''):'ڕەیتینگی دەستپێک: 1200؛ یان بەڵگەی Chess.com بنێرە.';
   withdraw.hidden=c?.status!=='pending';
   form.hidden=['pending','approved'].includes(c?.status)||d.ratings.some(r=>['rapid','blitz'].includes(r.mode)&&r.games>0)||d.pending.length>0;
  }catch(e2){if(e===generation)status.textContent=e2.message;}
 }
 form.onsubmit=async e=>{e.preventDefault();const u=auth.currentUser;if(!u?.emailVerified)return;const submit=form.querySelector('button[type=submit]');submit.disabled=true;try{
  if(!document.getElementById('ratingConsent').checked)throw Error('ڕەزامەندی پێویستە');
  const raw=name.value.trim();if(method.value==='link'&&!/^https:\/\/(www\.)?chess\.com\/member\//i.test(raw))throw Error('لینکی تەواوی پرۆفایل بنووسە');
  const body={method:method.value,username:username(raw),rapid:Number(document.getElementById('ratingRapid').value),blitz:Number(document.getElementById('ratingBlitz').value),proof1:await evidence(document.getElementById('ratingProof1').files[0])};
  if(body.method==='screenshots')body.proof2=await evidence(proof2.files[0]);
  if(auth.currentUser?.uid!==u.uid)throw Error('ئەکاونت گۆڕاوە');
  await requestRating(u,'/submit',body);form.reset();method.onchange();await refresh(u);
 }catch(e){status.textContent=e.message}finally{submit.disabled=false}};
 withdraw.onclick=async()=>{try{const u=auth.currentUser;if(!u||!confirm('داواکاری و وێنەکان بسڕدرێنەوە؟'))return;await requestRating(u,'/withdraw',{});await refresh(u)}catch(e){status.textContent=e.message}};
 document.getElementById('ratingClaimRefresh').onclick=()=>refresh(auth.currentUser);
 import('https://www.gstatic.com/firebasejs/10.14.1/firebase-auth.js').then(m=>m.onAuthStateChanged(auth,refresh)).catch(e=>status.textContent=e.message);
}
export function mountAdminRatings(auth,allowed,analyze){
 const box=document.getElementById('ratingAdminList'),status=document.getElementById('ratingAdminStatus');if(!box)return;
 let epoch=0;
 async function refresh(){
  const e=++epoch,u=auth.currentUser;box.replaceChildren();if(!allowed())return;status.textContent='بارکردن…';
  try{
   const [d,p]=await Promise.all([requestRating(u,'/requests'),requestRating(u,'/reviews')]);if(e!==epoch||!allowed()||auth.currentUser?.uid!==u.uid)return;
   status.textContent=d.requests.length+' داواکاری · '+p.reviews.length+' یاری بۆ پشکنین';
   for(const claim of d.requests){
    const card=el('article');card.append(el('h3',claim.username),el('p',claim.email+' · '+claim.uid+' · '+claim.method));
    const link=el('a','پرۆفایلی گشتی Chess.com');link.href='https://www.chess.com/member/'+encodeURIComponent(claim.username);link.target='_blank';link.rel='noopener noreferrer';card.append(link);
    const proof=el('div');card.append(proof);
    const b=button('بینینی بەڵگەکان',async()=>{
     const row=await requestRating(u,'/proof/'+encodeURIComponent(claim.uid));if(!allowed()||e!==epoch||auth.currentUser?.uid!==u.uid)return;proof.replaceChildren();
     for(const source of [row.proof1,row.proof2]){if(!source||!/^data:image\/jpeg;base64,/.test(source))continue;const img=el('img');img.src=source;img.alt='بەڵگەی داواکاری';img.style.cssText='width:100%;max-height:700px;object-fit:contain';proof.append(img);}
    },status);card.append(b);
    const rapid=el('input'),blitz=el('input');for(const [i,v,m] of [[rapid,claim.rapid,'Rapid'],[blitz,claim.blitz,'Blitz']]){i.type='number';i.min=100;i.max=4000;i.value=v;const label=el('label',m);label.append(i);card.append(label);}
    const confirmed=el('input');confirmed.type='checkbox';confirmed.style.width='auto';const label=el('label','ئیمەیل، ناوی ئەکاونت و هەردوو ڕەیتینگم پشکنیوە');label.prepend(confirmed);card.append(label);
    const note=el('input');note.placeholder='تێبینی / هۆکار';note.maxLength=500;card.append(note);
    for(const [decision,title] of [['approve','پەسەندکردن و دانانی Elo'],['reject','ڕەتکردنەوە']])card.append(button(title,async()=>{if(!allowed())throw Error('Access denied');if(decision==='approve'&&!confirmed.checked)throw Error('سەرەتا بەڵگەکان پشتڕاست بکەرەوە');if(!confirm(title+'؟'))return;await requestRating(u,'/decide',{uid:claim.uid,created:claim.created,decision,rapid:Number(rapid.value),blitz:Number(blitz.value),confirmed:confirmed.checked,note:note.value});await refresh()},status));
    box.append(card,el('hr'));
   }
   for(const row of p.reviews){
    const card=el('article');card.append(el('h3','پشکنینی یاری '+row.game_id),el('p',row.mode+' · '+row.result),el('p','White: '+row.white_uid+' · '+row.white_rating+' → '+row.white_delta),el('p','Black: '+row.black_uid+' · '+row.black_rating+' → '+row.black_delta));
    const pre=el('pre',row.pgn||'PGN unavailable');pre.style.cssText='white-space:pre-wrap;overflow-wrap:anywhere';card.append(pre);
    if(analyze&&row.pgn){const out=el('p');card.append(button('Stockfish · پشکنینی جووڵەکانی براوە',async()=>{await analyze({pgn:row.pgn,white:row.white_uid,target:row.result==='1-0'?row.white_uid:row.black_uid},out)},out),out);card.append(el('small','هاوشێوەیی جووڵە لەگەڵ Stockfish بە تەنها بەڵگەی چیت نییە.'));}
    const note=el('input');note.placeholder='هۆکاری بڕیار';note.maxLength=500;card.append(note);
    for(const [decision,title] of [['approve','پەسەندکردنی گۆڕینی Elo'],['void','هەڵوەشاندنەوەی گۆڕینی Elo']])card.append(button(title,async()=>{if(!allowed())throw Error('Access denied');if(!note.value.trim())throw Error('هۆکاری بڕیار بنووسە');if(!confirm('یاری و بەڵگەکانت پشکنیوە؟ '+title))return;await requestRating(u,'/review',{game_id:row.game_id,decision,confirmed:true,note:note.value});await refresh()},status));
    box.append(card,el('hr'));
   }
  }catch(e2){if(e===epoch&&allowed())status.textContent=e2.message;}
 }
 document.getElementById('ratingAdminRefresh').onclick=refresh;
 import('https://www.gstatic.com/firebasejs/10.14.1/firebase-auth.js').then(m=>m.onAuthStateChanged(auth,refresh)).catch(e=>status.textContent=e.message);
}
