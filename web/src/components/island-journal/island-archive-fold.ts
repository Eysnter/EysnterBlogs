export type IslandArchiveFold="all-open"|"latest-year"|"collapsed";
export type ArchiveOpenOverrides=Record<string,boolean>;
export function normalizeArchiveFold(value:unknown):IslandArchiveFold{return value==="latest-year"||value==="collapsed"?value:"all-open";}
export function groupArchivePosts<T extends {published:string}>(posts:readonly T[]){
 const years=new Map<string,Map<string,T[]>>();
 for(const post of posts){
  const date=/^(\d{4})-(0[1-9]|1[0-2])-(0[1-9]|[12]\d|3[01])$/.exec(post.published||"");
  const year=date?.[1]||"unknown",month=date?.[2]||"unknown";
  const months=years.get(year)||new Map<string,T[]>();if(!years.has(year))years.set(year,months);
  const list=months.get(month)||[];if(!months.has(month))months.set(month,list);list.push(post);
 }
 const descending=(a:string,b:string)=>a==="unknown"?1:b==="unknown"?-1:b.localeCompare(a);
 return [...years.entries()].sort(([a],[b])=>descending(a,b)).map(([year,months])=>({year,months:[...months.entries()].sort(([a],[b])=>descending(a,b)).map(([month,posts])=>({month,id:year+"-"+month,posts})),count:[...months.values()].reduce((n,items)=>n+items.length,0)}));
}
export function archiveYearOpen(fold:IslandArchiveFold,year:string,latest:string,overrides:ArchiveOpenOverrides,search:boolean):boolean{
 return overrides["year:"+year]??(search||fold==="all-open"||(fold==="latest-year"&&year===latest));
}
export function archiveMonthOpen(id:string,overrides:ArchiveOpenOverrides,_search:boolean):boolean{
 return overrides["month:"+id]??true;
}