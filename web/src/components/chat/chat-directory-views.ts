import type {ChatIdentity,ChatPresence,ChatMemberPage} from "./chat-api";
export type DirectoryMode="all"|"online"|"directory";
export type MemberRow={identity:ChatIdentity;state:"online"|"away"|"offline"|"unknown";activity?:"today"|"recent"|"earlier";external:boolean};
// Presence items are the only live source. Directory's snapshot online bit may be stale.
export function memberRows(presence:ChatPresence,directory:ChatMemberPage["items"],mode:DirectoryMode,query:string):MemberRow[]{
 const live=new Map((presence.unknown?[]:presence.items).map(x=>[x.id,x])),listed=new Map(directory.map(x=>[x.identity.id,x]));
 const ordered=mode==="directory"?[...live.keys()].filter(id=>listed.has(id)).concat([...listed.keys()].filter(id=>!live.has(id))):mode==="online"?[...live.keys()]:[...live.keys(),...([...listed.keys()].filter(id=>!live.has(id)))];
 const term=query.trim().toLocaleLowerCase();
 return ordered.flatMap(id=>{const entry=listed.get(id),identity=live.get(id)||entry?.identity;if(!identity)return [];
 const source=(identity as ChatIdentity&{source?:string}).source,external=source==="matrix"||source==="external"||(!source&&!!identity.source_site);
 if(term&&![identity.nickname,identity.source_label,identity.source_site,external?"站外互联":"本站"].some(x=>x?.toLocaleLowerCase().includes(term)))return [];
 return [{identity,state:presence.unknown?"unknown":live.has(id)?"online":entry?.activity==="today"?"away":"offline",activity:entry?.activity,external}];});
}
export function memberPageView<T>(rows:T[],requestedPage:number,pageSize:number,hasServerNext:boolean){
 const page=Math.max(0,Math.min(Math.max(0,Math.ceil(rows.length/pageSize)-1),requestedPage)),end=(page+1)*pageSize;
 return {page,items:rows.slice(page*pageSize,end),canPrevious:page>0,canNext:end<rows.length||hasServerNext,needsFetch:end>=rows.length&&hasServerNext};
}