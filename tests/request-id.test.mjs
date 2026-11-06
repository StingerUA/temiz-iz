import test from 'node:test';
import assert from 'node:assert/strict';
import {newRequestId} from '../live/request-id.mjs';
test('local HTTP fallback generates a valid version 4 idempotency key',()=>{
 const source={getRandomValues:b=>crypto.getRandomValues(b)};
 const a=newRequestId(source),b=newRequestId(source);
 assert.match(a,/^[a-f0-9]{8}-[a-f0-9]{4}-4[a-f0-9]{3}-[89ab][a-f0-9]{3}-[a-f0-9]{12}$/);assert.notEqual(a,b);
});
