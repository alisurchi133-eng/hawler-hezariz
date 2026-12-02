import { Chess } from 'chess.js';
import { initialMatch } from './match-access.mjs';

export function newGame(pair, time, now) {
  const match = initialMatch(pair, time, now);
  return {
    ...match,
    status: 'active',
    turn_started_at: now,
    drawOffer: null,
  };
}

export function deadline(match) {
  if (match.status !== 'active') return null;
  return match.turn_started_at + match[match.turn === 'w' ? 'white_time_ms' : 'black_time_ms'];
}

function finish(match, result, reason) {
  return { ...match, status: 'finished', result, reason, drawOffer: null };
}

export function expire(match) {
  const color = match.turn;
  const board = new Chess(match.fen);
  const opponentHasPiece = board.board().flat().some(piece => piece && piece.type !== 'k' && piece.color !== color);
  return finish({
    ...match,
    [color === 'w' ? 'white_time_ms' : 'black_time_ms']: 0,
  }, opponentHasPiece ? (color === 'w' ? '0-1' : '1-0') : '1/2-1/2', 'timeout');
}

export function play(match, color, action, body, now) {
  now = Math.max(now, match.turn_started_at);
  const activeClock = match.turn === 'w' ? 'white_time_ms' : 'black_time_ms';
  const remaining = Math.min(match[activeClock], deadline(match) - now);
  if (remaining <= 0) return { match: expire(match) };
  if (action === 'resign' || (action === 'draw' && match.drawOffer && match.drawOffer !== color)) {
    const result = action === 'draw' ? '1/2-1/2' : color === 'w' ? '0-1' : '1-0';
    return { match: finish({ ...match, [activeClock]: remaining }, result, action) };
  }
  if (action === 'draw') return { match: { ...match, drawOffer: color } };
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
