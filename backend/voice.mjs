// coturn REST credentials. The shared secret stays in Worker secrets.
export async function relay(env,uid,now=Date.now()){
 const urls=(env.TURN_URLS||'').split(',').map(s=>s.trim()).filter(s=>/^turns?:[a-z0-9.-]+:\d+(\?transport=(udp|tcp))?$/i.test(s));
 if(!urls.length||!env.TURN_SECRET)return null;
 const enc=new TextEncoder();
 const key=await crypto.subtle.importKey('raw',enc.encode(env.TURN_SECRET),{name:'HMAC',hash:'SHA-1'},false,['sign']);
 const username=Math.floor(now/1000+3600)+':'+uid;
 const mac=await crypto.subtle.sign('HMAC',key,enc.encode(username));
 return {urls,username,credential:btoa(String.fromCharCode(...new Uint8Array(mac)))};
}
