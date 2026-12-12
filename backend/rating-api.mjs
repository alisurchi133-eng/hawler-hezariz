import {ratingTables} from './rating-policy.mjs';
const ok=(body,status=200)=>({body,status}),err=(error,status=400)=>ok({error},status);
const validRating=n=>Number.isInteger(n)&&n>=100&&n<=4000;
const image=s=>typeof s==='string'&&s.length<=260000&&/^data:image\/jpeg;base64,[A-Za-z0-9+/]+={0,2}$/.test(s);
const username=s=>typeof s==='string'&&/^[a-zA-Z0-9_-]{3,40}$/.test(s);
const pendingGames="NOT EXISTS(SELECT 1 FROM rating_review WHERE status='pending' AND (white_uid=? OR black_uid=?))";
export async function ratingApi(req,env,user,path){
 const db=env.DB;await ratingTables(db);
 const now=Date.now(),admin=user.isAdmin;
 // Retain evidence only while awaiting review, for at most 14 days.
 await db.prepare("UPDATE rating_import SET status='expired',proof1=NULL,proof2=NULL,email='' WHERE status='pending' AND created<?").bind(now-14*86400000).run();
 if(req.method==='GET'){
  if(path==='/me'){
   const claim=await db.prepare("SELECT username,method,rapid,blitz,status,created,reviewed,note FROM rating_import WHERE uid=?").bind(user.uid).first();
   const ratings=(await db.prepare("SELECT mode,rating,games FROM swiss_ratings WHERE uid=? ORDER BY mode").bind(user.uid).all()).results;
   const pending=(await db.prepare("SELECT game_id,mode,white_uid,black_uid,white_delta,black_delta FROM rating_review WHERE status='pending' AND (white_uid=? OR black_uid=?) ORDER BY created DESC LIMIT 30").bind(user.uid,user.uid).all()).results;
   return ok({claim,ratings,pending:pending.map(r=>({game_id:r.game_id,mode:r.mode,delta:r.white_uid===user.uid?r.white_delta:r.black_delta}))});
  }
  if(path==='/player'){
   const uid=new URL(req.url).searchParams.get('uid')||'';
   if(!/^[A-Za-z0-9_-]{1,128}$/.test(uid))return err('Invalid player',400);
   // Only expose searchable profiles, respect blocks and separate consent for history.
   // Use the requesting Firebase ID token so the same database security rules apply.
   const token=req.headers.get('Authorization')?.slice(7);
   if(!token)return err('Authentication required',401);
   async function readPublic(path){
    const url=new URL('https://hawler-hezariz-ea338-default-rtdb.europe-west1.firebasedatabase.app/'+path+'.json');
    url.searchParams.set('auth',token);
    const res=await fetch(url,{cache:'no-store',redirect:'error'});
    if(res.status===401||res.status===403)return {denied:true};
    if(!res.ok)throw Error('Profile directory unavailable');
    return {value:await res.json()};
   }
   const [player,sharing]=await Promise.all([readPublic('publicPlayers/'+uid),readPublic('profileSharing/'+uid)]);
   if(player.denied||sharing.denied||!player.value||typeof player.value.name!=='string')return err('Player profile unavailable',404);
   const ratings=(await db.prepare("SELECT mode,rating,games FROM swiss_ratings WHERE uid=? ORDER BY mode").bind(uid).all()).results;
   const out={name:player.value.name,ratings,historyShared:sharing.value===true,games:[],totals:null};
   if(out.historyShared){
    const condition="g.status='finished' AND json_extract(g.data,'$.black_uid') IS NOT NULL AND json_extract(g.data,'$.result') IN ('1-0','0-1','1/2-1/2') AND (json_extract(g.data,'$.white_uid')=? OR json_extract(g.data,'$.black_uid')=?)";
    const side="CASE WHEN json_extract(g.data,'$.white_uid')=? THEN 'white' ELSE 'black' END";
    const rows=(await db.prepare("SELECT g.round, "+side+" AS side, json_extract(g.data,'$.result') AS result, json_extract(e.data,'$.name') AS name, json_extract(e.data,'$.time') AS time FROM swiss_games g JOIN swiss_events e ON e.code=g.code WHERE "+condition+" ORDER BY g.rowid DESC LIMIT 30").bind(uid,uid,uid).all()).results;
    const counts=await db.prepare("SELECT COUNT(*) AS games, SUM(CASE WHEN json_extract(g.data,'$.result')='1/2-1/2' THEN 1 ELSE 0 END) AS draws, SUM(CASE WHEN (json_extract(g.data,'$.white_uid')=? AND json_extract(g.data,'$.result')='1-0') OR (json_extract(g.data,'$.black_uid')=? AND json_extract(g.data,'$.result')='0-1') THEN 1 ELSE 0 END) AS wins FROM swiss_games g WHERE "+condition).bind(uid,uid,uid,uid).first();
    out.games=rows;out.totals={games:counts.games,wins:counts.wins||0,draws:counts.draws||0,losses:counts.games-(counts.wins||0)-(counts.draws||0)};
   }
   return ok(out);
  }
  if(path==='/leaderboard'){
   const mode=new URL(req.url).searchParams.get('mode');
   if(!['rapid','blitz'].includes(mode))return err('Invalid mode');
   const rows=(await db.prepare("SELECT COALESCE(NULLIF(p.display_name,''),'Player · '||substr(r.uid,-6)) AS name,r.rating,r.games FROM swiss_ratings r LEFT JOIN players p ON p.uid=r.uid WHERE r.mode=? AND r.games>0 ORDER BY r.rating DESC,r.games DESC,r.uid LIMIT 100").bind(mode).all()).results;
   const mine=await db.prepare("SELECT rating,games FROM swiss_ratings WHERE uid=? AND mode=?").bind(user.uid,mode).first();
   const history=(await db.prepare("SELECT game_id,CASE WHEN white_uid=? THEN white_delta ELSE black_delta END AS delta,created FROM swiss_rating_results WHERE mode=? AND (white_uid=? OR black_uid=?) ORDER BY created DESC LIMIT 20").bind(user.uid,mode,user.uid,user.uid).all()).results;
   return ok({rows,mine,history});
  }
  if(!admin)return err('Administrator required',403);
  if(path==='/requests')return ok({requests:(await db.prepare("SELECT uid,username,email,method,rapid,blitz,created FROM rating_import WHERE status='pending' ORDER BY created LIMIT 50").all()).results});
  if(path.startsWith('/proof/')){const uid=path.slice(7);const row=await db.prepare("SELECT uid,username,email,method,rapid,blitz,proof1,proof2 FROM rating_import WHERE uid=? AND status='pending'").bind(uid).first();return row?ok(row):err('Evidence unavailable',404);}
  if(path==='/reviews')return ok({reviews:(await db.prepare("SELECT r.*,json_extract(g.data,'$.pgn') AS pgn FROM rating_review r JOIN swiss_games g ON g.id=r.game_id WHERE r.status='pending' ORDER BY r.created LIMIT 50").all()).results});
  return err('Not found',404);
 }
 if(req.method!=='POST')return err('Method not allowed',405);
 if(Number(req.headers.get('Content-Length')||0)>550000)return err('Evidence too large',413);
 const raw=await req.text();if(raw.length>550000)return err('Evidence too large',413);
 let b;try{b=JSON.parse(raw)}catch{return err('Invalid JSON')}
 if(!b||typeof b!=='object')return err('Invalid input');
 if(path==='/submit'){
  if(!user.email||!user.verified||!username(b.username)||!validRating(b.rapid)||!validRating(b.blitz)||!['screenshots','link'].includes(b.method)||!image(b.proof1)||(b.method==='screenshots'&&!image(b.proof2)))return err('Invalid proof or rating');
  const old=await db.prepare("SELECT status,created FROM rating_import WHERE uid=?").bind(user.uid).first();
  if(old?.status==='approved'||old?.status==='pending')return err('Existing request',409);
  if(old&&now-old.created<60000)return err('Try again later',429);
  const eligible=await db.prepare("SELECT 1 AS allowed WHERE NOT EXISTS(SELECT 1 FROM swiss_ratings WHERE uid=? AND mode IN ('rapid','blitz') AND games>0) AND "+pendingGames).bind(user.uid,user.uid,user.uid).first();
  if(!eligible)return err('Starting rating only available before rated games',409);
  const n=b.username.toLowerCase();
  if(await db.prepare("SELECT uid FROM rating_import WHERE username=? AND status='approved' AND uid<>?").bind(n,user.uid).first())return err('Chess.com account already linked',409);
  const r=await db.prepare("INSERT INTO rating_import(uid,username,email,method,rapid,blitz,proof1,proof2,status,created) VALUES(?,?,?,?,?,?,?,?,'pending',?) ON CONFLICT(uid) DO UPDATE SET username=excluded.username,email=excluded.email,method=excluded.method,rapid=excluded.rapid,blitz=excluded.blitz,proof1=excluded.proof1,proof2=excluded.proof2,status='pending',created=excluded.created,reviewed=NULL,reviewer=NULL,note=NULL WHERE rating_import.status NOT IN ('approved','pending')").bind(user.uid,n,user.email,b.method,b.rapid,b.blitz,b.proof1,b.method==='screenshots'?b.proof2:null,now).run();
  return r.meta.changes?ok({submitted:true}):err('Existing request',409);
 }
 if(path==='/withdraw'){
  await db.prepare("UPDATE rating_import SET status='withdrawn',proof1=NULL,proof2=NULL,email='',reviewed=? WHERE uid=? AND status='pending'").bind(now,user.uid).run();return ok({withdrawn:true});
 }
 if(!admin)return err('Administrator required',403);
 const note=typeof b.note==='string'?b.note.slice(0,500):'';
 if(path==='/decide'){
  if(typeof b.uid!=='string'||!['approve','reject'].includes(b.decision)||!Number.isInteger(b.created))return err('Invalid decision');
  if(b.decision==='reject'){
   const x=await db.prepare("UPDATE rating_import SET status='rejected',proof1=NULL,proof2=NULL,email='',reviewed=?,reviewer=?,note=? WHERE uid=? AND created=? AND status='pending'").bind(now,user.uid,note,b.uid,b.created).run();return x.meta.changes?ok({reviewed:true}):err('Request changed',409);
  }
  if(!validRating(b.rapid)||!validRating(b.blitz)||b.confirmed!==true)return err('Confirm ownership and both ratings');
  const guard="uid=? AND created=? AND status='pending' AND NOT EXISTS(SELECT 1 FROM swiss_ratings WHERE uid=? AND mode IN ('rapid','blitz') AND games>0) AND "+pendingGames+" AND NOT EXISTS(SELECT 1 FROM rating_import x WHERE x.username=rating_import.username AND x.status='approved' AND x.uid<>rating_import.uid)";
  const batch=[db.prepare("UPDATE rating_import SET status='approved',rapid=?,blitz=?,proof1=NULL,proof2=NULL,email='',reviewed=?,reviewer=?,note=? WHERE "+guard).bind(b.rapid,b.blitz,now,user.uid,note,b.uid,b.created,b.uid,b.uid,b.uid)];
  for(const mode of ['rapid','blitz'])batch.push(db.prepare("INSERT INTO swiss_ratings(uid,mode,rating,games) SELECT uid,?,"+mode+",0 FROM rating_import WHERE uid=? AND created=? AND reviewed=? AND reviewer=? AND status='approved' ON CONFLICT(uid,mode) DO UPDATE SET rating=excluded.rating WHERE swiss_ratings.games=0").bind(mode,b.uid,b.created,now,user.uid));
  const out=await db.batch(batch);return out[0].meta.changes?ok({reviewed:true}):err('Request changed, account linked, or rated games already played',409);
 }
 if(path==='/review'){
  if(typeof b.game_id!=='string'||!['approve','void'].includes(b.decision)||b.confirmed!==true)return err('Invalid review');
  if(b.decision==='void'){
   const x=await db.prepare("UPDATE rating_review SET status='void',reviewed=?,reviewer=?,note=? WHERE game_id=? AND status='pending'").bind(now,user.uid,note,b.game_id).run();return x.meta.changes?ok({reviewed:true}):err('Already reviewed',409);
  }
  const guard="game_id=? AND status='pending' AND NOT EXISTS(SELECT 1 FROM swiss_rating_results WHERE game_id=rating_review.game_id)";
  const batch=[db.prepare("INSERT INTO swiss_rating_results(game_id,mode,white_uid,black_uid,white_delta,black_delta,created) SELECT r.game_id,r.mode,r.white_uid,r.black_uid,MAX(100-w.rating,MIN(4000-w.rating,r.white_delta)),MAX(100-k.rating,MIN(4000-k.rating,r.black_delta)),? FROM rating_review r JOIN swiss_ratings w ON w.uid=r.white_uid AND w.mode=r.mode JOIN swiss_ratings k ON k.uid=r.black_uid AND k.mode=r.mode WHERE r.game_id=? AND r.status='pending' AND NOT EXISTS(SELECT 1 FROM swiss_rating_results WHERE game_id=r.game_id)").bind(now,b.game_id)];
  for(const side of ['white','black'])batch.push(db.prepare("UPDATE swiss_ratings SET rating=rating+(SELECT "+side+"_delta FROM swiss_rating_results WHERE game_id=?),games=games+1 WHERE (uid,mode)=(SELECT "+side+"_uid,mode FROM rating_review WHERE game_id=? AND status='pending') AND EXISTS(SELECT 1 FROM swiss_rating_results WHERE game_id=? AND created=?)").bind(b.game_id,b.game_id,b.game_id,now));
  batch.push(db.prepare("UPDATE rating_review SET status='approved',reviewed=?,reviewer=?,note=? WHERE game_id=? AND status='pending' AND EXISTS(SELECT 1 FROM swiss_rating_results WHERE game_id=? AND created=?)").bind(now,user.uid,note,b.game_id,b.game_id,now));
  const out=await db.batch(batch);return out[0].meta.changes?ok({reviewed:true}):err('Already reviewed or ratings missing',409);
 }
 return err('Not found',404);
}
export async function cleanRatingProof(db){await ratingTables(db);await db.prepare("UPDATE rating_import SET status='expired',proof1=NULL,proof2=NULL,email='' WHERE status='pending' AND created<?").bind(Date.now()-14*86400000).run();}
