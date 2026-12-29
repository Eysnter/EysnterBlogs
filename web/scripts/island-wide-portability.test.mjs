import test from 'node:test';
import assert from 'node:assert/strict';
import { build } from 'esbuild';
const result=await build({stdin:{contents:"export * from './src/utils/page-widgets.ts'; export * from './src/utils/island-center-layout.ts';",resolveDir:new URL('../',import.meta.url).protocol==='file:'?import.meta.dirname.replace(/[/\\]scripts$/,''):'.'},bundle:true,write:false,platform:'node',format:'esm'});
const mod=await import('data:text/javascript;base64,'+Buffer.from(result.outputFiles[0].text).toString('base64'));
const {islandCenterCatalog,isIslandCenterPortable,resolveIslandCenterItems,moveIslandCenterItem,removeIslandCenterItem,mergeIslandPageWidgets}=mod;
const cases=[
 ['announcement',{}],['quote',{}],['time-progress',{timeProgressStyle:'year-ring'}],['greeting-card',{greetingStyle:'postcard'}],['island-clock',{clockStyle:'flip'}],['categories',{collapseAfter:3}],['stats',{}],['weather',{weatherStyle:'detailed',weatherLocationMode:'current'}],['calendar',{calendarStyle:'lunar'}]
];
for(const scope of ['home','dashboard'])for(const [id,options] of cases)test(scope+' '+id+' retained while moving left->center->right and persisting explicit empty',()=>{
  assert.ok(islandCenterCatalog(scope).some(x=>x.id===id&&x.portable));
  assert.ok(isIslandCenterPortable(id));
  const item={id,slot:'top',customTitle:'Test '+id,minHeight:180,...options};
  const layout={left:[item],right:[],center:[],clockPlacementVersion:1};
  const centered=moveIslandCenterItem(layout,scope,id,'center',0);
  const saved=mergeIslandPageWidgets({[scope]:centered})[scope];
  assert.deepEqual(saved.left,[]);assert.deepEqual(saved.right,[]);
  assert.deepEqual(saved.center,[item]);assert.deepEqual(resolveIslandCenterItems(saved,scope),[item]);
  const onRight=moveIslandCenterItem(saved,scope,id,'right',0);
  const savedRight=mergeIslandPageWidgets({[scope]:onRight})[scope];
  assert.deepEqual(savedRight.right,[item]);assert.deepEqual(resolveIslandCenterItems(savedRight,scope),[]);
  const deleted=removeIslandCenterItem(saved,scope,id);
  assert.deepEqual(resolveIslandCenterItems(mergeIslandPageWidgets({[scope]:deleted})[scope],scope),[]);
});
test('legacy clock in center never reinserts a side clock',()=>{
  const center=[{id:'island-clock',slot:'top',clockStyle:'analog'}];
  const merged=mergeIslandPageWidgets({home:{left:[],right:[],center}}).home;
  assert.deepEqual(merged.center,center);assert.deepEqual(merged.right,[]);assert.equal(merged.clockPlacementVersion,1);
});
test('all newly portable widgets remain optional in legacy default center',()=>{
 for(const scope of ['home','dashboard']){
 const ids=resolveIslandCenterItems({left:[],right:[]},scope).map(x=>x.id);
 for(const [id] of cases)assert.ok(!ids.includes(id));
 }
});
