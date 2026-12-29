const assert=require('node:assert/strict');const {test}=require('node:test');const ts=require('typescript');const fs=require('node:fs');const React=require('react');const {renderToStaticMarkup}=require('react-dom/server');
const exportsMock={};const source=fs.readFileSync('src/components/StyleThumbnail.tsx','utf8');const js=ts.transpileModule(source,{compilerOptions:{target:ts.ScriptTarget.ES2022,module:ts.ModuleKind.CommonJS,jsx:ts.JsxEmit.ReactJSX}}).outputText;
new Function('require','exports',js)(name=>name.endsWith('.css')?{}:name==='./WidgetStudioContent'?{ProfileStyleThumbnail:()=>null,ProfileAvatarThumbnail:()=>null}:require(name),exportsMock);
const {StyleThumbnail,IslandArticleStyleSample}=exportsMock;
const render=(kind,value)=>renderToStaticMarkup(React.createElement(StyleThumbnail,{kind,value}));
test('native Island thumbnails have their own paper geometry, covers and theme identity',()=>{
 for(const [kind,values] of [['island-post-list',['grid','grid-wide-3','list','list-right']],['island-sidebar-layout',['dual','single']],['island-sidebar-side',['left','right']],['island-cover-display',['follow','hide','show']]]){
   for(const value of values){const html=render(kind,value);assert.match(html,/data-thumbnail-theme="island-journal"/);assert.match(html,/st-native-island/);assert.doesNotMatch(html,/st-list-mini-card|st-page-frame|st-article-body/);}
 }
 assert.match(render('island-post-list','grid'),/st-island-grid/);assert.match(render('island-post-list','list'),/st-island-post-right/);assert.doesNotMatch(render('island-post-list','list'),/st-island-list-top/);assert.match(render('island-post-list','list-right'),/st-island-post-right/);
 assert.equal((render('island-cover-display','follow').match(/class="st-island-cover"/g)||[]).length,1);
 assert.equal((render('island-cover-display','show').match(/class="st-island-cover"/g)||[]).length,2);
 assert.equal((render('island-cover-display','hide').match(/class="st-island-cover"/g)||[]).length,0);
 assert.match(render('island-sidebar-layout','dual'),/st-island-side-right/);assert.doesNotMatch(render('island-sidebar-layout','single'),/st-island-side-right/);
 assert.doesNotMatch(render('island-sidebar-side','right'),/st-island-side-left/);assert.match(render('island-sidebar-side','right'),/st-island-side-right/);
 const composed=renderToStaticMarkup(React.createElement(IslandArticleStyleSample,{list:'list-right',coverDisplay:'show'}));assert.match(composed,/st-island-composed/);assert.match(composed,/st-island-post-right/);
 assert.doesNotMatch(render('post-list','grid'),/st-native-island/);assert.match(render('post-list','grid'),/st-list-mini-card/);
});
test('native Island article metadata choices put their miniature details in the actual chosen order',()=>{
 const journal=render('island-post-meta','journal'),icons=render('island-post-meta','icons'),top=render('island-post-meta','top-text'),bottom=render('island-post-meta','bottom-text');
 for(const [name,html] of [['journal',journal],['icons',icons],['top-text',top],['bottom-text',bottom]]){assert.match(html,/data-thumbnail-theme="island-journal"/);assert.match(html,new RegExp('data-island-meta-preview="'+name+'"'));assert.doesNotMatch(html,/st-article-body/);}
 assert.ok(journal.indexOf('05-23')<journal.indexOf('学习手账'));
 assert.ok(icons.indexOf('05-23')>icons.indexOf('学习手账'));assert.match(icons,/st-island-info-pills/);
 assert.ok(top.indexOf('05-23')>top.indexOf('学习手账'));assert.doesNotMatch(top,/st-island-info-pills/);
 assert.ok(bottom.indexOf('05-23')>bottom.indexOf('#日常'));
});
test('Island list picker exposes opt-in wide three columns and preserves existing list and legacy values',()=>{
 const out={};new Function('exports',ts.transpileModule(fs.readFileSync('src/utils/islandArticleCardSettings.ts','utf8'),{compilerOptions:{target:ts.ScriptTarget.ES2022,module:ts.ModuleKind.CommonJS}}).outputText)(out);
 assert.deepEqual(out.ISLAND_POST_LIST_CHOICES.map(x=>[x.value,x.label]),[['grid','双栏'],['grid-wide-3','三栏卡片'],['list-right','列表']]);
 for(const [input,expected] of [['grid','grid'],['grid-wide-3','grid-wide-3'],['grid-3','grid'],['list','list-right'],['list-right','list-right'],[undefined,'grid'],['unknown','grid']])assert.equal(out.normalizeIslandPostList(input),expected);
});
test('wide three-column thumbnail has three miniature cards rather than reusing the right-cover layout',()=>{
 const html=render('island-post-list','grid-wide-3');
 assert.match(html,/st-island-grid-wide/);
 assert.equal((html.match(/class="st-island-post(?: |")/g)||[]).length,3);
 assert.doesNotMatch(html,/st-island-post-right/);
 assert.doesNotMatch(render('post-list','grid'),/st-island-grid-wide/);
});test('native three distinct new metadata styles normalize and preview their title-under visual semantics',()=>{
 const out={};new Function('exports',ts.transpileModule(fs.readFileSync('src/utils/islandArticleCardSettings.ts','utf8'),{compilerOptions:{target:ts.ScriptTarget.ES2022,module:ts.ModuleKind.CommonJS}}).outputText)(out);
 const modes=['journal','icons','top-text','bottom-text','index-tab','postmark','paper-strip'];
 for(const mode of modes) assert.equal(out.normalizeIslandArticleCardSettings({postCardMetaStyle:mode}).postCardMetaStyle,mode);
 assert.equal(out.normalizeIslandArticleCardSettings({postCardMetaStyle:'unknown'}).postCardMetaStyle,'journal');
 for(const mode of modes.slice(4)){
   const html=render('island-post-meta',mode);
   assert.match(html,new RegExp('st-island-info-'+mode));
   assert.ok(html.indexOf('05-23')>html.indexOf('学习手账'));
   assert.ok(html.indexOf('05-23')<html.indexOf('#日常'));
   assert.doesNotMatch(html,/st-island-info-pills|st-article-body/);
 }
 const controls=fs.readFileSync('src/components/IslandArticleCardControls.tsx','utf8');
 for(const [mode,label] of [['index-tab','手帐目录签'],['postmark','邮戳胶囊'],['paper-strip','书页细标']]) assert.ok(controls.includes("value:'"+mode+"',label:'"+label+"'"));
});
test('complete Island card templates are independently normalized and illustrated',()=>{
 const out={};new Function('exports',ts.transpileModule(fs.readFileSync('src/utils/islandArticleCardSettings.ts','utf8'),{compilerOptions:{target:ts.ScriptTarget.ES2022,module:ts.ModuleKind.CommonJS}}).outputText)(out);
 assert.equal(out.normalizeIslandArticleCardSettings({}).postCardTemplate,'journal');
 assert.equal(out.normalizeIslandArticleCardSettings({postCardTemplate:'unknown'}).postCardTemplate,'journal');
 const changed=out.normalizeIslandArticleCardSettings({postCardTemplate:'editorial-paper',postCardMetaStyle:'postmark',postCardShowDate:false,postCardCoverFit:'contain'});
 assert.equal(changed.postCardTemplate,'editorial-paper');assert.equal(changed.postCardMetaStyle,'postmark');assert.equal(changed.postCardShowDate,false);assert.equal(changed.postCardCoverFit,'contain');
 assert.deepEqual(out.ISLAND_POST_CARD_TEMPLATE_CHOICES.map(o=>o.value),['journal','editorial-paper']);
 const old=render('island-post-template','journal'),paper=render('island-post-template','editorial-paper');
 for(const html of [old,paper]){assert.match(html,/data-thumbnail-theme="island-journal"/);assert.match(html,/st-island-cover/);assert.match(html,/学习手账/);assert.match(html,/#日常/);assert.match(html,/430 字/);}
 assert.match(old,/data-island-template-preview="journal"/);assert.match(paper,/data-island-template-preview="editorial-paper"/);
 assert.ok(old.indexOf('st-island-cover')<old.indexOf('学习手账'),'old cover-first appearance');
 assert.ok(paper.indexOf('学习手账')<paper.indexOf('st-island-cover'),'new title-first full artwork');
 assert.match(paper,/st-island-editorial-rule/);assert.doesNotMatch(old,/st-island-editorial-rule/);
 const controls=fs.readFileSync('src/components/IslandArticleCardControls.tsx','utf8');
 assert.match(controls,/kind="island-post-template" label="卡片外观"/);
 assert.match(controls,/i\.postCardTemplate==='journal'/);
 assert.match(fs.readFileSync('src/components/InspectorDefaults.tsx','utf8'),/island\.postCardTemplate/);
});
