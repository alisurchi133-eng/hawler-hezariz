import {connectSignals} from './realtime-v487.js';
import { $, clock, signInMessage, swiss, watchUser } from './tournament-api.js?v=375';

const id = new URLSearchParams(location.search).get('match');
const path = '/games/' + encodeURIComponent(id);
window.shabandBoardStyle?.add($('matchMenu'));
const names = { w: 'سپی', b: 'ڕەش' };
const glyphs = { p: '♟', r: '♜', n: '♞', b: '♝', q: '♛', k: '♚' };
let state, syncedAt, board, selected, promotion, flipped, busy, timer, previewBoard=null;
let generation = 0,signal=null;
window.addEventListener('pagehide',()=>signal?.close());
let moveError = '';
let queued = [], pmFrom = null;
const pmMode = $('pmMode');
try { pmMode.value = localStorage.getItem('shaband-premove') || 'single'; } catch {}
if (!pmMode.value) pmMode.value = 'single';
function shProjectPM(board,color,queue){const own={};for(const f of 'abcdefgh')for(let n=1;n<=8;n++){const sq=f+n,p=board.get(sq);if(p?.color===color)own[sq]={...p};}for(const m of queue){const p=own[m.from];if(!p||own[m.to])continue;delete own[m.from];own[m.to]={...p,type:p.type==='p'&&m.promotion?m.promotion:p.type};if(p.type==='k'&&m.from==='e'+(color==='w'?'1':'8')&&['c','g'].includes(m.to[0])&&m.to[1]===m.from[1]){const r=m.from[1],from=(m.to[0]==='g'?'h':'a')+r,to=(m.to[0]==='g'?'f':'d')+r;if(own[from]?.type==='r'&&!own[to]){own[to]=own[from];delete own[from];}}}return own;}
function shLegalPM(board,m){return board.moves({square:m.from,verbose:true}).find(x=>x.to===m.to&&(!x.promotion||x.promotion===(m.promotion||'q')));}
function clearPM(){ queued = []; pmFrom = null; }
pmMode.onchange = () => { try { localStorage.setItem('shaband-premove',pmMode.value); } catch {} clearPM(); if(state) renderBoard(); };
$('pmClear').onclick = () => { clearPM(); if(state) renderBoard(); };
function runPM(){
  if(!queued.length || !canPlay()) return;
  if(pmMode.value==='off'){clearPM();return;}
  const move = queued.shift(); pmFrom=null;
  const legal = shLegalPM(board,move);
  if(legal) submit('move',{from:legal.from,to:legal.to,...(legal.promotion?{promotion:legal.promotion}:{}),ply:state.ply});
  else {clearPM();renderBoard();}
}
const message = text => { $('status').textContent = text; };
const canPlay = () => state?.status === 'active' && state.color === state.turn && !busy && !promotion;

function renderClocks() {
  if (!state) return;
  const top = flipped ? 'w' : 'b';
  for (const [position, color] of [['top', top], ['bottom', top === 'w' ? 'b' : 'w']]) {
    const active = state.status === 'active' && state.turn === color;
    const player = color === 'w' ? state.white : state.black;
    const remaining = color === 'w' ? state.whiteTimeMs : state.blackTimeMs;
    const elapsed = active ? Math.max(0, state.serverNow - state.turnStartedAt) + performance.now() - syncedAt : 0;
    const clockEl=$(position+'Clock'),label=clock(remaining-elapsed);if(clockEl.textContent!==label)clockEl.textContent=label;
    $(position + 'Clock').classList.toggle('active', active);
    const nameEl=$(position+'Name'),nameText=player.name+' ('+player.rating+')';if(nameEl.textContent!==nameText)nameEl.textContent=nameText;
    const colorEl=$(position+'Color'),colorText=names[color]+(state.color===color?' · تۆ':'');if(colorEl.textContent!==colorText)colorEl.textContent=colorText;
  }
}
setInterval(renderClocks, 200);

