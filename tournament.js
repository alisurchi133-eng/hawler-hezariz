import { $, clock, signInMessage, swiss, swissReady, watchUser } from './tournament-api.js?v=375';

const range = (first, count) => Array.from({ length: count }, (_, i) => first + i);
const options = (id, values, selected) => {
  $(id).replaceChildren(...values.map(value => new Option(value, value)));
  $(id).value = selected;
};
const msg = text => { $('status').textContent = text; };
const codePattern = /^SH[0-9]{6}$/;
const query = new URLSearchParams(location.search);
let user, code, timer, snapshot, syncedAt;
let generation = 0;

options('capacity', range(2, 43), 44);
options('wait', range(3, 18), 5);
options('time', ['1+0', '3+0', '3+2', '5+0', '5+3', '10+0', '10+5', '15+10', '30+0'], '10+5');
options('rest', [0, 30, 60, 120, 180, 240, 300], 30);
function setRounds() {
  const n = Number($('capacity').value);
  const allowed = [1,3,5,7,9,11].filter(r => r <= (n % 2 ? n : n - 1));
  const previous = Number($('rounds').value) || 3;
  options('rounds', allowed, allowed.includes(previous) ? previous : allowed[allowed.length - 1]);
  $('games').textContent = Math.floor(n / 2) + (n % 2 ? ' + 1 Bye' : '');
}
$('capacity').onchange = setRounds;
setRounds();

function tournamentLink(id, page = 'tournament.html') {
  const link = new URL(page, location.href);
  link.searchParams.set('tournament', id);
  return link;
}
function syncLocation(id) {
  const link = new URL(location.href);
  if (id) link.searchParams.set('tournament', id);
  else link.searchParams.delete('tournament');
  history.replaceState(null, '', link);
}
function reset() {
  generation++;
  clearTimeout(timer);
  code = snapshot = null;
  $('setup').hidden = false;
  $('lobby').hidden = true;
}
const eventPath = (id, action) => '/events/' + id + (action ? '/' + action : '');

async function act(id, action, input = {}) {
  await swiss(eventPath(id, action), input);
}
function control(label, action, uid, id) {
  const button = document.createElement('button');
  button.textContent = label;
  button.onclick = async () => {
    button.disabled = true;
    try {
      await act(id, action, { uid });
      msg('');
    } catch (error) {
      msg(error.message);
    } finally {
      button.disabled = false;
    }
  };
  return button;
}

function setClock() {
  if (!snapshot) return;
  const ms = snapshot.readyAt === null ? null : snapshot.readyAt - snapshot.serverNow - (performance.now() - syncedAt);
  $('clock').textContent = ms === null ? '' : clock(ms);
}
setInterval(setClock, 200);

