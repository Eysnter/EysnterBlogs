import test from 'node:test';
import assert from 'node:assert/strict';
import {handleChatProxy} from '../src/utils/chat-proxy.ts';
import {isAddressedChatMessage} from '../src/components/chat/chat-preferences.ts';
test('member directory proxy exact scope and authenticated write',async()=>{
 const path='rooms/1/members',origin='http://127.0.0.1:13471';
 const h={Origin:origin,Authorization:'Bearer synthetic-token','Content-Type':'application/json'};
 const req=(p,method='GET',headers=h,body)=>new Request(origin+'/api/chat/'+p,{method,headers,body});
 let calls=0;
 const fetcher=async(u,opts)=>{calls++;assert.equal(u.origin,'http://fixture:8000');assert.equal(opts.headers.get('authorization'),'Bearer synthetic-token');return new Response('{}',{headers:{'content-type':'application/json'}})};
 assert.equal((await handleChatProxy(req(path+'?q=test&after=2&limit=30'),path,'http://fixture:8000',fetcher)).status,200);
 assert.equal((await handleChatProxy(req(path+'/me','PATCH',h,'{"listed":true}'),path+'/me','http://fixture:8000',fetcher)).status,200);
 for(const q of ['?room_id=2','?after=0','?limit=101','?q=a&q=b','?q='+('x'.repeat(41))]){
  assert.equal((await handleChatProxy(req(path+q),path,'http://fixture:8000',fetcher)).status,400);
 }
 assert.equal((await handleChatProxy(req(path,'GET',{}),path,'http://fixture:8000',async(u,opts)=>{assert.equal(opts.headers.get('authorization'),null);return new Response('{}',{headers:{'content-type':'application/json'}})})).status,200);
 assert.equal((await handleChatProxy(req(path+'/me','PATCH',{Origin:origin,'Content-Type':'application/json'},'{}'),path+'/me','http://fixture:8000',fetcher)).status,401);
 assert.equal(calls,2);
});
test('stable addressed IDs override absent history and old cache',()=>{
 const base={id:5,room_id:1,author:{id:1},reply_to_id:2,thread_root_id:3,mention_ids:[]};
 assert.equal(isAddressedChatMessage({...base,addressed_ids:[2,3]},3,[]),true);
 assert.equal(isAddressedChatMessage({...base,addressed_ids:[]},3,[{id:2,room_id:1,author:{id:3}}]),false);
 assert.equal(isAddressedChatMessage({...base,addressed_ids:[1]},1),false);
 assert.equal(isAddressedChatMessage({...base,addressed_ids:[2],retracted_at:'now'},2),false);
});
