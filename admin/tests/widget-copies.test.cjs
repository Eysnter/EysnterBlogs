const assert=require('node:assert/strict'),{test}=require('node:test'),ts=require('typescript'),fs=require('node:fs');
function load(file,mocks={}){const exports={};new Function('require','exports',ts.transpileModule(fs.readFileSync(file,'utf8'),{compilerOptions:{target:ts.ScriptTarget.ES2022,module:ts.ModuleKind.CommonJS}}).outputText)(id=>mocks[id]??require(id),exports);return exports;}
const center=load('src/utils/islandCenterLayout.ts'),c=load('src/utils/pageWidgetsCatalog.ts',{'./islandCenterLayout':center});
const normalize=c.normalizeAdminIslandPageWidgets;
for(const type of ['tags','dash-rhythm']) test(type+' copy survives reload and moves by instance',()=>{
 const id=type+'-copy-0123456789abcdef';
 const original={id:type,slot:'top'};
 const copy={id,slot:'sticky',surfaceStyle:'glass',customTitle:'Second',collapseAfter:5};
 const input={left:[original],right:[original],center:[copy,copy],clockPlacementVersion:1};
 const draft=normalize({home:input,dashboard:input});
 assert.deepEqual(draft.home.left,[original]);
 assert.deepEqual(draft.home.right,[]);
 assert.deepEqual(draft.home.center,[copy]);
 const moved=center.moveIslandCenterItem(draft.home,'home',id,'right',0);
 assert.deepEqual(moved.right,[copy]);
 assert.deepEqual(moved.center,[]);
 assert.deepEqual(moved.left,[original]);
 moved.right[0].customTitle='Edited';
 assert.equal(draft.dashboard.center[0].customTitle,'Second');
 assert.deepEqual(normalize(JSON.parse(JSON.stringify({...draft,home:moved}))).home,moved);
 const returned=center.moveIslandCenterItem(moved,'home',id,'center',0);
 assert.deepEqual(center.removeIslandCenterItem(returned,'home',id).center,[]);
 assert.equal(center.moveIslandCenterItem(moved,'home',id.replace('0','1'),'center',0),moved);
});
test('malformed and unsupported copies are discarded',()=>{
 const bad=['tags-copy-no','profile','music-player','island-clock','stats','toc','center-post-body','dash-activity'].map(id=>({id:id+'-copy-0123456789abcdef',slot:'top'}));
 const empty={clockPlacementVersion:1,left:[],right:[],center:[]};
 assert.deepEqual(normalize({home:{...empty,left:bad,center:bad}}).home,empty);
});
test('only explicit creation gets a new identity',()=>{
 const first=center.newWidgetCopyId('tags'), second=center.newWidgetCopyId(first);
 assert.notEqual(first,second);
 assert.equal(center.widgetType(second),'tags');
 assert.equal(c.resolveWidgetCatalogEntry(second).id,second);
 assert.throws(()=>center.newWidgetCopyId('stats'));
 assert.deepEqual(c.normalizeAdminPageWidgets({home:{left:[{id:first,slot:'top'}],right:[]}}).home.left,[]);
});test('copies may be added only to unused applicable regions, once per type and scope',()=>{
 const empty={clockPlacementVersion:1,left:[{id:'tags',slot:'top'}],right:[],center:[]};
 assert.deepEqual(center.islandWidgetCopyDestinations(empty,'home','tags'),['center','right']);
 assert.deepEqual(center.islandWidgetCopyDestinations(empty,'friends','tags'),['right']);
 const id='tags-copy-1111111111111111',created=center.addIslandWidgetCopy(empty,'home','tags','center',id);
 assert.equal(created.center[0].id,id);assert.equal(created.left[0].id,'tags');assert.deepEqual(center.islandWidgetCopyDestinations(created,'home','tags'),[]);
 assert.equal(center.addIslandWidgetCopy(created,'home','tags','right','tags-copy-2222222222222222'),created);
 assert.equal(center.addIslandWidgetCopy(empty,'home','tags','left',id),empty);
 assert.equal(center.addIslandWidgetCopy(empty,'home','tags','right','dash-rhythm-copy-1111111111111111'),empty);
 assert.equal(center.moveIslandCenterItem(created,'home',id,'left',1),created);
 assert.equal(center.moveIslandCenterItem(created,'home','tags','center',0),created);
 assert.equal(center.moveIslandCenterItem(created,'home',id,'right',0).right[0].id,id);
 const removed={...created,center:[]};assert.deepEqual(center.islandWidgetCopyDestinations(removed,'home','tags'),['center','right']);
 assert.equal(empty.center.length,0);
});
test('legacy distinct conflicting records render losslessly and can be gradually repaired',()=>{
 const one={id:'tags-copy-1111111111111111',slot:'top',customTitle:'旧副本1'},two={id:'tags-copy-2222222222222222',slot:'sticky',customTitle:'旧副本2'};
 const bad={clockPlacementVersion:1,left:[{id:'tags',slot:'top'}, {id:'profile',slot:'top'},one],right:[],center:[two]};
 const l=normalize({home:bad}).home;assert.deepEqual(l,bad);
 assert.equal(center.islandWidgetCopyConflicts(l,'home').length,2);assert.deepEqual(center.islandWidgetCopyDestinations(l,'home','tags'),[]);
 assert.equal(center.moveIslandCenterItem(l,'home',two.id,'left',0),l);
 const repair=center.moveIslandCenterItem(l,'home',one.id,'right',0);
 assert.equal(repair.right[0].customTitle,'旧副本1');assert.equal(repair.center[0].customTitle,'旧副本2');
 assert.equal(center.islandWidgetCopyConflicts(repair,'home').length,1);
});
test('dashboard implicit original is treated as occupied, but removing original does not revive the hidden instance',()=>{
 const layout={clockPlacementVersion:1,left:[],right:[]};
 assert.deepEqual(center.islandWidgetCopyDestinations(layout,'dashboard','dash-rhythm'),['left','right']);
 const id='dash-rhythm-copy-3333333333333333';
 const created=center.addIslandWidgetCopy(layout,'dashboard','dash-rhythm','left',id);
 assert.equal(created.left[0].id,id);assert.equal(center.resolveIslandCenterItems(created,'dashboard').filter(x=>x.id==='dash-rhythm').length,1);
 assert.equal(center.moveIslandCenterItem(created,'dashboard',id,'center',0),created);
});
