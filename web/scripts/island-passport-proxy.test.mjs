import test from 'node:test';
import assert from 'node:assert/strict';
import {handleChatProxy} from '../src/utils/chat-proxy.ts';
test('passport proxy is exact, bearer-only, no admin or cross-origin write and no query credentials',async()=>{
 const origin='http://127.0.0.1:13471',up='http://fixture:8000',bearer='Bearer eychat_'+'a'.repeat(43);
 const h={Origin:origin,Authorization:bearer,'Content-Type':'application/json'};
 let calls=0;const transport=async(u,opts)=>{calls++;assert.equal(u.origin,up);assert.equal(opts.headers.get('authorization'),bearer);return new Response('{}',{headers:{'content-type':'application/json'}})};
 const call=(p,method='GET',headers=h,body=undefined)=>handleChatProxy(new Request(origin+'/api/chat/'+p,{method,headers,body}),p.split('?')[0],up,transport);
 assert.equal((await call('passport/me')).status,200);
 assert.equal((await call('passport/me','PATCH',h,'{"nickname":"Fixture"}')).status,200);
 assert.equal((await call('passport/comment','POST',h,'{"path":"/guestbook/","comment":"Hello"}')).status,200);
 assert.equal((await call('passport/me','GET',{})).status,401);
 assert.equal((await call('passport/comment','POST',{...h,Origin:'https://evil.invalid'},'{}')).status,403);
 assert.equal((await call('passport/comment?token=secret','POST',h,'{}')).status,400);
 assert.equal((await call('passport/comment-author','POST',h,'{}')).status,404);
 assert.equal(calls,3);
});