function renderBoard() {
  window.installBoardInput?.($('board'),{
    state:()=>({game:state?.status==='active'&&!busy&&!promotion?board:null,mode:'online',side:state?.color,selected,pmFrom,flip:flipped}),
    tap:square=>$('board').querySelector('[data-square="'+square+'"]')?.onclick?.(),
    clear:()=>{clearPM();selected=null;renderBoard()}
  });

  const visibleBoard=previewBoard||board;
  const targets = selected ? board.moves({ square: selected, verbose: true }) : [];
  const root = $('board'), squares = [], kingState=window.shabandBoardStyle?.kingState?.(visibleBoard);
  for (let i = 0; i < 64; i++) {
    const index = flipped ? 63 - i : i;
    const row = Math.floor(index / 8);
    const file = index % 8;
    const square = 'abcdefgh'[file] + (8 - row);
    const piece = visibleBoard.get(square);
    const button = root.children[i]?.dataset.square===square?root.children[i]:document.createElement('button');
    const baseClass = (row + file) % 2 ? 'dark' : 'light';
    button.type = 'button';
    if(button.dataset.square!==square){button.dataset.square=square;button.setAttribute('aria-label',square);}
    const pieceKey=piece?(window.shabandBoardStyle?.piece(piece.color,piece.type)||piece.color+piece.type):'';
    if(button._pieceKey!==pieceKey){button._pieceKey=pieceKey;button.replaceChildren();if(piece){
      const img = document.createElement('img');
      img.src = window.shabandBoardStyle?.piece(piece.color,piece.type) || ('https://lichess1.org/assets/piece/cburnett/' + piece.color + piece.type.toUpperCase() + '.svg');
      img.alt = piece.color + piece.type;
      img.draggable = false;
      img.onerror = () => { img.remove(); button.textContent = glyphs[piece.type]; if (piece.color === 'w') button.classList.add('white'); };
      button.append(img);
    }}
    const classes=baseClass+(window.shabandBoardStyle?.kingClass?.(kingState,piece)||'')+(square===selected?' selected':'')+(targets.some(m=>m.to===square)?' target':'')+(pmFrom===square||queued.some(m=>m.from===square||m.to===square)?' pm':'')+(button.classList.contains('white')&&!button.querySelector('img')&&piece?.color==='w'?' white':'');
    if(button.className!==classes)button.className=classes;
    const disabled=state.status!=='active'||busy||!!promotion;if(button.disabled!==disabled)button.disabled=disabled;
    button.onclick = () => {
      if (!canPlay()) {
        if (state.status !== 'active' || busy || promotion || pmMode.value === 'off') return;
        const own=shProjectPM(board,state.color,pmMode.value==='single'?[]:queued);
        if(own[square]){if(pmMode.value==='single'&&queued.length){clearPM();if(piece?.color!==state.color){renderBoard();return;}}pmFrom=pmFrom===square?null:square;}
        else if(pmFrom){
          let promote;
          if(own[pmFrom]?.type==='p'&&square[1]===(state.color==='w'?'8':'1')){promote=prompt('q / r / b / n','q');if(!['q','r','b','n'].includes(promote))return;}
          if(pmMode.value==='single')queued=[];
          if(queued.length<5)queued.push({from:pmFrom,to:square,...(promote?{promotion:promote}:{})});pmFrom=null;
        }else clearPM();
        renderBoard(); return;
      }
      moveError = '';
      const legalMoves = selected ? board.moves({square:selected,verbose:true}).filter(m=>m.to===square) : [];
      if (legalMoves.some(move => move.promotion)) {
        promotion = legalMoves;
        renderPromotion();
      } else if (legalMoves.length) {
        submit('move', { from: selected, to: square, ply: state.ply });
      } else {
        selected = piece?.color === state.color && square !== selected ? square : null;
      }
      if (!busy) renderBoard();
    };
    squares.push(button);
  }
  if(root.children.length!==64||squares.some((b,i)=>root.children[i]!==b))root.replaceChildren(...squares);window.shabandBoardStyle?.paintKing?.(root);
}

