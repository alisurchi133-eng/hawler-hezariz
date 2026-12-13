import {newGame,play,heartbeat,deadline,expire} from './live-game.mjs';

const ok=body=>({status:200,body}),err=(error,status=400)=>({status,body:{error}});
const codePattern=/^[A-F0-9]{16}$/;
const modes=['3+2','5+3','10+0','10+5','15+10'];
const sessionPattern=/^[a-f0-9-]{36}$/i;
const cap=room=>room.size;
const member=(room,uid)=>room.members.find(p=>p.uid===uid);
const team=(room,t)=>room.members.filter(p=>p.team===t);
const planning=room=>['lobby','rest'].includes(room.phase);
function leaders(room){
 room.leaders ||= {A:null,B:null};
 for(const t of ['A','B'])if(!team(room,t).some(p=>p.uid===room.leaders[t]))room.leaders[t]=team(room,t)[0]?.uid||null;
 return room.leaders;
}
function stopTeamVoice(room){for(const p of room.members)p.voice=null;}
function canSignal(room,me,peer){return !!(room&&planning(room)&&me&&peer&&me.team===peer.team&&me.uid!==peer.uid);}

const cleanName=n=>String(n||'Player').slice(0,50);
const resultPoints=(g,t)=>g.result==='1/2-1/2'?.5:(g.result==='1-0'?g.whiteTeam:g.blackTeam)===t?1:0;
function startRound(room,now){
 room.round++;room.phase='playing';room.nextAt=null;stopTeamVoice(room);
 const A=team(room,'A'),B=team(room,'B');
 room.games=A.map((a,i)=>{
  const b=B[i],aWhite=(i+room.round)%2===1;
  return {...newGame({white:aWhite?a.uid:b.uid,black:aWhite?b.uid:a.uid},room.time,now),
   seen:{w:now,b:now},board:i+1,whiteTeam:aWhite?'A':'B',blackTeam:aWhite?'B':'A'};
 });
}
export function advanceTeam(room,now){
 let changed=false;
 if(room.phase==='playing'){
  room.games=room.games.map(g=>{if(g.status==='active'&&deadline(g)<=now){changed=true;return expire(g,now)}return g});
  if(room.games.every(g=>g.status==='finished')){
   const A=room.games.reduce((n,g)=>n+resultPoints(g,'A'),0),B=room.games.reduce((n,g)=>n+resultPoints(g,'B'),0);
   room.results.push({round:room.round,A,B,boards:room.games.map(g=>({board:g.board,white:g.white_uid,black:g.black_uid,whiteTeam:g.whiteTeam,result:g.result,reason:g.reason}))});
   room.phase=room.round===room.rounds?'finished':'rest';room.nextAt=room.phase==='rest'?now+30000:null;changed=true;
  }
 }else if(room.phase==='rest'&&room.nextAt<=now){startRound(room,now);changed=true}
 return changed;
}
export function teamView(room,uid,now){
 const me=member(room,uid),g=room.games.find(x=>x.white_uid===uid||x.black_uid===uid);
 const names=id=>member(room,id)?.name||'Player';
 const A=room.results.reduce((n,r)=>n+r.A,0),B=room.results.reduce((n,r)=>n+r.B,0);
 return {code:room.code,host:room.host,size:room.size,time:room.time,rounds:room.rounds,round:room.round,phase:room.phase,nextAt:room.nextAt,serverNow:now,me:uid,myTeam:me.team,leaders:leaders(room),voiceAllowed:planning(room),
 members:room.members.map(p=>({uid:p.uid,name:p.name,team:p.team,voice:canSignal(room,me,p)&&p.voice&&now-p.lastSeen<25000?p.voice:null})),
 scores:{A,B},winner:room.phase==='finished'?(A===B?'draw':A>B?'A':'B'):null,
 results:room.results,boards:room.games.map(x=>({board:x.board,white:x.white_uid,black:x.black_uid,whiteTeam:x.whiteTeam,status:x.status,result:x.status==='finished'?x.result:null})),
 game:g?{...g,color:g.white_uid===uid?'w':'b',whiteName:names(g.white_uid),blackName:names(g.black_uid)}:null,
 chat:room.chat||[]};
}
const schemaReady=new WeakMap();
async function schema(db){
 if((schemaReady.get(db)||0)>Date.now())return;
 await db.batch([
 db.prepare("CREATE TABLE IF NOT EXISTS team_rooms(code TEXT PRIMARY KEY,revision INTEGER NOT NULL DEFAULT 0,phase TEXT NOT NULL,due_at INTEGER,data TEXT NOT NULL)"),
 db.prepare("CREATE INDEX IF NOT EXISTS team_rooms_due ON team_rooms(phase,due_at)"),
 db.prepare("CREATE TABLE IF NOT EXISTS team_signals(id INTEGER PRIMARY KEY AUTOINCREMENT,code TEXT NOT NULL,sender TEXT NOT NULL,recipient TEXT NOT NULL,sender_session TEXT NOT NULL,recipient_session TEXT NOT NULL,data TEXT NOT NULL,created INTEGER NOT NULL)"),
 db.prepare("CREATE INDEX IF NOT EXISTS team_signals_recipient ON team_signals(code,recipient,recipient_session,id)"),
 db.prepare("CREATE INDEX IF NOT EXISTS team_signals_created ON team_signals(created)")
 ]);
 schemaReady.set(db,Date.now()+300000);
}
const load=async(db,code)=>{const row=await db.prepare('SELECT revision,data FROM team_rooms WHERE code=?').bind(code).first();return row?{revision:row.revision,room:JSON.parse(row.data)}:null};
const due=room=>room.phase==='playing'?Math.min(...room.games.filter(g=>g.status==='active').map(deadline)):room.phase==='rest'?room.nextAt:room.phase==='lobby'?room.created+86400000:null;
async function save(db,entry){const {room,revision}=entry;const d=due(room);return (await db.prepare('UPDATE team_rooms SET data=?,phase=?,due_at=?,revision=revision+1 WHERE code=? AND revision=?').bind(JSON.stringify(room),room.phase,Number.isFinite(d)?d:null,room.code,revision).run()).meta.changes===1}
async function moderated(db,uid){const t=await db.prepare("SELECT name FROM sqlite_master WHERE type='table' AND name='swiss_moderation'").first();return t&&Boolean((await db.prepare('SELECT banned FROM swiss_moderation WHERE uid=?').bind(uid).first())?.banned)}
export async function teamApi(request,db,user,path){
 if(await moderated(db,user.uid))return err('Account restricted',403);
 await schema(db);
 const method=request.method;
 let input={};
 if(method==='POST'){if(Number(request.headers.get('Content-Length')||0)>24000)return err('Request too large',413);const raw=await request.text();if(raw.length>24000)return err('Request too large',413);try{input=JSON.parse(raw)}catch{return err('Invalid JSON')}if(!input||typeof input!=='object'||Array.isArray(input))return err('Invalid JSON')}
 const [resource,code,action,extra]=path.slice(1).split('/');
 if(resource!=='rooms'||extra!==undefined)return err('Not found',404);
 if(!code&&method==='POST'){
  if(![2,4].includes(input.size)||![1,3,5,7].includes(input.rounds)||!modes.includes(input.time)||!['A','B'].includes(input.team))return err('Invalid settings');
  const now=Date.now();
  for(let i=0;i<5;i++){
   const code=Array.from(crypto.getRandomValues(new Uint8Array(8)),x=>x.toString(16).padStart(2,'0')).join('').toUpperCase();
   const room={code,host:user.uid,size:input.size,time:input.time,rounds:input.rounds,round:0,phase:'lobby',created:now,nextAt:null,members:[{uid:user.uid,name:cleanName(user.name),team:input.team,lastSeen:now}],games:[],results:[],chat:[]};
   const r=await db.prepare("INSERT INTO team_rooms(code,phase,due_at,data) VALUES(?,'lobby',?,?) ON CONFLICT(code) DO NOTHING").bind(code,now+86400000,JSON.stringify(room)).run();
   if(r.meta.changes)return ok({...teamView(room,user.uid,now),revision:0});
  }return err('Room allocation failed',503);
 }
 if(!codePattern.test(code||''))return err('Room unavailable',404);
 if(action==='signal'&&method==='POST'){
  const entry=await load(db,code),room=entry?.room,now=Date.now(),me=room&&member(room,user.uid),peer=room&&member(room,input.to);
  if(!canSignal(room,me,peer)||!me.voice||!peer.voice||me.voice!==input.fromSession||peer.voice!==input.toSession||now-me.lastSeen>25000||now-peer.lastSeen>25000)return err('Voice session unavailable',409);
  const signal=input.signal;if(!signal||typeof signal!=='object'||Array.isArray(signal)||!((signal.sdp&&['offer','answer'].includes(signal.sdp.type)&&typeof signal.sdp.sdp==='string')||(signal.ice&&typeof signal.ice==='object')))return err('Invalid signal');
  const data=JSON.stringify(signal);if(data.length>16000)return err('Signal too large');
  const n=await db.prepare('SELECT COUNT(*) AS n FROM team_signals WHERE code=? AND sender=? AND created>?').bind(code,user.uid,now-60000).first();if(n.n>=240)return err('Too many signals',429);
  await db.prepare('INSERT INTO team_signals(code,sender,recipient,sender_session,recipient_session,data,created) VALUES(?,?,?,?,?,?,?)').bind(code,user.uid,peer.uid,me.voice,peer.voice,data,now).run();return ok({sent:true});
 }
 if(action==='signals'&&method==='GET'){
  const room=(await load(db,code))?.room,me=room&&member(room,user.uid);
  if(!room||!planning(room)||!me?.voice)return err('Voice unavailable',403);
  const url=new URL(request.url),after=Number(url.searchParams.get('after')||0);
  if(!Number.isSafeInteger(after)||after<0)return err('Invalid cursor');
  const {results}=await db.prepare('SELECT id,sender,sender_session,data FROM team_signals WHERE code=? AND recipient=? AND recipient_session=? AND id>? AND created>? ORDER BY id LIMIT 100').bind(code,user.uid,me.voice,after,Date.now()-60000).all();
  return ok({signals:results.filter(x=>canSignal(room,me,member(room,x.sender))&&member(room,x.sender)?.voice===x.sender_session).map(x=>({...x,data:JSON.parse(x.data)}))});
 }
 for(let attempt=0;attempt<12;attempt++){
  const entry=await load(db,code);if(!entry)return err('Room unavailable',404);
  const room=entry.room,now=Date.now();let me=member(room,user.uid),changed=false;
  if(room.phase==='lobby'&&now-room.created>=86400000)return err('Room expired',410);
  if(action==='join'&&method==='POST'){
   if(!me){if(room.phase!=='lobby'||room.members.length>=2*cap(room))return err('Room full or started',409);
    if(!['A','B'].includes(input.team))return err('Choose team');
    const t=team(room,input.team).length<cap(room)?input.team:input.team==='A'?'B':'A';
    me={uid:user.uid,name:cleanName(user.name),team:t,lastSeen:now};room.members.push(me);leaders(room);changed=true;
   }
  }else if(!me)return err('Room unavailable',404);
  if(room.phase==='playing'||room.phase==='rest')changed=advanceTeam(room,now)||changed;
  if(method==='GET'&&!action){
   if(now-me.lastSeen>=4000){me.lastSeen=now;changed=true;}
   const g=room.games.find(g=>g.white_uid===user.uid||g.black_uid===user.uid);
   if(room.phase==='playing'&&g?.status==='active'){
    const color=g.white_uid===user.uid?'w':'b';if(now-(g.seen?.[color]||0)>=4000){room.games[room.games.indexOf(g)]=heartbeat(g,color,now);changed=true}
   }
  }else if(method==='POST'&&action==='team'){
   if(room.phase!=='lobby'||!['A','B'].includes(input.team))return err('Teams locked',409);
   if(input.team!==me.team&&team(room,input.team).length<cap(room)){me.team=input.team;me.voice=null;leaders(room);changed=true;}
  }else if(method==='POST'&&action==='leader'){
   if(room.host!==user.uid)return err('Host only',403);
   if(!planning(room)||!['A','B'].includes(input.team)||member(room,input.uid)?.team!==input.team)return err('Invalid leader',409);
   leaders(room)[input.team]=input.uid;changed=true;
  }else if(method==='POST'&&action==='lineup'){
   if(!planning(room)||!['A','B'].includes(input.team))return err('Lineup locked',409);
   if(leaders(room)[input.team]!==user.uid&&room.host!==user.uid)return err('Team leader only',403);
   const current=team(room,input.team);
   if(!Array.isArray(input.order)||input.order.length!==current.length||new Set(input.order).size!==current.length||input.order.some(id=>!current.some(p=>p.uid===id)))return err('Invalid lineup');
   const ordered=input.order.map(id=>member(room,id));let i=0;
   room.members=room.members.map(p=>p.team===input.team?ordered[i++]:p);changed=true;
  }else if(method==='POST'&&action==='start'){
   if(room.host!==user.uid)return err('Host only',403);
   if(room.phase!=='lobby'||team(room,'A').length!==cap(room)||team(room,'B').length!==cap(room))return err('Both teams must be full',409);
   startRound(room,now);changed=true;
  }else if(method==='POST'&&action==='leave'){
   if(room.phase!=='lobby')return err('Match already started',409);
   room.members=room.members.filter(p=>p.uid!==user.uid);leaders(room);if(room.host===user.uid)room.host=room.members[0]?.uid||null;
   if(!room.members.length)room.phase='cancelled';if(await save(db,entry))return ok({left:true});continue;
  }else if(method==='POST'&&action==='chat'){
   if(typeof input.text!=='string'||!input.text.trim()||input.text.length>500)return err('Invalid message');
   if(now-(me.lastChat||0)<800)return err('Slow down',429);
   me.lastChat=now;room.chat.push({id:crypto.randomUUID(),uid:user.uid,name:me.name,text:input.text.trim(),at:now});room.chat=room.chat.slice(-100);changed=true;
  }else if(method==='POST'&&action==='voice'){
   if(input.session!==null&&!planning(room))return err('Voice disabled during battle',403);
   if(input.session!==null&&(!sessionPattern.test(input.session||'')||typeof input.session!=='string'))return err('Invalid voice session');
   me.voice=input.session;me.lastSeen=now;changed=true;
  }else if(method==='POST'&&['move','draw','resign','acceptDraw','rejectDraw'].includes(action)){
   const g=room.games.find(x=>x.white_uid===user.uid||x.black_uid===user.uid);
   if(room.phase!=='playing'||input.round!==room.round||g?.status!=='active'){
    if(changed&&!await save(db,entry))continue;
    return err('Game finished or round changed',409);
   }
   const color=g.white_uid===user.uid?'w':'b',out=play(g,color,action,input,now);
   if(out.error)return err(out.error,out.status||400);
   room.games[room.games.indexOf(g)]=out.match;me.lastSeen=now;advanceTeam(room,now);changed=true;
  }else if(!(method==='POST'&&action==='join'))return err('Not found',404);
  if(!changed||await save(db,entry))return ok({...teamView(room,user.uid,now),revision:entry.revision+(changed?1:0)});
 }
 return err('Room busy, retry',409);
}
export async function advanceTeamScheduled(db){
 await schema(db);const now=Date.now();
 const {results}=await db.prepare("SELECT code FROM team_rooms WHERE phase IN ('playing','rest') AND due_at<=? ORDER BY due_at LIMIT 100").bind(now).all();
 for(const {code} of results){for(let i=0;i<3;i++){const entry=await load(db,code);if(!entry||!advanceTeam(entry.room,Date.now())||await save(db,entry))break}}
 await db.prepare('DELETE FROM team_signals WHERE created<?').bind(now-120000).run();
}
