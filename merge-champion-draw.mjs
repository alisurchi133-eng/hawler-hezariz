import fs from 'node:fs';
import assert from 'node:assert/strict';
const [source,target]=process.argv.slice(2);
assert(source&&target&&source!==target,'Supply distinct backup/output files');
const doc=JSON.parse(fs.readFileSync(source,'utf8').replace(/^\uFEFF/,''));
const rule=doc.rules?.championRequests?.$room?.$request;
assert(rule&&typeof rule['.validate']==='string','Missing championRequests validation');
const anchor="newData.child('action').val() === 'resign'",add="(newData.child('action').val() === 'draw' && newData.child('ply').isNumber() && newData.child('at').isNumber() && newData.child('white').isString() && newData.child('black').isString() && (root.child('championRooms').child($room).child('white').val() === auth.uid || root.child('championRooms').child($room).child('black').val() === auth.uid))";
if(!rule['.validate'].includes(add)){
 assert(rule['.validate'].includes(anchor)&&!rule['.validate'].includes("newData.child('action').val() === 'draw'"),'Unexpected draw rule; review manually');
 rule['.validate']=rule['.validate'].replace(anchor,anchor+' || '+add);
}
fs.writeFileSync(target,JSON.stringify(doc,null,2)+'\n',{flag:'wx'});
console.log('Merged champion draw validation only. Backup preserved.');
