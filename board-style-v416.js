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
 document.head.append(css);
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
 window.shabandBoardStyle={piece,apply,add,menu};
 apply(chosen);
 window.addEventListener('storage',e=>{if(e.key===key&&Object.prototype.hasOwnProperty.call(styles,e.newValue))apply(e.newValue)});
})();