import assert from 'node:assert/strict';
import test from 'node:test';
import {compareWitness} from './data-witness-lib.mjs';
const baseline={observedAt:10000000,uptimeSeconds:5000,fingerprint:{integrity:'ok',dataSha256:'same'}};
test('restart witness does not pass without a later OS boot',()=>{assert.equal(compareWitness(baseline,{...baseline,observedAt:10010000,uptimeSeconds:5010}).status,'NOT_VERIFIED');});
test('restart witness does not call changed data preserved',()=>{assert.equal(compareWitness(baseline,{observedAt:10100000,uptimeSeconds:10,fingerprint:{integrity:'ok',dataSha256:'different'}}).status,'CHANGED');});
test('restart witness accepts matching business data only after a later inferred boot',()=>{assert.equal(compareWitness(baseline,{observedAt:10100000,uptimeSeconds:10,fingerprint:{integrity:'ok',dataSha256:'same'}}).status,'PASS');});
