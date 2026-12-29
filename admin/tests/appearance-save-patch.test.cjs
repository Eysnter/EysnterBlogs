const test=require('node:test'),assert=require('node:assert/strict'),ts=require('typescript'),fs=require('node:fs');
const mod={};const source=fs.readFileSync('src/utils/appearanceSavePatch.ts','utf8');
new Function('exports',ts.transpileModule(source,{compilerOptions:{target:ts.ScriptTarget.ES2022,module:ts.ModuleKind.CommonJS}}).outputText)(mod);
const {buildAppearancePatch}=mod;
test('only draft-edited keys are written; unknown top-level and nested fields, concurrent edits and old normalized values survive',()=>{
 const raw={island:{nav:{width:'legacy',name:'server-new'},hidden:'old',other:true},admin:{brand:'new'},unknown:{data:1}};
 const before={island:{nav:{width:'new-default',name:'before'},hidden:'old'},admin:{brand:'old'},version:1};
 const after={island:{nav:{width:'new-default',name:'before'},hidden:'changed'},admin:{brand:'old'},version:2};
 assert.deepEqual(buildAppearancePatch(raw,before,after,['island','admin','version']),{island:{nav:{width:'legacy',name:'server-new'},hidden:'changed',other:true}});
});
test('remove selected map entry, retain unseen raw entry and atomically reorder stable keyed rows',()=>{
 const raw={island:{map:{a:1,b:2,rawOnly:9},rows:[{id:'a',x:1,legacy:8},{id:'b',x:2},{id:'raw',x:7}]}};
 const before={island:{map:{a:1,b:2},rows:[{id:'a',x:1},{id:'b',x:2}]}};
 const after={island:{map:{b:2},rows:[{id:'b',x:4},{id:'a',x:1}]}};
 assert.deepEqual(buildAppearancePatch(raw,before,after,['island']),{island:{map:{b:2,rawOnly:9},rows:[{id:'b',x:4},{id:'a',x:1,legacy:8},{id:'raw',x:7}]}});
});
