window.shabandHistoricalMove=async function(name,fen,legal){
 const slug=name.toLowerCase().replace(/[^a-z0-9]+/g,'-').replace(/^-|-$/g,'');
 const cache=window.shabandGMBooks||(window.shabandGMBooks=new Map());
 if(!cache.has(slug))cache.set(slug,fetch('./gm-books/'+slug+'.json',{signal:AbortSignal.timeout(5000)}).then(r=>{if(!r.ok)throw Error('Book unavailable');return r.json()}).then(b=>b.schema===1&&b.games>0&&b.positions?b:null).catch(()=>null));
 const book=await cache.get(slug);if(!book)return null;
 const fields=fen.split(' ');if(!legal.some(m=>m.flags?.includes('e')))fields[3]='-';
 const row=book.positions[fields.slice(0,4).join(' ')];if(!row)return null;
 const moves=legal.map(m=>m.from+m.to+(m.promotion||'')).filter(m=>Number.isSafeInteger(row[m])&&row[m]>0);
 let total=moves.reduce((n,m)=>n+row[m],0);if(!total)return null;
 let pick=Math.random()*total;for(const m of moves){pick-=row[m];if(pick<0)return {move:m,games:book.games};}return null;
};
