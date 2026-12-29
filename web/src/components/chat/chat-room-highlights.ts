import type {ChatMessage,ChatHistory} from "./chat-api";
/** A remote result is authoritative, including an empty result after an unpin. */
export function pinnedPreview(roomId:number,cache:ChatMessage[],remote:Pick<ChatHistory,"items"|"has_more">|null){
 const rows=(remote?.items??cache).filter(m=>m.room_id===roomId&&m.is_pinned&&!m.retracted_at).sort((a,b)=>b.id-a.id);
 if(!rows.length)return null;
 return {message:rows[0],count:remote?`${rows.length}${remote.has_more||rows.length>=100?"+":""} 条`:null};
}
export function unreadBadge(unread:number,dismissed:number){return unread>0&&unread>dismissed?`${unread>99?"99+":unread} 条新消息`:null}