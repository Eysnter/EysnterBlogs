import assert from "node:assert/strict";
import {test} from "node:test";
import {createChatPokeController,canPokeTarget,readPokeSound,writePokeSound} from "../src/components/chat/chat-poke.ts";
const local={id:2,nickname:"小岛茶友",source:"local"},uuid="36c8df41-f2b3-4d22-b419-84815095fb77";
test("only explicit valid local online target produces one ephemeral frame; trust actual ack",()=>{
 let now=1;const sent=[],notices=[],socket={readyState:1,send:s=>sent.push(JSON.parse(s))};
 const c=createChatPokeController({id:()=>uuid,now:()=>now,allowNotice:()=>true,sound:()=>{}});
 const args={socket,ready:true,roomId:1,selfId:1,target:local,online:true,notice:s=>notices.push(s)};
 assert.equal(canPokeTarget(1,local,true),true);
 for(const over of [{ready:false},{online:false},{target:{...local,id:1}},{target:{...local,source:"matrix"}},{socket:null}]){
  assert.equal(c.request({...args,...over}),false);
 }
 assert.equal(sent.length,0);notices.length=0;
 assert.equal(c.request(args),true);
 assert.deepEqual(sent,[{type:"poke",room_id:1,target_id:2,request_id:uuid}]);
 assert.ok(!notices.some(x=>x.includes("已拍")));
 assert.equal(c.request(args),false);assert.equal(sent.length,1);
 const ack={type:"poke_result",room_id:1,target_id:2,request_id:uuid,ok:true};
 assert.equal(c.handle({...ack,room_id:2},1,1,s=>notices.push(s)),true);
 assert.ok(!notices.some(x=>x.includes("已拍")));
 assert.equal(c.handle(ack,1,1,s=>notices.push(s)),true);
 assert.ok(notices.some(x=>x.includes("已拍")));
 const seen=notices.length;c.handle(ack,1,1,s=>notices.push(s));assert.equal(notices.length,seen);
});
test("incoming directed events validate room and target, dedupe, obey DND, never treat as a message",()=>{
 let allowed=true,sounds=0;const notices=[];
 const c=createChatPokeController({id:()=>uuid,allowNotice:()=>allowed,sound:()=>{sounds++}});
 const event={type:"poke",room_id:1,target_id:1,sender_id:2,sender_name:"茶友",event_id:uuid};
 const notify=s=>notices.push(s);
 assert.equal(c.handle({type:"message"},1,1,notify),false);
 c.handle({...event,target_id:3},1,1,notify);c.handle({...event,room_id:2},1,1,notify);c.handle({...event,sender_id:1},1,1,notify);assert.equal(notices.length,0);
 c.handle(event,1,1,notify);c.handle(event,1,1,notify);assert.deepEqual(notices,["茶友 拍了拍你"]);assert.equal(sounds,1);
 allowed=false;const next={...event,event_id:"d60982a6-b3fb-4b23-b3ed-fbede486fd9a"};c.handle(next,1,1,notify);allowed=true;c.handle(next,1,1,notify);assert.equal(notices.length,1);assert.equal(sounds,1); const blocked={...event,event_id:"f01ae136-c59a-49e6-a104-d1bedbb4dc38"};c.handle(blocked,1,1,notify,id=>id!==2);c.handle(blocked,1,1,notify,()=>true);assert.equal(notices.length,1);assert.equal(sounds,1);
});
test("poke tone opt-in stays device local and defaults silent",()=>{
 const map=new Map(),storage={getItem:k=>map.get(k)||null,setItem:(k,v)=>map.set(k,v)};
 assert.equal(readPokeSound(storage),false);writePokeSound(true,storage);assert.equal(readPokeSound(storage),true);writePokeSound(false,storage);assert.equal(readPokeSound(storage),false);
});