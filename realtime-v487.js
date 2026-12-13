import {decodeState} from './state-delta-v487.js';
// Sent mutations are never automatically replayed through HTTP.
export function connectSignals(key,getToken,wake,onState){
 let ws=null,timer=null,heartbeat=null,stopped=false,delay=1000,open=false,turbo=false,last=0,ping=0,seq=0,waiting=null,baseline=null,clockSample=null;
 const alive=()=>open,canCommand=()=>open&&turbo&&ws?.readyState===1;
 function mark(v){open=v;turbo=v&&['shaband.v2','shaband.v3'].includes(ws?.protocol);document.body.dataset.realtime=v?(ws?.protocol==='shaband.v3'?'turbo-delta':turbo?'turbo':'websocket'):'polling';if(!v){delete document.body.dataset.socketRtt;clockSample=null;}}
 function failWaiting(error){if(!waiting)return;const p=waiting;waiting=null;clearTimeout(p.timer);p.reject(error);}
 function retry(){if(stopped)return;clearTimeout(timer);timer=setTimeout(start,delay);delay=Math.min(30000,delay*2)}
 async function start(){if(stopped||ws)return;try{
 const token=await getToken();if(stopped)return;
 const socket=new WebSocket('wss://shaband-api.alisurchi133.workers.dev/api/realtime/'+encodeURIComponent(key),['shaband.v3','shaband.v2','shaband.v1','auth.'+token]);ws=socket;last=Date.now();seq=0;baseline=null;
 socket.onopen=()=>{if(ws!==socket)return;mark(true);delay=1000;wake();heartbeat=setInterval(()=>{if(ws!==socket)return;if(Date.now()-last>35000){socket.close();return;}ping=performance.now();try{socket.send('ping')}catch{socket.close()}},12000)};
 socket.onmessage=e=>{if(ws!==socket)return;last=Date.now();if(e.data==='changed'||e.data==='ready'){wake();return;}if(e.data==='pong'){if(ping){const rtt=performance.now()-ping;document.body.dataset.socketRtt=String(Math.round(rtt));if(rtt>=0&&rtt<=1000)clockSample={ms:rtt/2,at:performance.now()};}return;}
 let m;try{m=JSON.parse(e.data)}catch{return}
 if(socket.protocol==='shaband.v3'&&(m?.type==='state'||(m?.type==='reply'&&m.status===200))){const next=decodeState(baseline,m);if(!next){socket.close();wake();return;}baseline=next;m.state=next.state;document.body.dataset.deltaBytes=String(e.data.length);}
 if(m?.type==='state'&&m.state){try{onState?.(m.state)}catch{wake()}return;}
 if(m?.type==='reply'&&waiting?.id===m.id){const p=waiting;waiting=null;clearTimeout(p.timer);document.body.dataset.moveRtt=String(Math.round(performance.now()-p.start));if(m.status===200&&m.state)p.resolve(m.state);else{p.reject(Object.assign(Error(m.error||'Game request rejected'),{status:m.status}));wake();}}
 };
 socket.onerror=()=>socket.close();
 socket.onclose=()=>{if(ws!==socket)return;ws=null;clearInterval(heartbeat);mark(false);failWaiting(Error('Connection lost; checking game state'));wake();retry()};
 }catch{mark(false);retry()}}
 function command(action,input={}){
  if(!canCommand()||waiting)return Promise.reject(Error('Game connection unavailable'));
  const id=++seq,socket=ws;
  return new Promise((resolve,reject)=>{const p={id,resolve,reject,start:performance.now()};p.timer=setTimeout(()=>{if(waiting!==p)return;failWaiting(Error('Response delayed; checking game state'));socket.close();wake()},10000);waiting=p;try{socket.send(JSON.stringify({type:'command',id,action,input}))}catch{failWaiting(Error('Connection lost; checking game state'));socket.close();wake()}});
 }
 function close(){stopped=true;clearTimeout(timer);clearInterval(heartbeat);const socket=ws;ws=null;mark(false);failWaiting(Error('Game connection closed'));socket?.close();}
 const displayDelay=()=>clockSample&&performance.now()-clockSample.at<30000?Math.min(150,clockSample.ms):0;
 start();return {alive,canCommand,command,close,displayDelay};
}