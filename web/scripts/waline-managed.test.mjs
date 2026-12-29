import assert from "node:assert/strict";
import test from "node:test";
import {managedWalineConfig, walinePagePath, walineRecentItems, walineProxyPath, walineUpstream, walineAuth} from "../src/utils/waline-managed.ts";

test("managed provider stays opt-in and local assets are same-origin", ()=>{
 assert.equal(managedWalineConfig(undefined),null);
 assert.equal(managedWalineConfig("native"),null);
 const c=managedWalineConfig("waline");
 assert.equal(c.serverURL,"/waline");
 assert.ok(c.scriptUrl.startsWith("/assets/vendor/waline-3.16.1/"));
 assert.equal(c.login,"enable");
 assert.deepEqual(c.requiredMeta,["nick","mail"]);
 assert.equal(c.pageview,false);
});
test("page key is stable across themes and rejects untrusted paths",()=>{
 assert.equal(walinePagePath("guestbook"),"/guestbook/");
 assert.equal(walinePagePath("friends"),"/friends/");
 assert.equal(walinePagePath("post:article-42"),"/posts/article-42/");
 for(const k of ["", "https://external.example/", "post:../private", "post:foo/bar"]) assert.equal(walinePagePath(k),null);
});
test("proxy accepts only owned origin, safe paths, rejects traversal and native bearer",()=>{
 assert.equal(walineUpstream(undefined),null);
 assert.equal(walineUpstream("https://comments.example.com"),"https://comments.example.com");
 assert.equal(walineUpstream("http://127.0.0.1:18390"),"http://127.0.0.1:18390");
 for(const v of ["http://evil.example", "http://localhost:123/a","http://user:pass@127.0.0.1:18390","http://127.0.0.1:18390?x"]) assert.equal(walineUpstream(v),null);
 for(const p of ["api/comment","api/comment/12","api/user","api/token","api/token/2fa","ui/login","assets/avatar.svg","assets/admin.js"]) assert.equal(walineProxyPath(p),"/"+p);
 for(const p of ["api/../internal","internal/health","assets/unknown.js","ui/%2e%2e/admin","api/comment/%2froot","api/comment//1"]) assert.equal(walineProxyPath(p),null);
 assert.equal(walineAuth("Bearer eychat_abc"),null);
 assert.equal(walineAuth("Basic xxx"),null);
 const segment=v=>Buffer.from(v).toString("base64url");
 const walineJwt="Bearer "+segment('{"alg":"HS256","typ":"JWT"}')+"."+segment("42")+"."+("a".repeat(43));
 const nativeJwt="Bearer "+segment('{"alg":"HS256","typ":"JWT"}')+"."+segment('{"type":"access","sub":"1"}')+"."+("a".repeat(43));
 assert.equal(walineAuth(walineJwt),walineJwt);
 assert.equal(walineAuth(nativeJwt),null);
 assert.equal(walineAuth("Bearer a.b.c"),null);
});
test("recent content strips html, drops unapproved and malicious paths",()=>{
 const x=walineRecentItems({errno:0,data:[
 {objectId:4,url:"/guestbook/",nick:"island",comment:"<p>Hi</p><script>alert(1)</script>",status:"approved",insertedAt:"2026-12-27T00:00:00Z",mail:"not-public@example.com"},
 {objectId:5,url:"/posts/article-42/",nick:"foo",comment:"yo",status:"waiting"},
 {objectId:6,url:"//other.example/",nick:"evil",comment:"yo",status:"approved"},
 ]},10);
 assert.equal(x.length,1); assert.equal(x[0].page_key,"guestbook"); assert.equal(x[0].content,"Hi"); assert.equal(x[0].id,4); assert.ok(!("mail" in x[0]));
});
