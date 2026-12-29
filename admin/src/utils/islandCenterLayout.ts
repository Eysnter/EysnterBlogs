import type { PageWidgetItem, PageWidgetLayout, PageWidgetScope } from "./pageWidgetsCatalog";
export type IslandCenterItem=Omit<PageWidgetItem,"id">&{id:string};
// Existing IDs identify originals. Only these native renderers allow copies.
const copyPattern = /^(tags|dash-rhythm)-copy-[0-9a-f]{16}$/;
export function widgetType(id:string):string {
 return copyPattern.exec(id)?.[1] ?? id;
}
export function canCopyWidget(id:string):boolean {
 const type=widgetType(id);
 return type==="tags" || type==="dash-rhythm";
}
export function newWidgetCopyId(id:string):string {
 if(!canCopyWidget(id)) throw new Error("Unsupported widget copy");
 const bytes=crypto.getRandomValues(new Uint8Array(8));
 return widgetType(id)+"-copy-"+Array.from(bytes,b=>b.toString(16).padStart(2,"0")).join("");
}
type SectionPref={id:string;visible:boolean};
type Entry={id:string;name:string;scopes:readonly PageWidgetScope[];portable:boolean;optional?:boolean};
const module=(scope:PageWidgetScope,id:string,name:string):Entry=>({id,name,scopes:[scope],portable:false});
export const ISLAND_CENTER_REGISTRY:readonly Entry[]=[
 module("home","center-home-welcome","欢迎登岛"),
 module("home","center-home-featured","精选轮播"),
 module("home","center-home-posts","文章列表"),
 {id:"center-home-random",name:"随机阅读",scopes:["home"],portable:false,optional:true},
 module("post","center-post-body","文章正文"),
 {id:"center-post-related",name:"相关文章",scopes:["post"],portable:false,optional:true},
 {id:"center-post-random",name:"随机阅读",scopes:["post"],portable:false,optional:true},
 module("post","center-post-nav","上一篇 / 下一篇"),
 module("post","center-post-comments","文章评论"),
 module("dashboard","center-dashboard-hero","海岛观测站"),
 module("dashboard","center-dashboard-metrics","邮票概览"),
 module("dashboard","center-dashboard-trend","潮汐脉冲"),
 {id:"tags",name:"标签云",scopes:["home","dashboard"],portable:true},
 {id:"dash-rhythm",name:"小岛集章手账簿",scopes:["home","dashboard"],portable:true},
 {id:"dash-activity",name:"海岛昼夜潮汐",scopes:["home","dashboard"],portable:true},
 {id:"announcement",name:"岛屿公告",scopes:["home","dashboard"],portable:true},
 {id:"quote",name:"今日一言",scopes:["home","dashboard"],portable:true},
 {id:"time-progress",name:"时间进度",scopes:["home","dashboard"],portable:true},
 {id:"greeting-card",name:"问候卡片",scopes:["home","dashboard"],portable:true},
 {id:"island-clock",name:"海岛时钟",scopes:["home","dashboard"],portable:true},
 {id:"categories",name:"分类导航",scopes:["home","dashboard"],portable:true},
 {id:"stats",name:"站点统计",scopes:["home","dashboard"],portable:true},
 {id:"weather",name:"天气预报",scopes:["home","dashboard"],portable:true},
 {id:"calendar",name:"日历",scopes:["home","dashboard"],portable:true},
 module("dashboard","center-dashboard-donuts","设备与访问来源"),
 module("dashboard","center-dashboard-map","访客地域分布"),
 module("dashboard","center-dashboard-popular","热门阅读"),
 module("dashboard","center-dashboard-footer","观测站结语"),
 module("friends","center-friends-hero","友人账标题"),
 module("friends","center-friends-site-card","本站名片"),
 module("friends","center-friends-filter","友链筛选"),
 module("friends","center-friends-list","友链列表"),
 module("friends","center-friends-apply","申请友链"),
 module("circle","center-circle-hero","友圈标题"),
 module("circle","center-circle-random","随机推荐"),
 module("circle","center-circle-filter","订阅筛选"),
 module("circle","center-circle-list","友圈文章"),
 module("circle","center-circle-pagination","友圈分页"),
 module("music","center-music-header","音乐馆标题"),
 module("music","center-music-playlists","歌单"),
 module("music","center-music-tracks","歌曲列表"),
 module("skills","center-skills-hero","技能概览"),
 module("skills","center-skills-radar","技术领域导航"),
 module("skills","center-skills-filter","技能筛选"),
 module("skills","center-skills-list","技能列表"),
];
// Only variants with real native narrow and wide renderers are portable.
export function isIslandCenterPortable(id:string){return ISLAND_CENTER_REGISTRY.some(x=>x.id===widgetType(id)&&x.portable)}
export function islandCenterCatalog(scope:PageWidgetScope){return ISLAND_CENTER_REGISTRY.filter(x=>x.scopes.includes(scope))}
const dashboardModule:Record<string,string>={metrics:"center-dashboard-metrics",trend:"center-dashboard-trend",rhythm:"dash-rhythm",activity:"dash-activity",donuts:"center-dashboard-donuts",map:"center-dashboard-map"};
const defaults:SectionPref[]=["metrics","trend","rhythm","activity","donuts","map"].map(id=>({id,visible:true}));
function fresh(id:string):IslandCenterItem{return {id,slot:"top"};}
export function normalizeIslandCenterItems(raw:unknown,scope:PageWidgetScope,seen:Set<string>,clean?:(raw:Record<string,unknown>,id:string)=>IslandCenterItem):IslandCenterItem[]{
 const allowed=new Set(islandCenterCatalog(scope).map(x=>x.id)), out:IslandCenterItem[]=[];
 if(!Array.isArray(raw))return out;
 for(const row of raw.slice(0,45)){
  if(!row||typeof row!=="object")continue;
  const item=row as Record<string,unknown>,id=typeof item.id==="string"?item.id:"";
  if(!allowed.has(widgetType(id))||seen.has(id))continue;
  seen.add(id);out.push(clean?clean(item,id):fresh(id));
 }
 return out;
}
export function resolveIslandCenterItems(layout:PageWidgetLayout,scope:PageWidgetScope,sections?:readonly SectionPref[]):IslandCenterItem[]{
 const side=new Set([...layout.left,...layout.right].map(x=>x.id as string));
 if(Array.isArray(layout.center)){const explicit=layout.center.filter(item=>islandCenterCatalog(scope).some(x=>x.id===widgetType(item.id))&&!side.has(item.id));return scope==='post'&&!explicit.some(x=>x.id==='center-post-body')?[fresh('center-post-body'),...explicit]:explicit;}
 const ids=scope==="dashboard"?["center-dashboard-hero",...(sections??defaults).filter(x=>x.visible&&dashboardModule[x.id]).map(x=>dashboardModule[x.id]),"center-dashboard-popular","center-dashboard-footer"]:islandCenterCatalog(scope).filter(x=>!x.portable&&!x.optional).map(x=>x.id);
 return [...new Set(ids)].filter(id=>!side.has(id)).map(fresh);
}
type WidgetRegion="left"|"center"|"right";
const widgetRegions:readonly WidgetRegion[]=["left","center","right"];
function regionItems(layout:PageWidgetLayout,scope:PageWidgetScope,sections?:readonly SectionPref[]){
 return {left:layout.left,center:resolveIslandCenterItems(layout,scope,sections),right:layout.right};
}
/** Old distinct conflicting IDs stay intact and visible until explicitly repaired. */
export function islandWidgetCopyConflicts(layout:PageWidgetLayout,scope:PageWidgetScope,sections?:readonly SectionPref[]){
 const regions=regionItems(layout,scope,sections), issues:{base:string;region?:WidgetRegion;kind:"count"|"region"}[]=[];
 for(const base of ["tags","dash-rhythm"]){
  const all=widgetRegions.flatMap(region=>regions[region].filter(x=>widgetType(x.id)===base));
  if(all.filter(x=>x.id!==base).length>1||all.filter(x=>x.id===base).length>1)issues.push({base,kind:"count"});
  for(const region of widgetRegions)if(regions[region].filter(x=>widgetType(x.id)===base).length>1)issues.push({base,region,kind:"region"});
 }
 return issues;
}
export function islandWidgetDestinationAllowed(layout:PageWidgetLayout,scope:PageWidgetScope,id:string,dest:WidgetRegion,sections?:readonly SectionPref[]){
 if(!canCopyWidget(id))return true;
 const regions=regionItems(layout,scope,sections),base=widgetType(id);
 // Reordering an existing legacy conflict does not add another instance.
 if(regions[dest].some(x=>x.id===id))return true;
 return !regions[dest].some(x=>widgetType(x.id)===base);
}
export function islandWidgetCopyDestinations(layout:PageWidgetLayout,scope:PageWidgetScope,id:string,sections?:readonly SectionPref[]):WidgetRegion[]{
 if(!canCopyWidget(id)||widgetType(id)!==id)return [];
 const regions=regionItems(layout,scope,sections);
 const all=widgetRegions.flatMap(region=>regions[region].filter(x=>widgetType(x.id)===id));
 if(all.length!==1||all[0].id!==id)return [];
 return widgetRegions.filter(region=>!regions[region].some(x=>widgetType(x.id)===id)&&
  (region==="center"?islandCenterCatalog(scope).some(x=>x.id===id&&x.portable)&&regions.center.length<40:layout.left.length+layout.right.length<35));
}
export function addIslandWidgetCopy(layout:PageWidgetLayout,scope:PageWidgetScope,id:string,dest:WidgetRegion,copyId:string,sections?:readonly SectionPref[]):PageWidgetLayout{
 if(!copyPattern.test(copyId)||widgetType(copyId)!==id||!islandWidgetCopyDestinations(layout,scope,id,sections).includes(dest))return layout;
 const regions=regionItems(layout,scope,sections),source=widgetRegions.flatMap(region=>regions[region]).find(x=>x.id===id);
 if(!source)return layout;
 const value={...structuredClone(source),id:copyId} as PageWidgetItem;
 return {...layout,[dest]:[...regions[dest],value]};
}
export function moveIslandCenterItem(layout:PageWidgetLayout,scope:PageWidgetScope,id:string,dest:"left"|"center"|"right",index:number,sections?:readonly SectionPref[]):PageWidgetLayout{
 const entry=islandCenterCatalog(scope).find(x=>x.id===widgetType(id));
 if(!entry||(dest!=="center"&&!entry.portable)||!islandWidgetDestinationAllowed(layout,scope,id,dest,sections))return layout;
 const next={...layout,...(scope==="post"&&["center-post-related","center-post-random"].includes(id)?{discoveryPlacementVersion:1 as const}:{}),left:[...layout.left],right:[...layout.right],center:resolveIslandCenterItems(layout,scope,sections)};
 const from=(["left","center","right"] as const).find(c=>next[c].some(x=>x.id===id));
 if(!from&&widgetType(id)!==id)return layout;
 const at=from?next[from].findIndex(x=>x.id===id):-1;
 const value=from?next[from][at]:fresh(id);
 if(from){next[from].splice(at,1);if(from===dest&&at<index)index--;}
 const target=next[dest] as IslandCenterItem[];
 target.splice(Math.max(0,Math.min(index,target.length)),0,value);
 return next;
}
/** Restore only central membership/order. Existing native defaults retain settings, and
 * any relocated default central component returns to the center without duplication. */
