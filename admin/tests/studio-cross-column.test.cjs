const assert=require('node:assert/strict');
const {test}=require('node:test');
const ts=require('typescript'),fs=require('node:fs');
const {JSDOM}=require('jsdom');
const React=require('react');
const {createRoot}=require('react-dom/client');
function read(file,deps={}){
 const out={exports:{}};
 const code=ts.transpileModule(fs.readFileSync(file,'utf8'),{compilerOptions:{target:ts.ScriptTarget.ES2022,module:ts.ModuleKind.CommonJS,jsx:ts.JsxEmit.ReactJSX,esModuleInterop:true}}).outputText;
 new Function('require','exports',code)(name=>name in deps?deps[name]:require(name),out.exports);
 return out.exports;
}
const center=read('src/utils/islandCenterLayout.ts');
const catalog=read('src/utils/pageWidgetsCatalog.ts',{'./islandCenterLayout':center});
const Library=read('src/components/StudioLibrary.tsx',{'../utils/pageWidgetsCatalog':catalog,'../utils/islandCenterLayout':center,'./WidgetStudioExtras':{CustomWidgetCreator:()=>null},'./StudioLibrary.css':{}}).default;
test('cross-column filter only lists supported native renderers on current scope, preserves destination',async()=>{
 const window=new JSDOM('<div id="root"></div>',{url:'http://localhost'}).window;
 global.window=window;global.document=window.document;global.IS_REACT_ACT_ENVIRONMENT=true;
 const root=createRoot(document.getElementById('root'));let choice;
 let props={id:'lib',onClose(){},scope:'home',column:'left',onColumn(x){props.column=x;render()},where:()=>null,icon:()=>null,isIsland:true,active:true,onChoose:(...args)=>choice=args,onDragStart(){},onDragEnd(){}};
 function render(){root.render(React.createElement(Library,props))}
 const act=React.act;
 await act(()=>render());
 const filter=()=>document.querySelector('[data-library-filter="cross"]');
 assert.ok(filter(),'cross filter exposed');
 await act(()=>filter().click());
 const ids=()=>[...document.querySelectorAll('[data-library-widget]')].map(x=>x.dataset.libraryWidget).sort();
 assert.deepEqual(ids(),['announcement','calendar','categories','dash-activity','dash-rhythm','greeting-card','island-clock','quote','stats','tags','time-progress','weather']);
 const sel=document.querySelector('select');
 await act(()=>{sel.value='center';sel.dispatchEvent(new window.Event('change',{bubbles:true}))});
 assert.deepEqual(ids(),['announcement','calendar','categories','dash-activity','dash-rhythm','greeting-card','island-clock','quote','stats','tags','time-progress','weather']);
 await act(()=>document.querySelector('[data-library-widget="tags"]').click());assert.deepEqual(choice,['tags','center',false]);
 assert.equal(filter().getAttribute('aria-pressed'),'true');
 await act(()=>{props={...props,where:id=>id==='weather'?'left':null};render()});
 const item=document.querySelector('[data-library-widget="weather"]');
 assert.equal(item.getAttribute('aria-label'),'移动至中央栏：天气预报');
 assert.equal(item.draggable,true);
 await act(()=>item.click());assert.deepEqual(choice,['weather','center',true]);
 await act(()=>{props={...props,scope:'post'};render()});
 assert.deepEqual(ids(),[]);
 await act(()=>{props={...props,scope:'home',isIsland:false};render()});
 assert.equal(filter(),null);
 await act(()=>root.unmount());window.close();
});


test('spatial filters partition current-page cards and center-only clicks ignore sidebar destination',async()=>{
 const window=new JSDOM('<div id="root"></div>',{url:'http://localhost'}).window;
 global.window=window;global.document=window.document;global.IS_REACT_ACT_ENVIRONMENT=true;
 const root=createRoot(document.getElementById('root'));let choice;
 let props={id:'lib',onClose(){},scope:'home',column:'right',onColumn(x){props.column=x;render()},where:()=>null,icon:()=>null,isIsland:true,active:true,preferredDestination:'right',onChoose:(...args)=>choice=args,onDragStart(){},onDragEnd(){}};
 const render=()=>root.render(React.createElement(Library,props)),act=React.act;
 const ids=()=>[...document.querySelectorAll('[data-library-widget]')].map(x=>x.dataset.libraryWidget).sort();
 const pick=filter=>act(()=>document.querySelector('[data-library-filter="'+filter+'"]').click());
 for(const scope of ['home','dashboard','post','friends','circle','music','skills','anime','default']){
  await act(()=>{props={...props,scope};render()});
  await pick('all');const all=ids();
  await pick('center');const central=ids();
  assert.deepEqual(central,center.islandCenterCatalog(scope).filter(x=>!x.portable).map(x=>x.id).sort(),scope);
  assert.equal(document.querySelector('[aria-label="添加到栏位"]'),null,'central click does not choose a possible sidebar destination');
  await pick('cross');const cross=ids();
  assert.deepEqual(cross,center.islandCenterCatalog(scope).filter(x=>x.portable).map(x=>x.id).sort(),scope);
  await pick('sidebar');const side=ids();
  assert.deepEqual([...central,...cross,...side].sort(),all,scope+' exhaustive partition');
 }
 await act(()=>{props={...props,scope:'home',column:'right',preferredDestination:'right'};render()});
 await pick('all');
 await act(()=>document.querySelector('[data-library-widget="center-home-random"]').click());
 assert.deepEqual(choice,['center-home-random','center',false]);
 await pick('center');
 assert.equal(document.querySelector('[data-library-widget="weather"]'),null);
 await act(()=>{props={...props,active:false};render()});
 await act(()=>{props={...props,active:true,preferredDestination:'center'};render()});
 await pick('cross');assert.equal(document.querySelector('[aria-label="添加到栏位"]').value,'center');
 await act(()=>document.querySelector('[data-library-widget="weather"]').click());assert.deepEqual(choice,['weather','center',false]);
 await act(()=>root.unmount());window.close();
});