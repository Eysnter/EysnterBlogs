import assert from 'node:assert/strict';import {test} from 'node:test';
import {handleChatProxy} from '../src/utils/chat-proxy.ts';
const base='http://127.0.0.1:13471',backend='http://127.0.0.1:18001',path='rooms/1/messages';
const run=(suffix,fetcher=upstream,p=path,method='GET')=>handleChatProxy(new Request(base+'/api/chat/'+p+suffix,{method,headers:{Authorization:'Bearer fixture-token'}}),p,backend,fetcher);
let captured;const upstream=async(u,o)=>{captured={u,o};return new Response(JSON.stringify({items:[],next_before:null,has_more:false}),{headers:{'content-type':'application/json'}})};
test('history proxy passes combined filters and read-only contextual endpoint, not other route queries',async()=>{
 const params=new URLSearchParams({q:'茶杯 100%',nickname:'岛民猫',start_date:'2026-12-26',end_date:'2026-12-27',limit:'50',before:'22'});
 const r=await run('?'+params);assert.equal(r.status,200);assert.deepEqual(Object.fromEntries(captured.u.searchParams),Object.fromEntries(params));assert.equal(captured.u.pathname,'/public/chat/'+path);assert.equal(captured.o.headers.get('Authorization'),'Bearer fixture-token');assert.match(r.headers.get('Cache-Control'),/no-store/);
 const context=path+'/22/context';assert.equal((await run('',upstream,context)).status,200);assert.equal(captured.u.pathname,'/public/chat/'+context);
 const never=()=>{throw Error('blocked queries must never call upstream')};
 for(const q of ['?nickname=x&nickname=y','?nickname='+('x'.repeat(41)),'?nickname=%00','?start_date=2026-1-01','?end_date=2026-12-26T00:00:00Z','?token=secret','?email=hidden'])assert.equal((await run(q,never)).status,400,q);
 assert.equal((await run('?nickname=x',never,path+'/22/thread')).status,400);assert.equal((await run('?q=x',never,context)).status,400);assert.equal((await run('',never,context,'POST')).status,405);
});