function render(event) {
  const { phase, round, rounds, members = [], requests = [], assignment } = event;
  const registration = phase === 'lobby';
  const host = event.host === user.uid;
  snapshot = event;
  syncedAt = performance.now();
  $('setup').hidden = true;
  $('lobby').hidden = false;
  $('title').textContent = event.name;
  $('prizeSummary').textContent=event.prizes?prizeKeys.map((k,i)=>prizeNames[i]+': '+event.prizes[k]+'%').join(' | '):'';
  $('code').textContent = event.code;
  $('count').textContent = event.approved ? members.length + ' / ' + event.capacity : '';
  $('progress').hidden = !event.approved;
  $('progress').max = event.capacity;
  $('progress').value = members.length;
  $('leave').textContent = registration && !host ? 'دەرچوون' : 'گەڕانەوە';
  const state = {
    lobby: 'چاوەڕوانی دەستپێک',
    playing: 'خول ' + round + ' / ' + rounds,
    rest: 'پشوو تا خولی ' + (round + 1),
    finished: 'پاڵەوانیەتی تەواو بوو',
    cancelled: 'پاڵەوانیەتی هەڵوەشایەوە. لانیکەم دوو یاریزان پێویستە.',
  };
  $('ready').textContent = event.removed ? 'داواکارییەکەت ڕەت کرایەوە' :
    !event.approved ? (event.pending ? 'چاوەڕوانی پەسەندکردن' : 'تۆمارکردن داخراوە') :
    state[phase] + (assignment?.bye ? ' · ئەم خولە Bye ـە و یەک خاڵت وەرگرت' : '');
  $('members').replaceChildren();
  for (const player of members) {
    const li = document.createElement('li');
    li.textContent = player.name + ' (' + player.rating + ')';
    if (registration && host && player.uid !== user.uid) li.append(control('دەرکردن', 'kick', player.uid, event.code));
    $('members').append(li);
  }
  $('paymentRequests').replaceChildren();
  $('requestPanel').hidden = !host || !registration;
  $('requestCount').textContent = String(requests.length);
  const ledger=event.paymentLedger;
  $('ledgerPanel').hidden=!host || !Array.isArray(ledger);
  $('ledgerRows').replaceChildren();
  if(Array.isArray(ledger)){
    $('approvedTotal').textContent=Number(event.approvedTotal||0).toLocaleString()+' IQD';
    const labels={pending:'چاوەڕوان',approved:'پەسەندکراو',refund_review:'پشکنینی گەڕاندنەوەی پارە',refunded:'گەڕێندراوەتەوە'};
    for(const p of ledger){
      const tr=document.createElement('tr');
      for(const v of [p.name||p.uid,p.method,p.reference,Number(p.fee).toLocaleString(),labels[p.status]||p.status])tr.insertCell().textContent=v;
      $('ledgerRows').append(tr);
    }
  }
  for (const player of requests) {
    const li = document.createElement('li');
    li.textContent = (player.name || player.uid) + ' · چاوەڕوانی پەسەندکردن';
    if (player.paymentReference) li.textContent += ' | ' + player.paymentMethod + ': ' + player.paymentReference;
    if (player.receipt && /^data:image\/(jpeg|png|webp);base64,/.test(player.receipt)) { const img=document.createElement('img');img.src=player.receipt;img.alt='وەسڵ';img.style.cssText='display:block;max-width:100%;max-height:220px;cursor:zoom-in';img.tabIndex=0;const zoom=()=>{$('receiptFull').src=player.receipt;$('receiptDialog').showModal();};img.onclick=zoom;img.onkeydown=e=>{if(e.key==='Enter')zoom();};li.append(img); }
    li.append(control('پەسەندکردن', 'approve', player.uid, event.code), control('ڕەتکردنەوە', 'reject', player.uid, event.code));
    $('paymentRequests').append(li);
  }
  $('assignment').hidden = !assignment?.id;
  if (assignment?.id) {
    $('assignment').href = 'tournament-match.html?match=' + encodeURIComponent(assignment.id);
    $('assignment').textContent = assignment.result ? 'بینینی ئەنجامی یاری' : 'بچۆ بۆ یاری';
  }
  if (phase === 'playing' && event.approved && assignment?.id && !assignment.result && !assignment.bye) { location.replace($('assignment').href); return; }
  $('scores').hidden = !event.standings;
  $('winner').textContent = event.winner ? 'براوە · ' + members.find(p => p.uid === event.winner)?.name : '';
  $('standings').replaceChildren(...(event.standings || []).map(player => {
    const row = document.createElement('tr');
    for (const key of ['rank', 'name', 'points', 'buchholz', 'byes']) {
      row.insertCell().textContent = player[key];
    }
    return row;
  }));
  setClock();
}

function show(id) {
  reset();
  code = id;
  $('joinCode').value = id;
  $('legacy').href = tournamentLink(id, 'tournament-legacy.html');
  const active = generation;
  async function refresh() {
    try {
      const event = await swiss(eventPath(id));
      if (active !== generation) return;
      syncLocation(id);
      render(event);
      if (['finished', 'cancelled'].includes(event.phase) || event.removed) return;
    } catch (error) {
      if (active !== generation) return;
      if (error.status === 404 && !snapshot) {
        msg('');
        return;
      }
      msg(error.message);
    }
    if (active === generation) timer = setTimeout(refresh, 2000);
  }
  refresh();
}

