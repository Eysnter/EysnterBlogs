import test from 'node:test';
import assert from 'node:assert/strict';
import { memberRows, memberPageView } from '../src/components/chat/chat-directory-views.ts';
const person=(id,nickname,source)=>({id,nickname,role:'member',...(source?{source,source_label:'互联站'}:{})});
const one=person(1,'海岛'),two=person(2,'青茶','matrix'),three=person(3,'晚茶'),four=person(4,'远客');
const presence={online_count:2,items:[one,two,two]};
const directory=[{identity:one,online:false,activity:'today'},{identity:three,online:true,activity:'today'},{identity:four,online:false,activity:'recent'}];

test('presence deduplicates, prioritizes known live users and never promotes stale roster online flags',()=>{
  const rows=memberRows(presence,directory,'all','');
  assert.deepEqual(rows.map(r=>[r.identity.id,r.state,r.external]),[[1,'online',false],[2,'online',true],[3,'away',false],[4,'offline',false]]);
  assert.deepEqual(memberRows(presence,directory,'online','').map(r=>r.identity.id),[1,2]);
  assert.deepEqual(memberRows(presence,directory,'directory','茶').map(r=>r.identity.id),[3]);
});
test('anonymous public roster is accepted, and search matches the source label',()=>{
  assert.deepEqual(memberRows(presence,[],'all','互联站').map(r=>r.identity.id),[2]);
  assert.deepEqual(memberRows(presence,[],'directory',''),[]);
});
test('client pagination clamps page and preserves server next cursor indication without faking totals',()=>{
 const rows=memberRows(presence,directory,'all','');
 const p=memberPageView(rows,0,2,true);
 assert.deepEqual(p.items.map(x=>x.identity.id),[1,2]); assert.equal(p.canNext,true); assert.equal(p.canPrevious,false); assert.equal(p.page,0); assert.equal(p.needsFetch,false);
 const p2=memberPageView(rows,1,2,true); assert.equal(p2.needsFetch,true);assert.equal(p2.canNext,true);assert.equal(p2.canPrevious,true);
 const p3=memberPageView(rows,8,2,false); assert.equal(p3.page,1); assert.equal(p3.canNext,false);
});
test('unavailable presence never implies online or offline',()=>{
  const unknown={...presence,unknown:true};
  assert.deepEqual(memberRows(unknown,directory,'all','').map(r=>[r.identity.id,r.state]),[[1,'unknown'],[3,'unknown'],[4,'unknown']]);
  assert.deepEqual(memberRows(unknown,directory,'online',''),[]);
});