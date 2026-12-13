import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import test from 'node:test';
import { Miniflare, convertV4MiniflareOptions } from 'miniflare';
import worker from './worker.mjs';
import {GameSignals} from './realtime.mjs';
import {decodeState} from './state-delta.mjs';
function socketFor(uid,key){return {attachment:{uid,key,protocol:'shaband.v2',expires:Date.now()+300000,lastCommand:0},messages:[],deserializeAttachment(){return this.attachment},serializeAttachment(a){this.attachment=a},send(s){this.messages.push(JSON.parse(s))},close(){}}}


const jwks = 'https://www.googleapis.com/service_accounts/v1/jwk/securetoken@system.gserviceaccount.com';
const project = 'swiss-test';
const prefix = '/api/swiss/live';

test('Worker and D1 run authenticated Swiss matches to completion', async t => {
  const runtime = new Miniflare(convertV4MiniflareOptions({
    modules: true,
    script: 'export default {}',
    d1Databases: ['DB'],
  }));
  t.after(() => runtime.dispose());
  const { DB } = await runtime.getBindings();
  await DB.prepare('CREATE TABLE players (uid TEXT PRIMARY KEY, display_name TEXT, rating INTEGER, games_played INTEGER)').run();
  const migration = await readFile(new URL('./migrations/0001_live_swiss.sql', import.meta.url), 'utf8');
  await DB.batch(migration.split(';').filter(sql => sql.trim()).map(sql => DB.prepare(sql)));

  const algorithm = { name: 'RSASSA-PKCS1-v1_5', hash: 'SHA-256', publicExponent: new Uint8Array([1, 0, 1]), modulusLength: 2048 };
  const { privateKey, publicKey } = await crypto.subtle.generateKey(algorithm, true, ['sign', 'verify']);
  const jwk = { ...await crypto.subtle.exportKey('jwk', publicKey), kid: 'test' };
  const realFetch = globalThis.fetch;
  globalThis.fetch = (request, ...args) => request === jwks ?
    Promise.resolve(Response.json({ keys: [jwk] }, { headers: { 'Cache-Control': 'max-age=30' } })) :
    realFetch(request, ...args);
  t.after(() => { globalThis.fetch = realFetch; });
  const now = Math.floor(Date.now() / 1000);
  const base64 = value => Buffer.from(JSON.stringify(value)).toString('base64url');
  async function token(uid, verified = true) {
    const input = base64({ alg: 'RS256', kid: jwk.kid }) + '.' + base64({
      sub: uid, name: uid, email_verified: verified, firebase: { sign_in_provider: 'password' },
      aud: project, iss: 'https://securetoken.google.com/' + project, exp: now + 3600, iat: now, auth_time: now,
    });
    const signature = await crypto.subtle.sign(algorithm, privateKey, new TextEncoder().encode(input));
    return input + '.' + Buffer.from(signature).toString('base64url');
  }
  const tokens = new Map(await Promise.all(['Alice', 'Bob', 'Carol', 'Unverified'].map(async uid => [uid, await token(uid, uid !== 'Unverified')])));
  const notifications=[];
  const env = { DB, FIREBASE_PROJECT_ID: project, GAME_SIGNALS:{idFromName:key=>key,get:key=>({fetch:async(req,init)=>{notifications.push([key,typeof req==='string'?req:req.url,init?.method||req.method]);return new Response(null,{status:204})}})} };
  async function request(uid, path, body, expected = 200) {
    const response = await worker.fetch(new Request('https://shaband.test' + prefix + path, {
      method: body === undefined ? 'GET' : 'POST',
      headers: uid ? { Authorization: 'Bearer ' + tokens.get(uid) } : {},
      body: JSON.stringify(body),
    }), env);
    const data = await response.json();
    assert.equal(response.status, expected, JSON.stringify(data));
    return data;
  }
  async function tick() {
    let scheduled;
    await worker.scheduled({}, env, { waitUntil(promise) { scheduled = promise; } });
    await scheduled;
  }
  async function closeLobby(code) {
    await DB.prepare('UPDATE swiss_events SET due_at = 0 WHERE code = ?').bind(code).run();
    await Promise.all([tick(), tick()]);
  }

  // Owner authorization must not be reassigned via an environment variable.
  const owner='kHg2ypHrxcc83bXX0awPMy8b10J3';
  for(const [uid,verified,expected] of [[owner,true,200],[owner,false,403],['Alice',true,403],['Bob',true,403]]){
    const response=await worker.fetch(new Request('https://shaband.test/api/admin/access',{headers:{Authorization:'Bearer '+await token(uid,verified)}}),{...env,PAYMENT_ADMIN_UID:'Alice'});
    assert.equal(response.status,expected);
  }
  assert.equal((await worker.fetch(new Request('https://shaband.test/api/admin/access'),env)).status,401);

  const config = { kind: 'free', name: 'Swiss test', capacity: 2, wait: 3, time: '3+2', rounds: 1, rest: 0 };
  await request(null, '/events', config, 401);
  await request('Unverified', '/events', config, 403);
  await request('Alice', '/events', { ...config, kind: 'paid' }, 400);
  const { code } = await request('Alice', '/events', config);
  const event = '/events/' + code;
  await request('Bob', event + '/join', {});
  assert.equal((await request('Bob', event)).pending, true);
  await request('Bob', event + '/approve', { uid: 'Bob' }, 403);
  await request('Alice', event + '/approve', { uid: 'Bob' });
  await closeLobby(code);

  const lobby = await request('Alice', event);
  assert.equal(lobby.phase, 'playing');
  assert.equal((await request('Bob', event)).assignment.id, lobby.assignment.id);
  const game = '/games/' + lobby.assignment.id;
  const socketRequest=(uid,origin='https://alisurchi133-eng.github.io')=>worker.fetch(new Request('https://shaband.test/api/realtime/swiss-'+lobby.assignment.id,{headers:{Origin:origin,Upgrade:'websocket','Sec-WebSocket-Protocol':'shaband.v1, auth.'+tokens.get(uid)}}),env);
  assert.equal((await socketRequest('Carol')).status,403);
  assert.equal((await socketRequest('Unverified')).status,403);
  assert.equal((await socketRequest('Alice','https://wrong.example')).status,403);
  assert.equal((await socketRequest('Alice')).status,204); // stub Durable Object response
  const first = await request('Alice', game);
  const white = first.white.uid;
  const black = first.black.uid;
  assert.equal(first.whiteTimeMs, 180000);
  assert.equal(first.blackTimeMs, 180000);
  await request('Carol', game, undefined, 404);
  await request('Carol', game + '/resign', {}, 404);
  await request(black, game + '/move', { from: 'e7', to: 'e5', ply: 0 }, 409);
  await request(white, game + '/move', { from: 'e2', to: 'e5', ply: 0 }, 400);
  await request(white, game + '/result', { result: '1-0' }, 404);

  await Promise.all([
    request(white, game + '/move', { from: 'f2', to: 'f3', ply: 0 }).catch(error => error),
    request(white, game + '/move', { from: 'f2', to: 'f3', ply: 0 }).catch(error => error),
  ]).then(responses => {
    assert.equal(responses.filter(result => result.ply === 1).length, 1);
    assert.equal(notifications.filter(([key,url,method])=>key==='swiss-'+lobby.assignment.id&&url.endsWith('/notify')&&method==='POST').length,1);
    assert.equal(responses.filter(result => result.actual === 409).length, 1);
  });
  const observed = await request(black, game);
  assert.equal(observed.ply, 1);
  assert.equal(observed.turn, 'b');
  assert.ok(observed.whiteTimeMs > 180000);
  const nativeKey='swiss-'+first.id,wsWhite=socketFor(white,nativeKey),wsBlack=socketFor(black,nativeKey);
  wsWhite.attachment.protocol=wsBlack.attachment.protocol='shaband.v3';
  const native=new GameSignals({getWebSockets:()=>[wsWhite,wsBlack]},env);
  const command=JSON.stringify({type:'command',id:1,action:'move',input:{from:'e7',to:'e5',ply:1}});
  await native.webSocketMessage(wsBlack,command);
  assert.equal(wsBlack.messages[0].status,200);
  assert.equal(wsBlack.messages[0].state.color,'b');
  assert.equal(wsWhite.messages[0].type,'state');
  assert.equal(wsWhite.messages[0].state.color,'w');
  assert.equal(wsWhite.messages[0].state.ply,2);
  await native.webSocketMessage(wsBlack,command);
  assert.equal(wsBlack.messages.at(-1).status,409);
  assert.equal((await request(white,game)).ply,2);
  await native.broadcast();
  for(const socket of [wsWhite,wsBlack]){const packets=socket.messages.filter(x=>x.status===200||x.type==='state');const base=decodeState(null,packets[0]);const next=decodeState(base,packets[1]);assert.equal(next.state.ply,2);assert.equal(next.state.color,socket.attachment.uid===white?'w':'b');}
  await request(white, game + '/move', { from: 'g2', to: 'g4', ply: 2 });
  const mate = await request(black, game + '/move', { from: 'd8', to: 'h4', ply: 3 });
  assert.equal(mate.reason, 'checkmate');
  assert.equal(mate.result, '0-1');
  assert.match(mate.pgn, /Qh4#/);
  assert.equal((await request(white, game)).result, '0-1');
  assert.deepEqual((await request(white,'/rating')).ratings,[{mode:'blitz',rating:1192,games:1}]);
  assert.deepEqual((await request(black,'/rating')).ratings,[{mode:'blitz',rating:1208,games:1}]);
  await request(black,game+'/resign',{},409);
  assert.equal((await request(black,'/rating')).ratings[0].games,1);
  assert.deepEqual((await request('Carol','/rating')).ratings,[]);
  const history = await request(white, '/history');
  assert.equal(history.games[0].id,first.id);
  assert.match(history.games[0].pgn,/Qh4#/);
  assert.equal((await request('Carol','/history')).games.length,0);
  await request('Carol','/fair-play',{gameId:first.id,reason:'cheating'},404);
  await request(white,'/fair-play',{gameId:first.id,reason:'cheating'});
  await request(white,'/fair-play',{gameId:first.id,reason:'cheating'});
  await request(white,'/fair-play',undefined,403);
  assert.equal((await DB.prepare('SELECT COUNT(*) AS n FROM swiss_reports').first()).n,1);
  const completed = await request(white, event);
  assert.equal(completed.phase, 'finished');
  assert.equal(completed.winner, black);
  assert.deepEqual(completed.standings.map(p => [p.points, p.buchholz]), [[1, 0], [0, 1]]);
  const moves = await DB.prepare('SELECT ply, move FROM swiss_moves WHERE game_id = ? ORDER BY ply').bind(first.id).all();
  assert.deepEqual(moves.results.map(move => [move.ply, JSON.parse(move.move).san]), [[1, 'f3'], [2, 'e5'], [3, 'g4'], [4, 'Qh4#']]);

  const second = await request('Alice', '/events', { ...config, capacity: 3, rounds: 2, rest: 30 });
  const multi = '/events/' + second.code;
  for (const uid of ['Bob', 'Carol']) {
    await request(uid, multi + '/join', {});
    await request('Alice', multi + '/approve', { uid });
  }
  await closeLobby(second.code);
  // The lowest actual rating now receives the bye, rather than a fixed UID.
  const entrants = ['Alice','Bob','Carol'];
  const round1Views = await Promise.all(entrants.map(uid => request(uid, multi)));
  const firstBye = entrants[round1Views.findIndex(v => v.assignment?.bye === true)];
  assert.equal(firstBye, white, 'lowest seeded rating receives the first bye');
  assert.equal(round1Views.filter(v => v.assignment?.bye).length, 1);
  const firstPlayer = entrants[round1Views.findIndex(v => v.assignment?.id)];
  assert.ok(firstPlayer);
  const round1Game = '/games/' + round1Views.find(v => v.assignment?.id).assignment.id;
  const match1 = await request(firstPlayer, round1Game);
  await request(match1.white.uid, round1Game + '/draw', {});
  assert.equal((await request(match1.white.uid, round1Game + '/acceptDraw', {})).status, 'active', 'sender cannot accept own offer');
  assert.equal((await request(match1.black.uid, round1Game + '/draw', {})).status, 'active', 'second offer is not consent');
  assert.equal((await request(match1.black.uid, round1Game + '/rejectDraw', {})).drawOffer, null);
  await request(match1.white.uid, round1Game + '/draw', {});
  assert.equal((await request(match1.black.uid, round1Game + '/acceptDraw', {})).result, '1/2-1/2');
  const rest = await request('Alice', multi);
  assert.equal(rest.phase, 'rest');
  assert.ok(rest.readyAt > rest.serverNow);
  assert.equal((await request(firstBye, multi)).assignment.bye, true);
  await DB.prepare('UPDATE swiss_events SET due_at = 0 WHERE code = ?').bind(second.code).run();
  await tick();
  const round2 = await request(firstBye, multi);
  assert.equal(round2.round, 2);
  assert.ok(round2.assignment.id);
  const match2 = await request(firstBye, '/games/' + round2.assignment.id);
  await DB.prepare(
    "UPDATE swiss_games SET deadline = 0, data = json_set(data, '$.turn_started_at', 0) WHERE id = ?",
  ).bind(match2.id).run();
  await tick();
  const timeout = await request(firstBye, '/games/' + match2.id);
  assert.equal(timeout.result, '0-1');
  assert.equal(timeout.reason, 'timeout');
  assert.equal(timeout.whiteTimeMs, 0);
  const final = await request('Carol', multi);
  assert.equal(final.phase, 'finished');
  assert.equal(final.standings.reduce((sum, row) => sum + row.points, 0), 4);
  assert.equal(final.standings.every(row => row.byes <= 1), true);
});

test('Reconnect limits and clock precedence', async () => {
 const {newGame,heartbeat,deadline,expire,play}=await import('./live-game.mjs');
 for(const [time,ms] of [['10+0',60000],['3+2',30000],['5+3',30000]]){
   let g=newGame({white:'A',black:'B'},time,1000);
   g=heartbeat(g,'w',1000);g=heartbeat(g,'b',1001);
   assert.equal(g.reconnectMs,ms);
   g=heartbeat(g,'b',1000+ms-1);
   assert.equal(deadline(g),1000+ms);
   assert.equal(heartbeat(g,'w',1000+ms).reason,'disconnect');
   assert.equal(expire(g,1000+ms).result,'0-1');
   assert.equal(play(g,'w','move',{from:'e2',to:'e4',ply:0},1000+ms).match.result,'0-1');
 }
});
