import type {ChatMessage} from "./chat-api";
import {parseChatShare,type ChatShare} from "./chat-rich";
export type NotebookShare={message:ChatMessage;share:ChatShare};
export type NotebookThread={message:ChatMessage;lastActivity:number};
export const NB_KINDS=["article","music","moment","friend","circle"] as const;
export const NB_LABELS:Record<typeof NB_KINDS[number],string>={article:"文章",music:"音乐",moment:"动态",friend:"友链",circle:"朋友圈"};
const time=(m:ChatMessage)=>Date.parse(m.created_at);
export function collectChatNotebook(messages:ChatMessage[],roomId:number,now=Date.now()){
 const valid=new Map<number,ChatMessage>();
 for(const m of messages){if(m.room_id!==roomId||!Number.isSafeInteger(m.id)||!Number.isFinite(time(m)))continue;valid.set(m.id,m)}
 const available=[...valid.values()].filter(m=>!m.retracted_at),shares:NotebookShare[]=[],activity=new Map<number,number>();
 for(const m of available){
  const share=parseChatShare(typeof m.text==="string"?m.text:"");
  if(share)shares.push({message:m,share});
  if(m.thread_root_id&&m.thread_root_id!==m.id){activity.set(m.thread_root_id,Math.max(activity.get(m.thread_root_id)||0,time(m)))}
 }
 const cutoff=now-7*24*60*60*1000,threads:NotebookThread[]=[];
 for(const m of available){if(m.thread_root_id&&m.thread_root_id!==m.id)continue;
  if(!(m.thread_reply_count&&m.thread_reply_count>0)&&!activity.has(m.id))continue;
  const lastActivity=Math.max(time(m),activity.get(m.id)||0);
  if(lastActivity>=cutoff&&lastActivity<=now+5*60*1000)threads.push({message:m,lastActivity})
 }
 shares.sort((a,b)=>time(b.message)-time(a.message)||b.message.id-a.message.id);
 threads.sort((a,b)=>b.lastActivity-a.lastActivity||b.message.id-a.message.id);
 return {shares,threads,loaded:available.length};
}
export function notebookText(m:ChatMessage){
 const share=parseChatShare(m.text||"");
 return (share?.title||m.text||(m.attachment||m.attachments?.length?"[附件]":"消息")).slice(0,220);
}
