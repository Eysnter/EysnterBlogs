import assert from "node:assert/strict";
import test from "node:test";
import { workbenchIngress } from "../src/utils/workbench-ingress.ts";
const front="https://blog.eysnter.cn", parent="https://admin.eysnter.cn";
const env={BLOG_PUBLIC_ORIGIN:front,BLOG_WORKBENCH_PARENT_ORIGIN:parent};
const url=new URL("http://localhost:3000/_appearance-preview");
const make=(headers={})=>new Request(url,{headers:{host:"blog.eysnter.cn",origin:parent,...headers}});
test("production requires explicit exact pair and loopback upstream",()=>{
 assert.deepEqual(workbenchIngress(make(),url,"127.0.0.1",env,"preview"),{frontOrigin:front,parentOrigin:parent});
 for(const config of [{},{BLOG_PUBLIC_ORIGIN:front},{...env,BLOG_WORKBENCH_PARENT_ORIGIN:"https://evil.example"},{...env,BLOG_PUBLIC_ORIGIN:front+"/"}]){
  assert.equal(workbenchIngress(make(),url,"127.0.0.1",config,"preview"),null);
 }
 assert.equal(workbenchIngress(make(),url,"10.0.0.1",env,"preview"),null);
 for (const header of [{host:"blog.eysnter.cn.evil.example"},{origin:parent+".evil.example"},{origin:"null"},{origin:front},{cookie:"probe=1"},{authorization:"Bearer dummy"},{forwarded:"for=127.0.0.1"},{'x-forwarded-for':"127.0.0.1"},{'x-forwarded-host':"blog.eysnter.cn"}]){
  assert.equal(workbenchIngress(make(header),url,"127.0.0.1",env,"preview"),null);
 }
 assert.equal(workbenchIngress(make(),new URL(url+"?draft=test"),"127.0.0.1",env,"preview"),null);
});
test("production broker can be embedded only by pinned parent; no credential requests",()=>{
 const get=headers=>new Request(url,{headers:{host:"blog.eysnter.cn",...headers}});
 assert.deepEqual(workbenchIngress(get({}),url,"::ffff:127.0.0.1",env,"broker"),{frontOrigin:front,parentOrigin:parent});
 assert.equal(workbenchIngress(get({origin:"https://evil.example"}),url,"127.0.0.1",env,"broker"),null);
 assert.equal(workbenchIngress(get({cookie:"probe=1"}),url,"127.0.0.1",env,"broker"),null);
});
test("local isolated fixture remains available, production never falls back to local",()=>{
 for (const h of ["127.0.0.1","localhost"]) {
  const local=new URL("http://localhost:13471/_workbench-frame/");
  const request=new Request(local,{headers:{host:h+":13471",origin:"http://"+h+":15173"}});
  assert.deepEqual(workbenchIngress(request,local,"::1",{},"broker"),{frontOrigin:"http://"+h+":13471",parentOrigin:"http://"+h+":15173"});
  assert.equal(workbenchIngress(request,local,"::1",env,"broker"),null);
  assert.equal(workbenchIngress(request,local,"192.168.1.5",{},"broker"),null);
  assert.ok(workbenchIngress(request,local,"127.0.0.1",{},"preview"));
 }
});

