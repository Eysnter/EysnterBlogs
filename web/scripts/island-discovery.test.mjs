import test from 'node:test';
import assert from 'node:assert/strict';
import {sortIslandTags,packIslandTags,announcementKey,announcementClosedUntil,momentHref,commentHref,chooseIslandDiscoveries} from '../src/components/island-journal/island-discovery.ts';
test('explicit tag cap retains only the selected top-N and smart packs within it',()=>{
 const tags=[{name:'long',count:6,url:'/tags/long'},{name:'tiny',count:5,url:'/tags/tiny'},{name:'medium',count:2,url:'/tags/medium'},{name:'small',count:1,url:'/tags/small'}];
 assert.deepEqual(sortIslandTags(tags,'count').map(x=>x.name),['long','tiny','medium','small']);
 const widths=new Map([['long',130],['tiny',65],['medium',120],['small',55]]);
 const rows=packIslandTags(tags,2,200,7,t=>widths.get(t.name));
 assert.equal(rows.length,2);assert.equal(rows.flat().filter(t=>t.name==='tiny').length,1);assert.equal(rows[0][0].name,'long');assert.equal(rows.flat().length,2);assert.equal(rows[0].length,1);
 assert.equal(sortIslandTags(tags,'alpha')[0].name,'long');
});
test('dismissal is content-scoped, expires, safe with malformed local data',()=>{
 assert.notEqual(announcementKey('site','one'),announcementKey('site','two'));assert.doesNotMatch(announcementKey('site','one'),/one/);
 assert.equal(announcementClosedUntil('100',50),true);assert.equal(announcementClosedUntil('100',100),false);assert.equal(announcementClosedUntil('Infinity',1),false);
});
test('exact public anchors, no malformed or arbitrary target paths',()=>{
 assert.equal(momentHref('123'),'/moments/#moment-123');assert.equal(momentHref('../evil'),'/moments/');
 assert.equal(commentHref({id:5,page_key:'post:article-2'}),'/posts/article-2/#comment-5');
 assert.equal(commentHref({id:9,page_key:'friends',provider:'waline'}),'/friends/#9');
 assert.equal(commentHref({id:1,page_key:'post:../../evil'}),'/guestbook/');
});
test('discovery selects public unique related and random without duplicates or self',()=>{
 const posts=[{id:1,slug:'one',category:'x',tags:['a']},{id:2,slug:'two',category:'x',tags:[]},{id:3,slug:'three',category:'y',tags:['a']},{id:4,slug:'four',category:'z',tags:[]}];
 const {related,random}=chooseIslandDiscoveries(posts,posts[0],2,3);
 assert.deepEqual(related.map(x=>x.id),[2,3]);assert.deepEqual(random.map(x=>x.id),[4]);
 assert.deepEqual(chooseIslandDiscoveries([],null,3,3).random,[]);
});
test('discovery modules are opt-in, native center only, and explicit removal preserves version',async()=>{
 const server=await import('../src/utils/island-center-layout.ts');
 const admin=await import('../../admin/src/utils/islandCenterLayout.ts');
 for(const m of [server,admin]){
  const empty={left:[],right:[]};
  assert.ok(!m.resolveIslandCenterItems(empty,'home').some(x=>x.id==='center-home-random'));
  assert.ok(!m.resolveIslandCenterItems(empty,'post').some(x=>x.id==='center-post-related'));
  for(const id of ['center-post-related','center-post-random','center-home-random']){assert.equal(m.canCopyWidget(id),false);assert.equal(m.isIslandCenterPortable(id),false)}
  assert.equal(m.moveIslandCenterItem(empty,'post','center-post-random','left',0),empty);
  assert.equal(m.moveIslandCenterItem(empty,'home','center-post-random','center',0),empty);
  const next=m.moveIslandCenterItem(empty,'post','center-post-random','center',1);
  assert.equal(next.discoveryPlacementVersion,1);assert.ok(next.center.some(x=>x.id==='center-post-random'));
  const removed=m.removeIslandCenterItem(next,'post','center-post-random');
  assert.equal(removed.discoveryPlacementVersion,1);assert.ok(!removed.center.some(x=>x.id==='center-post-random'));
  assert.deepEqual(m.normalizeIslandCenterItems([{id:'center-post-related'},{id:'center-post-related'},{id:'center-home-random'}],'post',new Set()).map(x=>x.id),['center-post-related']);
 }
});
