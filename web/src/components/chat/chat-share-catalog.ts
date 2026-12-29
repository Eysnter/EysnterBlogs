import {chatItemAnchor,chatItemUrl,chatTrackItemId,formatChatShareDraft,normalizeChatShareDraft,type ChatShareDraft} from "./chat-share.ts";

export const CHAT_SHARE_KINDS=["article","friend","moment","music","circle"] as const;
export type ChatCatalogKind=(typeof CHAT_SHARE_KINDS)[number];
export type ChatCatalogItem=ChatShareDraft & {category?:string;date?:string};
export type ChatCatalogPage={items:ChatCatalogItem[];total:number;nextOffset:number|null};
export const CHAT_CATALOG_PAGE_SIZE=12;
const MAX_OFFSET=10000;
export const CHAT_SHARE_LABELS:Record<ChatCatalogKind,string>={article:"文章",friend:"友链",moment:"动态",music:"音乐",circle:"朋友圈"};
const kindIsValid=(value:unknown):value is ChatCatalogKind=>typeof value==="string"&&(CHAT_SHARE_KINDS as readonly string[]).includes(value);
type Row=Record<string,unknown>;
const rec=(value:unknown):Row|null=>value&&typeof value==="object"&&!Array.isArray(value)?value as Row:null;
const rows=(value:unknown):Row[]=>Array.isArray(value)?value.map(rec).filter((v):v is Row=>v!==null):[];
const plain=(value:unknown,max:number)=>typeof value==="string"?value.replace(/[\u0000-\u001f\u007f]/g," ").trim().slice(0,max):"";
const date=(value:unknown)=>typeof value==="string"&&/^\d{4}-\d{2}-\d{2}(?:T.*| .*)?$/.test(value)?value.slice(0,10):"";
const publicRow=(row:Row)=>row.is_public!==false&&row.is_published!==false&&row.published!==false&&row.visible!==false&&row.is_active!==false&&row.hidden!==true&&row.draft!==true&&row.private!==true&&row.is_private!==true&&row.encrypted!==true&&!row.password&&!["draft","hidden","private","pending","deleted","rejected","disabled"].includes(String(row.status||"").toLowerCase());

