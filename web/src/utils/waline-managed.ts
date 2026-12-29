import sanitizeHtml from "sanitize-html";
import type { WalineConfig } from "../types/commentConfig";

export const WALINE_PUBLIC_URL = "/waline";
export const WALINE_ASSETS = "/assets/vendor/waline-3.16.1";
export type CommentProvider = "native" | "waline";

/** The managed provider never reads a browser-supplied origin. */
export function managedWalineConfig(provider: unknown): (WalineConfig & {pageview:false}) | null {
 if(provider!=="waline") return null;
 return {
  serverURL:WALINE_PUBLIC_URL, scriptUrl:WALINE_ASSETS+"/waline.umd.js?v=account-choice-1", styleUrl:WALINE_ASSETS+"/waline.css",
  lang:"auto", locale:{placeholder:"写下此刻的想法…",submit:"寄出"}, login:"enable",
  meta:["nick","mail","link"], requiredMeta:["nick","mail"], commentSorting:"latest",
  wordLimit:1000, pageSize:10, emoji:[{name:"海岛小贴纸",folder:"/assets/waline-stickers",icon:"/assets/waline-stickers/猫猫.svg",type:"svg",items:["猫猫","来信","小芽","阳光","爱心","咖啡","星光","爪印"]}], imageUploader:true, highlighter:true, texRenderer:true,
  reaction:false, noCopyright:false, noRss:true, pageview:false,
 };
}
export function walinePagePath(pageKey: string): string | null {
 if(pageKey==="guestbook") return "/guestbook/";
 if(pageKey==="friends") return "/friends/";
 const slug=/^post:([a-zA-Z0-9_-]{1,120})$/.exec(pageKey)?.[1];
 return slug ? "/posts/"+slug+"/" : null;
}
export function validWalinePagePath(path: string): boolean {
 return path==="/guestbook/"||path==="/friends/"||/^\/posts\/[a-zA-Z0-9_-]{1,120}\/$/.test(path);
}
export function walineUpstream(raw=process.env.WALINE_INTERNAL_ORIGIN): string | null {
 try {
  const url=new URL(raw||"");
  if(url.username||url.password||url.pathname!=="/"||url.search||url.hash) return null;
  if(url.protocol!=="https:" && !(url.protocol==="http:"&&["127.0.0.1","localhost","[::1]"].includes(url.hostname))) return null;
  return url.origin;
 } catch {return null;}
}
/** Keep the reverse proxy on known Waline web surfaces, never internal plugins. */
export function walineProxyPath(value: string | undefined): string | null {
 if(!value||value.length>220||!/^[a-zA-Z0-9_/-]+(?:\.js|\.css|\.png|\.svg|\.ico|\.woff2)?$/.test(value)||value.includes("//"))return null;
 const p=value.replace(/\/$/,"");
 if(/^api\/(?:comment(?:\/(?:rss|[a-zA-Z0-9_-]{1,64}))?|article|user(?:\/[a-zA-Z0-9_-]{1,64})?|token(?:\/2fa)?|login|register|logout|password|reset|verification|oauth(?:\/consume)?)$/.test(p))return "/"+p;
 if(/^ui(?:\/[a-zA-Z0-9_-]{1,64})?$/.test(p)||p==="assets/admin.js"||p==="assets/avatar.svg")return "/"+p;
 return null;
}
/** JWT is the only browser credential accepted by Waline. Native chat/admin bearer never leaves the blog. */
export function walineAuth(raw: string|null): string|null {
 if(!raw||!/^Bearer [a-zA-Z0-9_-]+\.[a-zA-Z0-9_-]+\.[a-zA-Z0-9_-]+$/.test(raw)||raw.length>8192)return null;
 try {
  const [h,p,signature]=raw.slice(7).split(".");
  if(signature.length!==43)return null;
  const header=JSON.parse(Buffer.from(h,"base64url").toString("utf8"));
  const id=Buffer.from(p,"base64url").toString("utf8");
  // Pinned Waline 1.45.0 JWT payload is exactly a positive numeric user id.
  // This only classifies payload shape; Waline verifies the signature and session.
  return header.alg==="HS256"&&/^[1-9][0-9]{0,9}$/.test(id)&&Number(id)<=4294967295?raw:null;
 }catch{return null;}
}
export interface RecentWalineComment {id:number;page_key:string;page_title:string;nickname:string;content:string;mood_emoji:string;mood_label:string;is_owner:boolean;created_at:string;provider?:"waline";}
export function walineRecentItems(value:unknown,limit:number): RecentWalineComment[] {
 if(!value||typeof value!=="object")return [];
 const payload=value as {errno?:number;data?:unknown};
 if(payload.errno!==0||!Array.isArray(payload.data))return [];
 const out:RecentWalineComment[]=[];
 for(const row of payload.data){
  if(!row||typeof row!=="object")continue;
  const c=row as Record<string,unknown>;
  const path=String(c.url||"");
  if(c.status!==undefined&&c.status!=="approved"||!validWalinePagePath(path))continue;
  const id=Number(c.objectId);if(!Number.isSafeInteger(id)||id<1)continue;
  const page_key=path==="/guestbook/"?"guestbook":path==="/friends/"?"friends":"post:"+path.split("/")[2];
  const content=sanitizeHtml(String(c.comment||""),{allowedTags:[],allowedAttributes:{},nonTextTags:["script","style","textarea","option"]}).trim().slice(0,150);
  if(!content)continue;
  out.push({id,page_key,page_title:page_key==="guestbook"?"留言板":page_key==="friends"?"友人帐":"文章评论",nickname:String(c.nick||"访客").slice(0,60),content,mood_emoji:"",mood_label:"",is_owner:c.type==="administrator",created_at:String(c.insertedAt||c.createdAt||(typeof c.time==="number"?new Date(c.time).toISOString():c.time)||"").slice(0,40),provider:"waline"});
  if(out.length>=Math.max(1,Math.min(50,limit)))break;
 }
 return out;
}
export async function readWalineRecent(limit:number): Promise<RecentWalineComment[]> {
 const origin=walineUpstream();if(!origin)return [];
 try {
  const response=await fetch(origin+"/api/comment?type=recent&count="+Math.max(1,Math.min(50,limit))+"&lang=zh-CN",{cache:"no-store",redirect:"error",signal:AbortSignal.timeout(2500)});
  return response.ok?walineRecentItems(await response.json(),limit):[];
 } catch {return [];}
}
