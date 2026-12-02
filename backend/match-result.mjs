// Input must be loaded from trusted server-side match storage, never from a client result claim.
export function finalizedResult(match){
 if(!match||match.status!=='finished'||!match.white_uid)throw Error('Match not finalized');
 if(!match.black_uid){if(match.result!=='bye')throw Error('Invalid bye');return {white:match.white_uid,black:null,result:'bye'};}
 if(match.white_uid===match.black_uid||!['1-0','0-1','1/2-1/2'].includes(match.result))throw Error('Invalid result');
 return {white:match.white_uid,black:match.black_uid,result:match.result};
}
export function roundResults(matches){
 const seen=new Set();
 return matches.map(m=>{const r=finalizedResult(m);for(const uid of [r.white,r.black]){if(!uid)continue;if(seen.has(uid))throw Error('Duplicate participant in round');seen.add(uid);}return r;});
}
