
import {test} from "node:test";
import assert from "node:assert/strict";
import {handleChatProxy} from "../src/utils/chat-proxy.ts";
const origin="https://blog.eysnter.cn",upstream="http://api:8000",opaque="gdev_"+"x".repeat(43);
const req=(path,method="GET",headers={},body)=>new Request(origin+"/api/chat/"+path,{method,headers,body});
const response=(headers={})=>new Response('{"ok":true}',{headers:{"content-type":"application/json",...headers}});
test("guest session only forwards and rewrites the precise device cookie",async()=>{
 const post={Origin:origin,"Content-Type":"application/json",Cookie:"session=private; e y=private; eychat_guest_device="+opaque+"; third=private"};
 const refresh=await handleChatProxy(req("guest/refresh","POST",post,"{}"),"guest/refresh",upstream,async(u,o)=>{assert.equal(o.headers.get("cookie"),"eychat_guest_device="+opaque);assert.equal(u.pathname,"/public/chat/guest/refresh");return response()});
 assert.equal(refresh.status,200);
 const unrelated=await handleChatProxy(req("guest/challenge","POST",post,"{}"),"guest/challenge",upstream,async(u,o)=>{assert.equal(o.headers.get("cookie"),null);return response()});
 assert.equal(unrelated.status,200);
 const verify=await handleChatProxy(req("guest/verify","POST",post,"{}"),"guest/verify",upstream,async()=>response({"Set-Cookie":"eychat_guest_device="+opaque+"; Domain=evil.test; Path=/"}));
 assert.match(verify.headers.get("set-cookie"),/HttpOnly; SameSite=Strict; Secure$/);assert.match(verify.headers.get("set-cookie"),/Path=\/api\/chat\/guest/);assert.ok(!verify.headers.get("set-cookie").includes("evil.test"));
 const unsupported=await handleChatProxy(req("guest/verify","POST",post,"{}"),"guest/verify",upstream,async()=>response({"Set-Cookie":"session=steal"}));assert.equal(unsupported.headers.get("set-cookie"),null);
 const staleLogout=await handleChatProxy(req("guest/logout","POST",post,"{}"),"guest/logout",upstream,async()=>response());assert.equal(staleLogout.headers.get("set-cookie"),null);
 const logout=await handleChatProxy(req("guest/logout","POST",post,"{}"),"guest/logout",upstream,async()=>response({"Set-Cookie":"eychat_guest_device=\"\"; Max-Age=0; Path=/api/chat/guest; HttpOnly; SameSite=strict"}));assert.match(logout.headers.get("set-cookie"),/Max-Age=0/);
 const dup=await handleChatProxy(req("guest/refresh","POST",{...post,Cookie:"eychat_guest_device="+opaque+"; eychat_guest_device="+opaque},"{}"),"guest/refresh",upstream,async(u,o)=>{assert.equal(o.headers.get("cookie"),null);return response()});assert.equal(dup.status,200);
 for(const headers of [{...post,Origin:"https://evil.test"},{...post,"Sec-Fetch-Site":"cross-site"},{Cookie:"eychat_guest_device="+opaque}])assert.equal((await handleChatProxy(req("guest/refresh","POST",headers,"{}"),"guest/refresh",upstream,async()=>assert.fail("must not reach upstream"))).status,403);
});
test("guest avatar only permits same-origin WebP and no credentials in URL",async()=>{
 const path="guest/avatars/1";
 const img=await handleChatProxy(req(path),path,upstream,async()=>new Response(new Uint8Array([1,2]),{headers:{"content-type":"image/webp"}}));assert.equal(img.status,200);assert.equal(img.headers.get("cross-origin-resource-policy"),"same-origin");
 assert.equal((await handleChatProxy(req(path+"?email=private"),path,upstream,async()=>assert.fail("must reject query"))).status,400);
 assert.equal((await handleChatProxy(req(path),path,upstream,async()=>new Response("<svg/>",{headers:{"content-type":"image/svg+xml"}}))).status,502);
});


