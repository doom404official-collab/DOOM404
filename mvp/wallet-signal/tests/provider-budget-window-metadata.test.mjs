import test from 'node:test';import assert from 'node:assert/strict';
import {verifyDebitMetadataOnlyChange} from './security/scanner-debit-window-metadata.mjs';
test('denial-window migration preserves exact durable quotas, lease, lock and debit implementation',()=>{const body=verifyDebitMetadataOnlyChange();assert.ok(body.includes("'quotaWindowSeconds',x.w,'quotaScope',x.s"));assert.equal(body.includes('security definer'),false);});
