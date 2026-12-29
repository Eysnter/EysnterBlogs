import {test} from "node:test";
import assert from "node:assert/strict";
import {handleChatProxy} from "../src/utils/chat-proxy.ts";
import {safeIslandAvatarURL} from "../src/components/island-passport/island-avatar.ts";
const origin="https://blog.eysnter.cn",upstream="http://api:8000",revision="a"+"b".repeat(31);
const path="profile/avatars/51/"+revision;
const request=(p,m="GET",h={},body)=>new Request(origin+"/api/chat/"+p,{method:m,headers:h,body});
const deny=async()=>assert.fail("forbidden request reached backend");
test("custom avatar proxy accepts only exact public revision WebP, no cookie leaking",async()=>{
 const res=await handleChatProxy(request(path,"GET",{Cookie:"private=opaque"}),path,upstream,async(u,opts)=>{assert.equal(u.pathname,"/public/chat/"+path);assert.equal(opts.headers.get("cookie"),null);return new Response(new Uint8Array([1,2]),{headers:{"Content-Type":"image/webp"}})});
 assert.equal(res.status,200);assert.equal(res.headers.get("cross-origin-resource-policy"),"same-origin");assert.equal(res.headers.get("x-content-type-options"),"nosniff");assert.match(res.headers.get("cache-control"),/no-store/);
 assert.equal((await handleChatProxy(request(path+"?token=private"),path,upstream,deny)).status,400);
 assert.equal((await handleChatProxy(request(path),path,upstream,async()=>new Response("<svg/>",{headers:{"content-type":"image/svg+xml"}}))).status,502);
 assert.equal((await handleChatProxy(request("profile/avatars/51/short"),"profile/avatars/51/short",upstream,deny)).status,404);
 assert.equal((await handleChatProxy(request(path,"POST"),path,upstream,deny)).status,405);
});
test("profile write accepts bounded cropped data only via authenticated same-origin relay",async()=>{
 const p="profile/me",body=JSON.stringify({avatar_image:"a".repeat(81920)});
 const headers={Origin:origin,Authorization:"Bearer fixture.member","Content-Type":"application/json"};
 const out=await handleChatProxy(request(p+"?room_id=1","PATCH",headers,body),p,upstream,async(u,o)=>{assert.equal(o.headers.get("authorization"),headers.Authorization);assert.equal(JSON.parse(new TextDecoder().decode(o.body)).avatar_image.length,81920);return new Response("{}",{headers:{"content-type":"application/json"}})});
 assert.equal(out.status,200);
 assert.equal((await handleChatProxy(request(p+"?room_id=1","PATCH",{...headers,Origin:"https://evil.test"},body),p,upstream,deny)).status,403);
 assert.equal((await handleChatProxy(request(p+"?room_id=1","PATCH",{Origin:origin,"Content-Type":"application/json"},body),p,upstream,deny)).status,401);
 assert.equal((await handleChatProxy(request(p+"?room_id=1","PATCH",headers,"x".repeat(88*1024+1)),p,upstream,deny)).status,413);
});
test("passport avatar rendering accepts only expected revisioned local avatar upload",()=>{
 const url="/api/chat/"+path;assert.equal(safeIslandAvatarURL(url,"upload"),url);assert.equal(safeIslandAvatarURL(url,"provider"),undefined);assert.equal(safeIslandAvatarURL(url+"?token=private","upload"),undefined);assert.equal(safeIslandAvatarURL("https://evil.test"+url,"upload"),undefined);
});