import type {ChatIdentity,ChatPresence} from "./chat-api";
export const PRESENCE_POLL_MS=15_000;
export const PRESENCE_STALE_MS=45_000;
export const PRESENCE_REQUEST_TIMEOUT_MS=8_000;
export const UNKNOWN_PRESENCE:ChatPresence={items:[],online_count:0,unknown:true};
/** Only an authoritative room payload can mark an identity online. */
export function validatePresence(value:unknown,roomId:number):ChatPresence|null{
 if(!value||typeof value!=="object")return null;
 const data=value as {room_id?:unknown;items?:unknown};
 if(data.room_id!==undefined&&data.room_id!==roomId||!Array.isArray(data.items))return null;
 const result=new Map<number,ChatIdentity>();
 for(const raw of data.items){if(!raw||typeof raw!=="object"||!Number.isSafeInteger(raw.id)||raw.id<=0||typeof raw.nickname!=="string"||typeof raw.role!=="string")return null;result.set(raw.id,raw)}
 return {items:[...result.values()],online_count:result.size,unknown:false};
}
export function isPresenceFresh(lastConfirmed:number|undefined,now=Date.now()):boolean{return typeof lastConfirmed==="number"&&Number.isFinite(lastConfirmed)&&now>=lastConfirmed&&now-lastConfirmed<PRESENCE_STALE_MS}
export function shouldPollPresence({visible,authenticated,socketReady,lastConfirmed,now=Date.now()}:{visible:boolean;authenticated:boolean;socketReady:boolean;lastConfirmed?:number;now?:number}){return visible&&(!authenticated||!socketReady||!isPresenceFresh(lastConfirmed,now))}