(()=>{
 const moves=document.getElementById('mv');
 if(!moves)return;
 function sync(){
   if(typeof S==='undefined'||!S.g)return;
   const online=document.body.dataset.route==='online';
   const color=online?side:S.side;
   const done=online?!!onlineState?.state?.result:S.g.game_over();
   for(const id of ['clockBottom','clockTop']){
     const clock=document.getElementById(id);
     if(clock)clock.dataset.turn=!done&&((S.g.turn()===color)===(id==='clockBottom'))?'yes':'no';
   }
   moves.scrollLeft=moves.scrollWidth;
 }
 new MutationObserver(sync).observe(moves,{childList:true});
 const status=document.getElementById("friendArenaStatus");
 if(status)new MutationObserver(sync).observe(status,{childList:true,characterData:true,subtree:true});
 sync();
})();
(()=>{
 const moves=document.getElementById('mv');
 if(!moves)return;
 function material(){
  if(typeof S==='undefined'||!S.g)return;
  const colors={w:[],b:[]},cost={p:1,n:3,b:3,r:5,q:9},icons={p:'♟',n:'♞',b:'♝',r:'♜',q:'♛'};
  let diff=0;
  for(const m of S.g.history({verbose:true})){
   if(m.captured)colors[m.color].push(m.captured);
   diff+=(m.color==='w'?1:-1)*((cost[m.captured]||0)+(m.promotion?cost[m.promotion]-1:0));
  }
  const player=S.mode==='online'?side:S.side;
  for(const id of ['playerLine','opponentLine']){
   const box=document.querySelector('#'+id+' .identity');
   if(!box)continue;
   const c=id==='playerLine'?player:player==='w'?'b':'w';
   let row=box.querySelector('.shTaken');
   if(!row){row=document.createElement('bdi');row.className='shTaken';box.append(row)}
   const lead=c==='w'?diff:-diff;
   row.textContent=Object.keys(icons).map(k=>{const n=colors[c].filter(p=>p===k).length;return n?icons[k]+(n>1?n:''):''}).join('')+(lead>0?' +'+lead:'');
  }
 }
 new MutationObserver(material).observe(moves,{childList:true});material();
})();
