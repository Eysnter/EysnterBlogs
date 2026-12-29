const {test}=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),ts=require('typescript');
function load(file){const exports={};new Function('exports',ts.transpileModule(fs.readFileSync(file,'utf8'),{compilerOptions:{module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2022}}).outputText)(exports);return exports}
const clients=[load('src/utils/islandNavigation.ts'),load('../web/src/utils/island-navigation.ts')];
test('opening policy is independent of whether the URL is external; legacy values remain compatible',()=>{
 for(const m of clients){const [externalSame,externalDefault,internalNew]=m.normalizeIslandNavigation([{name:'a',url:'https://example.org/',newTab:false},{name:'b',url:'https://example.org/'},{name:'c',url:'/chat/',newTab:true}]);assert.equal(externalSame.external,true);assert.equal(externalSame.newTab,false);assert.equal(m.navigationOpensNewTab(externalSame),false);assert.equal(m.navigationOpensNewTab(externalDefault),true);assert.equal(m.navigationOpensNewTab(internalNew),true)}
});
test('specific page overrides inherit values when a draft explicitly clears a field',()=>{
 for(const m of clients){const base={navigationWidth:'content',navigationLinks:null,navigationOptions:{style:'glass',height:79,accent:'#abcdef'},navigationOverrides:{home:{navigationOptions:{style:'capsule',height:undefined,accent:undefined}}}};const v=m.resolveNavigationSettings(base,'home').navigationOptions;assert.equal(v.height,79);assert.equal(v.accent,'#abcdef');assert.equal(v.style,'capsule')}
});
test('active navigation handles home query/pagination, slash boundary, query order and hash',()=>{
 for(const m of clients){assert.equal(m.isNavigationActive('/?view=grid','/'),true);assert.equal(m.isNavigationActive('/3/?q=x','/'),true);assert.equal(m.isNavigationActive('/archives/','/archive/'),false);assert.equal(m.isNavigationActive('/archive/?view=grid&tag=a','/archive/?tag=a'),true);assert.equal(m.isNavigationActive('/archive/?tag=ab','/archive/?tag=a'),false);assert.equal(m.isNavigationActive('/passport/','/passport/#interactions'),true);assert.equal(m.isNavigationActive('/archive/','https://example.org/archive/'),false)}
});
test('filtered menus remove orphan and repeated separators and empty groups',()=>{
 for(const m of clients){const rows=[{name:'—',separator:true},{name:'Admin',url:'/admin/',visibility:'admin'},{name:'—',separator:true},{name:'Guest',url:'/'},{name:'—',separator:true},{name:'—',separator:true},{name:'Mobile',url:'/music/',device:'mobile'},{name:'—',separator:true},{name:'Public',url:'/archive/'},{name:'—',separator:true}];assert.deepEqual(m.visibleNavigation(rows,'desktop','guest').map(x=>x.name),['Guest','—','Public']);assert.deepEqual(m.visibleNavigation(rows,'mobile','guest').map(x=>x.name),['Guest','—','Mobile','—','Public'])}
});
test('owner navigation style numbers reflect each true preset, not the former paper default',()=>{
 for(const m of clients){assert.equal(m.navigationPresetDefaults('glass').opacity,68);assert.equal(m.navigationPresetDefaults('glass').blur,20);assert.equal(m.navigationPresetDefaults('minimal').radius,0);assert.equal(m.navigationPresetDefaults('minimal').shadow,false);assert.equal(m.navigationPresetDefaults('capsule').opacity,94)}
});
test('disabled-feature navigation filtering preserves safe URL boundaries and shapes',()=>{
 for(const m of clients){const rows=[{name:'No',url:'/music/?a=1'},{name:'External',url:'https://example.org/music/'},{name:'Group',children:[{name:'—',separator:true},{name:'No',url:'/music/'},{name:'Yes',url:'/music-note/'}]}];const result=m.navigationAvailableItems(rows,['/music']);assert.deepEqual(result.map(x=>x.name),['External','Group']);assert.deepEqual(result[1].children.map(x=>x.name),['Yes'])}
});