test("local launch with an explicit public origin preserves the exact local preview and broker",()=>{
 for(const alias of ["127.0.0.1","localhost"]){
  const front=`http://${alias}:13471`, parent=`http://${alias}:15173`;
  const local=new URL(front+"/_appearance-preview/");
  const request=new Request(local,{headers:{host:local.host,origin:parent}});
  for(const config of [{BLOG_PUBLIC_ORIGIN:front},{BLOG_PUBLIC_ORIGIN:front,BLOG_WORKBENCH_PARENT_ORIGIN:parent}]){
   assert.deepEqual(workbenchIngress(request,local,"127.0.0.1",config,"preview"),{frontOrigin:front,parentOrigin:parent});
   assert.deepEqual(workbenchIngress(request,local,"::1",config,"broker"),{frontOrigin:front,parentOrigin:parent});
   const broker=new URL(`http://${alias}:13513/_workbench-frame/`);
   assert.deepEqual(workbenchIngress(new Request(broker,{headers:{host:broker.host}}),broker,"127.0.0.1",config,"broker"),{frontOrigin:front,parentOrigin:parent});
  }
 }
});
test("explicit local launch rejects alias mismatch, wrong ports and mixed or untrusted configuration",()=>{
 const local=new URL("http://127.0.0.1:13471/_appearance-preview/");
 const front=local.origin,parent="http://127.0.0.1:15173",config={BLOG_PUBLIC_ORIGIN:front};
 const request=(extra={})=>new Request(local,{headers:{host:local.host,origin:parent,...extra}});
 for(const bad of [{BLOG_PUBLIC_ORIGIN:front,BLOG_WORKBENCH_PARENT_ORIGIN:"https://admin.eysnter.cn"},{BLOG_PUBLIC_ORIGIN:"https://blog.eysnter.cn",BLOG_WORKBENCH_PARENT_ORIGIN:parent},{BLOG_PUBLIC_ORIGIN:front,BLOG_WORKBENCH_PARENT_ORIGIN:"http://localhost:15173"},{BLOG_PUBLIC_ORIGIN:"http://127.0.0.1:13472"},{BLOG_PUBLIC_ORIGIN:front+"/"},{BLOG_WORKBENCH_PARENT_ORIGIN:parent}]){
  assert.equal(workbenchIngress(request(),local,"127.0.0.1",bad,"preview"),null);
 }
 for(const extra of [{host:"localhost:13471"},{host:"127.0.0.1:13472"},{origin:"http://localhost:15173"},{origin:"https://admin.eysnter.cn"},{origin:"http://localhost:15173.evil.invalid"},{authorization:"Bearer dummy"},{cookie:"probe=1"},{forwarded:"for=127.0.0.1"},{"x-forwarded-for":"127.0.0.1"},{"x-forwarded-host":"127.0.0.1"}]){
  assert.equal(workbenchIngress(request(extra),local,"127.0.0.1",config,"preview"),null);
 }
 const alias=new URL("http://localhost:13471/_appearance-preview/");
 // Astro's hardened standalone adapter uses its own localhost URL when
 // allowedDomains is not configured, but keeps the actual HTTP Host header.
 const fallback=new Request(alias,{headers:{host:local.host,origin:parent}});
 assert.deepEqual(workbenchIngress(fallback,alias,"127.0.0.1",config,"preview"),{frontOrigin:front,parentOrigin:parent});
 const fallbackBroker=new URL("http://localhost:13513/_workbench-frame/");
 assert.deepEqual(workbenchIngress(new Request(fallbackBroker,{headers:{host:"127.0.0.1:13513"}}),fallbackBroker,"127.0.0.1",config,"broker"),{frontOrigin:front,parentOrigin:parent});
 for(const bad of [new URL("http://example.invalid:13471/_appearance-preview/"),new URL("http://localhost:13472/_appearance-preview/"),new URL("https://localhost:13471/_appearance-preview/")]){
  assert.equal(workbenchIngress(new Request(bad,{headers:{host:local.host,origin:parent}}),bad,"127.0.0.1",config,"preview"),null);
 }
 const wrongPort=new URL("http://127.0.0.1:13472/_appearance-preview/");
 assert.equal(workbenchIngress(new Request(wrongPort,{headers:{host:wrongPort.host,origin:parent}}),wrongPort,"127.0.0.1",config,"preview"),null);
 assert.equal(workbenchIngress(request({origin:"http://localhost:15173"}),local,"127.0.0.1",config,"broker"),null);
 assert.equal(workbenchIngress(request(),local,"10.0.0.1",config,"preview"),null);
 assert.equal(workbenchIngress(request(),new URL(local.href+"?probe=1"),"127.0.0.1",config,"preview"),null);
});
