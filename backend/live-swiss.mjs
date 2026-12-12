import {ratingTables,deltaSQL} from "./rating-policy.mjs";
import { standings } from './swiss.mjs';
import { planRound } from './round-plan.mjs';
import { completeRound } from './round-completion.mjs';
import { matchAccess, initialMatch } from './match-access.mjs';
import { finalizedResult } from './match-result.mjs';
import { deadline, expire, newGame, play, heartbeat, reconnectDeadline } from './live-game.mjs';

const phases = new Set(['lobby', 'rest']);
const restOptions = [0, 30, 60, 120, 180, 240, 300];
const codePattern = /^SH[0-9]{6}$/;
const changes = result => result.meta.changes > 0;
const decode = row => row && { ...row, ...JSON.parse(row.data) };
const error = (message, status = 400) => ({ body: { error: message }, status });
const ok = body => ({ body, status: 200 });
const member = (event, uid) => event.members.find(player => player.uid === uid);
const gamesFor = async (db, code, round) => (await db.prepare(`
  SELECT id, round, status, deadline, json_extract(data, '$.white_uid') AS white_uid,
    json_extract(data, '$.black_uid') AS black_uid, json_extract(data, '$.result') AS result
  FROM swiss_games WHERE code = ? AND round <= ? ORDER BY round, id
`).bind(code, round).all()).results;
const getEvent = async (db, code) => decode(await db.prepare('SELECT * FROM swiss_events WHERE code = ?').bind(code).first());
const getGame = async (db, id) => decode(await db.prepare('SELECT * FROM swiss_games WHERE id = ?').bind(id).first());

async function create(db, user, input, now) {
  const { name, capacity, wait, time, rounds, rest, kind } = input;
  if (!['free','paid'].includes(kind)) return error('Invalid entry type');
  const payment = kind === 'paid' ? input.payment : null;
  if (payment) {
    const keys=['first','second','third','women','service'];
    const prizes=payment.prizes;
    if(input.organizerAccepted!==true || !prizes || !keys.every(k=>Number.isInteger(prizes[k]) && prizes[k]>=0 && prizes[k]<=100) || prizes.service<15 || keys.reduce((n,k)=>n+prizes[k],0)!==100) return error('Accept organizer terms and allocate 100% including at least 15% service fee');
  }
  if (kind === 'paid' && (!payment || !Number.isSafeInteger(payment.fee) || payment.fee < 1 || payment.fee > 1000000 || typeof payment.terms !== 'string' || !payment.terms.trim() || payment.terms.length > 2000 || !['qi','fib'].every(k => typeof payment[k] === 'string' && /^[0-9+ -]{5,30}$/.test(payment[k])))) return error('Invalid payment configuration');
  if (typeof name !== 'string' || !name.trim() || name.trim().length > 60 ||
      !Number.isInteger(capacity) || capacity < 2 || capacity > 44 ||
      !Number.isInteger(wait) || wait < 3 || wait > (kind === 'paid' ? 1440 : 20) ||
      !Number.isInteger(rounds) || rounds < 1 || rounds > Math.min(11, capacity % 2 ? capacity : capacity - 1) ||
      !restOptions.includes(rest)) return error('Invalid tournament settings');
  try {
    initialMatch({ white: 'w', black: 'b' }, time);
  } catch {
    return error('Invalid time control');
  }
  const data = {
    name: name.trim(), host: user.uid, organizerEmail:user.email||null, capacity, time, rounds, rest, kind, payment,
    members: [await player(db, user, time)], pending: [], removed: [], winner: null, ledger: [],
  };
  for (let attempt = 0; attempt < 10; attempt++) {
    const code = 'SH' + String(crypto.getRandomValues(new Uint32Array(1))[0] % 1000000).padStart(6, '0');
    const result = await db.prepare(
      "INSERT INTO swiss_events (code, phase, due_at, data) VALUES (?, 'lobby', ?, ?) ON CONFLICT(code) DO NOTHING",
    ).bind(code, now + wait * 60000, JSON.stringify(data)).run();
    if (changes(result)) return ok({ code });
  }
  return error('Could not allocate a tournament code', 503);
}

