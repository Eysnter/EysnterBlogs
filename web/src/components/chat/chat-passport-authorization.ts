import {useEffect,useState,useCallback} from "react";
import type {ChatApi,ChatSession,ChatRoom,ChatMessage} from "./chat-api";
type Snapshot={token:string;identityId:number;role:string;roomId:number;verifiedBadge:boolean;moderateHere:boolean};
export function useChatPassportAuthorization(api:ChatApi,session:ChatSession|null,room:ChatRoom|undefined):{verifiedBadge:boolean;moderateHere:boolean;refresh:()=>void}{
 const token=session?.token,id=session?.identity.id,role=session?.identity.role,eligible=role==="member"||role==="guest"&&session?.guest_verified===true;
 const roomId=room?.id||0,publicRoom=room?.is_public===true&&room?.is_active===true;
 const [snapshot,setSnapshot]=useState<Snapshot|null>(null),[revision,refreshRevision]=useState(0);
 const refresh=useCallback(()=>{setSnapshot(null);refreshRevision(v=>v+1)},[]);
 useEffect(()=>{
  setSnapshot(null);if(!eligible||!token||!id||!roomId)return;
  let active=true,controller:AbortController|undefined;
  const read=()=>{if(document.hidden)return;controller?.abort();const c=new AbortController();controller=c;
   void api.request<unknown>("/passport/me",token,{signal:c.signal}).then(value=>{
    if(!active||c.signal.aborted)return;
    const data=value as {identity?:{id?:number;role?:string};authorization?:{kind?:string;verified_badge?:unknown;roles?:unknown;capabilities?:unknown}};
    const auth=data?.identity?.id===id&&data.identity.role===role?data.authorization:undefined;
    if(!auth||auth.kind!==(role==="member"?"resident":"email_verified")){setSnapshot(null);return}
    const moderateHere=publicRoom&&Array.isArray(auth.roles)&&auth.roles.includes("chat_moderator")&&Array.isArray(auth.capabilities)&&auth.capabilities.some(v=>v&&typeof v==="object"&&v.name==="chat.retract"&&v.scope==="room:"+roomId);
    setSnapshot({token,identityId:id,role:role!,roomId,verifiedBadge:auth.verified_badge===true,moderateHere});
   }).catch(()=>{if(active&&!c.signal.aborted)setSnapshot(null)});
  };
  read();window.addEventListener("focus",read);document.addEventListener("visibilitychange",read);
  const timer=window.setInterval(read,60000);
  return()=>{active=false;controller?.abort();clearInterval(timer);window.removeEventListener("focus",read);document.removeEventListener("visibilitychange",read)};
 },[api,token,id,role,eligible,roomId,publicRoom,revision]);
 const current=eligible&&snapshot?.token===token&&snapshot?.identityId===id&&snapshot?.role===role&&snapshot?.roomId===roomId?snapshot:null;
 return {verifiedBadge:current?.verifiedBadge===true,moderateHere:publicRoom&&current?.moderateHere===true,refresh};
}
export function canModerateMessage(allowed:boolean,session:ChatSession|null,room:ChatRoom|undefined,message:ChatMessage):boolean{
 return allowed&&!!session&&!!room&&room.is_public===true&&room.is_active===true&&message.room_id===room.id&&!message.retracted_at&&message.author?.id>0&&message.author.id!==session.identity.id&&["guest","member"].includes(message.author.role);
}
