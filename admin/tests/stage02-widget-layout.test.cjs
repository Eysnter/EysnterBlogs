const assert=require('node:assert/strict'),{test}=require('node:test'),ts=require('typescript'),fs=require('node:fs');
function load(file,mocks={}){const exports={};new Function('require','exports',ts.transpileModule(fs.readFileSync(file,'utf8'),{compilerOptions:{target:ts.ScriptTarget.ES2022,module:ts.ModuleKind.CommonJS}}).outputText)(id=>mocks[id]??require(id),exports);return exports;}
const center=load('src/utils/islandCenterLayout.ts'),c=load('src/utils/pageWidgetsCatalog.ts',{'./islandCenterLayout':center});
const item=(id,extra={})=>({id,slot:'top',...extra});
const apply=(current,source,scope,custom=[],preserve=false)=>c.copyCompatibleSidebarLayout(current,source,scope,'island-journal',custom,undefined,preserve);
test('all three Island presets use Island defaults for non-special pages and never mutate input',()=>{
 for(const p of c.BUILTIN_LAYOUT_PRESETS)for(const scope of c.PAGE_SCOPE_LIST.map(s=>s.key)){
  const old=structuredClone(c.DEFAULT_ISLAND_PAGE_WIDGETS[scope]);
  const original=structuredClone(old);const set=apply(old,p.build('island-journal')[scope],scope,[],true);
  assert.deepEqual(old,original);assert.deepEqual(set.center,center.resolveIslandCenterItems(original,scope));
  assert.deepEqual(new Set([...set.left,...set.right].map(x=>x.id)).size,set.left.length+set.right.length);
  assert.deepEqual(c.normalizeAdminIslandPageWidgets({[scope]:set})[scope],set,scope+' '+p.id+' round trip');
  if(scope==='anime')assert.ok(set.left.some(x=>x.id==='anime-watching'));
 }
});
test('same-scope preset preserves explicit main order, title, height, location, and existing side options',()=>{
 const layout={clockPlacementVersion:1,left:[item('profile',{minHeight:415})],right:[],center:[item('weather',{weatherLocationMode:'region',weatherRegion:'武汉',minHeight:205}),item('center-home-random',{customTitle:'保留顺序'})]};
 const next=apply(layout,c.BUILTIN_LAYOUT_PRESETS[2].build('island-journal').home,'home',[],true);
 assert.deepEqual(next.center,layout.center);assert.equal(next.left.find(x=>x.id==='profile').minHeight,415);
 const source={left:[item('weather'),item('profile')],right:[]};const copied=apply(layout,source,'home');assert.ok(!copied.left.some(x=>x.id==='weather'));assert.deepEqual(copied.center,layout.center);
});
test('copying defined custom component retains settings and rejects stale or page-restricted entries',()=>{
 const def={id:'custom:copy-fixture',name:'自定义组件',kind:'markdown',content:'local fixture'};
 const source={left:[item(def.id,{minHeight:287,customTitle:'custom title'}),item('custom:missing'),item('toc')],right:[]};
 const target={clockPlacementVersion:1,left:[],right:[],center:[]};const next=apply(target,source,'home',[def]);
 assert.deepEqual(next.left,[source.left[0]]);assert.notEqual(next.left[0],source.left[0]);assert.deepEqual(next.center,[]);
 assert.equal(c.resolveWidgetCatalogEntry(def.id,[def]).name,def.name);
});
test('copy projection preserves center, rejects same type in a single column and further copies across columns',()=>{
 const copy1='tags-copy-0123456789abcdef',copy2='tags-copy-1123456789abcdef';
 const source={left:[item('tags'),item(copy1)],right:[item(copy2)]};const old={clockPlacementVersion:1,left:[],right:[],center:[item(copy1,{customTitle:'keep'})]};
 const next=apply(old,source,'home');assert.deepEqual(next.left,[source.left[0]]);assert.deepEqual(next.right,[]);assert.deepEqual(next.center,old.center);assert.deepEqual(center.islandWidgetCopyConflicts(next,'home'),[]);
 const noCenter=apply({...old,center:[]},source,'home');assert.deepEqual(noCenter.left,[source.left[0]]);assert.deepEqual(noCenter.right,[source.right[0]]);
});