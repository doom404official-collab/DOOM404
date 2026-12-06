import test from 'node:test';
import assert from 'node:assert/strict';
import {postgresJsonbTextBytes} from '../lib/restoredArchiveProjection.mjs';

test('JSONB byte count treats escaped punctuation and numeric text as string contents',()=>{
 const value=[':,1e21','\\','"','₹😀','\n\t\b'];
 const expected=String.raw`[":,1e21", "\\", "\"", "₹😀", "\n\t\b"]`;
 assert.equal(postgresJsonbTextBytes(value),Buffer.byteLength(expected));
 const key={'1e21,:"\\':'1e-8:,'};
 assert.equal(postgresJsonbTextBytes(key),Buffer.byteLength(JSON.stringify(key))+1);
});

test('JSONB byte count retains transport normalization and calls toJSON once',()=>{
 let calls=0;
 const value={toJSON(){calls++;return {removed:undefined,arr:[undefined,,NaN,-0],str:'1e+21'};}};
 assert.equal(postgresJsonbTextBytes(value),Buffer.byteLength(String.raw`{"arr": [null, null, null, 0], "str": "1e+21"}`));
 assert.equal(calls,1);
 for(const absent of [undefined,()=>{},Symbol('absent')])assert.throws(()=>postgresJsonbTextBytes(absent),SyntaxError);
 assert.throws(()=>postgresJsonbTextBytes(1n),TypeError);
});

test('JSONB byte count expands signed and extreme exponents without truncation',()=>{
 const value=[1e21,-1e-8,1.23e-7,1.0001e21,Number.MIN_VALUE];
 const expected='[1000000000000000000000, -0.00000001, 0.000000123, 1000100000000000000000, 0.'+'0'.repeat(323)+'5]';
 assert.equal(postgresJsonbTextBytes(value),Buffer.byteLength(expected));
 const escaped={text:'\\"'.repeat(525000),amount:1e21};
 assert.equal(postgresJsonbTextBytes(escaped),Buffer.byteLength(JSON.stringify(escaped))+3+17);
});
