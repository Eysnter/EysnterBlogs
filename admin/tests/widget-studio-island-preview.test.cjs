
const {test}=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs'),path=require('node:path'),ts=require('typescript');
const {JSDOM}=require('jsdom');
const dom=new JSDOM('',{url:'http://127.0.0.1:15173/'});
const old={window:global.window,document:global.document,location:global.location,fetch:global.fetch};
Object.assign(global,{window:dom.window,document:dom.window.document,location:dom.window.location});
const modules=new Map();
function loadModule(file){
 const abs=path.resolve(file);
 if(modules.has(abs))return modules.get(abs);
 const out={};modules.set(abs,out);
 const code=fs.readFileSync(abs,'utf8');
 const result=ts.transpileModule(code,{compilerOptions:{module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2022}}).outputText;
 // Expose test seams in this isolated test loader only (not production API).
 new Function('exports','require',result+(abs.endsWith('widgetStudioPublicPreview.ts')?'\nexports.testAdapter={projection,parsePublicHTML,load};':''))(out,name=>name.startsWith('.')?loadModule(path.resolve(path.dirname(abs),name.endsWith('.ts')?name:name+'.ts')):require(name));
 return out;
}
const adapter=loadModule('src/utils/widgetStudioPublicPreview.ts');
const {projection,parsePublicHTML,load}=adapter.testAdapter;
const {articleStudioSeedAppearance}=loadModule('src/components/articleStudioAdminPalette.ts');
const islandAppearance={theme:{siteTheme:'island-journal',defaultMode:'dark'},island:{accent:'peach',paperPattern:'grid',showHudClock:true},pageWidgets:{home:{left:[{id:'announcement',slot:'sticky',collapseAfter:3}],right:[]}}};
const islandFixture=`<!doctype html><html data-appearance-preview="true" data-appearance-preview-purpose="design" data-site-theme="island-journal" data-ij-paper="grid" class="dark"><head><style>.ij-widget-card{background:var(--ij-paper)}</style></head><body class="ij-body">
<header class="ij-header-shell"><div class="ij-header-bar"><a class="ij-brand" href="/">手账</a><nav class="ij-nav-desktop"><a href="/post/" class="ij-nav-pill is-active">文章</a></nav></div></header>
<div class="ij-stage"><aside class="ij-col-left"><div class="ij-col-flow"><div data-design-widget="announcement"><div class="ij-widget-card"><h3 class="ij-widget-head-title">站点公告</h3><p>测试正文</p><img src="https://example.com/tracker.png" onerror="bad()"></div></div></div></aside>
<main id="swup-container" class="ij-col-main"><section data-center-card="home-post-card" data-center-card-instance="home-post-card--123"><article class="ij-post-card"><h2 class="ij-post-title">示例文章</h2></article></section><script>globalThis.bad=true</script><video src="https://example.com/music.mp4"></video></main>
<aside class="ij-col-right"><div data-design-widget="island-clock"><div class="ij-widget-card">14:30</div></div></aside></div></body></html>`;
test('Island copy markers survive projection, preserve settings and exclude forged IDs',()=>{
 const id='tags-copy-0123456789abcdef',bad='profile-copy-0123456789abcdef';
 const layout={left:[{id:bad}],right:[{id,collapseAfter:3,customTitle:'副本'}],center:[{id:'tags'}],clockPlacementVersion:1};
 const draft=projection({...islandAppearance,islandPageWidgets:{home:layout}},'home');
 const projected=draft.islandPageWidgets.home,side=[...projected.left,...projected.right];
 assert.deepEqual(side.find(x=>x.id===id),{id,slot:'top',collapseAfter:3,customTitle:'副本'});
 assert.equal(side.some(x=>x.id===bad),false);
 assert.deepEqual(projected.center,layout.center);
 const fixture=islandFixture.replace('data-design-widget="announcement"','data-design-widget="'+id+'"').replace('测试正文','<span class="ij-tag-cloud"><a class="ij-sticker-tag">示例标签</a></span>');
 const data=parsePublicHTML(fixture,'/','home','dark',draft,'desktop');
 assert.match(data.widgets[id].fragment,/示例标签/);
 assert.deepEqual(data.tags,['示例标签']);
 assert.ok(!data.widgets.tags);
});
test('theme projection preserves validated island settings',()=>{
 const island=projection({...islandAppearance,islandPageWidgets:islandAppearance.pageWidgets},'home');
 assert.equal(island.theme.siteTheme,'island-journal');
 assert.deepEqual(island.island,{accent:'peach',paperPattern:'grid',showHudClock:true});
 assert.equal(island.pageWidgets.home.left.concat(island.pageWidgets.home.right).find(x=>x.id==='announcement').collapseAfter,3);
});
test('article-only preview uses the retained Island theme for both author and blog modes, without sidebar or private data',()=>{
 const input={...islandAppearance,adminUi:{secret:'admin-credential-fixture'},draft:{body:'private-draft-fixture'},pageWidgets:{post:{left:[{id:'announcement',customTitle:'sample-sidebar'}],right:[{id:'tags'}]}},islandPageWidgets:{post:{left:[{id:'announcement'}],right:[],center:[{id:'center-post-body',slot:'top'}]}}};
 const original=projection(articleStudioSeedAppearance(input),'post',true);
 const blog=projection(articleStudioSeedAppearance(input,false),'post',true);
 assert.equal(original.theme.siteTheme,'island-journal');
 assert.equal(original.island.paperPattern,'grid');
 assert.equal(blog.theme.siteTheme,'island-journal');
 assert.equal(blog.island.paperPattern,'grid');
 assert.deepEqual(blog.islandPageWidgets.post.center,[{id:'center-post-body',slot:'top'}]);
 assert.equal(input.theme.siteTheme,'island-journal','author mode must not mutate site preferences');
 for(const draft of [original,blog]){
  assert.equal(draft.sidebar.enable,false);
  assert.deepEqual(draft.pageWidgets.post,{left:[],right:[]});
  assert.deepEqual(draft.islandPageWidgets.post.left,[]);
  assert.deepEqual(draft.islandPageWidgets.post.right,[]);
  assert.ok(!JSON.stringify(draft).includes('admin-credential-fixture'));
  assert.ok(!JSON.stringify(draft).includes('private-draft-fixture'));
 }
 const cleanSite={...input,theme:{...input.theme,siteTheme:'shirone'}};
 assert.equal(projection(articleStudioSeedAppearance(cleanSite,false),'post',true).theme.siteTheme,'island-journal');
});
test('Island background drafts survive retired legacy theme requests without mutating legacy data',()=>{
 const d=structuredClone(islandAppearance);
 d.layout={centerCardBackgrounds:{'home-post-card':{mode:'color',color:'#ff0000',opacity:100},'dashboard-trend':{mode:'color',color:'#444444',opacity:100}},dashboardSections:[{id:'trend',visible:false}]};
 d.island.centerCardBackgrounds={'home-post-card':{mode:'color',color:'#00ff00',opacity:100},'dashboard-trend':{mode:'color',color:'#555555',opacity:100}};
 d.island.dashboardSections=[{id:'trend',visible:true},{id:'metrics',visible:false}];
 const island=projection(d,'home'); assert.equal(island.island.centerCardBackgrounds['home-post-card'].color,'#00ff00'); assert.equal(island.layout.centerCardBackgrounds['home-post-card'].color,'#ff0000');
 assert.equal(island.island.centerCardBackgrounds['dashboard-trend'],undefined);
 assert.deepEqual(island.island.dashboardSections,[{id:'trend',visible:true},{id:'metrics',visible:false}]);
 const shirone=projection({...d,theme:{siteTheme:'shirone'}},'home');assert.equal(shirone.layout.centerCardBackgrounds['home-post-card'].color,'#ff0000');assert.equal(shirone.theme.siteTheme,'island-journal');assert.deepEqual(shirone.island,island.island);
 assert.equal(d.island.centerCardBackgrounds['dashboard-trend'].color,'#555555');
});
test('native header, center, widgets and optional clock share sanitized Island SSR context',()=>{
 const data=parsePublicHTML(islandFixture,'/','home','dark',projection(islandAppearance,'home'),'desktop');
 assert.equal(data.siteTheme,'island-journal');
 assert.equal(data.paperPattern,'grid');
 assert.equal(data.theme.primary,'#f792a5');
 assert.equal(data.widgetContext.siteTheme,'island-journal');
 assert.equal(data.name,'手账');
 assert.equal(data.posts[0].title,'示例文章');
 assert.ok(data.headerDocument.includes('ij-header-shell'));
 assert.ok(data.headerDocument.includes('script-src &#39;none&#39;')||data.headerDocument.includes("script-src 'none'"));
 assert.ok(data.centerDocument.includes('data-center-card-instance="home-post-card--123"'));
 assert.ok(data.centerDocument.includes('grid-template-columns:repeat(2,minmax(0,1fr))'));
 assert.ok(!data.centerDocument.includes('globalThis.bad'));
 assert.ok(!data.centerDocument.includes('<video'));
 const clockDoc=adapter.nativeWidgetDocument(data.widgetContext,data.widgets['island-clock'].fragment);assert.ok(clockDoc.includes('14:30'));
 for(const doc of [data.headerDocument,data.centerDocument,clockDoc])assert.ok(doc.includes('scrollbar-gutter:auto!important'));
 const native=adapter.nativeWidgetDocument(data.widgetContext,data.widgets.announcement.fragment);
 assert.ok(native.includes('.ij-widget-card'));
 assert.ok(native.includes('测试正文'));
 assert.ok(!native.includes('example.com/tracker'));
 assert.ok(!native.includes('onerror='));
 const measured=adapter.measuredCenterDocument(data.centerDocument,'a'.repeat(48),'b'.repeat(48),location.origin);
 assert.ok(measured.includes('data-studio-center-selected'));
 assert.equal((measured.match(/<script\b/g)||[]).length,1);
 const mobile=parsePublicHTML(islandFixture,'/','home','dark',projection(islandAppearance,'home'),'mobile');
 assert.ok(mobile.centerDocument.includes('grid-template-columns:minmax(0,1fr)!important'));
});
test('only design request with explicit theme and no credentials is accepted; mismatched SSR theme fails closed',async()=>{
 let request;
 global.fetch=async (url,options)=>{request={url,options};return {ok:true,json:async()=>({purpose:'design',html:islandFixture,path:'/'})}};
 try{
 const data=await load('home',new AbortController().signal,projection(islandAppearance,'home'),'desktop','dark');
 assert.equal(data.siteTheme,'island-journal');
 assert.equal(request.options.credentials,'omit');
 const body=JSON.parse(request.options.body);
 assert.equal(body.purpose,'design');assert.equal(body.siteTheme,'island-journal');assert.equal(body.appearance.island.accent,'peach');
 global.fetch=async()=>({ok:true,json:async()=>({purpose:'design',html:islandFixture.replace('data-site-theme="island-journal"','data-site-theme="shirone"'),path:'/'})});
 await assert.rejects(load('home',new AbortController().signal,projection(islandAppearance,'home'),'desktop','dark'),/theme mismatch/);
 }finally{global.fetch=old.fetch}
});
require('node:test').after(()=>{dom.window.close();Object.assign(global,old)});