async function player(db, user, time) {
  await ratingTables(db);
  const [minutes,inc]=time.split('+').map(Number),mode=minutes*60+40*inc>=600?'rapid':minutes*60+40*inc<180?'bullet':'blitz';
  const saved=await db.prepare('SELECT display_name FROM players WHERE uid=?').bind(user.uid).first();
  const rated=await db.prepare('SELECT rating FROM swiss_ratings WHERE uid=? AND mode=?').bind(user.uid,mode).first();
  return { uid:user.uid,name:saved?.display_name||user.name,rating:rated?.rating??1200 };
}

function eventData(event) {
  const { name, host, capacity, time, rounds, rest, kind, payment, members, pending, removed, winner } = event;
  return { name, host, organizerEmail:event.organizerEmail||null, capacity, time, rounds, rest, kind, payment, members, pending, removed, winner, ledger: event.ledger || [] };
}

async function lobbyAction(db, event, user, action, input, now) {
  if (action === 'join' && member(event, user.uid)) return ok({ code: event.code });
  if (event.phase !== 'lobby' || event.due_at <= now) return error('Registration is closed', 409);
  const data = eventData(event);
  const uid = user.uid;
  const record = (id,status) => { const row=data.ledger.find(p=>p.uid===id); if(row){row.status=status;row.updatedAt=now;} };
  if (action === 'join') {
    if (data.removed.includes(uid)) return error('Entry was declined', 403);
    if (data.pending.some(p => p.uid === uid)) return ok({ code: event.code });
    if (data.members.length >= data.capacity || data.pending.length >= 44) return error('Lobby is full', 409);
    const candidate = await player(db, user, data.time);
    if (data.kind === 'paid') {
      if (input.accepted !== true || !['qi','fib'].includes(input.method) || typeof input.reference !== 'string' || !/^[a-zA-Z0-9 -]{4,80}$/.test(input.reference)) return error('Payment reference and accepted terms required');
      if (data.ledger.some(p => p.reference === input.reference.trim().toUpperCase()) || data.pending.some(p => p.paymentReference === input.reference) || data.members.some(p => p.paymentReference === input.reference)) return error('Duplicate payment reference', 409);
      if (typeof input.receipt !== 'string' || !/^data:image\/(jpeg|png|webp);base64,[A-Za-z0-9+/=]+$/.test(input.receipt) || input.receipt.length > 180000) return error('Receipt image required (maximum 130 KB)');
      if (data.pending.reduce((n,p)=>n+(p.receipt?.length||0),0)+input.receipt.length>1400000) return error('Receipt queue full; ask organizer to review pending entries',409);
      candidate.receipt = input.receipt;
      candidate.paymentMethod = input.method;
      candidate.paymentReference = input.reference;
      data.ledger.push({uid,name:candidate.name || uid,method:input.method,reference:input.reference.trim().toUpperCase(),fee:data.payment.fee,status:'pending',createdAt:now});
    }
    data.pending.push(candidate);
  } else if (action === 'leave') {
    if (data.host === uid) return error('The host cannot leave the lobby', 409);
    if (!member(event, uid) && !data.pending.some(p => p.uid === uid)) return ok({ code: event.code });
    record(uid,'refund_review');
    data.members = data.members.filter(p => p.uid !== uid);
    data.pending = data.pending.filter(p => p.uid !== uid);
  } else {
    if (data.host !== uid || input.uid === uid) return error('Host only', 403);
    const candidate = data.pending.find(p => p.uid === input.uid);
    if (action === 'kick' ? !member(event, input.uid) : !candidate) return error('Player unavailable', 409);
    if (action === 'approve') {
      if (data.members.length >= data.capacity) return error('Lobby is full', 409);
      const {receipt, ...approvedCandidate} = candidate;
      data.members.push(approvedCandidate);
      record(input.uid,'approved');
    } else {
      data.members = data.members.filter(p => p.uid !== input.uid);
      data.removed.push(input.uid);
      record(input.uid,'refund_review');
    }
    data.pending = data.pending.filter(p => p.uid !== input.uid);
  }
  const result = await db.prepare(
    "UPDATE swiss_events SET data = ?, revision = revision + 1 WHERE code = ? AND revision = ? AND phase = 'lobby' AND due_at > ?",
  ).bind(JSON.stringify(data), event.code, event.revision, Date.now()).run();
  return changes(result) ? ok({ code: event.code }) : error('Lobby changed, please retry', 409);
}

