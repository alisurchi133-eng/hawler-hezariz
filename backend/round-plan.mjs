import {pairSwiss,standings} from './swiss.mjs';
export function planRound({players,results,currentRound,totalRounds,deadlineMs,restUntilMs=0,activeMatches=0},now=Date.now()){
 if(!Array.isArray(players)||players.length<2||players.length>44)throw Error('Invalid player count');
 if(new Set(players.map(p=>p.uid)).size!==players.length)throw Error('Duplicate player');
 if(!Number.isInteger(currentRound)||currentRound<0||!Number.isInteger(totalRounds)||totalRounds<1||totalRounds>10||totalRounds>=players.length)throw Error('Invalid rounds');
 if(currentRound>=totalRounds)return {status:'finished'};
 if(activeMatches>0)return {status:'playing'};
 const readyAt=currentRound===0?deadlineMs:restUntilMs;
 if(!Number.isFinite(readyAt))throw Error('Invalid deadline');
 if(now<readyAt)return {status:'waiting',readyAt};
 const rows=standings(players,results);
 const round=currentRound+1;
 return {status:'ready',round,...pairSwiss(rows,round)};
}
// Caller must persist the round and matches atomically with a unique tournament/round constraint.
