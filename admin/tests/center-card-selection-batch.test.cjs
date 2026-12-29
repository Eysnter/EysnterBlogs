const {test}=require('node:test'); const assert=require('node:assert/strict'); const ts=require('typescript'),fs=require('node:fs');
const c={},center={};new Function('exports',ts.transpileModule(fs.readFileSync('src/utils/islandCenterLayout.ts','utf8'),{compilerOptions:{target:ts.ScriptTarget.ES2022,module:ts.ModuleKind.CommonJS}}).outputText)(center);
new Function('require','exports',ts.transpileModule(fs.readFileSync('src/utils/pageWidgetsCatalog.ts','utf8'),{compilerOptions:{target:ts.ScriptTarget.ES2022,module:ts.ModuleKind.CommonJS}}).outputText)(name=>name==='./islandCenterLayout'?center:require(name),c);
const base='home-post-card', one=base+'--0123456789abcdef01234567',two=base+'--abcdef0123456789abcdef01',other='friends-card--0123456789abcdef01234567';
const color={mode:'color',color:'#eef9f4'}, transparent={mode:'transparent'}, original={mode:'default'};
test('same-type light applies to existing overrides and future cards without modifying explicit dark or other types',()=>{
 const prior={[one]:original,[two]:transparent,[one+':dark']:transparent,[other]:transparent,'home-post-card:dark':transparent};
 const next=c.applyCenterCardBackgroundChange(prior,base,color,'type');
 for(const id of [one,two,base,base+'--111111111111111111111111'])assert.equal(next[c.centerBackgroundSource(next,id,false)].color,color.color);
 assert.deepEqual(next[one+':dark'],transparent);assert.deepEqual(next[other],transparent);assert.deepEqual(next[base+':dark'],transparent);
 assert.deepEqual(prior[one],original);assert.deepEqual(prior[two],transparent);
});
test('same-type dark overrides individual light fallbacks without changing light backgrounds',()=>{
 const prior={[one]:original,[two]:transparent,[one+':dark']:transparent,[other+':dark']:transparent};
 const next=c.applyCenterCardBackgroundChange(prior,base+':dark',color,'type');
 for(const id of [one,two,base,base+'--111111111111111111111111'])assert.equal(next[c.centerBackgroundSource(next,id,true)].color,color.color);
 assert.deepEqual(next[one],original);assert.deepEqual(next[two],transparent);assert.deepEqual(next[other+':dark'],transparent);
 const reset=c.applyCenterCardBackgroundChange(next,base+':dark',original,'type');
 for(const id of [one,two,base])assert.equal(reset[c.centerBackgroundSource(reset,id,true)].mode,'default');
});
test('manual multi-select changes only valid selected cards on the current scope in one update',()=>{
 const three=base+'--111111111111111111111111';
 const prior={[one]:transparent,[two]:original,[three]:transparent,[other]:transparent,[base]:transparent,[one+':dark']:transparent};
 const next=c.applyCenterCardBackgroundChange(prior,one,color,[one,two,two,other,'bad--key']);
 assert.deepEqual(next[one],color);assert.deepEqual(next[two],color);assert.deepEqual(next[three],transparent);assert.deepEqual(next[other],transparent);assert.deepEqual(next[base],transparent);assert.deepEqual(next[one+':dark'],transparent);
 const dark=c.applyCenterCardBackgroundChange(next,one+':dark',original,[one,two]);
 assert.deepEqual(dark[one+':dark'],original);assert.deepEqual(dark[two+':dark'],original);assert.deepEqual(dark[one],color);
});
test('manual multi-select resets instances to native or inherited semantics without touching others',()=>{
 const next=c.applyCenterCardBackgroundChange({[base]:color,[one]:transparent,[two]:transparent},one,original,[one]);
 assert.deepEqual(next[one],original);assert.deepEqual(next[two],transparent);assert.deepEqual(next[base],color);
});
test('height batches are intentional, restricted to selected type/instances and do not affect unrelated cards',()=>{
 const three=base+'--111111111111111111111111', prior={[one]:410,[two]:380,[base]:420,[other]:300};
 const type=c.applyCenterCardHeightChange(prior,base,500,'type');
 assert.deepEqual(type,{[base]:500,[other]:300});assert.equal(prior[one],410);
 const manual=c.applyCenterCardHeightChange(prior,one,460,[one,three,other]);
 assert.deepEqual(manual,{...prior,[one]:460,[three]:460});
 const reset=c.applyCenterCardHeightChange(manual,one,undefined,[one,three]);
 assert.deepEqual(reset,{[two]:380,[base]:420,[other]:300});
});