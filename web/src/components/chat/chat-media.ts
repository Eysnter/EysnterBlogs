import type {ChatAttachment,ChatMessage} from "./chat-api";
export type ChatMediaItem={key:string;roomId:number;messageId:number;attachment:ChatAttachment;author:string};
export const imageKey=(roomId:number,messageId:number,attachmentId:number)=>[roomId,messageId,attachmentId].join(":");
const validId=(id:unknown):id is number=>typeof id==="number"&&Number.isSafeInteger(id)&&id>0;
export const isImageMime=(mime?:string)=>/^(?:image\/(?:jpeg|png|gif|webp))$/i.test((mime||"").split(";")[0].trim());
export function messageAttachments(message:ChatMessage):ChatAttachment[]{return message.retracted_at?[]:message.attachments?.length?message.attachments:message.attachment?[message.attachment]:[];}
export function messageImages(message:ChatMessage):ChatMediaItem[]{
 if(!validId(message.room_id)||!validId(message.id))return [];
 const seen=new Set<number>();
 return messageAttachments(message).flatMap(a=>{
  if(!a||!validId(a.id)||seen.has(a.id)||(a.kind&&a.kind!=="image"&&a.kind!=="sticker")||!isImageMime(a.mime))return [];
  seen.add(a.id);return [{key:imageKey(message.room_id,message.id,a.id),roomId:message.room_id,messageId:message.id,attachment:a,author:message.author?.nickname||"聊天成员"}]
 });
}
export function roomImages(messages:readonly ChatMessage[],roomId:number):ChatMediaItem[]{
 const seen=new Set<string>();return messages.filter(m=>m.room_id===roomId).flatMap(messageImages).filter(item=>{if(seen.has(item.key))return false;seen.add(item.key);return true});
}
const EXTENSIONS:Record<string,string[]>={"image/jpeg":["jpg","jpeg"],"image/png":["png"],"image/gif":["gif"],"image/webp":["webp"],"audio/wav":["wav"],"audio/wave":["wav"],"audio/x-wav":["wav"],"audio/webm":["webm"],"audio/mp4":["m4a","mp4"],"audio/mpeg":["mp3"],"audio/ogg":["ogg"],"video/mp4":["mp4"],"video/webm":["webm"],"text/plain":["txt"],"text/markdown":["md"],"text/csv":["csv"],"application/pdf":["pdf"],"application/json":["json"]};
export function downloadName(name:string|undefined,mime:string,id:number):string{
 const raw=String(name||"").replace(/\\/g,"/").split("/").pop()||"",clean=raw.replace(/[\u0000-\u001f\u007f-\u009f<>:"|?*\u202a-\u202e\u2066-\u2069]/g,"").trim().replace(/^[ .]+|[ .]+$/g,"").slice(0,150),exts=EXTENSIONS[mime.split(";")[0].trim().toLowerCase()];
 const base="chat-attachment-"+id;
 if(!exts)return clean||base;
 if(!clean)return base+"."+exts[0];
 const point=clean.lastIndexOf(".");if(point>0&&exts.includes(clean.slice(point+1).toLowerCase()))return clean;
 let stem=(point>0?clean.slice(0,point):clean).replace(/[ .]+$/g,"")||base;
 if(/^(?:CON|PRN|AUX|NUL|COM[1-9]|LPT[1-9])$/i.test(stem))stem=base;
 return stem+"."+exts[0];
}
export function quoteTarget(message:ChatMessage,roomId:number):number|null{return message.room_id===roomId&&validId(message.reply_to_id)?message.reply_to_id:null}
export type QuoteResolution={state:"found"|"retracted";message:ChatMessage}|{state:"unavailable"};
export async function resolveQuote(roomId:number,id:number,cached:readonly ChatMessage[],fetchMessage:(roomId:number,id:number)=>Promise<ChatMessage>):Promise<QuoteResolution>{
 if(!validId(roomId)||!validId(id))return {state:"unavailable"};
 try{
  const target=cached.find(m=>m.id===id&&m.room_id===roomId)||await fetchMessage(roomId,id);
  if(!target||target.id!==id||target.room_id!==roomId)return {state:"unavailable"};
  return {state:target.retracted_at?"retracted":"found",message:target};
 }catch{return {state:"unavailable"}}
}