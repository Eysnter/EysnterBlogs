/** Island navigation contract. null inherits repository navigation; [] is intentionally empty. */
export type IslandNavigationWidth = 'content'|'full'|'custom';
export const NAV_ICONS=['home','archive','friends','circle','chat','moments','anime','music','compass','albums','more','timeline','projects','guestbook','dashboard','skills','about','github','rss','search','sun','moon','palette','menu','pin','tag','tags','folder','clock','calendar','book','feather','sailboat','starfish','sunflower','coffee','leaf','fish','flower','tree','sparkle','star','heart','link','bookmark','notebook','globe','headphones','code','trophy','wallet','flag'] as const;
export type NavIcon=typeof NAV_ICONS[number];
export type NavVisibility='all'|'member'|'admin'|'guest'|'hidden';
export type NavDevice='all'|'desktop'|'mobile';
export type NavStyle='island'|'glass'|'minimal'|'capsule';
export type NavTool='passport'|'search'|'theme'|'appearance'|'language'|'messages'|'music'|'drawer';
export const NAV_TOOLS=['passport','search','theme','appearance','language','messages','music','drawer'] as const;
export const NAV_SCOPES=['default','home','post','friends','circle','music','skills','anime','dashboard','archive'] as const;
export type NavScope=typeof NAV_SCOPES[number];
export interface IslandNavigationItem {id?:string;name:string;url?:string;pageKey?:string;external?:boolean;newTab?:boolean;children?:IslandNavigationItem[];icon?:NavIcon;separator?:boolean;badge?:string;badgeColor?:string;visibility?:NavVisibility;device?:NavDevice}
export interface NavigationOptions {
 style?:NavStyle;layout?:'center'|'left'|'right'|'compact';regionOrder?:('brand'|'menu'|'tools')[];
 maxWidth?:number;height?:number;padding?:number;gap?:number;textSize?:number;iconSize?:number;
 radius?:number;border?:number;shadow?:boolean;opacity?:number;blur?:number;
 lightBackground?:string;darkBackground?:string;lightText?:string;darkText?:string;accent?:string;
 active?:'pill'|'line'|'text';showLogo?:boolean;showName?:boolean;tagline?:string;showIcons?:boolean;
 behavior?:'inherit'|'flow'|'sticky'|'floating'|'hide';heroTransparent?:boolean;topBlur?:boolean;
 trigger?:'click'|'hover';drawerSide?:'left'|'right';mobileLayout?:'grid'|'list';tools?:NavTool[];
 shortcuts?:IslandNavigationItem[];
}
export interface NavigationOverride {navigationWidth?:IslandNavigationWidth;navigationOptions?:NavigationOptions;navigationLinks?:IslandNavigationItem[]|null}
export type NavigationOverrides=Partial<Record<NavScope,NavigationOverride>>;
export const ISLAND_NAV_MAX_ITEMS=18;
export const ISLAND_NAV_MAX_CHILDREN=16;
const record=(v:unknown):Record<string,unknown>=>v!==null&&typeof v==='object'&&!Array.isArray(v)?v as Record<string,unknown>:{};
const label=(v:unknown,max=40)=>typeof v==='string'?v.replace(/[\u0000-\u001f\u007f]/g,'').trim().slice(0,max):'';
const oneOf=<T extends readonly string[]>(v:unknown,items:T)=>typeof v==='string'&&items.includes(v)?v as T[number]:undefined;
const color=(v:unknown)=>typeof v==='string'&&/^#[a-f0-9]{6}$/i.test(v)?v:undefined;
const bounded=(v:unknown,min:number,max:number)=>typeof v==='number'&&Number.isFinite(v)?Math.round(Math.min(max,Math.max(min,v))):undefined;
const order=<T extends readonly string[]>(v:unknown,items:T)=>Array.isArray(v)?[...new Set(v.flatMap(x=>{const a=oneOf(x,items);return a?[a]:[]}))]:undefined;
export function islandNavigationUrl(v:unknown):string|undefined {
 if(typeof v!=='string'||v.length>500)return;
 const u=v.trim();if(!u||/[\\\u0000-\u0020\u007f]/.test(u))return;
 if(u.startsWith('/')&&!u.startsWith('//')&&!/%(?:0[0-9a-f]|1[0-9a-f]|7f|5c|2f)/i.test(u))return u;
 if(!/^https?:\/\//i.test(u))return;
 try{const url=new URL(u);if((url.protocol==='https:'||url.protocol==='http:')&&!url.username&&!url.password&&url.hostname)return u}catch{}
}
export function normalizeIslandNavigation(value:unknown):IslandNavigationItem[]|null{
 if(!Array.isArray(value))return null;
 const clean=(raw:unknown,child:boolean):IslandNavigationItem|undefined=>{
  const v=record(raw),name=label(v.name),icon=oneOf(v.icon,NAV_ICONS),badge=label(v.badge,12),badgeColor=color(v.badgeColor),visibility=oneOf(v.visibility,['all','member','admin','guest','hidden'] as const),device=oneOf(v.device,['all','desktop','mobile'] as const);
  const id=typeof v.id==='string'&&/^nav-[a-z0-9_-]{1,64}$/i.test(v.id)?v.id:undefined;
  const extra={...(id?{id}:{}),...(icon?{icon}:{}),...(badge?{badge}:{}),...(badgeColor?{badgeColor}:{}),...(visibility&&visibility!=='all'?{visibility}:{}),...(device&&device!=='all'?{device}:{})};
  if(v.separator===true)return {name:name||'—',separator:true,...extra};
  if(!name)return;
  if(!child&&Array.isArray(v.children)){
   const children=v.children.slice(0,ISLAND_NAV_MAX_CHILDREN).flatMap(x=>{const item=clean(x,true);return item?[item]:[]});
   return {name,children,...extra};
  }
  const url=islandNavigationUrl(v.url);if(!url)return;
  const pageKey=typeof v.pageKey==='string'&&/^[a-z0-9_-]{1,40}$/i.test(v.pageKey)?v.pageKey:undefined;
  return {name,url,...(pageKey?{pageKey}:{}),...((/^https?:/i.test(url)||v.external===true)?{external:true}:{}),...(typeof v.newTab==='boolean'?{newTab:v.newTab}:{}),...extra};
 };
 return value.slice(0,ISLAND_NAV_MAX_ITEMS).flatMap(x=>{const item=clean(x,false);return item?[item]:[]});
}
export function normalizeIslandNavigationWidth(v:unknown):IslandNavigationWidth{return oneOf(v,['content','full','custom'] as const)??'content'}
export function normalizeNavigationOptions(raw:unknown):NavigationOptions {
 const v=record(raw),out:NavigationOptions={};
 const enums={style:['island','glass','minimal','capsule'],layout:['center','left','right','compact'],active:['pill','line','text'],behavior:['inherit','flow','sticky','floating','hide'],trigger:['click','hover'],drawerSide:['left','right'],mobileLayout:['grid','list']} as const;
 for(const [key,values] of Object.entries(enums)){const a=oneOf(v[key],values);if(a!==undefined)Object.assign(out,{[key]:a})}
 for(const [k,min,max] of [['maxWidth',640,2400],['height',44,112],['padding',4,36],['gap',0,30],['textSize',11,20],['iconSize',12,28],['radius',0,60],['border',0,4],['opacity',0,100],['blur',0,30]] as const){const a=bounded(v[k],min,max);if(a!==undefined)Object.assign(out,{[k]:a})}
 for(const key of ['shadow','showLogo','showName','showIcons','heroTransparent','topBlur'] as const)if(typeof v[key]==='boolean')out[key]=v[key] as boolean;
 for(const key of ['lightBackground','darkBackground','lightText','darkText','accent'] as const){const a=color(v[key]);if(a)out[key]=a}
 if(typeof v.tagline==='string')out.tagline=label(v.tagline,60);
 const regions=order(v.regionOrder,['brand','menu','tools'] as const);if(regions)out.regionOrder=[...regions,...(['brand','menu','tools'] as const).filter(x=>!regions.includes(x))];
 const tools=order(v.tools,NAV_TOOLS);if(tools)out.tools=tools;
 if(Array.isArray(v.shortcuts))out.shortcuts=(normalizeIslandNavigation(v.shortcuts)??[]).filter(x=>x.url&&!x.children&&!x.separator).slice(0,6);
 return out;
}
export function normalizeNavigationOverrides(raw:unknown):NavigationOverrides{
 const output:NavigationOverrides={};const v=record(raw);
 for(const scope of NAV_SCOPES){if(!Object.hasOwn(v,scope)||!v[scope]||typeof v[scope]!=='object'||Array.isArray(v[scope]))continue;const o=record(v[scope]);output[scope]={...(Object.hasOwn(o,'navigationWidth')?{navigationWidth:normalizeIslandNavigationWidth(o.navigationWidth)}:{}),...(Object.hasOwn(o,'navigationOptions')?{navigationOptions:normalizeNavigationOptions(o.navigationOptions)}:{}),...(Object.hasOwn(o,'navigationLinks')?{navigationLinks:normalizeIslandNavigation(o.navigationLinks)}:{})};}
 return output;
}
export function resolveNavigationSettings(base:{navigationWidth:IslandNavigationWidth;navigationLinks:IslandNavigationItem[]|null;navigationOptions?:NavigationOptions;navigationOverrides?:NavigationOverrides},scope:string){
 const override=base.navigationOverrides?.[scope as NavScope];return {navigationWidth:override?.navigationWidth??base.navigationWidth,navigationLinks:override&&Object.hasOwn(override,'navigationLinks')?override.navigationLinks??null:base.navigationLinks,navigationOptions:{...base.navigationOptions,...Object.fromEntries(Object.entries(override?.navigationOptions??{}).filter(([,value])=>value!==undefined))}};
}
export const DEFAULT_NAV_TOOLS:NavTool[]=['passport','search','theme','appearance','drawer'];
export function visibleNavigation(items:IslandNavigationItem[],device:'desktop'|'mobile',identity:'guest'|'member'|'admin'){
 const shown=(r:IslandNavigationItem)=>r.visibility!=='hidden'&&(!r.visibility||r.visibility==='all'||r.visibility===identity||r.visibility==='member'&&identity==='admin')&&(!r.device||r.device==='all'||r.device===device);
 return trimSeparators(items.filter(shown).flatMap(row=>{if(!row.children)return [row];const children=trimSeparators(row.children.filter(shown));return children.some(x=>!x.separator)?[{...row,children}]:[]}));
}

/** Never silently discard an invalid draft menu when the owner saves. */
export function navigationDraftIssues(base:{navigationLinks:IslandNavigationItem[]|null;navigationOptions?:NavigationOptions;navigationOverrides?:NavigationOverrides}):string[]{
 const issues:string[]=[];
 const check=(items:IslandNavigationItem[]|null|undefined,place:string,child=false)=>{
  if(!items)return;
  items.forEach((item,index)=>{
   const path=place+' '+(index+1);
   if(item.separator)return;
   if(!label(item.name))issues.push(path+' 缺少名称');
   if(item.children&&!child){if(!item.children.some(r=>!r.separator))issues.push(path+' 分组没有有效子项');check(item.children,path+' 子项',true)}
   else if(!islandNavigationUrl(item.url))issues.push(path+' 链接无效');
  });
 };
 check(base.navigationLinks,'全站菜单');check(base.navigationOptions?.shortcuts,'全站快捷入口');
 for(const [scope,override] of Object.entries(base.navigationOverrides??{})){check(override.navigationLinks,scope+' 页面菜单');check(override.navigationOptions?.shortcuts,scope+' 快捷入口');}
 return issues;
}

/** Distinct outward URL classification from the user-selected browsing context. */
export function navigationOpensNewTab(item:IslandNavigationItem):boolean{
 return item.newTab??(item.external===true||/^https?:\/\//i.test(item.url??''));
}
export function isNavigationActive(currentPath:string,href?:string){
 if(!href?.startsWith('/')||href.startsWith('//'))return false;
 const trim=(path:string)=>path.replace(/\/+$/,'')||'/';
 try{
  const current=new URL(currentPath,'https://local.invalid'),target=new URL(href,'https://local.invalid');
  const a=trim(current.pathname),b=trim(target.pathname);
  if(b==='/'&&target.searchParams.size===0)return a==='/'||/^\/\d+$/.test(a);
  if(a!==b&&(b==='/'||target.searchParams.size>0||!a.startsWith(b+'/')))return false;
  for(const [key] of target.searchParams){const expected=target.searchParams.getAll(key).sort();const actual=current.searchParams.getAll(key).sort();if(JSON.stringify(expected)!==JSON.stringify(actual))return false}
  return true;
 }catch{return false}
}
/** Menu dividers are meaningful only between two visible choices. */
function trimSeparators(rows:IslandNavigationItem[]){
 const output:IslandNavigationItem[]=[];
 for(const row of rows){if(row.separator&&(!output.length||output.at(-1)?.separator))continue;output.push(row)}
 while(output.at(-1)?.separator)output.pop();
 return output;
}
export function navigationAvailableItems(items:IslandNavigationItem[],unavailableRoutes:readonly string[]):IslandNavigationItem[]{
 const unavailable=new Set(unavailableRoutes.map(path=>path.replace(/\/+$/,'')||'/'));
 const useful=items.flatMap(row=>{
  if(row.url?.startsWith('/')&&unavailable.has(row.url.split(/[?#]/)[0].replace(/\/+$/,'')||'/'))return [];
  if(row.children){const children=navigationAvailableItems(row.children,unavailableRoutes);if(!children.some(x=>!x.separator))return [];return [{...row,children}]}
  return [row];
 });
 return trimSeparators(useful);
}
/** Preview the edited global values without removing stored page overrides. */
export function navigationDraftForPreview<T extends {navigationOverrides?:NavigationOverrides}>(island:T,scope:NavScope,globalEditing:boolean):T{
 if(!globalEditing||!island.navigationOverrides?.[scope])return island;
 const navigationOverrides={...island.navigationOverrides};delete navigationOverrides[scope];
 return {...island,navigationOverrides};
}
export type NavigationPreviewState='body'|'hero'|'hidden'|'dropdown';
export function navigationPresetDefaults(style:NavStyle='island'){
 const common={height:60,padding:14,gap:8,textSize:14,iconSize:17};
 switch(style){
  case 'glass':return {...common,opacity:68,blur:20,radius:22,border:1,shadow:true};
  case 'minimal':return {...common,opacity:100,blur:0,radius:0,border:0,shadow:false};
  case 'capsule':return {...common,opacity:94,blur:0,radius:60,border:1,shadow:true};
  default:return {...common,opacity:92,blur:12,radius:60,border:2,shadow:true};
 }
}
