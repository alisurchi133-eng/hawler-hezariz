import test from 'node:test';
import assert from 'node:assert/strict';
import {createHmac} from 'node:crypto';
import {relay} from './voice.mjs';
test('TURN: missing secret uses direct mode and credentials expire',async()=>{
 assert.equal(await relay({},'a'),null);
 const s=await relay({TURN_SECRET:'test',TURN_URLS:'turns:relay.example.org:5349,https://bad'},'a',1000);
 assert.equal(s.username,'3601:a');
 assert.deepEqual(s.urls,['turns:relay.example.org:5349']);
 assert.equal(s.credential,createHmac('sha1','test').update(s.username).digest('base64'));
});
