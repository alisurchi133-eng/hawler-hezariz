import assert from 'node:assert/strict';
import {pairSwiss,standings} from './swiss.mjs';
for(let n=2;n<=44;n++){
 const players=Array.from({length:n},(_,i)=>({uid:'p'+i,rating:2000-i*10,points:0}));
 const {pairs,bye}=pairSwiss(players);
 const ids=pairs.flatMap(p=>[p.white,p.black]).concat(bye?[bye]:[]);
 assert.equal(ids.length,n);assert.equal(new Set(ids).size,n);
 assert.equal(Boolean(bye),Boolean(n%2));
 const results=pairs.map(p=>({...p,result:'1/2-1/2'}));if(bye)results.push({white:bye,result:'bye'});
 const rows=standings(players,results);assert.equal(rows.reduce((s,p)=>s+p.points,0),Math.ceil(n/2));
 if(bye){const next=pairSwiss(rows,2);assert.notEqual(next.bye,bye);}
}
console.log('Swiss basic tests passed');
