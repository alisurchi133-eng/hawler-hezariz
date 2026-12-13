const C='hhr-shaband-modular-v477-visible-king';const assets=['./tournament-board.html','./tournament.html','./tournament.js?v=400','./tournament-api.js?v=375','./tournament-match.html','./tournament-match.js?v=477','./tournament-legacy.html','./tournament-legacy.js?v=370','./','./index.html','./home.html','./support.html','./floating-music.js?v=412','./floating-music.js?v=412','./floating-music.js?v=412','./floating-music.js?v=412','./academy.html','./voice.html','./settings.html','./about.html','./phase-e.css','./phase-e.js?v=412','./app.js?v=477','./app.js?v=477','./friend-firebase-v413.js','./friend-profile-v413.js','./hybrid-profile.js','./hybrid-rating.js','./learn.html','./piece-training.html','./computer.html','./computer-ui431.js?v=473','./app.js?v=477','./maia-client-v472.js','./maia-worker-v472.js','./game.html','./gm-history.js?v=429','./app.js?v=477','./online.html','./challenge-session-v412.js','./challenge-notifications-v418.js','./floating-music.js?v=412','./shared-session.js?v=409','./board-style-v477.js','./team-battle.html','./team-game.html','./team-battle.js?v=477','./team-battle.js?v=477','./player.html','./friends.html','./friends.js?v=440','./leaderboard.html','./leaderboard.js','./privacy.html','./profile.html','./lichess-connect.js?v=343','./profile.js?v=469','./rating-portal-v420.js','./matchmaking.html','./friend.html','./friend-game.html','./online-arena-v443.js?v=443','./online-arena-v443.css?v=443','./app.js?v=477','./invite-share.js?v=336','./champion.html','./champion-game.html','./champion.js?v=477','./champion.js?v=477','./exam.html','./puzzle.html','./review.html','./line-analysis.html','./line-analysis-v468.js?v=477','./manifest.json','./icon-192.png','./icon-512.png','./stockfish-19-lite-single.js','./stockfish-19-lite-single.wasm','./stockfish-19-asm.js','https://cdnjs.cloudflare.com/ajax/libs/chess.js/0.10.3/chess.min.js'];self.addEventListener('install',e=>e.waitUntil(caches.open(C).then(c=>Promise.allSettled([...new Set(assets)].filter(a=>!a.includes('stockfish-')&&!a.startsWith('https:')).map(a=>c.add(a)))).then(()=>self.skipWaiting())));self.addEventListener('activate',e=>e.waitUntil(caches.keys().then(keys=>Promise.all(keys.filter(k=>k.startsWith('hhr-')&&k!==C).map(k=>caches.delete(k)))).then(()=>self.clients.claim())));self.addEventListener('fetch',e=>{const url=new URL(e.request.url);if(url.origin!==self.location.origin||e.request.headers.has('Authorization')||url.pathname.includes('/api/'))return;if(new URL(e.request.url).searchParams.has('code')||new URL(e.request.url).hostname==='lichess.org')return;if(e.request.method!=='GET'||e.request.destination==='audio'||e.request.headers.has('range')||/firebase|googleapis|gstatic|audius|soundcloud|sndcdn|jamendo|alquran|mp3quran/.test(new URL(e.request.url).hostname))return;e.respondWith(caches.open(C).then(async c=>{if(e.request.mode==='navigate'){try{return await fetch(e.request,{cache:'no-store'})}catch{return await c.match(e.request,{ignoreSearch:true})||await c.match('./index.html')}}if(url.origin===self.location.origin&&/\.(?:js|mjs|css)$/.test(url.pathname)){if(/\/stockfish-19-(?:lite-single|asm)\.js$/.test(url.pathname)){const cached=await c.match(e.request);if(cached)return cached;}try{const response=await fetch(e.request,{cache:'no-store'});if(response.ok){await c.put(e.request,response.clone());return response}return response}catch{return await c.match(e.request)||Response.error()}}const hit=await c.match(e.request);if(hit)return hit;const response=await fetch(e.request);if(response.ok&&/\.(?:wasm|png|svg|webp|woff2)$/.test(url.pathname)){try{await c.put(e.request,response.clone())}catch{}}return response}));});

// OS notification clicks open the authenticated inbox; accepting/rejecting is done only after authentication.
self.addEventListener('notificationclick',event=>{
 if(event.notification.data?.kind!=='shaband-invite')return;
 event.notification.close();
 event.waitUntil((async()=>{
  const url=new URL('index.html?inbox=1&v=419',self.registration.scope).href;
  const windows=await self.clients.matchAll({type:'window',includeUncontrolled:true});
  const existing=windows.find(client=>client.url===url&&typeof client.focus==='function');
  if(existing){await existing.focus();return;}
  await self.clients.openWindow(url);
 })());
});

// FCM data-only messages are handled by the existing app service worker.
self.addEventListener('push',event=>{
 let payload;try{payload=event.data?.json()?.data}catch{return}
 if(payload?.kind!=='shaband-invite'||typeof payload.tag!=='string'||!/^shaband-invite:[A-Za-z0-9_-]{1,128}:[A-Za-z0-9_-]{1,128}:\d+$/.test(payload.tag))return;
 const expires=Number(payload.expires);if(!Number.isFinite(expires)||expires<=Date.now()||expires>Date.now()+310000)return;
 event.waitUntil((async()=>{
  const existing=await self.registration.getNotifications({tag:payload.tag});
  if(existing.length)return;
  await self.registration.showNotification('SHABAND · بانگهێشتی نوێ',{body:'بانگهێشتێکی یاریی شەترەنجت هەیە. بۆ قبوڵکردن یان ڕەتکردنەوە بیکەرەوە.',icon:new URL('icon-192.png',self.registration.scope).href,tag:payload.tag,renotify:false,data:{kind:'shaband-invite'}});
 })());
});