export function parseCatalogRequest(url:URL):{kind:ChatCatalogKind;query:string;offset:number}|null{
 const kind=url.searchParams.get("kind"),query=(url.searchParams.get("q")||"").trim(),raw=url.searchParams.get("offset")||"0";
 if(!kindIsValid(kind)||query.length>100||!/^\d{1,5}$/.test(raw)||Number(raw)>MAX_OFFSET)return null;
 return {kind,query,offset:Number(raw)};
}
function makeItem(kind:ChatCatalogKind,title:unknown,url:string,origin:string,description?:unknown,category?:unknown,published?:unknown):ChatCatalogItem|null{
 const draft=normalizeChatShareDraft({kind,title,url,description},origin);
 if(!draft)return null;
 const c=plain(category,70),d=date(published);
 return {...draft,...(c?{category:c}:{}),...(d?{date:d}:{})};
}
function itemLink(kind:Exclude<ChatCatalogKind,"article">,id:unknown){
 return chatItemAnchor(kind,id)?chatItemUrl(kind,id):"";
}
function allItems(kind:ChatCatalogKind,data:unknown,origin:string):ChatCatalogItem[]{
 const items:ChatCatalogItem[]=[];
 const add=(item:ChatCatalogItem|null)=>{if(item)items.push(item)};
 if(kind==="article"){
  for(const row of rows(data)){
   const slug=plain(row.slug,160);
   if(!publicRow(row)||!slug||!(/^[\p{L}\p{N}][\p{L}\p{N}_-]{0,159}$/u.test(slug)))continue;
   add(makeItem(kind,row.title,"/posts/"+encodeURIComponent(slug)+"/",origin,row.description,row.category,row.published));
  }
 }
 if(kind==="friend"){
  add(makeItem(kind,"海岛友人账","/friends/",origin,"打开本站的公开友链名录","友链页面"));
  for(const row of rows(data)){
   const url=itemLink(kind,row.id);
   if(!publicRow(row)||row.visibility_status==="temporarily_unavailable"||rec(row.health)?.status==="offline"||!url)continue;
   add(makeItem(kind,row.title,url,origin,row.desc,row.category,row.created_at));
  }
 }
 if(kind==="moment"){
  add(makeItem(kind,"海岛动态","/moments/",origin,"浏览本站的公开日常记录","动态页面"));
  for(const row of rows(data)){
   const url=itemLink(kind,row.id);
   // Even a public section can contain encrypted envelopes. Never project their metadata.
   if(!publicRow(row)||row.encrypted!==false||row.payload!=null||!url)continue;
   add(makeItem(kind,plain(row.title,120)||((date(row.published)||"日常")+" 的动态"),url,origin,undefined,"公开动态",row.published));
  }
 }
 if(kind==="circle"){
  add(makeItem(kind,"海岛朋友圈","/circle/",origin,"翻阅友人公开来信","朋友圈页面"));
  for(const row of rows(rec(data)?.articles)){
   const url=itemLink(kind,row.id);
   if(!publicRow(row)||!url)continue;
   add(makeItem(kind,row.title,url,origin,row.summary,row.friend_name,row.published_at));
  }
 }
 if(kind==="music"){
  add(makeItem(kind,"海岛黑胶唱片机","/music/",origin,"打开音乐页面，不自动播放","音乐页面"));
  for(const lib of rows(data)){
   if(!publicRow(lib)||typeof lib.id!=="string"&&typeof lib.id!=="number")continue;
   for(const track of rows(lib.tracks)){
    if(!publicRow(track)||typeof track.id!=="string"&&typeof track.id!=="number")continue;
    const id=chatTrackItemId(lib.id,track.id),url=itemLink(kind,id);
    if(!url)continue;
    add(makeItem(kind,track.title,url,origin,track.artist,lib.title));
   }
  }
 }
 const seen=new Set<string>();
 return items.filter(i=>{if(seen.has(i.url))return false;seen.add(i.url);return true}).sort((a,b)=>(b.date||"").localeCompare(a.date||""));
}
export function catalogPage(kind:ChatCatalogKind,data:unknown,query:string,offset:number,limit:number,origin:string):ChatCatalogPage{
 const q=query.trim().toLocaleLowerCase();
 const matches=allItems(kind,data,origin).filter(i=>!q||[i.title,i.description,i.category,i.date].join(" ").toLocaleLowerCase().includes(q));
 const start=Number.isSafeInteger(offset)?Math.min(MAX_OFFSET,Math.max(0,offset)):0, count=Number.isSafeInteger(limit)?Math.max(1,Math.min(50,limit)):CHAT_CATALOG_PAGE_SIZE;
 return {items:matches.slice(start,start+count),total:matches.length,nextOffset:start+count<matches.length&&start+count<=MAX_OFFSET?start+count:null};
}
export function acceptCatalogPage(raw:unknown,kind:ChatCatalogKind,origin:string):ChatCatalogPage{
 const page=rec(raw);if(!page||!Array.isArray(page.items))throw Error("分享目录返回异常");
 const items:ChatCatalogItem[]=[];
 const seen=new Set<string>();
 for(const row of rows(page.items).slice(0,CHAT_CATALOG_PAGE_SIZE)){
  if(row.kind!==kind||typeof row.url!=="string"||!row.url.startsWith("/")||row.url.includes("?")||row.url.startsWith("//"))continue;
  const item=makeItem(kind,row.title,row.url,origin,row.description,row.category,row.date);
  if(item&&!seen.has(item.url)){seen.add(item.url);items.push(item);}
 }
 const total=Number.isSafeInteger(page.total)&&Number(page.total)>=0?Number(page.total):items.length;
 const nextOffset=Number.isSafeInteger(page.nextOffset)&&Number(page.nextOffset)>0&&Number(page.nextOffset)<=MAX_OFFSET?Number(page.nextOffset):null;
 return {items,total,nextOffset};
}
export function buildComposerShareDraft(input:unknown,currentText:string,replaceConfirmed:boolean,limit:number,origin:string){
 const row=rec(input);
 if(!row||typeof row.url!=="string"||!row.url.startsWith("/")||row.url.startsWith("//")||row.url.includes("?")||(currentText.length>0&&!replaceConfirmed))return null;
 const draft=normalizeChatShareDraft(row,origin);if(!draft)return null;
 const text=formatChatShareDraft(draft);
 return text.length<=limit?text:null;
}