import { Chess } from 'chess.js';
import { initialMatch } from './match-access.mjs';

export function newGame(pair, time, now) {
  const match = initialMatch(pair, time, now);
  return {
    ...match,
    status: 'active',
    turn_started_at: now,
    drawOffer: null,
    reconnectMs: Number(time.split('+')[0])*60+40*match.incrementMs/1000 >= 600 ? 60000 : 30000,
    seen: {},
  };
}

function clockDeadline(match) {
  if (match.status !== 'active') return null;
  return match.turn_started_at + match[match.turn === 'w' ? 'white_time_ms' : 'black_time_ms'];
}

export function reconnectDeadline(match, color) {
  return match.reconnectMs && Number.isFinite(match.seen?.w) && Number.isFinite(match.seen?.b) ? match.seen[color]+match.reconnectMs : Infinity;
}
export function deadline(match) {
  if(match.status!=='active')return null;
  return Math.min(clockDeadline(match),reconnectDeadline(match,'w'),reconnectDeadline(match,'b'));
}
export function heartbeat(match,color,now) {
  if(match.status!=='active'||!match.reconnectMs)return match;
  if(deadline(match)<=now)return expire(match,now);
  return {...match,seen:{...match.seen,[color]:Math.max(now,match.seen?.[color]||0)}};
}
function finish(match, result, reason) {
  return { ...match, status: 'finished', result, reason, drawOffer: null };
}

export function expire(match, now=Date.now()) {
  if(match.status !== "active") return match;
  const w=reconnectDeadline(match,'w'),b=reconnectDeadline(match,'b'),clock=clockDeadline(match);
  if(Math.min(w,b)<clock && Math.min(w,b)<=now){
    const result=w===b?'1/2-1/2':w<b?'0-1':'1-0';
    const active=match.turn==='w'?'white_time_ms':'black_time_ms';
    return finish({...match,[active]:Math.max(0,clock-Math.min(w,b))},result,'disconnect');
  }
  const color = match.turn;
  const board = new Chess(match.fen);
  const opponentHasPiece = board.board().flat().some(piece => piece && piece.type !== 'k' && piece.color !== color);
  return finish({
    ...match,
    [color === 'w' ? 'white_time_ms' : 'black_time_ms']: 0,
  }, opponentHasPiece ? (color === 'w' ? '0-1' : '1-0') : '1/2-1/2', 'timeout');
}

export function play(match, color, action, body, now) {
  if(match.status !== "active") return {match};
  now = Math.max(now, match.turn_started_at);
  const activeClock = match.turn === 'w' ? 'white_time_ms' : 'black_time_ms';
  if(deadline(match)<=now)return {match:expire(match,now)};
  match=heartbeat(match,color,now);
  const remaining = Math.min(match[activeClock], clockDeadline(match) - now);
  if (remaining <= 0) return { match: expire(match,now) };
  if (action === 'acceptDraw' || action === 'rejectDraw') { if (!match.drawOffer || match.drawOffer === color) return { match }; if(action === 'rejectDraw') return {match:{...match,drawOffer:null}}; }
  if (action === 'resign' || action === 'acceptDraw') {
    const result = action === 'acceptDraw' ? '1/2-1/2' : color === 'w' ? '0-1' : '1-0';
    return { match: finish({ ...match, [activeClock]: remaining }, result, action) };
  }
  if (action === 'draw') return { match: match.drawOffer ? match : { ...match, drawOffer: color } };
  if (color !== match.turn) return { error: 'It is not your turn', status: 409 };
  if (body.ply !== match.ply) return { error: 'The board has changed', status: 409 };
  if (![body.from, body.to].every(square => typeof square === 'string' && /^[a-h][1-8]$/.test(square)) ||
      (body.promotion !== undefined && !['q', 'r', 'b', 'n'].includes(body.promotion))) {
    return { error: 'Invalid move' };
  }

  const board = new Chess();
  if (match.pgn) board.loadPgn(match.pgn);
  let move;
  try {
    move = board.move({ from: body.from, to: body.to, promotion: body.promotion });
  } catch {
    return { error: 'Illegal move' };
  }
  let next = {
    ...match,
    fen: board.fen(),
    pgn: board.pgn(),
    ply: match.ply + 1,
    turn: board.turn(),
    turn_started_at: now,
    [activeClock]: remaining + match.incrementMs,
    drawOffer: match.drawOffer === color ? color : null,
  };
  if (board.isCheckmate()) next = finish(next, color === 'w' ? '1-0' : '0-1', 'checkmate');
  else if (board.isDraw()) next = finish(next, '1/2-1/2', 'draw');
  return { match: next, move: { from: move.from, to: move.to, promotion: move.promotion, san: move.san } };
}
