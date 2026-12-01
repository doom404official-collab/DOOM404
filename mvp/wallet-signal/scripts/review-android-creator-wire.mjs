import {pathToFileURL} from 'node:url';
// Offline forensic adapter for complete base64 getTransaction responses.
// Never sends evidence to the scanner or mutates qualification records.
import fs from 'node:fs';
import {VersionedTransaction} from '@solana/web3.js';
import {encodeBase58Bytes} from '../lib/pumpFunCreation.mjs';
import {decodeInstructionBytes} from '../lib/liquidityInstructionBytes.mjs';
import {inspectRoutedTokenTrade} from '../lib/routedTokenTrade.mjs';
const SYSTEM='11111111111111111111111111111111',TOKENS=new Set(['TokenkegQfeZyiNwAJbNbGKPFXCWuBvf9Ss623VQ5DA','TokenzQdBNbLqP5VEhdkAS6EPFLC1PHnBqCXEpPxuEb']);
export function normalizeWireReceipt(tx){
 const wire=VersionedTransaction.deserialize(Buffer.from(tx.transaction[0],'base64')),m=wire.message;
 const keys=[...m.staticAccountKeys.map(k=>k.toBase58()),...(tx.meta.loadedAddresses?.writable||[]),...(tx.meta.loadedAddresses?.readonly||[])];
 function parse(ix,outer=false){
  const bytes=outer?Buffer.from(ix.data):decodeInstructionBytes(ix.data),a=(outer?Array.from(ix.accountKeyIndexes):ix.accounts).map(i=>keys[i]),programId=keys[ix.programIdIndex];
  const out={programId,accounts:a,data:encodeBase58Bytes(bytes),stackHeight:outer?1:ix.stackHeight};
  if(programId===SYSTEM&&bytes.readUInt32LE(0)===2)out.parsed={type:'transfer',info:{source:a[0],destination:a[1],lamports:Number(bytes.readBigUInt64LE(4))}};
  if(TOKENS.has(programId)&&bytes[0]===12)out.parsed={type:'transferChecked',info:{source:a[0],mint:a[1],destination:a[2],authority:a[3],tokenAmount:{amount:bytes.readBigUInt64LE(1).toString(),decimals:bytes[9]}}};
  return out;
 }
 return {...tx,transaction:{signatures:wire.signatures.map(encodeBase58Bytes),message:{accountKeys:keys.map((pubkey,i)=>({pubkey,signer:i<m.header.numRequiredSignatures})),instructions:m.compiledInstructions.map(ix=>parse(ix,true))}},meta:{...tx.meta,innerInstructions:tx.meta.innerInstructions.map(g=>({...g,instructions:g.instructions.map(ix=>parse(ix))}))}};
}
if(process.argv[1]&&import.meta.url===pathToFileURL(process.argv[1]).href&&process.argv[2]){const tx=normalizeWireReceipt(JSON.parse(fs.readFileSync(process.argv[2]))),event=inspectRoutedTokenTrade({mint:process.argv[3],creator:process.argv[4],signature:tx.transaction.signatures[0],transaction:tx});console.log(JSON.stringify(event,null,2));}
