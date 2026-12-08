import { $, clock, signInMessage, swiss, watchUser } from './tournament-api.js?v=375';

const id = new URLSearchParams(location.search).get('match');
const path = '/games/' + encodeURIComponent(id);
const theme = $('theme');
try { theme.value = localStorage.getItem('shaband-board-theme') || 'green'; } catch {}
if (!theme.value) theme.value = 'green';
function applyTheme() { document.documentElement.dataset.boardTheme = theme.value; try { localStorage.setItem('shaband-board-theme', theme.value); } catch {} }
theme.onchange = applyTheme;
applyTheme();
const names = { w: 'سپی', b: 'ڕەش' };
const glyphs = { p: '♟', r: '♜', n: '♞', b: '♝', q: '♛', k: '♚' };
let state, syncedAt, board, selected, promotion, flipped, busy, timer;
let generation = 0;
let moveError = '';
let queued = null, pmFrom = null;
const pmMode = $('pmMode');
try { pmMode.value = localStorage.getItem('shaband-premove') || 'single'; } catch {}
if (!pmMode.value) pmMode.value = 'single';
function clearPM(){ queued = pmFrom = null; }
pmMode.onchange = () => { try { localStorage.setItem('shaband-premove',pmMode.value); } catch {} clearPM(); if(state) renderBoard(); };
$('pmClear').onclick = () => { clearPM(); if(state) renderBoard(); };
function runPM(){
  if(!queued || !canPlay()) return;
  const move = queued; clearPM();
  const legal = board.moves({square:move.from,verbose:true}).find(m=>m.to===move.to && (!m.promotion || m.promotion===move.promotion));
  if(legal) submit('move',{from:legal.from,to:legal.to,...(legal.promotion?{promotion:legal.promotion}:{}),ply:state.ply});
  else renderBoard();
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
    $(position + 'Clock').textContent = clock(remaining - elapsed);
    $(position + 'Clock').classList.toggle('active', active);
    $(position + 'Name').textContent = player.name + ' (' + player.rating + ')';
    $(position + 'Color').textContent = names[color] + (state.color === color ? ' · تۆ' : '');
  }
}
setInterval(renderClocks, 200);

function renderBoard() {
  const targets = selected ? board.moves({ square: selected, verbose: true }) : [];
  const squares = [];
  for (let i = 0; i < 64; i++) {
    const index = flipped ? 63 - i : i;
    const row = Math.floor(index / 8);
    const file = index % 8;
    const square = 'abcdefgh'[file] + (8 - row);
    const piece = board.get(square);
    const button = document.createElement('button');
    button.className = (row + file) % 2 ? 'dark' : 'light';
    button.type = 'button';
    button.dataset.square = square;
    button.setAttribute('aria-label', square);
    if (piece) {
      const img = document.createElement('img');
      img.src = 'https://lichess1.org/assets/piece/cburnett/' + piece.color + piece.type.toUpperCase() + '.svg';
      img.alt = piece.color + piece.type;
      img.draggable = false;
      img.onerror = () => { img.remove(); button.textContent = glyphs[piece.type]; if (piece.color === 'w') button.classList.add('white'); };
      button.append(img);
    }
    if (square === selected) button.classList.add('selected');
    const moves = targets.filter(move => move.to === square);
    if (moves.length) button.classList.add('target');
    if (pmFrom === square || queued?.from === square || queued?.to === square) button.classList.add('pm');
    button.disabled = state.status !== 'active' || busy || !!promotion;
    button.onclick = () => {
      if (!canPlay()) {
        if (state.status !== 'active' || busy || promotion || pmMode.value === 'off') return;
        if (piece?.color === state.color) { pmFrom = pmFrom === square ? null : square; queued = null; }
        else if (pmFrom) {
          let promote = 'q';
          if(board.get(pmFrom)?.type === 'p' && /[18]$/.test(square)){promote=prompt('q / r / b / n','q');if(!['q','r','b','n'].includes(promote))return;}
          queued = {from:pmFrom,to:square,promotion:promote}; pmFrom = null;
        } else clearPM();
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
  $('board').replaceChildren(...squares);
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
function renderStatus() {
  const finished = state.status === 'finished';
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
    board = new Chess(next.fen);
    renderPromotion();
  }
  state = next;
  syncedAt = performance.now();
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
  promotion = selected = null;
  renderPromotion();
  renderBoard();
  renderStatus();
  let failure;
  try {
    const next = await swiss(path + '/' + action, input);
    moveError = '';
    if (active === generation) apply(next);
  } catch (error) {
    failure = error.message;
    moveError = failure;
  } finally {
    if (active === generation) {
      busy = false;
      renderBoard();
      runPM();
      renderStatus();
      if (failure) message(failure);
    }
  }
}

$('flip').onclick = () => { flipped = !flipped; renderBoard(); renderClocks(); };
$('draw').onclick = () => submit('draw');
$('resign').onclick = () => { if (confirm('واز دەهێنیت؟')) submit('resign'); };
watchUser(user => {
  const active = ++generation;
  clearTimeout(timer);
  state = null;
  moveError = '';
  clearPM();
  busy = false;
  $('match').hidden = true;
  if (!user) return message(signInMessage);
  if (!/^SH[0-9]{6}-[0-9]{1,2}-[0-9]{1,2}$/.test(id)) return message('یاری نەدۆزرایەوە');
  if (typeof Chess === 'undefined') return message('بۆردی شەترەنج بار نەبوو');
  async function refresh() {
    try {
      const next = await swiss(path);
      if (active !== generation) return;
      apply(next);
      if (next.status === 'finished') return;
    } catch (error) {
      if (active !== generation) return;
      message(state?.status==='active'?'پەیوەندی پچڕا · Reconnecting…':error.message);
      if (error.status === 404) return;
    }
    if (active === generation) timer = setTimeout(refresh, 1200);
  }
  refresh();
});