function renderPromotion() {
  $('promotion').hidden = !promotion;
  $('promotion').replaceChildren();
  if (!promotion) return;
  for (const { from, to, promotion: piece } of promotion) {
    const button = document.createElement('button');
    button.textContent = glyphs[piece];
    button.setAttribute('aria-label', piece);
    button.onclick = () => submit('move', { from, to, promotion: piece, ply: state.ply });
    $('promotion').append(button);
  }
  const cancel = document.createElement('button');
  cancel.textContent = 'هەڵوەشاندنەوە';
  cancel.onclick = () => {
    promotion = null;
    renderPromotion();
    renderBoard();
  };
  $('promotion').append(cancel);
}

const results = { '1-0': 'سپی براوەیە', '0-1': 'ڕەش براوەیە', '1/2-1/2': 'یەکسانی' };
const reasons = { disconnect: 'مۆڵەتی گەڕانەوە تەواو بوو', timeout: 'کات تەواو بوو', checkmate: 'شابەند', resign: 'وازهێنان', draw: 'یەکسانی' };
function drawDecision(incoming,send){let p=document.getElementById('shDrawDecision');if(!p){p=document.createElement('section');p.id='shDrawDecision';p.style.cssText='position:fixed;z-index:1900;bottom:calc(var(--bar-bottom,20px) + var(--bar-height,60px) + 12px);left:50%;transform:translateX(-50%);width:min(340px,92vw);padding:12px;background:#153126;border:1px solid #b39552;border-radius:15px;color:white;text-align:center';const label=document.createElement('p');label.textContent='داوای یەکسانی';p.append(label);for(const [a,t] of [['acceptDraw','قبوڵکردن'],['rejectDraw','ڕەتکردنەوە']]){const b=document.createElement('button');b.textContent=t;b.onclick=()=>send(a);p.append(b)}document.body.append(p)}p.hidden=!incoming;}
function renderStatus() {
  const finished = state.status === 'finished';
  document.body.classList.toggle('tournament-finished',finished);
  drawDecision(!finished&&!!state.drawOffer&&state.drawOffer!==state.color,a=>submit(a));
  $('draw').hidden = $('resign').hidden = finished;
  $('resign').disabled = busy;
  $('draw').disabled = busy || state.drawOffer === state.color;
  $('draw').textContent = state.drawOffer && state.drawOffer !== state.color ? 'پەسەندکردنی یەکسانی' : 'داوای یەکسانی';
  $('next').hidden = !finished;
  message(finished ? results[state.result] + ' · ' + reasons[state.reason] :
    (state.color === state.turn ? 'نۆرەی تۆیە' : 'نۆرەی یاریزانی بەرامبەرە') +
    (moveError ? ' · ' + moveError : '') + (board.in_check() ? ' · شاپەنگ' : '') + (state.drawOffer === state.color ? ' · داوای یەکسانی نێردرا' : ''));
}

function apply(next) {
  if (state && (next.revision < state.revision ||
      (next.revision === state.revision && next.serverNow < state.serverNow))) return;
  const changed = !state || next.revision !== state.revision;
  if (!state) {
    flipped = next.color === 'b';
    $('heading').textContent = 'خول ' + next.round;
    $('back').href = $('next').href = 'tournament.html?tournament=' + encodeURIComponent(next.code);
    $('match').hidden = false;
  }
  if (!state || next.ply !== state.ply || next.status !== state.status) {
    selected = promotion = null;
    previewBoard=null;
    board = new Chess(next.fen);
    renderPromotion();
  }
  state = next;
  syncedAt = performance.now()-(signal?.displayDelay?.()||0);
  if (state.status === 'finished') clearPM();
  if (changed) renderBoard();
  renderStatus();
  renderClocks();
  runPM();
  if (state.status === 'finished') {
    const destination = $('next').href;
    setTimeout(() => { if (state?.status === 'finished') location.replace(destination); }, 2500);
  }
}

