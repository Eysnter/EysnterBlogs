import assert from "node:assert/strict";
import test from "node:test";
import {createRequire} from "node:module";
import {readFileSync} from "node:fs";
const require=createRequire(import.meta.url),ts=require('typescript');
const source=new URL('../src/components/chat/chat-room-highlights.ts',import.meta.url);
const exports={};new Function('exports',ts.transpileModule(readFileSync(source,'utf8'),{compilerOptions:{module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2022}}).outputText)(exports);
const {pinnedPreview,unreadBadge}=exports;
const msg=(id,extra={})=>({id,room_id:1,is_pinned:true,retracted_at:null,...extra});
test('pinned preview uses authoritative room-scoped API and exact or lower-bound count',()=>{
 assert.deepEqual(pinnedPreview(1,[msg(9)],{items:[msg(9),msg(10),msg(11,{room_id:2}),msg(12,{retracted_at:'now'})],has_more:false}),{message:msg(10),count:'2 条'});
 assert.equal(pinnedPreview(1,[msg(9)],{items:[msg(10)],has_more:true}).count,'1+ 条');
 assert.equal(pinnedPreview(1,[msg(9)],{items:[],has_more:false}),null);
 assert.deepEqual(pinnedPreview(1,[msg(9)],null),{message:msg(9),count:null});
});
test('dismissing unread notice is UI-only; a newly arrived message restores it',()=>{
 assert.equal(unreadBadge(4,4),null);assert.equal(unreadBadge(5,4),'5 条新消息');assert.equal(unreadBadge(0,4),null);assert.equal(unreadBadge(125,0),'99+ 条新消息');
});