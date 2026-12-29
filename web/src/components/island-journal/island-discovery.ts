export type DiscoveryTag={name:string;count:number;url:string};
export type TagSort="shirone"|"alpha"|"smart-pack"|"count";
export function sortIslandTags<T extends DiscoveryTag>(tags:readonly T[],mode:TagSort="count"):T[]{
 const copy=[...tags];
 if(mode==="alpha")return copy.sort((a,b)=>Number(/^[a-z0-9]/i.test(b.name))-Number(/^[a-z0-9]/i.test(a.name))||a.name.localeCompare(b.name,"zh-Hans-CN",{numeric:true,sensitivity:"base"}));
 if(mode==="shirone")return copy.sort((a,b)=>a.name.localeCompare(b.name,undefined,{sensitivity:"base"}));
 return copy.sort((a,b)=>b.count-a.count||a.name.localeCompare(b.name,"zh-Hans-CN"));
}
export function islandTagLimit(value:unknown,fallback=6){return typeof value==="number"&&Number.isFinite(value)?Math.max(1,Math.min(50,Math.round(value))):fallback}
/** Explicit limit is a maximum, not a minimum. Unset retains the original automatic row budget. */
export function packIslandTags<T extends DiscoveryTag>(ordered:readonly T[],limit:number|undefined,width:number,gap:number,measure:(item:T)=>number):T[][]{
 const capacity=Math.max(1,Number.isFinite(width)?width:240),spacing=Math.max(0,Number.isFinite(gap)?gap:7),explicit=typeof limit==="number"&&Number.isFinite(limit),n=islandTagLimit(limit);
 const rows:{items:T[];used:number}[]=[];
 const measured=(item:T)=>{const value=measure(item);return Number.isFinite(value)&&value>0?value:estimateIslandTagWidth(item)};
 for(const item of ordered.slice(0,n)){
  const w=Math.min(capacity,Math.max(1,measured(item)));
  // In fixed-count mode, fill earlier free slots with selected chips only.
  // Every top-N chip remains visible, even when the final chip needs a new row.
  const r=explicit?rows.find(row=>row.used+w+spacing<=capacity+.01):rows.at(-1);
  if(!r||r.used+w+spacing>capacity+.01)rows.push({items:[item],used:w});
  else{r.items.push(item);r.used+=w+spacing}
 }
 if(!explicit){
  const pool=ordered.slice(n,Math.min(ordered.length,250)).map(item=>({item,w:measured(item)})).filter(x=>Number.isFinite(x.w)&&x.w>0).sort((a,b)=>b.w-a.w);
  for(const row of rows){
   while(true){const i=pool.findIndex(x=>row.used+spacing+x.w<=capacity+.01);if(i<0)break;const [x]=pool.splice(i,1);row.items.push(x.item);row.used+=x.w+spacing}
  }
 }
 return rows.map(r=>r.items);
}
export function estimateIslandTagWidth(tag:DiscoveryTag){
 let n=0;for(const c of "#"+tag.name+" ("+tag.count+")")n+=/[^\x00-\x7f]/.test(c)?13:/[ilI1.,']/u.test(c)?4:7;
 return n+22;
}
function hash(value:string){let h=2166136261;for(const ch of new TextEncoder().encode(value)){h=Math.imul(h^ch,16777619)}return(h>>>0).toString(16).padStart(8,"0")}
export function announcementKey(site:string,text:string){return "ij-announcement-v1:"+hash(site+"\0"+text)}
export function announcementClosedUntil(raw:string|null,now=Date.now()){const t=Number(raw);return !!raw&&Number.isFinite(t)&&t>now}
export function momentHref(id:unknown){const v=String(id??"");return /^[A-Za-z0-9_-]{1,110}$/.test(v)?"/moments/#moment-"+v:"/moments/"}
export function commentHref(c:{id:unknown;page_key:string;provider?:string}){
 const id=String(c.id),validId=/^[1-9]\d{0,9}$/.test(id),anchor=validId?(c.provider==="waline"?"#"+id:"#comment-"+id):"";
 if(c.page_key==="friends")return "/friends/"+anchor;
 if(c.page_key==="guestbook")return "/guestbook/"+anchor;
 const match=/^post:([A-Za-z0-9_-]{1,120})$/.exec(c.page_key);
 return match?"/posts/"+match[1]+"/"+anchor:"/guestbook/";
}
type DiscoveryPost={id:number;slug:string;category?:string;tags?:readonly string[];published?:string};
export function chooseIslandDiscoveries<T extends DiscoveryPost>(posts:readonly T[],current:T|null,relatedCount:number,randomCount:number,seed=0){
 const seen=new Set<number>();const others=posts.filter(p=>Number.isFinite(p.id)&&p.id>0&&/^[A-Za-z0-9_-]{1,120}$/.test(p.slug)&&p.id!==current?.id&&!seen.has(p.id)&&(seen.add(p.id),true));
 const tags=new Set(current?.tags||[]);
 const related=current?others.map(p=>({post:p,score:(p.category&&p.category===current.category?3:0)+(p.tags||[]).filter(t=>tags.has(t)).length*2})).filter(x=>x.score>0).sort((a,b)=>b.score-a.score||b.post.id-a.post.id).slice(0,Math.max(0,Math.min(20,relatedCount))).map(x=>x.post):[];
 const ids=new Set(related.map(p=>p.id));
 const random=others.filter(p=>!ids.has(p.id)).map(p=>({p,rank:parseInt(hash(p.slug+"\0"+(current?.id||0)+"\0"+seed),16)})).sort((a,b)=>a.rank-b.rank||a.p.id-b.p.id).slice(0,Math.max(0,Math.min(50,randomCount))).map(x=>x.p);
 return {related,random};
}