async function submit(action, input = {}) {
  if (busy || state.status !== 'active') return;
  const active = generation;
  busy = true;
  if(action==='move'){try{const view=new Chess(board.fen());if(view.move({from:input.from,to:input.to,...(input.promotion?{promotion:input.promotion}:{})}))previewBoard=view;}catch{}}
  promotion = selected = null;
  renderPromotion();
  renderBoard();
  renderStatus();
  let failure;
  try {
    const next = await (signal?.canCommand()?signal.command(action,input):swiss(path + '/' + action, input));
    moveError = '';
    if (active === generation) apply(next);
  } catch (error) {
    failure = error.message;
    moveError = failure;
    clearPM();
  } finally {
    if (active === generation) {
      busy = false;
      previewBoard=null;
      renderBoard();
      runPM();
      renderStatus();
      if (failure) message(failure);
    }
  }
}

$('flip').onclick = () => { flipped = !flipped; renderBoard(); renderClocks(); };
$('draw').onclick = () => submit(state?.drawOffer&&state.drawOffer!==state.color?'acceptDraw':'draw');
$('resign').onclick = () => { if (confirm('واز دەهێنیت؟')) submit('resign'); };
watchUser(user => {
  const active = ++generation;
  signal?.close();signal=null;clearTimeout(timer);
  state = null;
  previewBoard=null;
  moveError = '';
  clearPM();
  busy = false;
  $('match').hidden = true;
  if (!user) return message(signInMessage);
  if (!/^SH[0-9]{6}-[0-9]{1,2}-[0-9]{1,2}$/.test(id)) return message('یاری نەدۆزرایەوە');
  if (typeof Chess === 'undefined') return message('بۆردی شەترەنج بار نەبوو');
  let polling=false,failures=0,wakePending=false;const delay=()=>failures?Math.min(10000,1000*2**Math.min(failures,4)):document.hidden?3500:signal?.alive()?2200:state?.status==='active'&&state.turn!==state.color?650:1600;
  const wake=()=>{if(active!==generation){window.removeEventListener('online',wake);document.removeEventListener('visibilitychange',visible);return;}if(failures===Infinity||state?.status==='finished')return;if(polling||busy){wakePending=true;return;}wakePending=false;clearTimeout(timer);timer=setTimeout(refresh,0)};
  window.addEventListener('online',wake);const visible=()=>{if(!document.hidden)wake()};document.addEventListener('visibilitychange',visible);
  async function refresh() {
    if(active!==generation||polling)return;polling=true;
    try {
      if(busy)return;
      const started=performance.now();
      const next = await swiss(path);
      if (active !== generation) return;
      if(busy)return;failures=0;document.body.dataset.syncRtt=String(Math.round(performance.now()-started));apply(next);
      if(next.status==='active'&&!signal)signal=connectSignals('swiss-'+id,()=>user.getIdToken(),wake,next=>{if(active!==generation)return;if(busy){wakePending=true;return;}apply(next);if(state?.status==='finished'){signal?.close();signal=null;clearTimeout(timer);}});
      if (next.status === 'finished'){signal?.close();signal=null;return;}
    } catch (error) {
      if (active !== generation) return;
      failures++;message(state?.status==='active'?'پەیوەندی پچڕا · Reconnecting…':error.message);
      if(error.status===404){failures=Infinity;return;}
    } finally {polling=false;if(active===generation&&state?.status!=='finished'&&failures!==Infinity){const pending=wakePending;wakePending=false;timer=setTimeout(refresh,pending?0:delay());}else{window.removeEventListener('online',wake);document.removeEventListener('visibilitychange',visible);}}
  }
  refresh();
});