async function markRefund(db,event,user,input,now) {
  if (!user.isAdmin || event.host !== user.uid || event.kind !== 'paid') return error('Administrator required',403);
  if (typeof input.reference !== 'string' || !/^[a-zA-Z0-9 -]{4,80}$/.test(input.reference)) return error('Refund transaction reference required');
  const data=eventData(event);
  const row=data.ledger.find(p=>p.uid===input.uid && p.status==='refund_review');
  if (!row) return error('Refund review unavailable',409);
  const ref=input.reference.trim().toUpperCase();
  if(data.ledger.some(p=>p.refundReference===ref))return error('Duplicate refund reference',409);
  row.status='refunded';row.refundReference=ref;row.refundedAt=now;row.updatedAt=now;
  const result=await db.prepare('UPDATE swiss_events SET data=?, revision=revision+1 WHERE code=? AND revision=?').bind(JSON.stringify(data),event.code,event.revision).run();
  return changes(result)?ok({code:event.code}):error('Tournament changed, retry',409);
}
const quote=s=>"'"+String(s).replace(/'/g,"''")+"'";
async function saveGame(db, game, next, move, now) {
  const update = db.prepare(
    "UPDATE swiss_games SET data = ?, status = ?, deadline = ?, revision = revision + 1 WHERE id = ? AND revision = ? AND status = 'active'",
  ).bind(JSON.stringify(next), next.status, deadline(next), game.id, game.revision);
  const statements=[];
  if(move)statements.push(db.prepare(`
    INSERT INTO swiss_moves (game_id, ply, played_at, move)
    SELECT id, ?, ?, ? FROM swiss_games WHERE id = ? AND revision = ? AND status = 'active'
  `).bind(next.ply, now, JSON.stringify(move), game.id, game.revision));
  if(next.status==='finished' && next.black_uid && ['1-0','0-1','1/2-1/2'].includes(next.result)){
    await ratingTables(db);
    const event=await getEvent(db,game.code);
    const [minutes,inc]=event.time.split('+').map(Number);
    const mode=minutes*60+40*inc>=600?'rapid':minutes*60+40*inc<180?'bullet':'blitz';
    // The same active revision must authorize every statement in this atomic batch.
    const guard="EXISTS (SELECT 1 FROM swiss_games WHERE id=? AND revision=? AND status='active') AND NOT EXISTS (SELECT 1 FROM swiss_rating_results WHERE game_id=?)";
    const args=[game.id,game.revision,game.id];
    for(const uid of [next.white_uid,next.black_uid])statements.push(db.prepare("INSERT INTO swiss_ratings(uid,mode) SELECT ?,? WHERE "+guard+" ON CONFLICT(uid,mode) DO NOTHING").bind(uid,mode,...args));
    const wr="(SELECT rating FROM swiss_ratings WHERE uid="+quote(next.white_uid)+" AND mode="+quote(mode)+")",br="(SELECT rating FROM swiss_ratings WHERE uid="+quote(next.black_uid)+" AND mode="+quote(mode)+")";
    const w=deltaSQL(wr,br,next.result,'w'),b=deltaSQL(wr,br,next.result,'b');
    const hold=next.result==='1-0'?`(${br}-${wr}>=400)`:next.result==='0-1'?`(${wr}-${br}>=400)`:'0';
    const wd=`MAX(100-${wr},MIN(4000-${wr},${w}))`,bd=`MAX(100-${br},MIN(4000-${br},${b}))`;
    statements.push(db.prepare(`INSERT INTO rating_review(game_id,mode,white_uid,black_uid,white_rating,black_rating,white_delta,black_delta,result,status,created) SELECT ?,?,?,?,${wr},${br},${wd},${bd},?,'pending',? WHERE ${guard} AND ${hold} ON CONFLICT(game_id) DO NOTHING`).bind(game.id,mode,next.white_uid,next.black_uid,next.result,now,...args));
    statements.push(db.prepare(`INSERT INTO swiss_rating_results(game_id,mode,white_uid,black_uid,white_delta,black_delta,created) SELECT ?,?,?,?,${wd},${bd},? WHERE ${guard} AND NOT EXISTS(SELECT 1 FROM rating_review WHERE game_id=?)`).bind(game.id,mode,next.white_uid,next.black_uid,now,...args,game.id));
    for(const [uid,col] of [[next.white_uid,'white_delta'],[next.black_uid,'black_delta']])statements.push(db.prepare(`UPDATE swiss_ratings SET rating=MAX(100,MIN(4000,rating+(SELECT ${col} FROM swiss_rating_results WHERE game_id=?))),games=games+1 WHERE uid=? AND mode=? AND EXISTS(SELECT 1 FROM swiss_games WHERE id=? AND revision=? AND status='active') AND EXISTS(SELECT 1 FROM swiss_rating_results WHERE game_id=?)`).bind(game.id,uid,mode,...args));
  }
  statements.push(update);
  const results=await db.batch(statements);
  return changes(results[results.length-1]);
}

async function startRound(db, event, data, plan, now) {
  const transition = crypto.randomUUID();
  const statements = [db.prepare(`
    UPDATE swiss_events SET phase = 'playing', round = ?, due_at = NULL, data = ?, transition = ?, revision = revision + 1
    WHERE code = ? AND revision = ?
  `).bind(plan.round, JSON.stringify(data), transition, event.code, event.revision)];
  const matches = plan.pairs.map(pair => newGame(pair, data.time, now));
  if (plan.bye) matches.push({ white_uid: plan.bye, black_uid: null, status: 'finished', result: 'bye' });
  for (const [index, match] of matches.entries()) {
    statements.push(db.prepare(`
      INSERT INTO swiss_games (id, code, round, status, deadline, data)
      SELECT ?, code, round, ?, ?, ? FROM swiss_events WHERE code = ? AND transition = ?
    `).bind(`${event.code}-${plan.round}-${index + 1}`, match.status, deadline(match), JSON.stringify(match), event.code, transition));
  }
  await db.batch(statements);
}

export async function advance(db, code, now = Date.now()) {
  // A zero-rest transition can complete a round and start the next one in one call.
  for (let step = 0; step < 3; step++) {
    const event = await getEvent(db, code);
    if (!event || (!phases.has(event.phase) && event.phase !== 'playing')) return event;
    const data = eventData(event);

    if (phases.has(event.phase)) {
      if (now < event.due_at) return event;
      if (event.phase === 'lobby') {
        for (const row of data.ledger) if (row.status === 'pending' || (data.members.length < 2 && row.status === 'approved')) {row.status='refund_review';row.updatedAt=now;}
        data.pending = [];
        if (data.members.length < 2) {
          await setPhase(db, event, 'cancelled', null, { ...data, rounds: event.rounds });
          continue;
        }
      }
      const games = event.round ? await gamesFor(db, code, event.round) : [];
      const plan = planRound({
        players: data.members, results: games.map(finalizedResult), currentRound: event.round,
        totalRounds: data.rounds, deadlineMs: event.due_at, restUntilMs: event.due_at,
      }, now);
      await startRound(db, event, data, plan, Date.now());
      return getEvent(db, code);
    }

    const games = await gamesFor(db, code, event.round);
    const current = games.filter(game => game.round === event.round);
    const expired = current.filter(game => game.status === 'active' && game.deadline <= now);
    if (expired.length) {
      await Promise.all(expired.map(async ({ id }) => {
        const game = await getGame(db, id);
        if (game.status === 'active' && game.deadline <= now) {
          await saveGame(db, game, expire(game, now), null, now);
        }
      }));
      continue;
    }
    if (current.some(game => game.status === 'active')) return event;
    const completion = completeRound({
      players: data.members, previousResults: games.filter(game => game.round < event.round).map(finalizedResult),
      matches: current, currentRound: event.round, totalRounds: data.rounds, restSeconds: data.rest,
    }, now);
    data.winner = completion.winner ?? null;
    await setPhase(db, event, completion.status, completion.restUntilMs ?? null, data);
  }
  return getEvent(db, code);
}

function setPhase(db, event, phase, dueAt, data) {
  return db.prepare(`
    UPDATE swiss_events SET phase = ?, due_at = ?, data = ?, revision = revision + 1
    WHERE code = ? AND revision = ?
  `).bind(phase, dueAt, JSON.stringify(data), event.code, event.revision).run();
}

export async function advanceScheduled(db, now = Date.now()) {
  const { results } = await db.prepare(`
    SELECT code FROM swiss_events WHERE phase IN ('lobby', 'rest') AND due_at <= ?
    UNION
    SELECT code FROM swiss_games WHERE status = 'active' AND deadline <= ?
    UNION
    SELECT e.code FROM swiss_events e WHERE e.phase = 'playing' AND NOT EXISTS (
      SELECT 1 FROM swiss_games g WHERE g.code = e.code AND g.round = e.round AND g.status = 'active'
    )
    LIMIT 40
  `).bind(now, now).all();
  const failures = [];
  for (const { code } of results) {
    try {
      await advance(db, code, now);
    } catch (error) {
      failures.push(error);
      console.error('Swiss scheduled update failed for', code, error);
    }
  }
  if (failures.length) throw new AggregateError(failures, 'Swiss scheduled updates failed');
}

async function view(db, event, user) {
  const approved = Boolean(member(event, user.uid));
  const pending = event.pending.some(p => p.uid === user.uid);
  const removed = event.removed.includes(user.uid);
  if (!approved && !pending && !removed) return error('Tournament unavailable', 404);
  const { code, name, host, capacity, time, rounds, round, phase, winner } = event;
  const data = { code, name, host, capacity, time, rounds, round, phase, winner, prizes:event.payment?.prizes || null, readyAt: event.due_at, serverNow: Date.now(), approved, pending, removed };
  if (!approved) return ok(data);
  data.members = event.members.map(({paymentReference, paymentMethod, receipt, ...p}) => p);
  if (host === user.uid) data.requests = event.pending;
  if (host === user.uid && event.kind === 'paid') {data.paymentLedger=event.ledger || [];data.approvedTotal=data.paymentLedger.filter(p=>p.status==='approved').reduce((sum,p)=>sum+p.fee,0);}
  if (!round) return ok(data);

  const games = await gamesFor(db, code, round);
  const finished = games.filter(game => game.status === 'finished');
  data.standings = standings(event.members, finished.map(finalizedResult))
    .map(({ uid, name, points, buchholz, byes }, i) => ({ uid, name, points, buchholz, byes, rank: i + 1 }));
  const current = games.find(game => game.round === round && [game.white_uid, game.black_uid].includes(user.uid));
  if (current) data.assignment = current.black_uid ? { id: current.id, result: current.result } : { bye: true };
  return ok(data);
}

function publicPlayer(p) { return p ? {uid:p.uid,name:p.name,rating:p.rating} : null; }
function gameView(game, user, event) {
  const access = matchAccess(game, user.uid);
  return ok({
    ...access, revision: game.revision, code: game.code, round: game.round, serverNow: Date.now(), reason: game.reason,
    drawOffer: game.drawOffer, reconnectMs:game.reconnectMs||null,
    reconnectUntil:{w:Number.isFinite(reconnectDeadline(game,'w'))?reconnectDeadline(game,'w'):null,b:Number.isFinite(reconnectDeadline(game,'b'))?reconnectDeadline(game,'b'):null},
    white: publicPlayer(member(event, game.white_uid)), black: publicPlayer(member(event, game.black_uid)),
  });
}

export async function liveSwiss(request, db, user, path) {
  const now = Date.now();
  const input = request.method === 'POST' ? await request.json().catch(() => null) : {};
  if (!input || typeof input !== 'object' || Array.isArray(input)) return error('Invalid JSON');
  const [resource, id, action, extra] = path.slice(1).split('/');
  if (extra !== undefined) return error('Endpoint not found', 404);
  await db.prepare("CREATE TABLE IF NOT EXISTS swiss_moderation (uid TEXT PRIMARY KEY, banned INTEGER NOT NULL DEFAULT 0, warning TEXT, updated_at INTEGER NOT NULL)").run();
  const moderation=await db.prepare("SELECT banned,warning FROM swiss_moderation WHERE uid=?").bind(user.uid).first();
  if(resource==='moderation' && request.method==='GET' && id===undefined)return ok({banned:Boolean(moderation?.banned),warning:moderation?.warning||null});
  if(resource==='moderation' && request.method==='POST' && id===undefined){
    if(!user.isAdmin)return error('Administrator required',403);
    if(typeof input.uid!=='string'||!input.uid||input.uid.length>128||input.uid===user.uid||!['warn','ban','unban'].includes(input.action))return error('Invalid moderation action');
    const reason=typeof input.reason==='string'?input.reason.trim().slice(0,500):'';
    if(input.action==='warn'&&!reason)return error('Warning text required');
    await db.prepare("INSERT INTO swiss_moderation(uid,banned,warning,updated_at) VALUES(?,?,?,?) ON CONFLICT(uid) DO UPDATE SET banned=CASE WHEN ?='warn' THEN swiss_moderation.banned ELSE excluded.banned END,warning=COALESCE(excluded.warning,swiss_moderation.warning),updated_at=excluded.updated_at").bind(input.uid,input.action==='ban'?1:0,reason||null,now,input.action).run();
    return ok({updated:true});
  }
  if(resource==='rating' && request.method==='GET' && id===undefined){
    await ratingTables(db);
    const {results}=await db.prepare('SELECT mode,rating,games FROM swiss_ratings WHERE uid=? ORDER BY mode').bind(user.uid).all();
    return ok({ratings:results});
  }
  // Completed game records are read only and scoped to their participants.
  if(resource==='history' && request.method==='GET' && id===undefined){
    const {results}=await db.prepare(`SELECT g.id,g.code,g.round,
      json_extract(g.data,'$.white_uid') AS white,
      json_extract(g.data,'$.black_uid') AS black,
      json_extract(g.data,'$.result') AS result,
      json_extract(g.data,'$.reason') AS reason,
      json_extract(g.data,'$.pgn') AS pgn,
      json_extract(e.data,'$.name') AS name,
      json_extract(e.data,'$.time') AS time
      FROM swiss_games g JOIN swiss_events e ON e.code=g.code
      WHERE g.status='finished' AND json_extract(g.data,'$.black_uid') IS NOT NULL
      AND (json_extract(g.data,'$.white_uid')=? OR json_extract(g.data,'$.black_uid')=?)
      ORDER BY g.rowid DESC LIMIT 50`).bind(user.uid,user.uid).all();
    return ok({games:results});
  }
  if(resource==='fair-play' && id===undefined && ['GET','POST'].includes(request.method)){
    await db.prepare("CREATE TABLE IF NOT EXISTS swiss_reports (game_id TEXT NOT NULL, reporter TEXT NOT NULL, target TEXT NOT NULL, reason TEXT NOT NULL, created INTEGER NOT NULL, PRIMARY KEY(game_id,reporter))").run();
    if(request.method==='GET'){
      if(!user.isAdmin)return error('Administrator required',403);
      const {results}=await db.prepare(`SELECT r.game_id,r.reporter,r.target,r.reason,r.created,json_extract(g.data,'$.white_uid') AS white,json_extract(g.data,'$.black_uid') AS black,json_extract(g.data,'$.pgn') AS pgn FROM swiss_reports r JOIN swiss_games g ON g.id=r.game_id ORDER BY r.created DESC LIMIT 100`).all();
      return ok({reports:results});
    }
    if(typeof input.gameId!=='string'||!/^SH[0-9]{6}-[0-9]{1,2}-[0-9]{1,2}$/.test(input.gameId)||!['cheating','abuse','other'].includes(input.reason))return error('Invalid report');
    const game=await getGame(db,input.gameId);
    if(!game?.black_uid||game.status!=='finished'||![game.white_uid,game.black_uid].includes(user.uid))return error('Match unavailable',404);
    const target=game.white_uid===user.uid?game.black_uid:game.white_uid;
    await db.prepare('INSERT INTO swiss_reports(game_id,reporter,target,reason,created) VALUES(?,?,?,?,?) ON CONFLICT(game_id,reporter) DO NOTHING').bind(input.gameId,user.uid,target,input.reason,now).run();
    return ok({recorded:true});
  }
  if(moderation?.banned&&!user.isAdmin)return error('Tournament access suspended',403);
  if (resource === 'organizer-events' && request.method==='GET' && id===undefined) {
    if(!user.isAdmin)return error('Administrator required',403);
    const {results}=await db.prepare("SELECT code,phase,due_at,json_extract(data,'$.name') AS name,json_extract(data,'$.host') AS host,COALESCE((SELECT json_extract(m.value,'$.name') FROM json_each(swiss_events.data,'$.members') m WHERE json_extract(m.value,'$.uid')=json_extract(swiss_events.data,'$.host') LIMIT 1),'') AS organizerName,json_extract(data,'$.organizerEmail') AS organizerEmail,json_extract(data,'$.kind') AS kind,json_extract(data,'$.payment.prizes') AS prizes FROM swiss_events ORDER BY rowid DESC LIMIT 100").all();
    return ok({events:results});
  }
  if (resource === 'events') {
    if (request.method === 'POST' && id === undefined) return create(db, user, input, now);
    if (!codePattern.test(id)) return error('Tournament unavailable', 404);
    const event = await advance(db, id, now);
    if (!event) return error('Tournament unavailable', 404);
    if (request.method === 'GET' && action === 'entry' && event.phase === 'lobby') return ok({name:event.name,kind:event.kind || 'free',payment:event.payment || null});
    if (request.method === 'GET' && action === undefined) return view(db, event, user);
    if (request.method === 'POST' && action === 'refund') return markRefund(db,event,user,input,now);
    if (request.method === 'POST' && ['join', 'leave', 'approve', 'reject', 'kick'].includes(action)) {
      return lobbyAction(db, event, user, action, input, now);
    }
  }
  if (resource === 'games' && /^SH[0-9]{6}-[0-9]{1,2}-[0-9]{1,2}$/.test(id)) {
    let game = await getGame(db, id);
    if (!game?.black_uid || ![game.white_uid, game.black_uid].includes(user.uid)) return error('Match unavailable', 404);
    let event = await getEvent(db, game.code);
    if (request.method === 'GET' && action === undefined) {
      if (game.status === 'active' && game.deadline <= now) {
        event = await advance(db, game.code, now);
        game = await getGame(db, id);
      }
      const color=matchAccess(game,user.uid).color;
      if(game.status==='active'&&game.reconnectMs&&now-(game.seen?.[color]||0)>=3000){
        const {data,revision,id:gameId,code,round,deadline:previousDeadline,...next}=heartbeat(game,color,now);
        await saveGame(db,game,next,null,now);
        game=await getGame(db,id);
      }
      return gameView(game, user, event);
    }
    if (request.method === 'POST' && ['move', 'resign', 'draw','acceptDraw','rejectDraw'].includes(action)) {
      if (game.status !== 'active') return error('Match is finished', 409);
      const outcome = play(game, matchAccess(game, user.uid).color, action, input, now);
      if (outcome.error) return error(outcome.error, outcome.status);
      // Persist only game data. Keep the row's identity and revision in SQL.
      const { data, revision, id: gameId, code, round, deadline: previousDeadline, ...next } = outcome.match;
      if (!await saveGame(db, game, next, outcome.move, now)) return error('Match changed, please retry', 409);
      if (next.status === 'finished') event = await advance(db, game.code);
      return gameView({ ...game, ...next, revision: game.revision + 1 }, user, event);
    }
  }
  return error('Endpoint not found', 404);
}
