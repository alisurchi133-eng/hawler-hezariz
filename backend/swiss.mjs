// Swiss pairing helper. No payment or database side effects.
export function pairSwiss(players,round=1){
 const sorted=[...players].sort((a,b)=>(b.points||0)-(a.points||0)||b.rating-a.rating||a.uid.localeCompare(b.uid));
 const pairs=[];let bye=null;
 if(sorted.length%2){const min=Math.min(...sorted.map(p=>p.byes||0));let i=sorted.length-1;while((sorted[i].byes||0)!==min)i--;bye=sorted.splice(i,1)[0].uid;}
 const cost=(a,b)=>((a.opponents||[]).includes(b.uid)||(b.opponents||[]).includes(a.uid)?1000000:0)+Math.abs((a.points||0)-(b.points||0))*1000+Math.abs(a.rating-b.rating)/100;
 if(round===1){const half=sorted.length/2;for(let i=0;i<half;i++){const a=sorted[i],b=sorted[i+half];pairs.push(i%2===0?{white:a.uid,black:b.uid}:{white:b.uid,black:a.uid});}return {pairs,bye};}
 while(sorted.length){const a=sorted.shift();let j=0;for(let i=1;i<sorted.length;i++)if(cost(a,sorted[i])<cost(a,sorted[j]))j=i;const b=sorted.splice(j,1)[0];const balance=p=>(p.whites||0)-(p.blacks||0);const white=balance(a)<balance(b)||balance(a)===balance(b)&&round%2===1?a:b; pairs.push({white:white.uid,black:white===a?b.uid:a.uid});}
 return {pairs,bye};
}
export function standings(players,results){const rows=players.map(p=>({...p,points:0,buchholz:0,opponents:[],byes:0,whites:0,blacks:0}));const map=new Map(rows.map(p=>[p.uid,p]));for(const g of results){const w=map.get(g.white),b=map.get(g.black);if(!w)throw Error('Unknown player');if(!g.black&&g.result==='bye'){w.points++;w.byes++;continue;}if(!b||!['1-0','0-1','1/2-1/2'].includes(g.result))throw Error('Invalid result');w.points+=g.result==='1-0'?1:g.result==='0-1'?0:.5;b.points+=g.result==='0-1'?1:g.result==='1-0'?0:.5;w.opponents.push(b.uid);b.opponents.push(w.uid);w.whites++;b.blacks++;}for(const p of rows)p.buchholz=p.opponents.reduce((s,u)=>s+map.get(u).points,0);return rows.sort((a,b)=>b.points-a.points||b.buchholz-a.buchholz||b.rating-a.rating||a.uid.localeCompare(b.uid));}
