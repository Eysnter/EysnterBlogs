import type { ChatIdentity } from "./chat-api";

export type DiaryStats = {
 messages:number; characters:number; images:number; stickers?:number; active_users:number; replies_sent:number; replies_received:number;
 reactions_given:number; reactions_received:number; active_days:number;
 timeline:{date:string;messages:number}[]; hours:{hour:number;messages:number}[];
 timezone?:string; top_reactions?:{emoji:string;count:number}[]; early_messages?:number; night_messages?:number;
 leaders?:{identity:ChatIdentity;messages:number}[]; start_date?:string; end_date?:string;
};
export type DiaryPayload={room:DiaryStats;self:DiaryStats};
export type DiaryBadge={symbol:string;title:string;description:string};
export const utcDay=(now=new Date())=>now.toISOString().slice(0,10);
export function shiftUtcDay(date:string,delta:number,today=utcDay()){
 if(!/^\d{4}-\d{2}-\d{2}$/.test(date))return today;
 const d=new Date(date+"T00:00:00Z");
 if(!Number.isFinite(d.getTime())||utcDay(d)!==date)return today;
 d.setUTCDate(d.getUTCDate()+delta);
 return utcDay(d)>today?today:utcDay(d)<"1970-04-01"?"1970-04-01":utcDay(d);
}
export function diaryBadges(stats:DiaryStats):DiaryBadge[]{
 const list:DiaryBadge[]=[];
 if(stats.messages>0)list.push({symbol:"🌱",title:"足迹留存",description:stats.messages+" 条发言"});
 if(stats.active_days>=7)list.push({symbol:"📒",title:"手账常客",description:stats.active_days+" 个活跃日"});
 if(stats.images>=3)list.push({symbol:"📷",title:"小岛摄影",description:stats.images+" 张图片"});
 if(stats.reactions_given>=10)list.push({symbol:"✨",title:"温暖回应",description:stats.reactions_given+" 次回应"});
 if((stats.early_messages??0)>0)list.push({symbol:"☀️",title:"早安茶友",description:stats.early_messages+" 条晨间记录"});
 if((stats.night_messages??0)>0)list.push({symbol:"🌙",title:"夜灯守候",description:stats.night_messages+" 条夜间记录"});
 return list;
}
export const prettyCount=(value:number|undefined)=>value===undefined?"—":Number.isFinite(value)&&value>=0?value.toLocaleString("zh-CN"):"—";
export type PresenceIdentity=ChatIdentity & {source?:string};
export function isExternalMember(member:PresenceIdentity){
 // Explicit server origin is authoritative. A local member may also own a linked Matrix ID.
 return member.source==="matrix"||member.source==="external"||(!member.source&&!!member.source_site);
}
export function groupPresence(items:PresenceIdentity[]){
 const seen=new Set<number>(),local:PresenceIdentity[]=[],external:PresenceIdentity[]=[];
 for(const person of items){
  if(seen.has(person.id))continue;
  seen.add(person.id);
  (isExternalMember(person)?external:local).push(person);
 }
 return {local,external};
}
