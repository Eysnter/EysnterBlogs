'use strict';
const assert=require('node:assert/strict');
const {stableSubject}=require('./oauth.cjs');
(async()=>{
 const profile={id:'synthetic-handle',avatar:'https://avatars.githubusercontent.com/u/123456?v=4'};
 const official='https://oauth.lithub.cc', custom='https://owner-auth.example.invalid';
 for(const [status,headers] of [[403,{'x-ratelimit-remaining':'0'}],[429,{}]]){
   const diagnostics=[];
   const limited=async()=>new Response(JSON.stringify({message:'rate limit'}),{status,headers});
   assert.equal(await stableSubject('github',profile,limited,official,x=>diagnostics.push(x)),'123456');
   assert.deepEqual(diagnostics,['github_rate_limit_avatar_id']);
 }
 const match=async()=>new Response(JSON.stringify({login:'synthetic-handle',id:123456}),{status:200});
 assert.equal(await stableSubject('github',profile,match,official),'123456');
 const mismatch=async()=>new Response(JSON.stringify({login:'synthetic-handle',id:9999}),{status:200});
 await assert.rejects(()=>stableSubject('github',profile,mismatch,official),e=>e.reason==='github_identity_mismatch');
 const denied=async()=>new Response('{}',{status:403,headers:{'x-ratelimit-remaining':'42'}});
 await assert.rejects(()=>stableSubject('github',profile,denied,official),e=>e.reason==='github_lookup_unavailable');
 await assert.rejects(()=>stableSubject('github',profile,async()=>{throw Error('network');},official),e=>e.reason==='github_lookup_unavailable');
 await assert.rejects(()=>stableSubject('github',{...profile,avatar:'https://evil.invalid/u/123456'},match,official),e=>e.reason==='github_stable_id_missing');
 await assert.rejects(()=>stableSubject('github',profile,match,custom),e=>e.reason==='github_stable_id_required');
 assert.equal(await stableSubject('github',{id:123456},async()=>{throw Error('not needed')},custom),'123456');
 console.log('PASS GitHub official authenticated avatar ID on explicit rate-limit only, success crosscheck, mismatch/generic403/network/untrusted avatar/custom mutable handle fail closed; trusted custom numeric ID accepted.');
})().catch(e=>{console.error(e.message);process.exitCode=1});
