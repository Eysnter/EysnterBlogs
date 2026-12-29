import type { AnimeItem, AnimeStatus } from "../../data/anime";
export const ANIME_STATUS = [
 {id:"watching",label:"在追",icon:"play"},
 {id:"completed",label:"已追完",icon:"check"},
 {id:"planned",label:"想看",icon:"bookmark"},
 {id:"onHold",label:"暂搁",icon:"time"},
 {id:"dropped",label:"弃坑",icon:"close"},
] as const;
export type AnimeStatusFilter=AnimeStatus|"all";
export function animeStatus(value:unknown):AnimeStatusFilter {return ANIME_STATUS.some(s=>s.id===value)?value as AnimeStatus:"all";}
export function animeCategoryLabel(category:string){return ({anime:"番剧",drama:"剧集",other:"其他"} as Record<string,string>)[category]||category;}
export function animeFacets(items:AnimeItem[]){
 const genres=new Map<string,number>(),categories=new Map<string,number>();
 const counts=Object.fromEntries(ANIME_STATUS.map(s=>[s.id,0])) as Record<AnimeStatus,number>;
 for(const item of items){if(item.status in counts)counts[item.status]++;for(const tag of new Set((item.genres||[]).map(t=>t.trim()).filter(Boolean)))genres.set(tag,(genres.get(tag)||0)+1);
  if(item.category)categories.set(item.category,(categories.get(item.category)||0)+1);
 }
 const rows=(map:Map<string,number>)=>[...map].map(([name,count])=>({name,count})).sort((a,b)=>b.count-a.count||a.name.localeCompare(b.name,'zh-CN'));
 return {counts,genres:rows(genres),categories:rows(categories)};
}
export function animeProgress(item:AnimeItem):{label:string;percent:number|null}|null{
 const p=item.progress;
 if(item.episodeProgressKnown!==false&&p&&p.total>0){return {label:`${Math.max(0,p.watched)} / ${p.total} 集`,percent:Math.min(100,Math.max(0,Math.round(p.watched/p.total*100)))};}
 if(typeof item.progressPercent==="number"&&Number.isFinite(item.progressPercent)&&item.progressPercent>0)return {label:`${Math.round(item.progressPercent)}%`,percent:Math.min(100,Math.max(0,item.progressPercent))};
 if(item.episodeProgressKnown!==false&&p&&p.watched>0)return {label:`已看 ${p.watched} 集`,percent:null};
 return null;
}
export function filterAnime(items:AnimeItem[],status:AnimeStatusFilter,genre:string,category:string,query:string){
 const q=query.trim().toLocaleLowerCase();
 return items.filter(i=>(status==="all"||i.status===status)&&(!genre||(i.genres||[]).some(t=>t.trim()===genre))&&(!category||i.category===category)&&(!q||[i.title,i.description,i.studio,i.year,i.category,...(i.genres||[])].some(v=>v?.toLocaleLowerCase().includes(q))));
}
export function animeFilterHref(key:"status"|"genre"|"category",value:string){const p=new URLSearchParams({[key]:value});return "/anime/?"+p;}