async function compressReceipt(file) {
  if (file.size > 25000000) throw Error('وێنەکە نابێت لە 25 MB زیاتر بێت');
  const url = URL.createObjectURL(file);
  try {
    const img = new Image();
    await new Promise((resolve,reject)=>{img.onload=resolve;img.onerror=()=>reject(Error('وێنەکە ناخوێندرێتەوە؛ JPG یان PNG بەکاربهێنە'));img.src=url;});
    const canvas=document.createElement('canvas');
    for (const edge of [1800,1500,1200,1000,800,640]) {
      const scale=Math.min(1,edge/Math.max(img.naturalWidth,img.naturalHeight));
      canvas.width=Math.max(1,Math.round(img.naturalWidth*scale));
      canvas.height=Math.max(1,Math.round(img.naturalHeight*scale));
      const ctx=canvas.getContext('2d');ctx.fillStyle='#fff';ctx.fillRect(0,0,canvas.width,canvas.height);ctx.drawImage(img,0,0,canvas.width,canvas.height);
      for(const quality of [.85,.72,.60,.48]) {
        const data=canvas.toDataURL('image/jpeg',quality);
        if(data.startsWith('data:image/jpeg;base64,') && data.length<=173000)return data;
      }
    }
    throw Error('وەسڵەکە زۆر گەورەیە؛ وێنەیەکی ڕوونتر و بچووکتر هەڵبژێرە');
  } finally {URL.revokeObjectURL(url);}
}
function bind(id, submit) {
  $(id).onsubmit = async event => {
    event.preventDefault();
    const button = $(id).querySelector('button');
    button.disabled = true;
    try {
      await submit();
      msg('');
    } catch (error) {
      msg(error.message);
    } finally {
      button.disabled = false;
    }
  };
}
const prizeKeys=['first','second','third','women','service'];
const prizeNames=['یەکەم','دووەم','سێیەم','کچان','شابەند'];
const readPrizes=()=>Object.fromEntries(prizeKeys.map(k=>[k,Number($('prize-'+k).value)]));
function prizeSum(){ $('prizeSum').textContent='کۆی ڕێژەکان: '+Object.values(readPrizes()).reduce((a,b)=>a+b,0)+'%'; }
for(const k of prizeKeys)$('prize-'+k).addEventListener('input',prizeSum);
prizeSum();
bind('create', async () => {
  const prizes=readPrizes();
  if($('entryKind').value==='paid' && (!$('organizerAccepted').checked || prizes.service<15 || Object.values(prizes).some(n=>!Number.isInteger(n)||n<0||n>100) || Object.values(prizes).reduce((a,b)=>a+b,0)!==100))throw Error('مەرجەکان پەسەند بکە؛ کۆی خەڵاتەکان ١٠٠٪ و شابەند لانیکەم ١٥٪');
  const capacity = Number($('capacity').value), wait = Number($('wait').value), rounds = Number($('rounds').value), rest = Number($('rest').value);
  if (!Number.isInteger(capacity) || capacity < 2 || capacity > 44 || !Number.isInteger(wait) || wait < 3 || wait > ($('entryKind').value === 'paid' ? 1440 : 20) || !Number.isInteger(rounds) || rounds < 1 || rounds > 11 || ![0,30,60,120,180,240,300].includes(rest)) throw Error('تکایە ڕێکخستنەکان بپشکنە');
  const { code: id } = await swiss('/events', {
    organizerAccepted:$('organizerAccepted').checked, kind: $('entryKind').value, payment: $('entryKind').value === 'paid' ? {prizes,fee:Number($('fee').value),qi:$('qi').value.trim(),fib:$('fib').value.trim(),terms:$('terms').value.trim()} : null, name: $('name').value, capacity: +$('capacity').value,
    wait: +$('wait').value, time: $('time').value, rounds: +$('rounds').value, rest: +$('rest').value,
  });
  show(id);
});
bind('join', async () => {
  const id = $('joinCode').value.trim().toUpperCase();
  if (!codePattern.test(id)) throw Error('کۆدی پاڵەوانیەتی هەڵەیە');
  try {
    const entry = await swiss(eventPath(id, 'entry'));
    if (entry.kind === 'paid') {
      $('paymentJoin').hidden = false;
      $('paymentInfo').textContent = entry.name + '\n' + entry.payment.fee + ' IQD\nQi Card: ' + entry.payment.qi + '\nFIB: ' + entry.payment.fib + '\n' + entry.payment.terms;
      if ($('paymentJoin').dataset.code !== id) {
        $('paymentJoin').dataset.code = id;
        $('accepted').checked = false;
        $('reference').value = '';
        $('receipt').value = '';
        return;
      }
      if (!$('accepted').checked || !$('reference').value.trim()) throw Error('مەرجەکان پەسەند بکە و ژمارەی مامەڵە بنووسە');
      const file = $('receipt').files[0];
      if (!file) throw Error('تکایە وێنەی وەسڵ هەڵبژێرە');
      const receipt = await compressReceipt(file);
      await act(id, 'join', {accepted:true,method:$('method').value,reference:$('reference').value.trim(),receipt});
    } else await act(id, 'join');
  } catch (error) {
    if (error.status !== 404) throw error;
    location.href = tournamentLink(id, 'tournament-legacy.html');
    return;
  }
  show(id);
});
$('copy').onclick = () => navigator.clipboard.writeText(code).then(() => msg('کۆد کۆپی کرا')).catch(error => msg(error.message));
$('share').onclick = () => navigator.clipboard.writeText(tournamentLink(code).href).then(() => msg('لینک کۆپی کرا')).catch(error => msg(error.message));
$('leave').onclick = async () => {
  try {
    if (snapshot.phase === 'lobby' && snapshot.host !== user.uid) await act(code, 'leave');
    reset();
    syncLocation(null);
    msg('');
  } catch (error) {
    msg(error.message);
  }
};
let activityTimer,activitySeen=new Set(),activityLoaded=false,activityLatest=[],activityEpoch=0,activityRequest=0;
const activityHiddenKey=()=> 'shaband-hidden-events:'+user.uid;
function hiddenActivity(){try{const v=JSON.parse(localStorage.getItem(activityHiddenKey())||'[]');return new Set(Array.isArray(v)?v:[]);}catch{return new Set();}}
function clearActivity(){
 if(user?.uid!=='kHg2ypHrxcc83bXX0awPMy8b10J3')return;
 const hidden=hiddenActivity();
 for(const e of activityLatest)hidden.add(e.code);
 try{localStorage.setItem(activityHiddenKey(),JSON.stringify([...hidden]));renderActivity();msg('ئاگادارییەکان پاک کرانەوە');}catch(e){msg(e.message);}
}
function renderActivity(){
 const hidden=hiddenActivity(),events=activityLatest.filter(e=>!hidden.has(e.code));
 $('activityRows').replaceChildren();
 const clear=$('clearActivity');if(clear)clear.disabled=!events.length;
 if(!events.length){const li=document.createElement('li');li.textContent='هیچ ئاگادارییەکی نوێ نییە';$('activityRows').append(li);return;}
 for(const e of events){const li=document.createElement('li');li.textContent=[e.code,e.name,e.host,e.kind,e.phase].join(' · ');
 for(const [action,label] of [['warn','ئاگاداری'],['ban','ڕاگرتن'],['unban','چالاککردنەوە']]){
 const btn=document.createElement('button');btn.type='button';btn.textContent=label;
 btn.onclick=async()=>{const reason=action==='warn'?prompt('هۆکاری ئاگاداری'):'';if(reason===null||!confirm(label+' · '+e.host))return;try{await swiss('/moderation',{uid:e.host,action,reason});msg('تۆمار کرا');}catch(err){msg(err.message);}};li.append(btn);
 }$('activityRows').append(li);}
}

