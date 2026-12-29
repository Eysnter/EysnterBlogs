const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path');
const read=p=>fs.readFileSync(p,'utf8');
const walk=d=>fs.readdirSync(d,{withFileTypes:true}).flatMap(x=>x.isDirectory()?walk(path.join(d,x.name)):[path.join(d,x.name)]);
test('admin runtime has one theme marker, no retired competing stylesheet',()=>{
  for(const file of ['index.html',...walk('src').filter(x=>/\.(css|tsx|ts)$/.test(x))]) {
    assert.doesNotMatch(read(file),/data-admin-mode|dataset\.adminMode|cozy-theme\.css/,file);
  }
  assert.match(read('src/index.css'),/admin-controls\.css/);
  assert.equal((read('src/main.tsx').match(/paper-island-theme\.css/g)||[]).length,1);
});
test('single theme contains canonical Paper Island palette and reusable range geometry is independent',()=>{
  const controls=read('src/styles/admin-controls.css'),paper=read('src/styles/paper-island-theme.css');
  assert.doesNotMatch(controls,/--cozy-desk\s*:/);
  assert.match(controls,/::-webkit-slider-runnable-track/);
  assert.match(controls,/::-moz-range-track/);
  assert.match(controls,/--slider-hit:\s*44px/);
  assert.match(paper,/--paper-page:\s*#f5f1e6/);
  assert.match(paper,/--paper-page:\s*#262e26/);
  assert.match(paper,/--slider-thumb-size:18px/);
});
