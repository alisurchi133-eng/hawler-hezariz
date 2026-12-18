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