export function resetIslandCenterLayout(layout:PageWidgetLayout,scope:PageWidgetScope,factory:PageWidgetLayout):PageWidgetLayout{
 const defaults=resolveIslandCenterItems(factory,scope);
 const ids=new Set(defaults.map(x=>x.id));
 const placed=[...layout.left,...layout.right,...resolveIslandCenterItems(layout,scope)];
 const existing=new Map(placed.map(x=>[x.id,x]));
 const next:PageWidgetLayout={...layout,left:layout.left.filter(x=>!ids.has(x.id)),right:layout.right.filter(x=>!ids.has(x.id)),center:defaults.map(x=>{const old=existing.get(x.id);return old?{...structuredClone(old),id:x.id,slot:x.slot}:x})};
 if(scope==="post"){if(factory.discoveryPlacementVersion===1)next.discoveryPlacementVersion=1;else delete next.discoveryPlacementVersion;}
 return next;
}
export function removeIslandCenterItem(layout:PageWidgetLayout,scope:PageWidgetScope,id:string,sections?:readonly SectionPref[]):PageWidgetLayout{
 if(id==='center-post-body')return layout;
 return {...layout,...(scope==="post"&&["center-post-related","center-post-random"].includes(id)?{discoveryPlacementVersion:1 as const}:{}),center:resolveIslandCenterItems(layout,scope,sections).filter(x=>x.id!==id)};
}
