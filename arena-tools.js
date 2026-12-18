// Common tools for the live arenas. Keep private game data in the current tab.
(()=>{
 const node=(tag,text)=>{const e=document.createElement(tag);if(text)e.textContent=text;return e};
 const button=(label,fn)=>{const b=node('button',label);b.type='button';b.onclick=fn;return b};
 function sheet(title){
  const d=node('dialog'),heading=node('strong',title),grid=node('div'),note=node('p'),actions=node('div');
  d.className='shReplay';grid.className='shMini';actions.className='shChoices';
  const close=button('داخستن ×',()=>d.close());
  d.append(heading,grid,note,actions,close);document.body.append(d);d.onclose=()=>d.remove();d.showModal();
  return {d,heading,grid,note,actions};
 }
 function paint(grid,g,color,tap,selected,last){
  const cells=[];
  for(let j=0;j<64;j++){
   const i=color==='b'?63-j:j,x=i%8,y=i>>3,sq='abcdefgh'[x]+(8-y),piece=g.get(sq);
   const cell=node('div');cell.style.background=selected===sq?'#e9c64c':last&&[last.from,last.to].includes(sq)?'#ddc566':(x+y)%2?'#b48760':'#efdab9';
   if(tap)cell.onclick=()=>tap(sq);
   if(piece){const img=node('img');img.alt=piece.type;img.src='./assets/piece-v488/cburnett/'+piece.color+piece.type.toUpperCase()+'.svg';cell.append(img)}
   cells.push(cell);
  }
  grid.replaceChildren(...cells);
 }
 window.watchPublic=(subscribe)=>{
  const {d,heading,grid,note}=sheet('سەیرکردنی ڕاستەوخۆ');
  const stop=subscribe(v=>{
   if(!v||v.visibility!=='public'){grid.replaceChildren();note.textContent='ژوور داخرا';return}
   const g=new Chess();if(v.state.pgn&&!g.load_pgn(v.state.pgn))return;
   heading.textContent=[v.white,v.black].map(id=>v.members?.[id]?.name||'…').join('  •  ');
   note.textContent=v.state.result||(!v.black?'چاوەڕوانی یاریزان':g.turn()==='w'?'نۆرەی سپی':'نۆرەی ڕەش');
   paint(grid,g,'w',null,null,g.history({verbose:true}).pop());
  });
  d.addEventListener('close',stop,{once:true});
 };
 const price={p:1,n:3,b:3,r:5,q:9,k:0};
 window.quickReview=(game,color)=>{
  const history=game.history({verbose:true}),g=new Chess(game.fen()),{heading,grid,note,actions}=sheet('پێداچوونەوە');
  let i=history.length,mode=false,from=null;
  // Find the player's most expensive immediate loss, including checkmate.
  let risk=0,at=-1;
  history.forEach((m,k)=>{
   if(!k||m.color===color)return;
   const cost=m.san.endsWith('#')?100:(price[m.captured]||0)-(price[history[k-1].captured]||0);
   if(cost>risk){risk=cost;at=k-1}
  });
  function show(n,practice=false){
   i=n;mode=practice;from=null;g.reset();
   for(const m of history.slice(0,n))g.move(m);
   heading.textContent=practice?'ڕاهێنان لە یاریی خۆت':'پێداچوونەوە · '+n+' / '+history.length;
   note.textContent=practice?'دوای '+history[n].san+' بەرامبەر '+history[n+1].san+' یاری کرد. جووڵەیەکی تر تاقی بکەرەوە.':history[n-1]?.san||'سەرەتای یاری';
   prev.disabled=!i;next.disabled=i===history.length;paint(grid,g,color,mode?attempt:null,null,history[n-1]);
  }
  function attempt(sq){
   if(g.get(sq)?.color===color){from=sq;paint(grid,g,color,attempt,from);return}
   if(!from)return;
   const m=g.move({from,to:sq,promotion:'q'});
   if(!m){note.textContent='ئەم جووڵەیە ڕێگەپێدراو نییە';return}
   const reply=history[i+1],still=g.moves({verbose:true}).some(x=>x.from===reply.from&&x.to===reply.to&&(risk===100?x.san.endsWith('#'):x.captured===reply.captured));
   note.textContent=still?'هێشتا هەمان مەترسی هەیە.':'ئەو وەڵامەی پێشوو ڕێگری لێ کرا. هەموو وەڵامەکانی تر هەڵنەسەنگێنراون.';
   paint(grid,g,color,null,null,m);
  }
  const prev=button('پێشوو',()=>show(i-1)),next=button('دواتر',()=>show(i+1));
  actions.append(button('سەرەتا',()=>show(0)),prev,next,button('کۆتایی',()=>show(history.length)));
  if(at>=0)actions.append(button('ڕاهێنان',()=>show(at,true)));
  show(history.length);
 };
 window.offerReview=(anchor,pgn,color)=>{
  if(!anchor||!pgn)return;
  const review=document.getElementById('quickReplay')||button('پێداچوونەوە',null);
  review.id='quickReplay';
  review.onclick=()=>{const g=new Chess();if(g.load_pgn(pgn))window.quickReview(g,color)};
  if(!review.isConnected)anchor.after(review);
 };
 let cached;
 window.voiceOptions=async user=>{
  const base={iceServers:[{urls:'stun:stun.l.google.com:19302'}]};
  if(!user)return base;
  if(cached?.id===user.uid&&cached.until>Date.now())return cached.config;
  try{
   const token=await user.getIdToken();
   const res=await fetch('https://shaband-api.alisurchi133.workers.dev/api/voice/ice',{headers:{Authorization:'Bearer '+token},cache:'no-store',signal:AbortSignal.timeout(2500)});
   if(res.ok){const data=await res.json();if(data.server)base.iceServers.push(data.server)}
  }catch{}
  cached={id:user.uid,until:Date.now()+(base.iceServers.length>1?600000:30000),config:base};
  return base;
 };
})();
// Reuse measured requests instead of polling just to draw the connection indicator.
document.addEventListener('DOMContentLoaded',()=>{
 if(document.body.dataset.route)return;
 const indicator=document.createElement('small');
 indicator.id='shSignal';document.body.append(indicator);
 function update(){
  const rtt=Number(document.body.dataset.syncRtt);
  indicator.hidden=!document.body.classList.contains('sh443-active')||(!rtt&&navigator.onLine);
  indicator.textContent=navigator.onLine?rtt+' ms':'پەیوەندی پچڕا';
  indicator.style.color=navigator.onLine&&rtt<400?'#b4d3b7':'#ffb999';
 }
 new MutationObserver(update).observe(document.body,{attributes:true,attributeFilter:['class','data-sync-rtt']});
 addEventListener('online',update);addEventListener('offline',update);update();
});
