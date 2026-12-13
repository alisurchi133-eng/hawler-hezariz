// A socket-local baseline is only a transport optimization. Reconnect/hibernation sends a full snapshot.
export function statePacket(previous,state,seq){
 const full={seq,state};if(!previous)return full;
 const set={},remove=[];
 for(const k of Object.keys(state))if(!Object.hasOwn(previous.state,k)||JSON.stringify(previous.state[k])!==JSON.stringify(state[k]))set[k]=state[k];
 for(const k of Object.keys(previous.state))if(!Object.hasOwn(state,k))remove.push(k);
 const delta={seq,base:previous.seq,delta:{set,remove}};
 return JSON.stringify(delta).length<JSON.stringify(full).length?delta:full;
}
export function decodeState(previous,packet){
 if(!Number.isSafeInteger(packet.seq)||packet.seq<1)return null;
 if(packet.state&&typeof packet.state==='object'&&!Array.isArray(packet.state))return {seq:packet.seq,state:packet.state};
 if(!previous||packet.base!==previous.seq||packet.seq!==previous.seq+1||!packet.delta||!Array.isArray(packet.delta.remove)||!packet.delta.set||typeof packet.delta.set!=='object'||Array.isArray(packet.delta.set))return null;
 const state={...previous.state};for(const k of packet.delta.remove){if(typeof k!=='string'||['__proto__','constructor','prototype'].includes(k))return null;delete state[k];}
 for(const [k,v] of Object.entries(packet.delta.set)){if(['__proto__','constructor','prototype'].includes(k))return null;state[k]=v;}
 return {seq:packet.seq,state};
}
