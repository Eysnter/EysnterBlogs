import assert from "node:assert/strict";import {test} from "node:test";
import {existsSync,readFileSync} from "node:fs";
const main="../src/utils/chat-proxy.ts",stage="../.local/chat-message-activity-stage/web/src/utils/chat-proxy.ts";
const source=new URL(main,import.meta.url);
const {handleChatProxy}=await import(readFileSync(source,"utf8").includes('message+"/activity$"')?main:stage);
test("activity proxy read only, bearer required, origin and URL credentials denied",async()=>{
 const base="http://127.0.0.1:13471",backend="http://127.0.0.1:18001",path="rooms/1/messages/8/activity",url=base+"/api/chat/"+path;
 const h={Authorization:"Bearer fixture-token",Origin:base,Cookie:"secret=x"};
 let attempts=0;
 const upstream=async (u,options)=>{attempts++;assert.equal(u.origin,backend);assert.equal(u.pathname,"/public/chat/"+path);assert.equal(options.headers.get("Authorization"),h.Authorization);assert.equal(options.headers.get("Cookie"),null);assert.equal(options.method,"GET");return new Response(JSON.stringify({message_id:8,readers:null,reactions:[]}),{headers:{"Content-Type":"application/json"}})};
 const result=await handleChatProxy(new Request(url,{headers:h}),path,backend,upstream);
 assert.equal(result.status,200);assert.match(result.headers.get("Cache-Control"),/no-store/);assert.equal(attempts,1);
 assert.equal((await handleChatProxy(new Request(url),path,backend,upstream)).status,401);
 assert.equal((await handleChatProxy(new Request(url,{headers:{...h,Origin:"https://evil.invalid"}}),path,backend,upstream)).status,403);
 assert.equal((await handleChatProxy(new Request(url+"?token=x",{headers:h}),path,backend,upstream)).status,400);
 assert.equal((await handleChatProxy(new Request(url,{headers:h,method:"POST"}),path,backend,upstream)).status,405);
 assert.equal((await handleChatProxy(new Request(url,{headers:h}),"rooms/1/messages/08/activity",backend,upstream)).status,404);
 assert.equal(attempts,1);
});
