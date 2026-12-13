import fs from 'node:fs';
import assert from 'node:assert/strict';
const [source,target]=process.argv.slice(2);
if(!source||!target||source===target)throw Error('Usage: node merge-friend-rules.mjs BACKUP.json OUTPUT.json');
const doc=JSON.parse(fs.readFileSync(source,'utf8').replace(/^\uFEFF/,''));
const current=doc.rules?.friendInvites?.$to?.$from;
assert(current&&typeof current['.write']==='string'&&current.room,'Missing existing friendInvites rule; nothing changed');
const patch=JSON.parse(fs.readFileSync(new URL('./Firebase_FriendInvites_PATCH.json',import.meta.url),'utf8')).friendInvites.$to.$from;
const anchor="root.child('timedRooms').child(newData.child('room').val()).child('white').val() === auth.uid && !root.child('timedRooms').child(newData.child('room').val()).child('black').exists()";
if(!current.mode){
 assert(current['.write'].includes(anchor),'Existing write rule differs; review manually');
 assert(current.room['.validate']==="newData.isString() && newData.val().matches(/^[a-f0-9]{32}$/)",'Existing room validation differs; review manually');
 current['.write']=current['.write'].replace(anchor,"(((!newData.child('mode').exists() || newData.child('mode').val() === 'friend') && "+anchor+") || (newData.child('mode').val() === 'champion' && root.child('championRooms').child(newData.child('room').val()).child('members').child(auth.uid).exists()) || (newData.child('mode').val() === 'team' && newData.child('room').val().matches(/^[A-F0-9]{16}$/)))");
 current.room['.validate']=patch.room['.validate'];
 current.mode=patch.mode;
}else{
 assert(current['.write'].includes("newData.child('mode').val() === 'team'")&&current.room['.validate']===patch.room['.validate']&&current.mode['.validate']===patch.mode['.validate'],'Existing mode rule differs; review manually');
}
const fullPatch=JSON.parse(fs.readFileSync(new URL('./Firebase_FriendInvites_PATCH.json',import.meta.url),'utf8'));
assert(!current['.read']||current['.read']===patch['.read'],'Existing child read differs; review manually');
current['.read']=patch['.read'];
assert(!doc.rules.challengeReceipts||JSON.stringify(doc.rules.challengeReceipts)===JSON.stringify(fullPatch.challengeReceipts),'Existing receipt rules differ; review manually');
doc.rules.challengeReceipts=fullPatch.challengeReceipts;
fs.writeFileSync(target,JSON.stringify(doc,null,2)+'\n',{flag:'wx'});
console.log('Merged friendInvites and challengeReceipts only. Backup preserved. Output: '+target);
