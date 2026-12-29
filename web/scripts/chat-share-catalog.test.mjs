import {test} from 'node:test';
import assert from 'node:assert/strict';
import {catalogPage,acceptCatalogPage,parseCatalogRequest,buildComposerShareDraft} from '../src/components/chat/chat-share-catalog.ts';
const origin='http://127.0.0.1:13471';
const publicRows=[{slug:'alpha',title:'海岛漫游',description:'纸质笔记',category:'生活',published:'2026-12-01T01:00:00Z',body:'NOT_INCLUDED',email:'SECRET'}, {slug:'beta',title:'工程测试',category:'技术',published:'2026-12-02T01:00:00Z'}, {slug:'private',title:'私密',is_private:true}, {slug:'draft',title:'草稿',status:'draft'}, {slug:'preview?token=SECRET',title:'坏路径'}];
test('published catalogue projects only title, description, category, date and site URL; filter/offset work',()=>{
 const all=catalogPage('article',publicRows,'',0,1,origin);
 assert.equal(all.total,2);assert.equal(all.nextOffset,1);
 assert.equal(all.items[0].title,'工程测试');assert.equal(all.items[0].date,'2026-12-02');
 const one=catalogPage('article',publicRows,'笔记',0,12,origin);
 assert.equal(one.total,1);assert.deepEqual(one.items[0],{kind:'article',title:'海岛漫游',url:'/posts/alpha/',description:'纸质笔记',category:'生活',date:'2026-12-01'});
 assert.doesNotMatch(JSON.stringify(all),/SECRET|body|email|\/private|\/draft/);
 assert.equal(catalogPage('article',publicRows,'',1,1,origin).items[0].title,'海岛漫游');
});
test('four other kinds construct only stable same-site target anchors; encrypted moments and non-public records stay absent',()=>{
 const f=catalogPage('friend',[{id:5,title:'Friend',desc:'Friends',siteurl:'https://example.test/?token=x',health:{status:'online'},created_at:'2026-12-01'},{id:6,title:'Hidden',visibility_status:'temporarily_unavailable'}],'',0,12,origin);
 assert.ok(f.items.some(x=>x.url==='/friends/#friend-5'));assert.ok(!f.items.some(x=>x.title==='Hidden'));assert.doesNotMatch(JSON.stringify(f),/example\.test|token/);
 const m=catalogPage('moment',[{id:1,title:'Public',encrypted:false,payload:null,published:'2026-12-04',markdown:'never expose body'},{id:2,title:'Secret',encrypted:true,payload:'SECRET',markdown:'private'}],'',0,12,origin);
 assert.ok(m.items.some(x=>x.url==='/moments/#moment-1'));assert.doesNotMatch(JSON.stringify(m),/Secret|SECRET|markdown|never expose body/);
 const c=catalogPage('circle',{articles:[{id:3,title:'Letter',friend_name:'Friend',summary:'summary',article_url:'https://example.test',published_at:'2026-12-01'}]},'',0,12,origin);
 assert.ok(c.items.some(x=>x.url==='/circle/#circle-3'));assert.doesNotMatch(JSON.stringify(c),/example\.test/);
 const music=catalogPage('music',[{id:'lib-2',title:'Playlists',tracks:[{id:'track-1',title:'Song',artist:'Singer',url:'https://example.test/secret-token'}]}],'',0,12,origin);
 assert.ok(music.items.some(x=>x.url.startsWith('/music/#track-')));assert.doesNotMatch(JSON.stringify(music),/https:|secret-token/);
});
test('request validation, API response normalization and explicit draft replacement',()=>{
 assert.equal(parseCatalogRequest(new URL(origin+'/api/chat-share-catalog/?kind=bogus')),null);
 assert.equal(parseCatalogRequest(new URL(origin+'/api/chat-share-catalog/?kind=article&offset=-1')),null);
 assert.equal(parseCatalogRequest(new URL(origin+'/api/chat-share-catalog/?kind=article&offset=1000000')),null);
 assert.deepEqual(parseCatalogRequest(new URL(origin+'/api/chat-share-catalog/?kind=article&q=%E6%B5%B7%E5%B2%9B&offset=12')),{kind:'article',query:'海岛',offset:12});
 const page=acceptCatalogPage({items:[{kind:'friend',title:'External',url:'https://evil.test/friends/'},{kind:'article',title:'Wrong kind',url:'/posts/x/'},{kind:'friend',title:'Preview query',url:'/friends/?token=secret'},{kind:'friend',title:'Valid',url:'/friends/#friend-3'}],total:4,nextOffset:null},'friend',origin);
 assert.equal(page.items.length,1);assert.equal(page.items[0].title,'Valid');
 const item=page.items[0];assert.equal(buildComposerShareDraft(item,'Old draft',false,500,origin),null);
 const good=buildComposerShareDraft(item,'Old draft',true,500,origin);
 assert.match(good,/^\[EYS:share\]/);assert.doesNotMatch(good,/Old draft|token|evil/);
 assert.equal(buildComposerShareDraft(item,'',false,5,origin),null);
});