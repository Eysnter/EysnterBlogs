import test from 'node:test';
import assert from 'node:assert/strict';
import {pruneSubscriptionGuideLinks} from '../src/utils/nav-utils.ts';
import {compassDisplayShelves,filterCompassShelves,compassLinkKey,safeCompassHref,normalizeCompassFavorites,quickCompassEntries} from '../src/data/compass-directory.ts';
import {compassPresets} from '../src/data/compass-presets.ts';

test('remove internal guide duplicates from both top-level and submenu but retain actual feeds and friend/external URLs without mutation',()=>{
 const links=[{name:'Home',url:'/'},{name:'RSS',url:'/rss/'},{name:'group',children:[{name:'subscribe',url:'/subscribe?x=1'},{name:'friends',url:'/friends/#rss'},{name:'feed',url:'/rss.xml'},{name:'external',url:'https://test.example/rss/'}]},{name:'legacy group',url:'/rss/',pageKey:'rss',children:[{name:'atom',url:'/atom/'}]}];
 const before=structuredClone(links);const result=pruneSubscriptionGuideLinks(links);
 assert.deepEqual(links,before);assert.deepEqual(result.map(x=>x.name),['Home','group','legacy group']);assert.deepEqual(result[1].children.map(x=>x.name),['friends','feed','external']);assert.equal(result[2].url,undefined);assert.equal(result[2].children[0].url,'/atom/');
});

const custom=[{key:'dev',name:'我的开发',icon:'material-symbols:code-rounded',entries:[{label:'我的 GitHub',href:'http://www.github.com/',note:'原始文案',image:'/uploads/custom.png'},{label:'个人项目',href:'https://example.org/a#intro'}]}];
test('directory merges runtime view without overriding or mutating custom data',()=>{
 const before=structuredClone(custom),all=compassDisplayShelves(custom,'all');
 assert.deepEqual(custom,before);assert.equal(all[0].entries[0].label,'我的 GitHub');assert.equal(all[0].entries[0].note,'原始文案');assert.equal(all[0].entries[0].image,'/uploads/custom.png');
 assert.equal(all.flatMap(s=>s.entries).filter(e=>compassLinkKey(e.href)===compassLinkKey('https://github.com/')).length,1);
 assert.equal(compassDisplayShelves(custom,'saved').length,1);assert.ok(compassDisplayShelves(custom,'directory').flatMap(s=>s.entries).some(e=>e.label==='GitHub'));
 assert.ok(compassDisplayShelves(custom,'all').flatMap(s=>s.entries).some(e=>e.href==='https://example.org/a#intro'));
});
test('safe links support direct Http/S or local paths and reject executable/credential/confused links',()=>{
 for(const value of ['javascript:alert(1)','data:text/html,foo','//evil.example','https://evil@example.org','https://example.org\\@evil.invalid','\nhttps://example.com','https://'])assert.equal(safeCompassHref(value),null,value);
 for(const value of ['https://example.org/a','http://example.org/','/friends/'])assert.equal(safeCompassHref(value),value);
 assert.notEqual(compassLinkKey('https://docs.google.com/document'),compassLinkKey('https://docs.google.com/spreadsheets'));
});
test('search label, note, group and domain; filters compose; favorites use only local selected links',()=>{
 const all=compassDisplayShelves(custom,'all');
 assert.equal(filterCompassShelves(all,'原始文案','').flatMap(s=>s.entries)[0].label,'我的 GitHub');
 assert.equal(filterCompassShelves(all,'example.org','saved:dev').flatMap(s=>s.entries)[0].label,'个人项目');
 assert.ok(filterCompassShelves(all,'Google','').flatMap(s=>s.entries).length>=20);
 assert.equal(filterCompassShelves(all,'google','saved:dev').length,0);
 assert.deepEqual(normalizeCompassFavorites(['github.com','github.com',123,null]),['github.com']);
 assert.ok(quickCompassEntries(all,[]).length>0);
 assert.deepEqual(quickCompassEntries(all,[compassLinkKey('https://example.org/a#intro')]).map(x=>x.label),['个人项目']);
});
test('preset directory contains representative sites without duplicate canonical URLs or fake links',()=>{
 const all=compassPresets.flatMap(s=>s.entries);
 assert.ok(all.length>=45);assert.equal(new Set(all.map(e=>compassLinkKey(e.href))).size,all.length);
 for(const url of ['https://www.bilibili.com/','https://v.qq.com/','https://www.baidu.com/','https://www.cnblogs.com/','https://store.steampowered.com/','https://about.google/products/'])assert.ok(all.some(e=>e.href===url),url);
 assert.ok(all.every(e=>safeCompassHref(e.href)===e.href&&e.icon&&e.note));
});
