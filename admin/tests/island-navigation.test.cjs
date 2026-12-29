const {test}=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),ts=require('typescript'),path=require('node:path');
function load(file){const exports={};new Function('exports',ts.transpileModule(fs.readFileSync(file,'utf8'),{compilerOptions:{module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2022}}).outputText)(exports);return exports}
const admin=load('src/utils/islandNavigation.ts'),web=load('../web/src/utils/island-navigation.ts');
test('default and intentional empty navigation remain distinct',()=>{for(const api of [admin,web]){assert.equal(api.normalizeIslandNavigation(undefined),null);assert.equal(api.normalizeIslandNavigation(null),null);assert.deepEqual(api.normalizeIslandNavigation([]),[]);assert.equal(api.normalizeIslandNavigationWidth('full'),'full');assert.equal(api.normalizeIslandNavigationWidth('unexpected'),'content')}});
test('navigation URL validation and normalized labels are identical in both bundles',()=>{for(const api of [admin,web]){for(const u of ['javascript:alert(1)','data:text/html,test','//example.com/','/\\\\evil.com','/%2fevil.com','https://name:pass@example.com','https:example.com','https://x.com/a b','/foo\\u0000','/foo\\nbar'])assert.equal(api.islandNavigationUrl(u),undefined,u);for(const u of ['/','/archive/?tag=abc','https://example.com/a#b','http://example.com/'])assert.equal(api.islandNavigationUrl(u),u);assert.equal(api.normalizeIslandNavigation([{name:'标题123xuf',url:'/'}])[0].name,'标题123xuf')}});
test('groups retain order; duplicate labels allowed; unsupported nested and unsafe entries removed',()=>{const input=[{name:' 同名 ',url:'/archive/',pageKey:'archive'},{name:'同名',children:[{name:'日记',url:'/moments/'},{name:'外链',url:'https://example.com/'},{name:'unsafe',url:'javascript:1'},{name:'nested',children:[{name:'a',url:'/'}]}]}];const expected=[{name:'同名',url:'/archive/',pageKey:'archive'},{name:'同名',children:[{name:'日记',url:'/moments/'},{name:'外链',url:'https://example.com/',external:true}]}];for(const api of [admin,web])assert.deepEqual(api.normalizeIslandNavigation(input),expected);});
test('workbench and public CSS use full-width independently of the three-column setting',()=>{const f=fs.readFileSync('src/utils/widgetStudioPublicPreview.ts','utf8');assert.ok(f.includes('data-ij-nav-width="(?:full|custom)"'));const css=fs.readFileSync('../web/src/components/island-journal/island-visitor-display.css','utf8');assert.match(css,/data-ij-nav-width="full"/);const front=fs.readFileSync('../web/src/components/island-journal/island-wide-grid.ts','utf8');assert.ok(front.includes(':not([data-ij-nav-width="full"])'));});

test('advanced navigation settings normalize finite geometry, style and ordered tools',()=>{
 const raw={style:'glass',layout:'left',regionOrder:['tools','menu','tools'],height:90,maxWidth:9999,opacity:-10,lightBackground:'#aabbcc',darkBackground:'url(evil)',accent:'#39b9a5',tools:['music','search','music','nope'],showLogo:false,tagline:' 海风 ',trigger:'hover',behavior:'hide',drawerSide:'left'};
 const expected={style:'glass',layout:'left',trigger:'hover',behavior:'hide',drawerSide:'left',maxWidth:2400,height:90,opacity:0,showLogo:false,lightBackground:'#aabbcc',accent:'#39b9a5',tagline:'海风',regionOrder:['tools','menu','brand'],tools:['music','search']};
 for(const api of [admin,web]){assert.deepEqual(api.normalizeNavigationOptions(raw),expected);assert.equal(api.normalizeIslandNavigationWidth('custom'),'custom')}
});
test('custom menus sanitize metadata, retain safe separators, filter identity and device without empty groups',()=>{
 const raw=[{name:'Guest',url:'/',icon:'home',visibility:'guest',badge:'NEW',badgeColor:'#aaff22'},{name:'Member',url:'/passport/',visibility:'member'},{name:'Admin',url:'/admin/',visibility:'admin'},{name:'—',separator:true},{name:'Group',children:[{name:'Mobile',url:'/music/',device:'mobile'},{name:'Hidden',url:'/x/',visibility:'hidden'}]}];
 for(const api of [admin,web]){const v=api.normalizeIslandNavigation(raw);assert.equal(v[0].badge,'NEW');assert.equal(v[3].separator,true);assert.deepEqual(api.visibleNavigation(v,'desktop','guest').map(x=>x.name),['Guest']);assert.deepEqual(api.visibleNavigation(v,'mobile','member').map(x=>x.name),['Member','—','Group']);assert.deepEqual(api.visibleNavigation(v,'desktop','admin').map(x=>x.name),['Member','Admin']);}
});
test('page override inherits unset values, empty menu is intentional, unknown page ignored',()=>{
 for(const api of [admin,web]){const base={navigationWidth:'full',navigationLinks:null,navigationOptions:{style:'glass',height:64},navigationOverrides:api.normalizeNavigationOverrides({home:{navigationWidth:'custom',navigationOptions:{maxWidth:920,style:'minimal'},navigationLinks:[]},evil:{navigationWidth:'full'}})};assert.deepEqual(api.resolveNavigationSettings(base,'home'),{navigationWidth:'custom',navigationLinks:[],navigationOptions:{style:'minimal',height:64,maxWidth:920}});assert.equal(api.resolveNavigationSettings(base,'post').navigationWidth,'full');assert.equal(base.navigationOverrides.evil,undefined)}
});

test('invalid draft is rejected before save instead of losing a menu row',()=>{
 for(const api of [admin,web]){
 assert.equal(api.navigationDraftIssues({navigationLinks:[{name:'new',url:'/'},{name:'',url:'javascript:1'}]}).length,2);
 assert.equal(api.navigationDraftIssues({navigationLinks:null,navigationOverrides:{home:{navigationLinks:[{name:'empty',children:[]}]}},navigationOptions:{shortcuts:[{name:'x',url:'//bad'}]}}).length,2);
 assert.deepEqual(api.navigationDraftIssues({navigationLinks:[{name:'group',children:[{name:'—',separator:true},{name:'x',url:'/'}]}]}),[]);
 }
});

test('global navigation draft preview ignores only the active page override and never mutates saved drafts',()=>{
 const original={navigationWidth:'content',navigationLinks:null,navigationOptions:{style:'island'},navigationOverrides:{home:{navigationWidth:'custom',navigationLinks:[{name:'home-only',url:'/'}]},friends:{navigationWidth:'full'}}};
 const before=JSON.stringify(original),projected=admin.navigationDraftForPreview(original,'home',true);
 assert.equal(admin.resolveNavigationSettings(projected,'home').navigationWidth,'content');
 assert.equal(admin.resolveNavigationSettings(projected,'friends').navigationWidth,'full');
 assert.equal(admin.resolveNavigationSettings(original,'home').navigationWidth,'custom');
 assert.equal(JSON.stringify(original),before);
 assert.equal(admin.navigationDraftForPreview(original,'home',false),original);
 assert.equal(admin.navigationDraftForPreview(original,'archive',true),original);
});