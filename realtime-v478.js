// Authenticated change notifications; polling is always retained as fallback.
export function connectSignals(key,getToken,wake){
 let ws=null,timer=null,heartbeat=null,stopped=false,delay=1000,open=false,last=0,ping=0;
 const alive=()=>open;
 function mark(v){open=v;document.body.dataset.realtime=v?'websocket':'polling'}
 function retry(){if(stopped)return;clearTimeout(timer);timer=setTimeout(start,delay);delay=Math.min(30000,delay*2)}
 async function start(){if(stopped||ws)return;try{const token=await getToken();if(stopped)return;const socket=new WebSocket('wss://shaband-api.alisurchi133.workers.dev/api/realtime/'+encodeURIComponent(key),['shaband.v1','auth.'+token]);ws=socket;last=Date.now();socket.onopen=()=>{if(ws!==socket)return;mark(true);delay=1000;wake();heartbeat=setInterval(()=>{if(ws!==socket)return;if(Date.now()-last>35000){socket.close();return;}ping=performance.now();socket.send('ping')},12000)};socket.onmessage=e=>{last=Date.now();if(e.data==='changed'||e.data==='ready')wake();if(e.data==='pong'&&ping)document.body.dataset.socketRtt=String(Math.round(performance.now()-ping));};socket.onerror=()=>socket.close();socket.onclose=()=>{if(ws!==socket)return;ws=null;clearInterval(heartbeat);mark(false);wake();retry()};}catch{mark(false);retry()}}
 function close(){stopped=true;clearTimeout(timer);clearInterval(heartbeat);const socket=ws;ws=null;mark(false);socket?.close();}
 start();return {alive,close};
}