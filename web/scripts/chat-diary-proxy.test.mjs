import test from "node:test";
import assert from "node:assert/strict";
import {handleChatProxy} from "../src/utils/chat-proxy.ts";
const origin="http://127.0.0.1:13471",upstream="http://fixture:8000",path="profile/stats";
const req=(suffix,method="GET",authenticated=true)=>new Request(origin+"/api/chat/"+path+suffix,{method,headers:authenticated?{Authorization:"Bearer fixture.guest"}:{}});
test("diary query allows bounded period and exact date, private permission & no arbitrary params",async()=>{
 let calls=0;
 const upstreamMock=async(u,opts)=>{calls++;assert.equal(u.origin,upstream);assert.equal(u.pathname,"/public/chat/profile/stats");assert.equal(opts.headers.get("authorization"),"Bearer fixture.guest");assert.equal(u.searchParams.get("room_id"),"1");assert.equal(u.searchParams.get("days"),"1");assert.equal(u.searchParams.get("end_date"),"2025-01-03");return new Response("{}",{headers:{"content-type":"application/json"}})};
 assert.equal((await handleChatProxy(req("?room_id=1&days=1&end_date=2025-01-03"),path,upstream,upstreamMock)).status,200);
 for(const q of ["?room_id=1&days=2","?room_id=1&days=90&end_date=x","?room_id=1&end_date=2025-1-3","?room_id=1&end_date=2025-01-01&end_date=2025-01-02","?room_id=1&identity_id=2","?days=7"])assert.equal((await handleChatProxy(req(q),path,upstream,upstreamMock)).status,400);
 assert.equal((await handleChatProxy(req("?room_id=1","GET",false),path,upstream,upstreamMock)).status,401);
 assert.equal(calls,1);
});
