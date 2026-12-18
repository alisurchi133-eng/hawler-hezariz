// One pointer gesture per board. Leave short taps to the existing click handler.
window.installBoardInput=function(board,{state,tap,clear}){
 if(!board||board.dataset.inputReady)return;
 board.dataset.inputReady='1';
 const selector='[data-q],[data-square],[data-sq]';
 const square=cell=>cell?.dataset.q||cell?.dataset.square||cell?.dataset.sq;
 let drag=null,suppress=false;
 const enabled=s=>s.game&&['game','online','puzzle','exam'].includes(s.mode);
 const cellAt=e=>document.elementFromPoint(e.clientX,e.clientY)?.closest(selector);
 const reset=()=>{
  if(!drag)return;
  const d=drag;drag=null;
  d.ghost?.remove();d.source.style.opacity='';d.mark?.remove();
  if(board.hasPointerCapture(d.id))board.releasePointerCapture(d.id);
 };
 board.style.touchAction='none';
 board.style.userSelect='none';
 board.addEventListener('pointerdown',e=>{
  suppress=false;
  if(e.pointerType==='touch'&&!e.isPrimary&&enabled(state())){reset();clear();suppress=true;e.preventDefault();return}
  if(!e.isPrimary||e.button!==0||drag)return;
  const cell=e.target.closest(selector),source=cell?.querySelector('img'),s=state();
  if(!source||!enabled(s)||s.game.get(square(cell))?.color!==s.side)return;
  drag={...s,id:e.pointerId,from:square(cell),source,x:e.clientX,y:e.clientY,fen:s.game.fen(),size:cell.getBoundingClientRect().width};
 });
 board.addEventListener('pointermove',e=>{
  const d=drag;if(!d||e.pointerId!==d.id)return;
  if(!d.ghost){
   if(Math.hypot(e.clientX-d.x,e.clientY-d.y)<6)return;
   board.setPointerCapture(e.pointerId);
   suppress=true;
   const ghost=d.source.cloneNode();
   ghost.style.cssText='position:fixed;left:0;top:0;z-index:2147483646;pointer-events:none;width:'+d.size+'px;height:'+d.size+'px;filter:drop-shadow(0 4px 4px #0006)';
   d.ghost=ghost;d.source.style.opacity='.28';
   d.mark=document.createElement('div');
   d.mark.style.cssText='position:fixed;pointer-events:none;z-index:2147483645;box-shadow:inset 0 0 0 4px #ffc653';
   document.body.append(d.mark,ghost);
  }
  d.ghost.style.transform='translate3d('+(e.clientX-d.size/2)+'px,'+(e.clientY-d.size/2)+'px,0)';
  const cell=cellAt(e);
  d.mark.hidden=!cell||!board.contains(cell);
  if(!d.mark.hidden){const r=cell.getBoundingClientRect();Object.assign(d.mark.style,{left:r.left+'px',top:r.top+'px',width:r.width+'px',height:r.height+'px'});}
 });
 window.addEventListener('pointerup',e=>{
  const d=drag;if(!d||d.id!==e.pointerId)return;
  const cell=cellAt(e),to=square(cell);reset();
  if(!d.ghost||!to||!board.contains(cell)||to===d.from)return;
  const s=state();
  if(d.game!==s.game||s.game.fen()!==d.fen||s.mode!==d.mode||s.flip!==d.flip||s.side!==d.side)return;
  const pre=s.game.turn()!==s.side;
  if(!pre&&!s.game.moves({square:d.from,verbose:true}).some(m=>m.to===to))return;
  if((pre?s.pmFrom:s.selected)!==d.from)tap(d.from);
  if((pre?state().pmFrom:state().selected)===d.from)tap(to);
 },true);
 board.addEventListener('click',e=>{if(suppress&&e.detail){e.stopImmediatePropagation();suppress=false}},true);
 window.addEventListener('pointercancel',reset);
 window.addEventListener('blur',reset);
 board.addEventListener('lostpointercapture',e=>{if(e.target===board&&e.pointerId===drag?.id)reset()});
 board.addEventListener('contextmenu',e=>{if(enabled(state())){e.preventDefault();reset();clear()}});
 window.addEventListener('keydown',e=>{if(e.key==='Escape'&&enabled(state())&&!document.querySelector('dialog[open]')){reset();clear()}});
};
