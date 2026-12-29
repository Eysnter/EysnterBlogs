const assert=require('node:assert/strict'),{test}=require('node:test'),ts=require('typescript'),fs=require('node:fs');
const {JSDOM}=require('jsdom'),React=require('react'),{createRoot}=require('react-dom/client');
function load(file,mocks={}){const exports={};new Function('require','exports',ts.transpileModule(fs.readFileSync(file,'utf8'),{compilerOptions:{target:ts.ScriptTarget.ES2022,module:ts.ModuleKind.CommonJS,jsx:ts.JsxEmit.ReactJSX,esModuleInterop:true}}).outputText)(id=>mocks[id]??require(id),exports);return exports;}
const center=load('src/utils/islandCenterLayout.ts'),c=load('src/utils/pageWidgetsCatalog.ts',{'./islandCenterLayout':center});
const Editor=load('src/components/IslandCenterLayoutEditor.tsx',{'../utils/islandCenterLayout':center,'../utils/pageWidgetsCatalog':c}).default;
test('central reset restores the native default sequence without discarding unrelated sidebar settings',()=>{
 const original={id:'tags',slot:'sticky',customTitle:'个人标签'};
 const retained={id:'center-home-posts',slot:'top',customTitle:'retained'};
 const layout={clockPlacementVersion:1,left:[original],right:[],center:[{id:'center-home-random',slot:'top'},retained]};
 const factory=c.DEFAULT_ISLAND_PAGE_WIDGETS.home;
 const reset=center.resetIslandCenterLayout(layout,'home',factory);
 assert.deepEqual(reset.center.map(x=>x.id),['center-home-welcome','center-home-featured','center-home-posts']);
 assert.equal(reset.center[2].customTitle,'retained');
 assert.deepEqual(reset.left,[original]);assert.deepEqual(reset.right,[]);
 assert.equal(layout.center.length,2);
 assert.deepEqual(c.normalizeAdminIslandPageWidgets({home:JSON.parse(JSON.stringify(reset))}).home,reset);
});
test('reset returns default central portable originals from sidebar while preserving settings',()=>{
 const layout={clockPlacementVersion:1,left:[{id:'dash-rhythm',slot:'sticky',customTitle:'我的节奏'},{id:'profile',slot:'top'}],right:[],center:[]};
 const reset=center.resetIslandCenterLayout(layout,'dashboard',c.DEFAULT_ISLAND_PAGE_WIDGETS.dashboard);
 assert.deepEqual(reset.left,[layout.left[1]]);
 assert.equal(reset.center.find(x=>x.id==='dash-rhythm').customTitle,'我的节奏');
 assert.ok(reset.center.some(x=>x.id==='dash-activity'));
});
test('central editor has no inline adding control, removes/sorts/restores and protects article body',async()=>{
 const window=new JSDOM('<div id="root"></div>',{url:'http://localhost'}).window;
 global.window=window;global.document=window.document;global.IS_REACT_ACT_ENVIRONMENT=true;
 const root=createRoot(document.getElementById('root')); let layout={clockPlacementVersion:1,left:[],right:[],center:[{id:'center-home-random',slot:'top'}]},scope='home';
 function render(){root.render(React.createElement(Editor,{layout,scope,defaultLayout:c.DEFAULT_ISLAND_PAGE_WIDGETS[scope],onLayout:next=>{layout=next;render()},onDragStart(){},onDragEnd(){},dragged:null}))}
 const act=React.act;
 await act(()=>render());
 assert.equal(document.querySelector('[aria-label="添加中央组件"]'),null);
 assert.equal(document.querySelector('[aria-label="添加到中央"]'),null);
 await act(()=>document.querySelector('[aria-label="随机阅读 移除"]').click());assert.deepEqual(layout.center,[]);
 await act(()=>document.querySelector('[aria-label="恢复中央默认布局"]').click());
 assert.deepEqual(layout.center.map(x=>x.id),['center-home-welcome','center-home-featured','center-home-posts']);
 await act(()=>document.querySelector('[aria-label="欢迎登岛 下移"]').click());assert.deepEqual(layout.center.map(x=>x.id),['center-home-featured','center-home-welcome','center-home-posts']);
 await act(()=>{scope='post';layout={clockPlacementVersion:1,left:[],right:[],center:[]};render()});
 assert.ok(document.querySelector('[data-center-layout-item="center-post-body"]'));assert.equal(document.querySelector('[aria-label="文章正文 移除"]'),null);
 await act(()=>root.unmount());window.close();
});

const portable=['tags','dash-rhythm','dash-activity','announcement','quote','time-progress','greeting-card','island-clock','categories','stats','weather','calendar'];
const options={
 'island-clock':{clockStyle:'analog'},
 'weather':{weatherStyle:'detailed',weatherLocationMode:'region',weatherRegion:'武汉'},
 'calendar':{calendarStyle:'lunar'},
 'greeting-card':{greetingStyle:'postcard'},
 'time-progress':{timeProgressStyle:'year-ring'}
};
for(const scope of ['home','dashboard'])test(scope+' every cross-column component moves left→center→right→center and survives reload',()=>{
 assert.deepEqual(center.islandCenterCatalog(scope).filter(x=>x.portable).map(x=>x.id).sort(),portable.slice().sort());
 for(const id of portable){
  const input={id,slot:'sticky',customTitle:'独立标题',minHeight:260,cardBg:{mode:'color',color:'#faf4ee'},surfaceStyle:'glass',collapseAfter:5,...options[id]};
  const start=c.normalizeAdminIslandPageWidgets({[scope]:{clockPlacementVersion:1,left:[input],right:[],center:[]}})[scope],actual=start.left[0];
  for(const [key,value] of Object.entries(options[id]??{}))assert.deepEqual(actual[key],value,id+" initial "+key);
  let draft=start;
  for(const dest of ['center','right','center','left']){
   draft=center.moveIslandCenterItem(draft,scope,id,dest,0);
   assert.deepEqual(draft[dest],[actual],id+' '+dest);
   assert.equal(['left','right','center'].flatMap(col=>draft[col]).filter(x=>x.id===id).length,1);
   draft=c.normalizeAdminIslandPageWidgets({[scope]:JSON.parse(JSON.stringify(draft))})[scope];
   assert.deepEqual(draft[dest],[actual],id+' reload '+dest);
  }
 }
});
test('legacy migration must not duplicate a central clock or discard its selected style',()=>{
 const clock={id:'island-clock',slot:'top',clockStyle:'flip'};
 const draft=c.normalizeAdminIslandPageWidgets({home:{left:[],right:[],center:[clock]}},{showHudClock:true,clockStyle:'analog'});
 assert.deepEqual(draft.home.center,[clock]);assert.deepEqual(draft.home.right,[]);assert.equal(draft.home.clockPlacementVersion,1);
});