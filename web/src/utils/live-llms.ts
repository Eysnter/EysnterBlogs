import {llmsConfig, siteConfig, profileConfig} from "@/config";
import {canonicalSiteRoot,allowedCorePaths,discoveryPosts,publicPostPath,filterPublicDiscovery} from "./public-discovery";
import {cleanMarkdownForLLM,truncateDescription} from "./llms-utils";
import {readProfile,readArticles,type Article} from "./preview";
const plain=(value:unknown)=>String(value??"").replace(/[\r\n\t]+/g," ").trim().replace(/\[/g,"\\[").replace(/\]/g,"\\]");
async function fullPosts(){
 const result:Article[]=[];
 for(let offset=0;offset<=5000;offset+=50){
  const page=await readArticles("?full=true&limit=50&offset="+offset);
  if(!Array.isArray(page)||page.length>50)throw new Error("Invalid full article page");
  result.push(...filterPublicDiscovery(page));
  if(page.length<50)return result;
 }
 throw new Error("Article export exceeds safe limit");
}
export async function liveLlms(site:URL|undefined,full:boolean) {
 const root=canonicalSiteRoot(site);
 const [rows,profile]=await Promise.all([full?fullPosts():discoveryPosts(),readProfile().catch(()=>null)]);
 const posts=rows.filter(p=>!p.tags?.some(t=>llmsConfig.excludeTags?.includes(t))&&!llmsConfig.excludeCategories?.includes(p.category));
 const title=plain(profile?.site_name||siteConfig.title);
 const summary=plain(llmsConfig.siteSummary||profile?.site_signature||siteConfig.subtitle||profileConfig.bio||"");
 const out=[full?"# "+title+" - Full Content Archive":"# "+title];
 if(summary)out.push("","> "+summary);
 if(!full){
  const allowed=new Set(allowedCorePaths().map(p=>new URL(p,root).href));
  const safePostUrls=new Set(posts.map(p=>new URL(publicPostPath(p)!,root).href));
  const allowedLink=(raw:string)=>{
   try{const u=new URL(raw,root);return ["https:","http:"].includes(u.protocol)&&!u.username&&!u.password&&(u.origin!==root.origin||allowed.has(u.href)||safePostUrls.has(u.href))?u.href:null}catch{return null}
  };
  function links(items:{title:string;url:string;description?:string}[]){
   return items.flatMap(item=>{const href=allowedLink(item.url);return href?["- ["+plain(item.title)+"]("+href+")"+(item.description?": "+plain(truncateDescription(item.description,llmsConfig.descriptionMaxLength)):"")]:[]})
  }
  if(llmsConfig.corePages?.length)out.push("","## Core Pages","",...links(llmsConfig.corePages));
  for(const section of llmsConfig.customSections||[])out.push("","## "+plain(section.title),"",...links(section.items||[]));
  out.push("","## Articles","",...posts.map(p=>"- ["+plain(p.title)+"]("+new URL(publicPostPath(p)!,root).href+")"+(p.description?": "+plain(truncateDescription(p.description,llmsConfig.descriptionMaxLength)):"")));
  if(llmsConfig.generateFull)out.push("","## Full Text Dump","","- [Full Text Archive]("+new URL("llms-full.txt",root).href+")");
 } else {
  for(const p of posts){
   if(typeof p.body!=="string")throw new Error("Invalid article body contract");
   if(/^\s*:{3,}\s*encrypt\b/im.test(p.body))continue;
   out.push("","---","","## "+plain(p.title),"","- **URL**: "+new URL(publicPostPath(p)!,root).href,"- **Published**: "+plain(p.published),"- **Category**: "+plain(p.category),"- **Tags**: "+plain(p.tags?.join(", ")),"",cleanMarkdownForLLM(p.body));
  }
 }
 return out.join("\n").trim()+"\n";
}
