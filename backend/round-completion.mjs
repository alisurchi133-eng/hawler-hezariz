import {standings} from './swiss.mjs';
import {roundResults} from './match-result.mjs';
export function completeRound({players,previousResults,matches,currentRound,totalRounds,restSeconds},now=Date.now()){
 if(!Number.isInteger(currentRound)||currentRound<1||!Number.isInteger(totalRounds)||currentRound>totalRounds||totalRounds>11)throw Error('Invalid round');
 if(![0,30,60,120,180,240,300].includes(restSeconds))throw Error('Invalid rest');
 if(!Array.isArray(players)||players.length<2||players.length>44||new Set(players.map(p=>p.uid)).size!==players.length)throw Error('Invalid roster');
 if(matches.some(m=>m.status!=='finished'))return {status:'playing'};
 const results=roundResults(matches);
 const ids=results.flatMap(r=>r.black?[r.white,r.black]:[r.white]);
 if(ids.length!==players.length||players.some(p=>!ids.includes(p.uid)))throw Error('Incomplete round');
 if(previousResults.length!==(currentRound-1)*Math.ceil(players.length/2))throw Error('Incomplete history');
 const rows=standings(players,[...previousResults,...results]);
 const ranked=rows.map((p,i)=>({...p,rank:i+1}));
 if(currentRound===totalRounds)return {status:'finished',standings:ranked,winner:ranked[0].uid,finishedAt:now};
 return {status:'rest',standings:ranked,nextRound:currentRound+1,restUntilMs:now+restSeconds*1000};
}
// Persist transitions atomically; invoke only with trusted server match records.