test('native Island geometry and pagination project independently; list CSS respects root preference',()=>{
 const draft={...islandAppearance,layout:{pageWidthDual:96,articleMaxWidth:820,pageSize:5,listMode:'grid'},island:{...islandAppearance.island,pageWidthDual:1600,pageWidthSingle:1200,pageWidthSolo:940,sidebarLeftWidth:310,sidebarRightWidth:290,columnGap:32,articleMaxWidth:650,pageSize:12,listMode:'list-right',globalCoverDisplay:'hide',sidebarEnable:true,sidebarArrangement:'single',sidebarSide:'right'}};
 const result=projection(draft,'home');
 for(const key of ['pageWidthDual','pageWidthSingle','pageWidthSolo','sidebarLeftWidth','sidebarRightWidth','columnGap','articleMaxWidth','pageSize','listMode','globalCoverDisplay','sidebarEnable','sidebarArrangement','sidebarSide'])assert.equal(result.island[key],draft.island[key],key);
 const fixture=islandFixture.replace('data-ij-paper="grid"','data-ij-paper="grid" data-ij-list="list-right" style="--ij-page-dual:1600px;--ij-article-limit:650px;"');
 const parsed=parsePublicHTML(fixture,'/','home','dark',result,'desktop');
 assert.ok(parsed.centerDocument.includes('data-ij-list="list-right"'));
 assert.ok(parsed.centerDocument.includes('--ij-article-limit:650px'));
 assert.ok(parsed.centerDocument.includes('html[data-ij-list="grid"] .ij-post-grid{grid-template-columns:repeat(2,minmax(0,1fr))!important}'));
 assert.equal(draft.layout.pageSize,5);
});
test('center frame accepts only bounded validated selection arrays, outlines each instance and preserves type and single selection',()=>{
 const base='home-post-card',ids=['111111111111111111111111','222222222222222222222222','333333333333333333333333'].map(x=>base+'--'+x);
 const input='<!doctype html><html><head><meta http-equiv="Content-Security-Policy" content="script-src \'none\';"></head><body><main id="swup-container">'+ids.map(id=>'<article data-center-card="'+base+'" data-center-card-instance="'+id+'"></article>').join('')+'</main></body></html>';
 const channel='b'.repeat(48),origin=location.origin;
 const output=adapter.measuredCenterDocument(input,'a'.repeat(48),channel,origin);
 const frame=new JSDOM(output,{url:origin,runScripts:'outside-only'}),w=frame.window;
 try{
  w.ResizeObserver=class{observe(){}}; w.eval(w.document.scripts[0].textContent);
  const apply=(data,source=w,from=origin)=>w.dispatchEvent(new w.MessageEvent('message',{source,origin:from,data:{type:'studio:center-selection-state',channel,...data}}));
  const selected=()=>[...w.document.querySelectorAll('[data-studio-center-selected]')].map(el=>el.getAttribute('data-center-card-instance'));
  apply({ids:[ids[0],ids[2]]});assert.deepEqual(selected(),[ids[0],ids[2]]);
  apply({ids:[ids[1],'forged;id']});assert.deepEqual(selected(),[ids[0],ids[2]]);
  apply({ids:[ids[1]]},w,'https://example.invalid');assert.deepEqual(selected(),[ids[0],ids[2]]);
  apply({id:base});assert.deepEqual(selected(),ids);
  apply({id:ids[1]});assert.deepEqual(selected(),[ids[1]]);
  apply({ids:[]});assert.deepEqual(selected(),[]);
 }finally{w.close()}
});
test('wide Island center follows the full selected logical desktop and never implicitly activates in the narrow iframe',()=>{
 const raw=islandFixture.replace('data-ij-paper="grid"','data-ij-paper="grid" data-ij-list="grid-wide-3"');
 const p=projection({...islandAppearance,island:{...islandAppearance.island,listMode:'grid-wide-3'}},'home');
 assert.equal(p.island.listMode,'grid-wide-3');
 const desktop=parsePublicHTML(raw,'/','home','light',p,'desktop').centerDocument;
 assert.match(desktop,/html\[data-ij-list="grid-wide-3"\] \.ij-post-grid\{grid-template-columns:repeat\(2,minmax\(0,1fr\)\)!important\}/);
 assert.equal(adapter.withIslandWideGridPreview(desktop,false),desktop);
 const wide=adapter.withIslandWideGridPreview(desktop,true);
 assert.match(wide,/grid-template-columns:repeat\(3,minmax\(0,1fr\)\)!important/);
 assert.match(wide,/data-site-theme="island-journal"\]\[data-ij-list="grid-wide-3"\].*data-center-card="home-post-card"/);
 assert.equal((wide.match(/<script\b/g)||[]).length,0);
 const mobile=parsePublicHTML(raw,'/','home','light',p,'mobile').centerDocument;
 assert.match(mobile,/\.ij-post-grid\{grid-template-columns:minmax\(0,1fr\)!important\}/);
 assert.doesNotMatch(mobile,/repeat\(3,minmax\(0,1fr\)\)!important/);
});test('measured Island center applies the original capsule wrap rule and restores it on expansion',()=>{
 const root='<main id="swup-container"><article data-center-card="home-post-card"><div class="ij-post-details" data-island-fit-reading-time style="padding:0 5px;border:1px solid;column-gap:8px"><span>date</span><span>category</span><span>words</span><span data-island-reading-time>time</span></div><div class="ij-post-details"><span data-island-reading-time>other</span></div></article></main>';
 const input='<!doctype html><html><head><meta http-equiv="Content-Security-Policy" content="script-src \'none\';"></head><body>'+root+'</body></html>';
 const channel='b'.repeat(48),origin=location.origin;
 const frame=new JSDOM(adapter.measuredCenterDocument(input,'a'.repeat(48),channel,origin),{url:origin,runScripts:'outside-only'}),w=frame.window;
 try{
  const group=w.document.querySelector('[data-island-fit-reading-time]'),reading=group.querySelector('[data-island-reading-time]');let width=212;
  group.getBoundingClientRect=()=>({width});[...group.children].forEach((el,i)=>el.getBoundingClientRect=()=>({width:[52,56,57,56][i]}));
  let callback;w.ResizeObserver=class{constructor(cb){callback=cb} observe(){}}; w.eval(w.document.scripts[0].textContent);
  const apply=()=>w.dispatchEvent(new w.MessageEvent('message',{source:w,origin,data:{type:'studio:center-height-request',channel}}));
  assert.equal(reading.hasAttribute('data-island-reading-time-hidden'),true);
  width=280;apply();assert.equal(reading.hasAttribute('data-island-reading-time-hidden'),false);
  width=136;apply();assert.equal(reading.hasAttribute('data-island-reading-time-hidden'),false,'preceding fields already wrapped, time fits their current row');
  width=120;apply();assert.equal(reading.hasAttribute('data-island-reading-time-hidden'),true);
  assert.equal(w.document.querySelector('.ij-post-details:not([data-island-fit-reading-time]) span').hasAttribute('data-island-reading-time-hidden'),false);
 }finally{w.close()}
});
test('native wide Island header receives only scoped static layout CSS and keeps ordinary preview unchanged',()=>{
 const raw=islandFixture.replace('data-ij-paper="grid"','data-ij-paper="grid" data-ij-list="grid-wide-3"');
 const p=projection({...islandAppearance,island:{...islandAppearance.island,listMode:'grid-wide-3'}},'home');
 const header=parsePublicHTML(raw,'/','home','light',p,'desktop').headerDocument;
 assert.equal(adapter.withIslandWideGridHeaderPreview(header,false),header);
 const wide=adapter.withIslandWideGridHeaderPreview(header,true);
 assert.match(wide,/html\[data-site-theme="island-journal"\]\[data-ij-list="grid-wide-3"\] \.ij-header-shell\{max-width:100%!important;width:100%!important\}/);
 assert.ok(wide.includes("script-src 'none'"));assert.equal((wide.match(/<script\b/g)||[]).length,0);
});
test('complete Island card template travels unchanged to the actual isolated native preview request',async()=>{
 const d={...islandAppearance,layout:{listMode:'grid'},island:{...islandAppearance.island,postCardTemplate:'editorial-paper',postCardMetaStyle:'postmark',listMode:'grid-wide-3',postCardShowDate:false}};
 const p=projection(d,'home');assert.equal(p.island.postCardTemplate,'editorial-paper');assert.equal(p.island.postCardMetaStyle,'postmark');assert.equal(p.island.listMode,'grid-wide-3');assert.equal(p.island.postCardShowDate,false);
 assert.deepEqual(projection({...d,theme:{...d.theme,siteTheme:'shirone'}},'home').island,p.island);
 const fixture=islandFixture.replace('<article class="ij-post-card">','<article class="ij-post-card" data-island-card-template="editorial-paper">');
 let request;global.fetch=async (url,options)=>{request={url,options};return {ok:true,json:async()=>({purpose:'design',html:fixture,path:'/'})}};
 try{
  const parsed=await load('home',new AbortController().signal,p,'desktop','light');
  assert.match(parsed.centerDocument,/data-island-card-template="editorial-paper"/);
  const body=JSON.parse(request.options.body);assert.equal(body.appearance.island.postCardTemplate,'editorial-paper');assert.equal(request.options.credentials,'omit');
 }finally{global.fetch=old.fetch}
});
test('Island weather mode is scoped to the actual weather item; draft and public projection retain it',()=>{
 const catalog=loadModule('src/utils/pageWidgetsCatalog.ts');
 assert.deepEqual(catalog.widgetInstanceOptions({weatherStyle:'detailed'},'weather'),{weatherStyle:'detailed'});
 assert.deepEqual(catalog.widgetInstanceOptions({weatherStyle:'invalid'},'weather'),{});
 assert.deepEqual(catalog.widgetInstanceOptions({weatherStyle:'detailed'},'tags'),{});
 const d={...islandAppearance,islandPageWidgets:{home:{left:[{id:'weather',slot:'top',weatherStyle:'detailed'}],right:[{id:'tags',slot:'top',weatherStyle:'detailed'}]},post:{left:[{id:'weather',slot:'top',weatherStyle:'simple'}],right:[]}}};
 const p=projection(d,'home');assert.equal(p.islandPageWidgets.home.left.concat(p.islandPageWidgets.home.right).find(x=>x.id==='weather').weatherStyle,'detailed');assert.equal(p.islandPageWidgets.home.left.concat(p.islandPageWidgets.home.right).find(x=>x.id==='tags').weatherStyle,undefined);
 assert.equal(projection(d,'post').islandPageWidgets.post.left.concat(projection(d,'post').islandPageWidgets.post.right).find(x=>x.id==='weather').weatherStyle,'simple');
});
test('archive preview is an explicit default-page alias and retains independent fold preference',async()=>{
 const d={...islandAppearance,island:{...islandAppearance.island,archiveDefaultFold:'latest-year'},islandPageWidgets:{default:{left:[{id:'weather',slot:'top'}],right:[],clockPlacementVersion:1}}};
 const p=projection(d,'default');
 assert.equal(p.island.archiveDefaultFold,'latest-year');assert.equal(p.islandPageWidgets.default.left.concat(p.islandPageWidgets.default.right).some(w=>w.id==='weather'),true);
 let request;global.fetch=async (url,options)=>{request=JSON.parse(options.body);return {ok:true,json:async()=>({purpose:'design',html:islandFixture,path:'/archive/'})}};
 try{
 await load('default',new AbortController().signal,p,'desktop','light','archive');assert.equal(request.page,'archive');assert.ok(request.appearance.islandPageWidgets.default);
 await load('home',new AbortController().signal,projection(d,'home'),'desktop','light','archive');assert.equal(request.page,'home');
 }finally{global.fetch=old.fetch}
});

test('weather location is kept by the live document, projection and widget normalization per page',()=>{
 const item={id:'weather',slot:'top',weatherStyle:'detailed',weatherLocationMode:'region',weatherRegion:'武汉市'};
 const draft={...islandAppearance,islandPageWidgets:{home:{left:[item],right:[]},friends:{left:[],right:[{...item,weatherRegion:'Tokyo'}]}}};
 const home=projection(draft,'home').islandPageWidgets.home;
 assert.deepEqual([...home.left,...home.right].find(x=>x.id==='weather'),item);
 const friends=projection(draft,'friends').islandPageWidgets.friends;
 assert.equal([...friends.left,...friends.right].find(x=>x.id==='weather').weatherRegion,'Tokyo');
 const c=loadModule('src/utils/pageWidgetsCatalog.ts');const normalized=c.widgetInstanceOptions({...item,weatherRegion:'https://invalid.test'},'weather');assert.equal(normalized.weatherRegion,undefined);assert.equal(normalized.weatherLocationMode,'region');
 assert.deepEqual(c.widgetInstanceOptions(item,'tags'),{});
});
