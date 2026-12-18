import {connectSignals} from './realtime-v487.js';
let auth;
try{
 if(window.parent===window||window.parent.location.origin!==location.origin||!window.parent.__shabandAuthReady)throw Error('Profile session unavailable');
 auth=(await window.parent.__shabandAuthReady).session;
 await auth.ready;
}catch(e){document.getElementById('status').textContent='پەیوەندی پرۆفایل بە یاریی تیمی سەرکەوتوو نەبوو؛ لە پرۆفایلەوە بیکەرەوە (V409).';document.getElementById('login').hidden=false;throw e;}

const $=id=>document.getElementById(id),base='https://shaband-api.alisurchi133.workers.dev/api/team/rooms';
let user,state,board,selected=null,promotions=[],flipped=false,stamp=0,generation=0,timer,busy=false,boardKey='',chatKey='';
let pmQueue=[],pmFrom=null,pmPromotion=false,movePending=null,previewBoard=null;
const pmModes=['off','single','multiple'];
function pmMode(){try{const value=localStorage.getItem('shaband-premove');return pmModes.includes(value)?value:'single'}catch{return 'single'}}
let pmPreference=pmMode();
function gameKey(s=state){const g=s?.game;return s?.phase==='playing'&&g?.status==='active'?[s.code,s.round,g.white_uid,g.black_uid,g.color].join(':'):null}
function clearPM(){pmQueue=[];pmFrom=null;if(pmPromotion){promotions=[];pmPromotion=false;renderPromotion()}updatePM()}
function updatePM(){const el=$('pmCount');el.textContent=pmQueue.length?'Pre-move: '+pmQueue.length+' / '+(pmPreference==='multiple'?5:1):'';$('pmCancel').disabled=!pmQueue.length&&!pmFrom&&!pmPromotion;}
function shProjectPM(board,color,queue){const own={};for(const f of 'abcdefgh')for(let n=1;n<=8;n++){const sq=f+n,p=board.get(sq);if(p?.color===color)own[sq]={...p};}for(const m of queue){const p=own[m.from];if(!p||own[m.to])continue;delete own[m.from];own[m.to]={...p,type:p.type==='p'&&m.promotion?m.promotion:p.type};if(p.type==='k'&&m.from==='e'+(color==='w'?'1':'8')&&['c','g'].includes(m.to[0])&&m.to[1]===m.from[1]){const r=m.from[1],from=(m.to[0]==='g'?'h':'a')+r,to=(m.to[0]==='g'?'f':'d')+r;if(own[from]?.type==='r'&&!own[to]){own[to]=own[from];delete own[from];}}}return own;}
function shLegalPM(board,m){return board.moves({square:m.from,verbose:true}).find(x=>x.to===m.to&&(!x.promotion||x.promotion===(m.promotion||'q')));}
function projectedPieces(g){return shProjectPM(board,g.color,pmPreference==='single'?[]:pmQueue);}
function queuePM(m){if(pmPreference==='off')return;if(pmPreference==='single')pmQueue=[];if(pmQueue.length<(pmPreference==='multiple'?5:1))pmQueue.push(m);pmFrom=null;pmPromotion=false;promotions=[];renderPromotion();updatePM();drawBoard();}
function tapPM(sq,g){
 if(pmPreference==='off')return;
 const own=projectedPieces(g);
 if(own[sq]){
  if(pmFrom===sq){pmFrom=null;updatePM();drawBoard();return;}
  if(pmPreference==='single'&&pmQueue.length){clearPM();if(board.get(sq)?.color!==g.color){drawBoard();return;}}
  pmFrom=sq;updatePM();drawBoard();return;
 }
 if(!pmFrom){clearPM();drawBoard();return;}
 if(pmQueue.length>=5&&pmPreference==='multiple'){pmFrom=null;updatePM();drawBoard();return;}
 const m={from:pmFrom,to:sq};
 if(own[pmFrom]?.type==='p'&&sq[1]===(g.color==='w'?'8':'1')){pmPromotion=true;promotions=['q','r','b','n'].map(promotion=>({...m,promotion}));renderPromotion();updatePM();return;}
 queuePM(m);
}
function legalPM(m){return shLegalPM(board,m);}
function drainPM(){
 const g=state?.game;if(!gameKey()||!g||g.turn!==g.color||busy||movePending||!board||!pmQueue.length)return;
 if(pmPreference==='off'){clearPM();drawBoard();return;}
 const m=pmQueue.shift(),legal=legalPM(m);pmFrom=null;
 if(!legal){clearPM();drawBoard();return;}
 updatePM();void submitMove(legal);
}
const message=t=>$('status').textContent=t;
const resultName=r=>({'1-0':'1–0','0-1':'0–1','1/2-1/2':'½–½'}[r]||'…');
const reasonName=r=>({disconnect:'پەیوەندی پچڕا',timeout:'کات تەواو بوو',checkmate:'شابەند',resign:'وازهێنان',draw:'یەکسانی'}[r]||'');
const key=()=> 'shaband-team-room:'+user.uid;
async function api(path='',body){
 const u=user;if(!u)throw Error('Sign in required');
 const token=await u.getIdToken();
 const res=await fetch(base+path,{method:body===undefined?'GET':'POST',headers:{Authorization:'Bearer '+token,'Content-Type':'application/json'},body:body===undefined?undefined:JSON.stringify(body),cache:'no-store',signal:AbortSignal.timeout(10000)});
 const data=await res.json().catch(()=>({}));if(!res.ok){
 if(res.status===404&&data.error==='Endpoint not found')throw Object.assign(Error('Backend ـی یاریی تیمی هێشتا Deploy نەکراوە (3.9.0).'),{status:404});
 if(res.status===401)throw Object.assign(Error('سەرڤەر توکنی ئەکاونتەکەی قبوڵ نەکرد؛ پەڕەکە نوێ بکەرەوە.'),{status:401});
 if(res.status===403&&data.error==='Verified account required')throw Object.assign(Error('ئیمەیڵی ئەکاونت پشتڕاست نەکراوەتەوە.'),{status:403});
 throw Object.assign(Error(data.error||('Server error '+res.status)),{status:res.status});
 }return data;
}
const path=(action='')=>'/'+state.code+(action?'/'+action:'');
function showSetup(){signal?.close();signal=null;signalKey='';document.body.classList.remove('playing');clearPM();movePending=null;previewBoard=null;promotions=[];renderPromotion();state=null;board=null;selected=null;boardKey='';$('room').hidden=true;$('setup').hidden=false;}
function drawDecision(incoming,send){let p=document.getElementById('shDrawDecision');if(!p){p=document.createElement('section');p.id='shDrawDecision';p.style.cssText='position:fixed;z-index:1900;bottom:calc(var(--bar-bottom,20px) + var(--bar-height,60px) + 12px);left:50%;transform:translateX(-50%);width:min(340px,92vw);padding:12px;background:#153126;border:1px solid #b39552;border-radius:15px;color:white;text-align:center';const label=document.createElement('p');label.textContent='داوای یەکسانی';p.append(label);for(const [a,t] of [['acceptDraw','قبوڵکردن'],['rejectDraw','ڕەتکردنەوە']]){const b=document.createElement('button');b.textContent=t;b.onclick=()=>send(a);p.append(b)}document.body.append(p)}p.hidden=!incoming;}
function render(next){
 if(staleView(next))return;const old=state;state=next;if(previewBoard&&(!movePending||gameKey(next)!==movePending.key||next.game?.ply!==movePending.ply))previewBoard=null;syncSignals();
 if(gameKey(old)!==gameKey(next)||!gameKey(next)){clearPM();movePending=null;}
 if(state.game?.turn===state.game?.color){pmFrom=null;if(pmPromotion){pmPromotion=false;promotions=[];renderPromotion()}updatePM();}
 if(voiceSession&&(!state.voiceAllowed||(old&&old.myTeam!==state.myTeam)))void stopVoice(false);
 $('voiceJoin').disabled=!state.voiceAllowed;
 $('voiceMic').disabled=!state.voiceAllowed||!voiceSession;
 $('voiceNotice').textContent=state.voiceAllowed?'مایک تەنها بۆ تیمی خۆتە.':'مایک لە کاتی یاری داخراوە.';
 document.body.classList.toggle('playing',state.phase==='playing'&&state.game?.status==='active');stamp=performance.now()-(signal?.displayDelay?.()||0);$('setup').hidden=true;$('room').hidden=false;
 $('roomCode').textContent=state.code;$('roomMode').textContent=state.size+' VS '+state.size+' · '+state.time;$('roundLabel').textContent='خول '+state.round+'/'+state.rounds;
 for(const t of ['A','B']){
  const members=state.members.filter(p=>p.team===t),list=$('list'+t);
  $('count'+t).textContent=members.length+'/'+state.size;$('score'+t).textContent=state.scores[t];const rosterKey=JSON.stringify([state.code,state.phase,state.size,state.me,state.host,state.leaders?.[t],members.map(p=>[p.uid,p.name,p.voice])]);if(list._rosterKey!==rosterKey){list._rosterKey=rosterKey;list.replaceChildren();
  for(const [i,p] of members.entries()){
 const li=document.createElement('li'),name=document.createElement('span');name.textContent=(i+1)+'. '+p.name+(p.uid===state.me?' · تۆ':'')+(p.uid===state.leaders?.[t]?' · 👑 لیدەر':'')+(p.voice?' 🎧':'');li.append(name);
 if(['lobby','rest'].includes(state.phase)){
 const actions=document.createElement('div');actions.className='rosterActions';
 if(state.host===state.me&&p.uid!==state.leaders?.[t]){const b=document.createElement('button');b.type='button';b.textContent='لیدەر';b.onclick=()=>act('leader',{team:t,uid:p.uid});actions.append(b);}
 if(state.me===state.host||state.me===state.leaders?.[t]){
 for(const [d,label] of [[-1,'↑'],[1,'↓']]){const b=document.createElement('button');b.type='button';b.textContent=label;b.disabled=i+d<0||i+d>=members.length;b.onclick=()=>{const order=members.map(x=>x.uid);[order[i],order[i+d]]=[order[i+d],order[i]];act('lineup',{team:t,order});};actions.append(b);}
 }
 if(actions.children.length)li.append(actions);
 }
 list.append(li);
 }
  for(let i=members.length;i<state.size;i++){const li=document.createElement('li');li.className='muted';li.textContent='—';list.append(li);}}
  const choose=$('choose'+t);choose.hidden=state.phase!=='lobby';choose.disabled=state.myTeam===t||members.length>=state.size;choose.textContent=state.myTeam===t?'✓ تیم '+t:'هەڵبژاردنی تیم '+t;
 }
 $('inviteFriends').hidden=state.phase!=='lobby'||!state.members.some(p=>p.uid===state.me);$('inviteFriends').disabled=state.members.length>=2*state.size;$('inviteFriends').textContent=state.members.length>=2*state.size?'ژوور پڕە':'👥 بانگهێشتی هاوڕێکانم';$('start').hidden=state.phase!=='lobby'||state.host!==state.me;$('start').disabled=state.members.length!==2*state.size;
 $('leave').hidden=state.phase!=='lobby';
 $('phaseText').textContent=state.phase==='lobby'?'چاوەڕوانی پڕبوونی تیمەکان':state.phase==='rest'?'پشوو بۆ خولی دواتر — '+Math.max(0,Math.ceil((state.nextAt-state.serverNow)/1000))+'s':state.phase==='finished'?(state.winner==='draw'?'🏆 یەکسانی':'🏆 Team '+state.winner+' براوەیە'):'خول '+state.round+' بەردەوامە';
 $('resultPanel').hidden=state.phase==='lobby';const roundKey=JSON.stringify(state.results);if($('roundResults')._key!==roundKey){$('roundResults')._key=roundKey;$('roundResults').replaceChildren();for(const r of state.results){const el=document.createElement('span');el.textContent='R'+r.round+' · A '+r.A+' : '+r.B+' B';$('roundResults').append(el)}}
 const boardResultsKey=JSON.stringify([state.boards.map(g=>[g.board,g.white,g.black,g.status,g.result]),state.members.map(p=>[p.uid,p.name])]);if($('boardResults')._key!==boardResultsKey){$('boardResults')._key=boardResultsKey;$('boardResults').replaceChildren();for(const g of state.boards){const el=document.createElement('div');const w=state.members.find(p=>p.uid===g.white)?.name||'Player',b=state.members.find(p=>p.uid===g.black)?.name||'Player';el.textContent='Board '+g.board+' · '+w+' / '+b+' · '+(g.status==='finished'?resultName(g.result):'بەردەوامە');$('boardResults').append(el)}}
 if(state.game?.status==='finished')window.offerReview($('roundLabel'),state.game.pgn,state.game.color);else $('quickReplay')?.remove();
 const g=state.game;drawDecision(!!(g?.status==='active'&&g.drawOffer&&g.drawOffer!==g.color),a=>act(a,{round:state.round}));$('match').hidden=!g||state.phase!=='playing'||g.status==='finished';
 if(g&&state.phase==='playing'){
  const changed=!old||old.round!==state.round||!old.game||old.game.color!==g.color;
  if(changed||old?.code!==state.code)flipped=g.color==='b';
  const k=[state.code,state.round,g.fen,g.status,flipped].join(':');
  if(k!==boardKey){boardKey=k;board=new Chess(g.fen);selected=null;promotions=[];pmPromotion=false;renderPromotion();drawBoard();}
  $('myName').textContent=(g.color==='w'?g.whiteName:g.blackName)+' · Team '+state.myTeam;
  $('opponentName').textContent=g.color==='w'?g.blackName:g.whiteName;
  $('gameStatus').textContent=g.status==='finished'?resultName(g.result)+' · '+reasonName(g.reason):g.turn===g.color?'نۆرەی تۆیە':'نۆرەی یاریزانی بەرامبەرە';
  $('draw').textContent=g.drawOffer&&g.drawOffer!==g.color?'پەسەندکردنی یەکسانی':'داوای یەکسانی';$('draw').disabled=g.status!=='active'||g.drawOffer===g.color;$('resign').disabled=g.status!=='active';
 }
 const c=state.chat.map(x=>x.id).join(',');if(c!==chatKey){chatKey=c;const el=$('chat');el.replaceChildren();for(const m of state.chat){const p=document.createElement('p');p.textContent=m.name+': '+m.text;el.append(p)}el.scrollTop=el.scrollHeight}
 if(voiceSession)syncPeers().catch(e=>voiceStatus(e.message));
 updateClocks();
}
function drawBoard(){
 window.installBoardInput?.($('board'),{
  state:()=>({game:state?.game?.status==='active'&&!movePending&&!promotions.length?board:null,mode:'online',side:state?.game?.color,selected,pmFrom,flip:flipped}),
  tap,clear:()=>{clearPM();selected=null;drawBoard()}
 });

 if(!board||!state?.game)return;const visibleBoard=previewBoard||board,g=state.game,targets=selected?board.moves({square:selected,verbose:true}):[];
 const root=$('board'),squares=[],kingState=window.shabandBoardStyle?.kingState?.(visibleBoard);for(let i=0;i<64;i++){const n=flipped?63-i:i,f=n%8,r=Math.floor(n/8),sq='abcdefgh'[f]+(8-r),piece=visibleBoard.get(sq),b=root.children[i]?.dataset.square===sq?root.children[i]:document.createElement('button');b.type='button';const cls=(r+f)%2?'dark':'light';if(b.dataset.square!==sq){b.setAttribute('aria-label',sq);b.dataset.square=sq;}const pieceKey=piece?(window.shabandBoardStyle?.piece(piece.color,piece.type)||piece.color+piece.type):'';if(b._pieceKey!==pieceKey){b._pieceKey=pieceKey;b.replaceChildren();if(piece){const img=document.createElement('img');img.src = window.shabandBoardStyle?.piece(piece.color,piece.type) || ('https://lichess1.org/assets/piece/cburnett/' + piece.color + piece.type.toUpperCase() + '.svg');img.alt=piece.color+piece.type;img.draggable=false;img.onerror=()=>{img.remove();b.textContent=({w:{p:'♙',n:'♘',b:'♗',r:'♖',q:'♕',k:'♔'},b:{p:'♟',n:'♞',b:'♝',r:'♜',q:'♛',k:'♚'}})[piece.color][piece.type]};b.append(img)}}
 const classes=cls+(window.shabandBoardStyle?.kingClass?.(kingState,piece)||'')+(pmFrom===sq||pmQueue.some(m=>m.from===sq||m.to===sq)?' premove':'')+(selected===sq?' selected':'')+(targets.some(m=>m.to===sq)?' target':'');if(b.className!==classes)b.className=classes;const disabled=g.status!=='active';if(b.disabled!==disabled)b.disabled=disabled;if(!b.onclick)b.onclick=()=>tap(sq);squares.push(b)}if(root.children.length!==64||squares.some((b,i)=>root.children[i]!==b))root.replaceChildren(...squares);window.shabandBoardStyle?.paintKing?.(root);
}
function tap(sq){const g=state?.game;if(!gameKey()||!g||movePending||promotions.length)return;if(g.turn!==g.color){tapPM(sq,g);return;}if(pmQueue.length){clearPM();}const moves=selected?board.moves({square:selected,verbose:true}).filter(m=>m.to===sq):[];
 if(moves.length){if(moves.some(m=>m.promotion)){promotions=moves;renderPromotion();return}move(moves[0]);return}
 selected=board.get(sq)?.color===g.color&&selected!==sq?sq:null;drawBoard();
}
function renderPromotion(){const el=$('promotion');el.replaceChildren();el.hidden=!promotions.length;for(const m of promotions){const b=document.createElement('button');b.textContent=({q:'♛',r:'♜',b:'♝',n:'♞'})[m.promotion];b.onclick=()=>pmPromotion?queuePM(m):move(m);el.append(b)}if(promotions.length){const cancel=document.createElement('button');cancel.textContent='×';cancel.onclick=()=>{promotions=[];pmPromotion=false;pmFrom=null;renderPromotion();updatePM();drawBoard()};el.append(cancel)}}
function move(m){void submitMove(m);}
async function submitMove(m){
 const g=state?.game,k=gameKey();if(!k||!g||g.turn!==g.color||movePending)return false;
 const pending={key:k,ply:g.ply,epoch:generation};movePending=pending;
 try{const view=new Chess(board.fen());if(view.move({from:m.from,to:m.to,...(m.promotion?{promotion:m.promotion}:{})}))previewBoard=view;}catch{}
 promotions=[];pmPromotion=false;selected=null;renderPromotion();drawBoard();
 const target=path('move'),input={from:m.from,to:m.to,ply:g.ply,round:state.round,...(m.promotion?{promotion:m.promotion}:{})};
 let success=false;
 try{
  success=await transact(()=>{
   if(gameKey()!==pending.key||state.game.ply!==pending.ply||state.game.turn!==state.game.color||!legalPM(m))throw Error('جووڵەکە چیتر یاسایی نییە');
   return gameTransport(target,input,'move');
  });
  return success;
 }finally{
  if(movePending===pending){movePending=null;previewBoard=null;if(!success)clearPM();drawBoard();drainPM();}
 }
}
function updateClocks(){const g=state?.game;if(!g)return;const elapsed=Math.max(0,state.serverNow-g.turn_started_at+performance.now()-stamp);
 for(const [id,c] of [['myClock',g.color],['opponentClock',g.color==='w'?'b':'w']]){const active=g.status==='active'&&g.turn===c;const ms=(c==='w'?g.white_time_ms:g.black_time_ms)-(active?elapsed:0);const n=Math.max(0,Math.ceil(ms/1000));const el=$(id),label=Math.floor(n/60)+':'+String(n%60).padStart(2,'0');if(el.textContent!==label)el.textContent=label;el.classList.toggle('active',active)}
 if(state.phase==='rest')$('phaseText').textContent='خولی دواتر: '+Math.max(0,Math.ceil((state.nextAt-state.serverNow-performance.now()+stamp)/1000))+' s';
}
setInterval(updateClocks,200);
let stateQueue=Promise.resolve(),writeVersion=0,pollTask=null,pollFailures=0,signal=null,signalKey='',wakePending=false;
function staleView(next){return !!(state&&next?.code===state.code&&Number.isFinite(next.revision)&&Number.isFinite(state.revision)&&(next.revision<state.revision||(next.revision===state.revision&&next.serverNow<state.serverNow)));}
function receiveTurbo(next){if(!state||next?.code!==state.code||next.me!==user?.uid||staleView(next))return;if(busy){wakePending=true;return;}const arena=location.pathname.endsWith('/team-game.html'),playing=next.phase==='playing'&&next.game?.status==='active';if(arena!==playing){location.replace((playing?'team-game.html':'team-battle.html')+'?embedded=1&room='+encodeURIComponent(next.code));return;}render(next);message('');drainPM();}
function gameTransport(target,input,action){return signal?.canCommand()&&['move','draw','acceptDraw','rejectDraw','resign'].includes(action)?signal.command(action,input):api(target,input);}
function syncSignals(){const key=state?.phase==='playing'&&state?.game?.status==='active'?'team-'+state.code:'';if(key===signalKey)return;signal?.close();signal=null;signalKey=key;if(key)signal=connectSignals(key,()=>user.getIdToken(),wakePoll,receiveTurbo);}
window.addEventListener('pagehide',()=>signal?.close());
function pollDelay(){if(pollFailures)return Math.min(10000,1000*2**Math.min(4,pollFailures));if(document.hidden)return 3500;if(signal?.alive())return 2200;const g=state?.game;return g?.status==='active'?(g.turn===g.color?1600:650):1800;}
function schedulePoll(epoch,delay=pollDelay()){if(epoch!==generation)return;clearTimeout(timer);timer=setTimeout(()=>refresh(epoch),delay)}
function wakePoll(){if(!user||!state)return;if(pollTask||busy){wakePending=true;return;}wakePending=false;schedulePoll(generation,0)}
window.addEventListener('online',wakePoll);document.addEventListener('visibilitychange',()=>{if(!document.hidden)wakePoll()});
function transact(fn){const epoch=generation;const task=stateQueue.then(()=>epoch===generation?runTransaction(fn,epoch):false);stateQueue=task.catch(()=>false);return task;}
async function runTransaction(fn,epoch){writeVersion++;busy=true;try{const next=await fn();if(epoch!==generation)return false;if(staleView(next))return true;if(next.left){stopVoice(false);try{sessionStorage.removeItem(key())}catch{}showSetup();message('');return true}try{sessionStorage.setItem(key(),next.code)}catch{}const arena=location.pathname.endsWith('/team-game.html'),playing=next.phase==='playing'&&next.game?.status==='active';if(arena!==playing){location.replace((playing?'team-game.html':'team-battle.html')+'?embedded=1&room='+encodeURIComponent(next.code));return true}render(next);message('');return true}catch(e){if(epoch===generation)message(e.message);return false}finally{if(epoch===generation){busy=false;queueMicrotask(drainPM);if(state&&!pollTask){const pending=wakePending;wakePending=false;schedulePoll(epoch,pending?0:signal?.canCommand()?2200:150)}}}}
async function act(action,input={}){if(!state)return false;const target=path(action);return transact(()=>gameTransport(target,input,action))}
async function refresh(epoch){if(epoch!==generation||pollTask)return;const task={epoch,version:writeVersion,room:state?.code};pollTask=task;try{if(!task.room||busy)return;const started=performance.now(),next=await api('/'+task.room);if(epoch!==generation||task.version!==writeVersion||busy||state?.code!==task.room||staleView(next))return;document.body.dataset.syncRtt=String(Math.round(performance.now()-started));pollFailures=0;if(next.left){stopVoice(false);try{sessionStorage.removeItem(key())}catch{}showSetup();return;}const arena=location.pathname.endsWith('/team-game.html'),playing=next.phase==='playing'&&next.game?.status==='active';if(arena!==playing){location.replace((playing?'team-game.html':'team-battle.html')+'?embedded=1&room='+encodeURIComponent(next.code));return;}render(next);message('');drainPM();}catch(e){if(epoch===generation&&task.version===writeVersion){pollFailures++;message(e.message)}}finally{if(pollTask===task){pollTask=null;if(epoch===generation){const pending=wakePending;wakePending=false;schedulePoll(epoch,pending?0:pollDelay())}}}}
$('create').onclick=()=>transact(()=>api('',{size:+$('size').value,rounds:+$('rounds').value,time:$('time').value,team:$('createTeam').value}));
$('join').onclick=()=>{const c=$('codeInput').value.trim().toUpperCase();if(!/^[A-F0-9]{16}$/.test(c))return message('کۆد هەڵەیە');transact(()=>api('/'+c+'/join',{team:$('joinTeam').value}))};
$('chooseA').onclick=()=>act('team',{team:'A'});$('chooseB').onclick=()=>act('team',{team:'B'});
$('start').onclick=()=>act('start');$('leave').onclick=()=>{if(confirm('لە ژوور دەردەچیت؟'))act('leave')};
function invitationRoom(){if(!state)return null;return {code:state.code,members:state.members.map(p=>p.uid),open:state.phase==='lobby'&&state.members.length<2*state.size};}
$('inviteFriends').onclick=async()=>{try{const current=invitationRoom();if(!current?.open||!current.members.includes(state.me))throw Error('ژووری چاوەڕوانی بەردەست نییە');if(typeof window.parent.shabandOpenInvites!=='function')throw Error('لیستی هاوڕێکان بار نەبوو؛ پەڕەکە نوێ بکەرەوە');await window.parent.shabandOpenInvites('team',current.code,{getRoom:invitationRoom})}catch(e){message(e.message)}};
$('copy').onclick=async()=>{if(!state)return;try{await navigator.clipboard.writeText(new URL('team-battle.html?room='+state.code,location.href).href);message('لینک کۆپی کرا')}catch{message('کۆدی ژوور: '+state.code)}};
$('flip').onclick=()=>{flipped=!flipped;boardKey=[state.code,state.round,state.game.fen,state.game.status,flipped].join(':');drawBoard()};$('draw').onclick=()=>act(state?.game?.drawOffer&&state.game.drawOffer!==state.game.color?'acceptDraw':'draw',{round:state.round});$('resign').onclick=()=>{if(confirm('واز لە یاری دەهێنیت؟'))act('resign',{round:state.round})};
$('pmMode').value=pmPreference;
$('pmMode').onchange=()=>{pmPreference=pmModes.includes($('pmMode').value)?$('pmMode').value:'off';try{localStorage.setItem('shaband-premove',pmPreference)}catch{}clearPM();drawBoard();};
$('pmCancel').onclick=()=>{clearPM();drawBoard();};updatePM();
$('chatForm').onsubmit=async e=>{e.preventDefault();const text=$('message').value.trim();if(text&&await act('chat',{text}))$('message').value=''};
let voiceSession=null,stream=null,peers=new Map(),signalTimer=null,cursor=0,voiceEpoch=0,signalPending=new Map();
const voiceStatus=t=>$('voiceStatus').textContent=t;
function closePeer(uid){const p=peers.get(uid);if(!p)return;peers.delete(uid);p.pc.close();p.audio.remove()}
async function stopVoice(notify=true){voiceEpoch++;clearTimeout(signalTimer);signalTimer=null;for(const uid of [...peers.keys()])closePeer(uid);stream?.getTracks().forEach(t=>t.stop());stream=null;const had=voiceSession;voiceSession=null;cursor=0;signalPending.clear();$('voiceJoin').textContent='🎧 پەیوەندی دەنگی';$('voiceMic').disabled=true;$('voiceMic').textContent='🎙 مایک OFF';voiceStatus('');if(had&&notify&&state&&user)try{await api(path('voice'),{session:null})}catch{}}
async function sendSignal(p,signal){if(!voiceSession||!state?.voiceAllowed||peers.get(p.uid)!==p)return;await api(path('signal'),{to:p.uid,fromSession:voiceSession,toSession:p.session,signal})}
function makePeer(m){if(!voiceSession||!stream)return;const old=peers.get(m.uid);if(old?.session===m.voice)return old;if(old)closePeer(m.uid);
 const pc=new RTCPeerConnection(relayOptions),audio=document.createElement('audio');audio.autoplay=true;audio.playsInline=true;$('remoteAudio').append(audio);
 const p={uid:m.uid,session:m.voice,pc,audio,ice:[],chain:Promise.resolve(),offered:false};peers.set(m.uid,p);stream.getTracks().forEach(t=>pc.addTrack(t,stream));
 pc.ontrack=e=>{audio.srcObject=e.streams[0];audio.play().catch(()=>{audio.controls=true;voiceStatus('بۆ دەنگ کلیک بکە')})};pc.onicecandidate=e=>{if(e.candidate)sendSignal(p,{ice:e.candidate.toJSON()}).catch(console.warn)};pc.onconnectionstatechange=()=>{if(pc.connectionState==='failed')voiceStatus('پەیوەندی دەنگی بە هەندێک یاریزان سەرکەوتوو نەبوو؛ TURN لەوانەیە پێویست بێت')};return p;
}
async function syncPeers(){if(!voiceSession||!state?.voiceAllowed)return;const active=new Map(state.members.filter(m=>m.uid!==state.me&&m.team===state.myTeam&&m.voice).map(m=>[m.uid,m]));for(const [uid,p] of peers)if(!active.has(uid)||active.get(uid).voice!==p.session)closePeer(uid);
 for(const m of active.values()){const p=makePeer(m);if(!p||p.offered||state.me>m.uid)continue;p.offered=true;p.chain=p.chain.then(async()=>{await p.pc.setLocalDescription(await p.pc.createOffer());await sendSignal(p,{sdp:p.pc.localDescription.toJSON()})}).catch(e=>{if(peers.get(p.uid)===p){closePeer(p.uid);voiceStatus(e.message)}})}
}
async function pollSignals(epoch){if(epoch!==voiceEpoch||!voiceSession||!state)return;try{const {signals}=await api(path('signals')+'?after='+cursor);if(epoch!==voiceEpoch)return;for(const s of signals){cursor=Math.max(cursor,s.id);signalPending.set(s.id,{...s,received:Date.now()});}for(const s of signalPending.values()){const m=state.members.find(m=>m.uid===s.sender&&m.team===state.myTeam&&m.voice===s.sender_session);if(!m){if(Date.now()-s.received>12000)signalPending.delete(s.id);continue;}const p=makePeer(m);if(!p)continue;signalPending.delete(s.id);p.chain=p.chain.then(async()=>{const d=s.data;if(d.sdp){await p.pc.setRemoteDescription(d.sdp);for(const i of p.ice.splice(0))await p.pc.addIceCandidate(i);if(d.sdp.type==='offer'){await p.pc.setLocalDescription(await p.pc.createAnswer());await sendSignal(p,{sdp:p.pc.localDescription.toJSON()})}}else if(d.ice){if(p.pc.remoteDescription)await p.pc.addIceCandidate(d.ice);else p.ice.push(d.ice)}}).catch(e=>voiceStatus(e.message))}}catch(e){if(epoch===voiceEpoch)voiceStatus(e.message)}finally{if(epoch===voiceEpoch)signalTimer=setTimeout(()=>pollSignals(epoch),1000)}}
let relayOptions;
$('voiceJoin').onclick=async()=>{if(voiceSession){await stopVoice();return}if(!state?.voiceAllowed)return;const epoch=++voiceEpoch,room=state.code;try{const media=await navigator.mediaDevices.getUserMedia({audio:{echoCancellation:true,noiseSuppression:true},video:false});relayOptions=await window.voiceOptions(user);if(epoch!==voiceEpoch||state?.code!==room||!state.voiceAllowed){media.getTracks().forEach(t=>t.stop());return}stream=media;stream.getAudioTracks().forEach(t=>t.enabled=false);voiceSession=crypto.randomUUID();if(!await act('voice',{session:voiceSession})){await stopVoice(false);return}$('voiceJoin').textContent='🎧 دەرچوون لە دەنگ';$('voiceMic').disabled=false;voiceStatus('مایک داخراوە؛ بۆ قسەکردن چالاکی بکە');pollSignals(epoch)}catch(e){await stopVoice(false);voiceStatus(e.message)}};
$('voiceMic').onclick=()=>{if(!stream||!state?.voiceAllowed)return;const enabled=!stream.getAudioTracks().some(t=>t.enabled);stream.getAudioTracks().forEach(t=>t.enabled=enabled);$('voiceMic').textContent='🎙 مایک '+(enabled?'ON':'OFF')};
window.addEventListener('pagehide',()=>{stopVoice(false)});
async function checkBackend(epoch){
 const el=$('backendInfo');el.hidden=false;el.textContent='پشکنینی سەرڤەر…';
 try{const r=await fetch('https://shaband-api.alisurchi133.workers.dev/health',{cache:'no-store',signal:AbortSignal.timeout(7000)});const d=await r.json();if(epoch!==generation)return;const [major,minor]=String(d.version||'').split('.').map(Number);el.textContent=r.ok&&d.databaseConnected&&(major>3||(major===3&&minor>=9))?'✓ Backend '+d.version:'Backend '+(d.version||'—')+' · پێویستە Deploy ـی 3.9.0 بکرێت.';}catch(e){if(epoch===generation)el.textContent='پەیوەندی بە Backend سەرکەوتوو نەبوو.'}
}
let signingIn=false;
async function signIn(action){
 if(signingIn)return;signingIn=true;$('teamLoginButton').disabled=true;$('teamGoogle').disabled=true;
 try{message('چوونەژوورەوە…');await action();$('teamPassword').value='';}
 catch(e){message(({ 'auth/invalid-credential':'ئیمەیل یان وشەی نهێنی هەڵەیە','auth/popup-blocked':'براوسەر پەنجەرەی Google ڕێگری لێکرد؛ لە پرۆفایل بچۆ ژوورەوە','auth/popup-closed-by-user':'پەنجەرەی چوونەژوورەوە داخرا','auth/network-request-failed':'پەیوەندی ئینتەرنێت بپشکنە'})[e.code]||e.code||e.message);}
 finally{signingIn=false;$('teamLoginButton').disabled=false;$('teamGoogle').disabled=false;}
}
$('teamLoginForm').onsubmit=e=>{e.preventDefault();signIn(()=>auth.email($('teamEmail').value.trim(),$('teamPassword').value));};
$('teamGoogle').onclick=()=>signIn(()=>auth.google());
await auth.ready;
auth.watch(async u=>{
 const epoch=++generation;clearTimeout(timer);pollTask=null;pollFailures=0;writeVersion++;await stopVoice(false);if(epoch!==generation)return;
 user=null;busy=false;$('accountInfo').hidden=true;$('backendInfo').hidden=true;showSetup();$('setup').hidden=true;$('login').hidden=true;$('teamSignIn').hidden=true;
 if(!u||u.isAnonymous){$('login').hidden=false;$('teamSignIn').hidden=false;return message('ئەکاونتی پاشەکەوتکراو نەدۆزرایەوە؛ بە هەمان ئەکاونتەکەت بچۆ ژوورەوە.')}
 message('پشکنینی ئەکاونتەکەت…');
 try{
   let token=await u.getIdTokenResult();
   if(token.claims.email_verified!==true){await u.reload();token=await u.getIdTokenResult(true);}
   if(epoch!==generation||auth.currentUser?.uid!==u.uid)return;
   if(token.claims.email_verified!==true){$('login').hidden=false;return message('چوونەژوورەوە سەرکەوتووە؛ تەنها ئیمەیڵەکەت لە پرۆفایل پشتڕاست بکەرەوە.')}
 }catch(e){if(epoch===generation){$('login').hidden=false;message('پشکنینی ئەکاونت سەرکەوتوو نەبوو: '+(e.code||e.message)+' · پەڕەکە نوێ بکەرەوە')}return}
 user=u;$('setup').hidden=false;$('accountInfo').hidden=false;$('accountInfo').textContent='✓ '+(u.displayName||u.email||'SHABAND');
 void checkBackend(epoch);

 if(typeof Chess==='undefined'){ $('setup').hidden=true;return message('بۆرد بار نەبوو؛ پەڕەکە نوێ بکەرەوە'); }
 message('');const params=new URLSearchParams(location.search),incoming=params.get('room')||params.get('team');if(incoming)$('codeInput').value=incoming.toUpperCase();let saved;try{saved=sessionStorage.getItem(key())}catch{}
 if(/^[A-F0-9]{16}$/.test(saved||'')&&(!incoming||incoming.toUpperCase()===saved)){if(!await transact(()=>api('/'+saved))){try{sessionStorage.removeItem(key())}catch{}}}
 if(epoch===generation)refresh(epoch);
});
