/* Shared board appearance. No game or account state is stored here.
 * Piece assets: Colin M. L. Burnett (GPL-2.0-or-later), Alexis Luengas (Apache-2.0).
 * https://github.com/lichess-org/lila/blob/master/COPYING.md
 */
(function(){
 const key='shaband-board-style-v416',styles={lichess:{set:'cburnett',light:'#f0d9b5',dark:'#b58863'},green:{set:'chessnut',light:'#eeeed2',dark:'#769656'}};
 let chosen='lichess';try{const saved=localStorage.getItem(key);chosen=Object.prototype.hasOwnProperty.call(styles,saved)?saved:localStorage.getItem('shaband-board-theme')==='green'?'green':'lichess'}catch{}
 const root=document.documentElement;
 const piece=(c,p)=>'https://lichess1.org/assets/piece/'+styles[chosen].set+'/'+c+p.toUpperCase()+'.svg';
 const css=document.createElement('style');css.textContent=
 '#bd .s.l,#board .light{background:var(--sh-board-light)!important}#bd .s.d,#board .dark{background:var(--sh-board-dark)!important}'+
 '#board .pm,#board .premove,#bd .pm{box-shadow:inset 0 0 0 100px #a45ad477!important}'+
 '#liveControls #onlineResign,#liveControls #onlineDraw{display:none!important}.shBoardChoice{display:block;margin:7px 0;color:#ead8aa;font-size:13px}.shBoardChoice select{display:block;width:100%;margin-top:5px;padding:8px;background:#30271b;color:#f3e7c7;border:1px solid #8a7138;border-radius:8px;font:inherit}'+
 '.shUnifiedMenu{position:relative;display:inline-block;flex:none}.shUnifiedMenu summary{list-style:none;cursor:pointer;display:grid;place-items:center;min-width:44px;min-height:40px;border:1px solid #806b32;border-radius:9px;color:#e5b94d;background:#25221a;font-size:23px}.shUnifiedMenu summary::-webkit-details-marker{display:none}.shUnifiedPanel{position:absolute;inset-inline-start:0;top:calc(100% + 6px);z-index:1000;width:min(250px,78vw);padding:10px;background:#25221a;border:1px solid #806b32;border-radius:10px;box-shadow:0 8px 24px #0008}.shUnifiedPanel button,.shUnifiedPanel select{display:block;width:100%;margin:5px 0;padding:8px;font:inherit}.shUnifiedPanel label{display:block}.shUnifiedPanel .actions{display:block}.shUnifiedPanel .pmSettings{display:block}.shUnifiedPanel .pmSettings label{display:block}';
 css.textContent += '#bd .sh-king-check,#board .sh-king-check,#bd .sh-king-mate,#board .sh-king-mate{position:relative;outline:none!important;box-shadow:inset 0 0 0 clamp(2px,.55vw,4px) #e42c3c!important}#bd .s.sh-king-mate,#board .sh-king-mate{background:#c92d3e!important}#bd .sh-king-mate .p,#board .sh-king-mate .piece,#board .sh-king-mate>img{transform:rotate(65deg) scale(.84)!important;transform-origin:center;animation:none!important}#bd .sh-king-mate::after,#board .sh-king-mate::after{content:"#"!important;position:absolute;top:3px;right:3px;bottom:auto;left:auto;display:grid;place-items:center;width:30%;height:30%;min-width:14px;min-height:14px;max-width:26px;max-height:26px;background:#701422!important;color:white;font:bold clamp(11px,2.6vw,19px)/1 Arial,sans-serif;border:1px solid #ffacac;border-radius:50%;z-index:5;pointer-events:none;box-shadow:none!important;transform:none!important}';css.textContent += '#bd .s.sh-king-mate.sh-king-mate,#board .sh-king-mate.sh-king-mate{background:#c92d3e!important}#bd .s.sh-king-mate.sh-king-mate::after,#board .sh-king-mate.sh-king-mate::after{content:none!important;display:none!important}#bd .s.sh-king-mate.sh-king-mate .p,#board .sh-king-mate.sh-king-mate .piece,#board .sh-king-mate.sh-king-mate>img{transform:rotate(65deg) scale(.84)!important;animation:none!important}';document.head.append(css);
 function apply(value){
  if(!Object.prototype.hasOwnProperty.call(styles,value))return;
  chosen=value;root.style.setProperty('--sh-board-light',styles[value].light);root.style.setProperty('--sh-board-dark',styles[value].dark);
  try{localStorage.setItem(key,value);localStorage.setItem('shaband-board-theme',value==='green'?'green':'original')}catch{}
  document.querySelectorAll('img[src*="/assets/piece/"]').forEach(img=>{const m=img.getAttribute('src').match(/\/([wb])([PNBRQK])\.svg$/i);if(m)img.src=piece(m[1].toLowerCase(),m[2]);});
  document.querySelectorAll('[data-sh-board-select]').forEach(s=>s.value=value);
 }
 function add(panel){
  if(!panel||panel.querySelector('[data-sh-board-select]'))return;
  const label=document.createElement('label');label.className='shBoardChoice';label.textContent='شێوازی بۆرد و پارچەکان';
  const select=document.createElement('select');select.dataset.shBoardSelect='1';select.setAttribute('aria-label','Board and pieces');
  select.add(new Option('Lichess · Brown / Cburnett','lichess'));select.add(new Option('Chess.com-style · Green / Chessnut','green'));select.value=chosen;select.onchange=()=>apply(select.value);label.append(select);panel.append(label);
 }
 function menu(container){
  const d=document.createElement('details');d.className='shUnifiedMenu';const summary=document.createElement('summary');summary.textContent='☰';summary.setAttribute('aria-label','Game options');const panel=document.createElement('div');panel.className='shUnifiedPanel';d.append(summary,panel);container.prepend(d);add(panel);
  document.addEventListener('click',e=>{if(!d.contains(e.target))d.open=false});document.addEventListener('keydown',e=>{if(e.key==='Escape')d.open=false});
  return panel;
 }
 function kingState(g){if(!g||!g.in_check())return null;return {side:g.turn(),mate:g.in_checkmate()};}function kingClass(state,p){return state&&p?.type==='k'&&p.color===state.side?(state.mate?' sh-king-mate':' sh-king-check'):'';}function paintKing(board){if(!board)return;const target=board.querySelector('.sh-king-check,.sh-king-mate'),mate=!!target?.classList.contains('sh-king-mate');for(const marker of board.querySelectorAll('[data-sh-king-marker]')){if(marker.parentElement!==target||marker.dataset.shKingMarker!==(mate?'mate':'check'))marker.remove();}if(!target||target.querySelector('[data-sh-king-marker]'))return;const marker=document.createElement('span');marker.dataset.shKingMarker=mate?'mate':'check';marker.setAttribute('aria-hidden','true');marker.style.cssText='position:absolute!important;inset:0!important;z-index:20!important;pointer-events:none!important;box-sizing:border-box!important;border:clamp(2px,.6vw,4px) solid #ed263c!important;border-radius:2px!important;display:block!important;background:none!important;';if(mate){const badge=document.createElement('span');badge.textContent='#';badge.style.cssText='position:absolute!important;right:1px!important;top:1px!important;display:grid!important;place-items:center!important;width:30%!important;height:30%!important;min-width:14px!important;min-height:14px!important;background:#701422!important;color:white!important;border:1px solid #ffacac!important;border-radius:50%!important;font:bold clamp(11px,2.6vw,19px)/1 Arial!important;';marker.append(badge);}target.append(marker);}
window.shabandBoardStyle={piece,apply,add,menu,kingState,kingClass,paintKing};
 apply(chosen);
 window.addEventListener('storage',e=>{if(e.key===key&&Object.prototype.hasOwnProperty.call(styles,e.newValue))apply(e.newValue)});
})();