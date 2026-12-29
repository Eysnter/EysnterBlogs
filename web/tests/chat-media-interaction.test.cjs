const assert=require('node:assert/strict'),{test}=require('node:test');
const {messageImages,roomImages,imageKey,downloadName,quoteTarget,resolveQuote}=require('../src/components/chat/chat-media.ts');
const attachment=(id,mime='image/png',name='图 '+id+'.png')=>({id,mime,name,kind:'image',url:'/api/chat/attachments/'+id,size:10});
const message=(id,room=2,attachments=[],extra={})=>({id,room_id:room,author:{id:1,nickname:'fixture'},created_at:'2026-12-27',attachments,...extra});
test('message album groups by all 3 ids and starts from the exact clicked fifth attachment',()=>{
 const m=message(6,2,[1,2,3,4,5].map(id=>attachment(id)));const rows=messageImages({...m,attachments:m.attachments.map((a,i)=>attachment(i+1))});assert.equal(rows.length,5);assert.equal(rows[4].key,imageKey(2,6,5));assert.equal(rows[4].attachment.id,5);assert.equal(roomImages([m,message(7,2,[attachment(1)])],2).length,6);
});
test('room gallery excludes other rooms, duplicates per message, non-images and retracted messages',()=>{
 const rows=roomImages([message(1,2,[attachment(5),attachment(5),{...attachment(6),kind:'file'}]),message(2,3,[attachment(8)]),message(3,2,[attachment(9)],{retracted_at:'now'}),message(4,2,[],{attachment:attachment(7)})],2);
 assert.deepEqual(rows.map(x=>x.key),['2:1:5','2:4:7']);
});
test('download name preserves actual name and correct real MIME, strips paths and dangerous extension mismatch',()=>{
 assert.equal(downloadName('猫咪.jpeg','image/jpeg',3),'猫咪.jpeg');assert.equal(downloadName('猫咪.jpg','image/webp',3),'猫咪.webp');assert.equal(downloadName('C:\\private\\picture.PNG','image/png',3),'picture.PNG');assert.equal(downloadName(undefined,'image/gif',4),'chat-attachment-4.gif');assert.equal(downloadName('a.pdf','application/pdf',2),'a.pdf');assert.equal(downloadName('a.exe','image/png',1),'a.png');
});
test('reply target is bounded to the same room and validated positive integer',()=>{
 assert.equal(quoteTarget(message(9,2,[],{reply_to_id:4}),2),4);assert.equal(quoteTarget(message(9,3,[],{reply_to_id:4}),2),null);assert.equal(quoteTarget(message(9,2,[],{reply_to_id:0}),2),null);
});
test('quote lookup uses cached exact room, otherwise same-room ACL endpoint; denied or mismatched results reveal nothing',async()=>{
 const cache=[message(4,2)];let calls=[];let get=async(room,id)=>{calls.push([room,id]);return message(id,room)};
 assert.equal((await resolveQuote(2,4,cache,get)).state,'found');assert.equal(calls.length,0);
 assert.equal((await resolveQuote(2,5,cache,get)).state,'found');assert.deepEqual(calls,[[2,5]]);
 assert.equal((await resolveQuote(2,4,[message(4,3)],async()=>message(4,3))).state,'unavailable');
 assert.equal((await resolveQuote(2,4,[],async()=>{throw Error('403')})).state,'unavailable');
 assert.equal((await resolveQuote(2,4,[],async()=>message(4,2,[],{retracted_at:'now'}))).state,'retracted');
});
