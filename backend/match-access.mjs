export function matchAccess(match,uid){
 if(!match||!uid||!match.black_uid)throw Error('Match unavailable');
 const color=match.white_uid===uid?'w':match.black_uid===uid?'b':null;
 if(!color)throw Error('Not a participant');
 return {id:match.id,color,status:match.status,fen:match.fen,pgn:match.pgn,turn:match.turn,ply:match.ply,whiteTimeMs:match.white_time_ms,blackTimeMs:match.black_time_ms,turnStartedAt:match.turn_started_at,result:match.result};
}
export function initialMatch(pair,time,now=Date.now()){
 if(!pair.white||!pair.black||pair.white===pair.black)throw Error('Invalid pair');
 if(!['1+0','3+0','3+2','5+0','5+3','10+0','10+5','15+10','30+0'].includes(time))throw Error('Invalid time');
 const [minutes,increment]=time.split('+').map(Number);
 return {white_uid:pair.white,black_uid:pair.black,white_time_ms:minutes*60000,black_time_ms:minutes*60000,incrementMs:increment*1000,fen:'rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1',pgn:'',turn:'w',ply:0,status:'pending',turn_started_at:null,createdAt:now,result:null};
}
