import assert from "node:assert/strict";
import test from "node:test";
import {cachedPublicRequest,withPublicRequestCache} from "../src/utils/public-request-cache.ts";
const delay=ms=>new Promise(resolve=>setTimeout(resolve,ms));
test("same request shares one promise, concurrent requests never share cached data",async()=>{
 let count=0;
 const load=async()=>{const value=++count;await delay(10);return value};
 const requests=await Promise.all([1,2].map(()=>withPublicRequestCache(async()=>{
  const a=cachedPublicRequest("section:music",load);
  const b=cachedPublicRequest("section:music",load);
  assert.equal(a,b);
  return await Promise.all([a,b]);
 })));
 assert.equal(count,2);assert.equal(requests[0][0],requests[0][1]);assert.equal(requests[1][0],requests[1][1]);assert.notEqual(requests[0][0],requests[1][0]);
});
test("cached failure is isolated to the current request; no request means no global cache",async()=>{
 let times=0;
 const loader=()=>{times++;return Promise.reject(Error("fixture unavailable"))};
 await withPublicRequestCache(async()=>{await Promise.allSettled([cachedPublicRequest("x",loader),cachedPublicRequest("x",loader)])});
 await withPublicRequestCache(async()=>{await Promise.allSettled([cachedPublicRequest("x",loader)])});
 assert.equal(times,2);
 const count=async()=>++times;
 assert.notEqual(await cachedPublicRequest("x",count),await cachedPublicRequest("x",count));
});
