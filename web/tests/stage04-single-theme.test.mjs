import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import {normalizeSiteTheme,resolveSiteTheme} from '../src/utils/site-theme.ts';
const src=(path)=>fs.readFileSync(new URL('../src/'+path,import.meta.url),'utf8');
const routes=['[...page]','404','about','albums','anime','archive','atom','bills','categories','changelog','circle','compass','dashboard','friends','guestbook','moments','music','projects','rss','series','skills','sponsors','tags','timeline','albums/[id]/index','posts/[slug]','series/[slug]/index','skills/[id]'];
test('all 28 active Island pages directly render Island without legacy branches',()=>{
 for(const route of routes){const page=src('pages/'+route+'.astro');assert.match(page,/<IslandJournalLayout\b/,route);assert.doesNotMatch(page,/<MainGridLayout\b|\bresolveSiteTheme\s*\(|\bsiteTheme\s*===\s*["'](?:shirone|island-journal)/,route);}
});
test('legacy settings remain readable but effective public theme is always Island',()=>{
 assert.equal(normalizeSiteTheme('shirone'),'shirone');assert.equal(normalizeSiteTheme('island-journal'),'island-journal');assert.equal(normalizeSiteTheme('bogus'),null);
 for(const theme of ['shirone','island-journal',null]) assert.equal(resolveSiteTheme({get:()=>({value:'shirone'})},new URL('https://example.invalid/?siteTheme=shirone'),{theme:{siteTheme:theme,allowVisitorSiteThemeSwitch:true}}),'island-journal');
});
test('public theme controls keep display preferences and never write legacy theme selection',()=>{
 const components=['IslandHeader.tsx','IslandFooter.tsx','IslandDisplaySettings.tsx'].map(s=>src('components/island-journal/'+s));for(const component of components)assert.doesNotMatch(component,/eysnter_site_theme|onSwitchShirone|allowThemeSwitch|siteThemeVersion/);
 assert.match(components[2],/data-current-site-theme="island-journal"/);
});
test('article Markdown, comments, permanent link compatibility and dashboard side IDs remain active',()=>{
 const article=src('pages/posts/[slug].astro'); assert.match(article,/renderRevision\(/); assert.match(article,/<ManagedComments\b/);assert.match(article,/legacyPost\(/);
 assert.match(src('pages/zh/posts/[slug].astro'),/legacyPost\(/);assert.match(src('utils/legacy-post.ts'),/\/legacy\//);assert.match(src('utils/legacy-post.ts'),/\/posts\/article-/);
 const dashboard=src('pages/dashboard.astro');assert.match(dashboard,/const sideWidgetIds\s*=\s*\[\.\.\.widgets\.left,\s*\.\.\.widgets\.right\]/);assert.match(dashboard,/sideWidgetIds=\{sideWidgetIds\}/);
});
