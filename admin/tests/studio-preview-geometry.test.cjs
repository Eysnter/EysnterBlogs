const assert = require('node:assert/strict');
const {test} = require('node:test');
const {studioPreviewGeometry,islandWideGridPreviewGeometry} = require('../src/utils/studioPreviewGeometry.ts');
const desktop = {logicalWidth:2048,logicalHeight:1049,contentWidth:1568,viewportWidth:1588,viewportHeight:739,device:'desktop'};
test('original auto fit crops only outer margins; device follows full logical viewport', () => {
 const a=studioPreviewGeometry({...desktop,zoom:'readable'}), b=studioPreviewGeometry({...desktop,zoom:'device'});
 assert.equal(a.visibleLogicalWidth,1568); assert.equal(b.visibleLogicalWidth,2048);
 assert.ok(a.scale>b.scale); assert.equal(a.shownWidth,1588); assert.equal(b.shownWidth,1588);
});
test('island auto fit uses its native content width, never resizes logical device', () => {
 const a=studioPreviewGeometry({...desktop,contentWidth:1392,zoom:'readable'});
 const b=studioPreviewGeometry({...desktop,contentWidth:1392,zoom:'device'});
 assert.ok(a.scale>b.scale); assert.equal(a.visibleLogicalWidth,1392); assert.equal(b.visibleLogicalWidth,2048);
});
test('actual remaining drawer width and viewport height drive recomputation', () => {
 const a=studioPreviewGeometry({...desktop,viewportWidth:892,zoom:'readable'});
 const b=studioPreviewGeometry({...desktop,viewportWidth:892,viewportHeight:600,zoom:'fit'});
 assert.equal(a.shownWidth,892); assert.ok(b.shownWidth<=892); assert.ok(b.scale*desktop.logicalHeight<=600);
});
test('mobile preserves exact logical width and original size can overflow for scrolling', () => {
 const mobile={logicalWidth:320,logicalHeight:720,contentWidth:1392,viewportWidth:272,viewportHeight:390,device:'mobile'};
 const a=studioPreviewGeometry({...mobile,zoom:'readable'}), b=studioPreviewGeometry({...mobile,zoom:'device'}), c=studioPreviewGeometry({...mobile,zoom:'1'});
 assert.equal(a.visibleLogicalWidth,320); assert.equal(a.scale,b.scale); assert.equal(a.shownWidth,272);
 assert.equal(c.shownWidth,320); assert.equal(c.scale,1);
});

const islandWide={pageWidthDual:1360,pageWidthSingle:1120,pageWidthSolo:960,sidebarLeftWidth:268,sidebarRightWidth:276,columnGap:22,listMode:'grid-wide-3',scope:'home',sides:'both',viewportWidth:1920};
test('wide opt-in preserves actual two-column card width, gap and both original sidebars',()=>{
 const a=islandWideGridPreviewGeometry(islandWide);
 assert.equal(a.baselineWidth,1360);assert.equal(a.cardWidth,361);assert.equal(a.stageWidth,1739);
 assert.equal(a.sidebarLeftWidth,268);assert.equal(a.sidebarRightWidth,276);assert.equal(a.threshold,1759);
 assert.equal(a.active,true);assert.equal((a.stageWidth-32-268-276-2*22-2*18)/3,a.cardWidth);
});
test('wide geometry respects actual one/zero sidebar layout, percentage caps and threshold',()=>{
 const left=islandWideGridPreviewGeometry({...islandWide,sides:'left'}),none=islandWideGridPreviewGeometry({...islandWide,sides:'none'});
 assert.equal(left.stageWidth,1528);assert.equal(left.cardWidth,390);assert.equal(left.sidebarRightWidth,0);
 assert.equal(none.stageWidth,1433);assert.equal(none.cardWidth,455);
 const right=islandWideGridPreviewGeometry({...islandWide,sides:'right'});
 assert.equal(right.stageWidth,1524);assert.equal(right.sidebarLeftWidth,0);
 const capped=islandWideGridPreviewGeometry({...islandWide,pageWidthDual:1080,sidebarLeftWidth:360,sidebarRightWidth:360});
 assert.ok(Math.abs(capped.sidebarLeftWidth-293.44)<.01);assert.ok(Math.abs(capped.sidebarRightWidth-293.44)<.01);
 for(const width of [390,820,1280,1758]){const r=islandWideGridPreviewGeometry({...islandWide,viewportWidth:width});assert.equal(r.active,false);assert.equal(r.stageWidth,1360);}
 assert.equal(islandWideGridPreviewGeometry({...islandWide,viewportWidth:1759}).active,true);
});
test('wide mode never changes a legacy/grid/list page or non-home scope',()=>{
 for(const listMode of ['grid','grid-3','list','list-right'])assert.equal(islandWideGridPreviewGeometry({...islandWide,listMode}).active,false);
 assert.equal(islandWideGridPreviewGeometry({...islandWide,scope:'post'}).active,false);
});
test('workbench wide-grid numeric formula is identical to the public native stage',()=>{
 const {islandWideGridGeometry}=require('../../web/src/components/island-journal/island-wide-grid.ts');
 const cases=[islandWide,{...islandWide,pageWidthDual:1080,pageWidthSingle:840,pageWidthSolo:640,sidebarLeftWidth:360,sidebarRightWidth:360,columnGap:8},{...islandWide,pageWidthDual:1920,pageWidthSingle:1680,pageWidthSolo:1440,sidebarLeftWidth:200,sidebarRightWidth:200,columnGap:40}];
 for(const fixture of cases)for(const sides of ['both','left','right','none']){
  const pub=islandWideGridGeometry(fixture,sides==='both'?'dual':sides);
  for(const viewportWidth of [390,1280,pub.minViewportWidth-1,pub.minViewportWidth,2560]){
   const admin=islandWideGridPreviewGeometry({...fixture,sides,viewportWidth});
   assert.equal(admin.threshold,pub.minViewportWidth);
   assert.equal(admin.baselineWidth,pub.baseWidth);
   assert.equal(admin.sidebarLeftWidth,pub.leftWidth);assert.equal(admin.sidebarRightWidth,pub.rightWidth);
   assert.ok(Math.abs(admin.cardWidth-pub.cardWidth)<1e-8);
   assert.equal(admin.active,viewportWidth>=pub.minViewportWidth);
   assert.ok(Math.abs(admin.stageWidth-(admin.active?pub.expandedWidth:pub.baseWidth))<1e-8);
  }
 }
});