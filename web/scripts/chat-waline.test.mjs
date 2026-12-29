import {test} from "node:test";
import assert from "node:assert/strict";
import {acceptWalinePopup,readWalineUser,resolveWalineURL,WALINE_USER_KEY,blockWalineRestore,canRestoreWaline,storeWalineUser,clearWalineUser} from "../src/components/chat/chat-waline-session.ts";
import {handleChatProxy} from "../src/utils/chat-proxy.ts";
const origin="http://127.0.0.1:13471", upstream="http://127.0.0.1:18001";
test("Waline URL is configured only, no unsafe schemes or credentials",()=>{
 assert.equal(resolveWalineURL("/waline",origin+"/chat/").href,origin+"/waline");
 for(const u of ["//evil.invalid","http://evil.invalid","javascript:alert(1)","https://u:p@evil.invalid","https://site.test/x?token=t","/\\evil.invalid"])assert.equal(resolveWalineURL(u,origin),null,u);
});
test("strict popup origin and Window source, never accept fake relay messages",()=>{
 const popup={},other={},data={type:"userInfo",data:{token:"a.b.c",objectId:17}};
 const event={source:popup,origin,data};
 assert.equal(acceptWalinePopup(event,popup,origin).token,"a.b.c");
 assert.equal(acceptWalinePopup({...event,source:other},popup,origin),null);
 assert.equal(acceptWalinePopup({...event,origin:"https://evil.invalid"},popup,origin),null);
 assert.equal(acceptWalinePopup({...event,data:{type:"userInfo",data:{token:"bad\n"}}},popup,origin),null);
 assert.equal(acceptWalinePopup({...event,data:{type:"TOKEN",data:"a"}},popup,origin),null);
 assert.equal(readWalineUser({getItem:key=>{assert.equal(key,WALINE_USER_KEY);return JSON.stringify(data.data)}}).token,"a.b.c");
 assert.equal(readWalineUser({getItem:()=>"{bad"}),null)
});
test("Waline proxy accepts only this exact same-origin token exchange with bounded body",async()=>{
 const f=async(u,o)=>{assert.equal(u.origin,upstream);assert.equal(u.pathname,"/public/chat/account/waline");assert.equal(o.headers.get("Cookie"),null);assert.equal(o.headers.get("Authorization"),null);assert.equal(JSON.parse(new TextDecoder().decode(o.body)).token,"test");return new Response("{}",{headers:{"content-type":"application/json"}})};
 const path="account/waline",req=(header,body,path2=path,method="POST")=>new Request(origin+"/api/chat/"+path2,{method,headers:header,body});
 const h={Origin:origin,"Content-Type":"application/json",Cookie:"secret=x"},body=JSON.stringify({token:"test"});
 const r=await handleChatProxy(req(h,body),path,upstream,f);
 assert.equal(r.status,200);assert.match(r.headers.get("cache-control"),/no-store/);
 const forbidden=async()=>assert.fail("must not reach provider");
 assert.equal((await handleChatProxy(req({...h,Origin:"https://evil.invalid"},body),path,upstream,forbidden)).status,403);
 assert.equal((await handleChatProxy(req(h,body,path+"?token=test"),path,upstream,forbidden)).status,400);
 assert.equal((await handleChatProxy(req(h,"x".repeat(4097)),path,upstream,forbidden)).status,413);
 assert.equal((await handleChatProxy(req(h,body,path+"/fake"),path+"/fake",upstream,forbidden)).status,404);
});
test("explicit logout blocks stale credential, without blocking a fresh account or explicit sign-in",async()=>{
 const saved=globalThis.localStorage,savedSession=globalThis.sessionStorage;
 const map=new Map(); const storage={getItem:key=>map.get(key)??null,setItem:(key,value)=>map.set(key,value),removeItem:key=>map.delete(key)};
 Object.defineProperty(globalThis,"localStorage",{value:storage,configurable:true});Object.defineProperty(globalThis,"sessionStorage",{value:storage,configurable:true});
 try{
  storeWalineUser({token:"fixture.old"});assert.equal(await canRestoreWaline("fixture.old"),true);
  await blockWalineRestore("fixture.old");clearWalineUser("fixture.old");
  storage.setItem(WALINE_USER_KEY,JSON.stringify({token:"fixture.old"}));
  assert.equal(await canRestoreWaline("fixture.old"),false);assert.equal(await canRestoreWaline("fixture.new"),true);
  assert.equal(storeWalineUser({token:"fixture.old"}),true);assert.equal(await canRestoreWaline("fixture.old"),true);
 }finally{
  Object.defineProperty(globalThis,"localStorage",{value:saved,configurable:true});Object.defineProperty(globalThis,"sessionStorage",{value:savedSession,configurable:true});
 }
});
