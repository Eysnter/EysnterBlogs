import test from 'node:test';
import assert from 'node:assert/strict';
import {blockScope,readBlocks,writeBlocks,changeBlock,isBlockedIdentity,MAX_CHAT_BLOCKS} from '../src/components/chat/chat-block-list.ts';
const id=(id,nickname='茶友'+id,public_id)=>({id,nickname,public_id,role:'member'});
const user=id(1,'本人','11111111-1111-4111-8111-111111111111'),other=id(2,'另一账号','22222222-2222-4222-8222-222222222222');
const target=id(3,'甲','33333333-3333-4333-8333-333333333333');
const store=()=>{const m=new Map();return {getItem:k=>m.get(k)||null,setItem:(k,v)=>m.set(k,v),removeItem:k=>m.delete(k),_m:m}};

test('device block data stays scoped to the signed-in identity, and logout exposes no list',()=>{
 const s=store(),one=blockScope(user),two=blockScope(other);assert.notEqual(one,two);assert.equal(blockScope(null),null);
 const r=changeBlock([],user,target,true);assert.equal(r.ok,true);assert.equal(writeBlocks(one,r.items,s),true);
 assert.equal(readBlocks(one,s).length,1);assert.deepEqual(readBlocks(two,s),[]);assert.deepEqual(readBlocks(null,s),[]);assert.equal(isBlockedIdentity(readBlocks(one,s),target),true);
 assert.equal(isBlockedIdentity(readBlocks(one,s),id(3,'重用ID','44444444-4444-4444-8444-444444444444')),false);
});
test('never block self, cap at 200 and allow removing an entry at capacity',()=>{
 assert.equal(MAX_CHAT_BLOCKS,200);assert.equal(changeBlock([],user,user,true).reason,'self');
 let items=[];for(let n=10;n<210;n++){const r=changeBlock(items,user,id(n),true);assert.equal(r.ok,true);items=r.items;}
 assert.equal(items.length,200);assert.equal(changeBlock(items,user,id(250),true).reason,'limit');
 assert.equal(changeBlock(items,user,id(10),true).items.length,200);const removed=changeBlock(items,user,id(10),false);assert.equal(removed.ok,true);assert.equal(removed.items.length,199);
 assert.equal(changeBlock(removed.items,user,id(250),true).ok,true);
});
test('sanitize corrupt storage, no URL, token, raw email or unbounded strings, storage errors fail honestly',()=>{
 const one=blockScope(user),s=store();assert.equal(writeBlocks(one,[{id:3,nickname:'  脏\u0000名字  ',public_id:'33333333-3333-4333-8333-333333333333',token:'synthetic-key',email:'private@invalid'}],s),true);
 const r=readBlocks(one,s);assert.equal(r.length,1);assert.equal(r[0].nickname,'脏名字');assert.deepEqual(Object.keys(r[0]).sort(),['id','nickname','public_id']);assert.doesNotMatch([...s._m.values()].join(''),/synthetic-key|private@invalid/);
 for(const k of s._m.keys())s._m.set(k,'broken JSON');assert.deepEqual(readBlocks(one,s),[]);
 assert.equal(writeBlocks(one,[],{getItem:()=>null,setItem:()=>{throw Error('quota')},removeItem:()=>{throw Error('quota')}}),false);
 assert.equal(changeBlock([],null,target,true).reason,'anonymous');assert.equal(changeBlock([],user,{id:-1,nickname:'bad'},true).reason,'invalid');
});