async function refreshActivity(){
 if(user?.uid!=='kHg2ypHrxcc83bXX0awPMy8b10J3')return;
 const epoch=activityEpoch,request=++activityRequest;
 try{
 const {events}=await swiss('/organizer-events');
 if(epoch!==activityEpoch||request!==activityRequest)return;
 const hidden=hiddenActivity();
 const fresh=events.filter(e=>!activitySeen.has(e.code)&&!hidden.has(e.code));
 if(activityLoaded&&fresh.length)msg('ئاگاداری: '+fresh.length+' پاڵەوانێتی نوێ · '+fresh.map(e=>e.code+' '+e.name).join(' | '));
 for(const e of events)activitySeen.add(e.code);
 activityLoaded=true;activityLatest=events;renderActivity();
 }catch(e){if(epoch===activityEpoch&&request===activityRequest)msg(e.message);}
}
$('loadActivity').onclick=refreshActivity;
if($('clearActivity'))$('clearActivity').onclick=clearActivity;
window.addEventListener('storage',e=>{if(user?.uid==='kHg2ypHrxcc83bXX0awPMy8b10J3'&&e.key===activityHiddenKey())renderActivity();});
watchUser(async account => {
  clearInterval(activityTimer);activityEpoch++;activitySeen.clear();activityLoaded=false;activityLatest=[];$('activityRows').replaceChildren();$('adminActivity').hidden=true;if($('clearActivity'))$('clearActivity').disabled=true;
  reset();
  const active = generation;
  user = account;
  $('content').hidden = true;
  const incoming = query.get('tournament');
  if (codePattern.test(incoming)) $('legacy').href = tournamentLink(incoming, 'tournament-legacy.html');
  if (!user) return msg(signInMessage);
  const ready = await swissReady();
  if(ready){try{const moderation=await swiss('/moderation');if(moderation.banned)return msg('دەستگەیشتنت بە پاڵەوانێتی ڕاگیراوە');if(moderation.warning)alert(moderation.warning);}catch(e){msg(e.message);}}
  $('adminActivity').hidden=user.uid!=='kHg2ypHrxcc83bXX0awPMy8b10J3';
  $('entryKind').querySelector('[value=paid]').disabled = false;
  $('entryKind').onchange = () => {
    const paid=$('entryKind').value==='paid';
    $('paidFields').hidden=!paid;
    options('wait',paid?[...range(3,18),30,60,120,180,360,720,1440]:range(3,18),paid?60:5);
  };
  if (generation !== active) return;
  if (!ready) return msg('پاڵەوانیەتیی ئۆنلاین هێشتا بەردەست نییە. ژوورە کۆنەکان بەردەستن.');
  $('content').hidden = false;
  msg('');
  if(user.uid==='kHg2ypHrxcc83bXX0awPMy8b10J3'){refreshActivity();activityTimer=setInterval(refreshActivity,15000);}
  if (codePattern.test(incoming)) show(incoming);
});
