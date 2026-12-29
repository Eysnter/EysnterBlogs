export type ChatRole = "guest" | "member" | "admin" | "moderator" | "owner" | string;
export interface ChatIdentity {id:number; public_id?:string; nickname:string; avatar_url?:string|null; role:ChatRole;source?:string;matrix_id?:string;source_site?:string;source_label?:string;trusted_relay?:boolean}
export interface ChatRoom {id:number; slug:string; title:string; description?:string|null; announcement?:string|null; kind:"text"|"radio"; is_public:boolean; is_active:boolean; created_at:string}
export interface ChatAttachment {id:number; url:string; mime:string; size:number; width?:number|null; height?:number|null;kind?:"image"|"sticker"|"audio"|"video"|"file";name?:string;duration_ms?:number|null}
export interface ChatReaction {emoji:string;count:number;active?:boolean}
export interface ChatPoll {question:string;multiple:boolean;closed:boolean;options:{id:number;text:string;count:number;active?:boolean}[];voter_count:number}
export interface ChatPollInput {question:string;options:string[];multiple:boolean}
export interface ChatRead {identity_id:number;message_id:number;read_at:string}
export interface ChatMessage {id:number; room_id:number; client_id:string; author:ChatIdentity; text?:string|null; attachment?:ChatAttachment|null; reply_to_id?:number|null; created_at:string; retracted_at?:string|null; is_pinned?:boolean; reactions?:ChatReaction[]; reply_to?:{id:number;author_name:string;text:string|null;retracted:boolean;has_attachment:boolean}|null;edited_at?:string|null;thread_root_id?:number|null;thread_reply_count?:number;format?:"plain"|"markdown";mention_ids?:number[];addressed_ids?:number[];attachments?:ChatAttachment[];poll?:ChatPoll|null;favorite?:boolean;source?:string;source_info?:unknown;bridge_queued?:boolean}
export interface ChatSession {token:string; identity:ChatIdentity; expires_at:string;provider?:"waline";waline_token_fingerprint?:string;guest_upgraded?:boolean;guest_verified?:boolean;guest_avatar_status?:"local"|"found"|"unavailable"}
export interface ChatGuestConfig {enabled:boolean;required:boolean;legacy_guest_allowed:boolean;native_registration_enabled:boolean;avatar_lookup_enabled?:boolean}
export interface ChatHistory {items:ChatMessage[]; next_before:number|null; has_more:boolean}
export interface ChatSettings {guest_email_required?:boolean;enabled?:boolean; allow_guest_read?:boolean; allow_guest_write?:boolean; allow_uploads?:boolean; max_message_length?:number; image_upload_enabled?:boolean; uploads_enabled?:boolean; guest_enabled?:boolean; radio_enabled?:boolean; matrix_enabled?:boolean; radio_name?:string; radio_description?:string}
export interface ChatSend {client_id:string; text?:string; attachment_id?:number; reply_to_id?:number; bridge_opt_in?:boolean;attachment_ids?:number[];thread_root_id?:number;format?:"plain"|"markdown";mention_ids?:number[];poll?:ChatPollInput}
export interface ChatMemberPage {items:{identity:ChatIdentity;online:boolean;activity:"today"|"recent"|"earlier"}[];next_after:number|null;listed:boolean;public_listed?:boolean;choice_made?:boolean}
export interface ChatPresence {items:ChatIdentity[];online_count:number;unknown?:boolean}
export type ChatEvent =
 | {type:"ready";identity:ChatIdentity;room_id:number}
 | {type:"message"|"retract"|"pin"|"edit"; message:ChatMessage}
 | ({type:"presence";room_id:number}&ChatPresence)
 | {type:"members_changed";room_id:number}
 | {type:"profile";room_id:number;identity:ChatIdentity;profile:{status:string;bio:string;availability:string;badge:string;badge_color:string;website_url?:string|null}}
 | {type:"typing";room_id:number;author:ChatIdentity;active:boolean}
 | {type:"reaction";room_id:number;message_id:number;reactions:ChatReaction[]}
 | {type:"poll";room_id?:number;message_id:number;poll:ChatPoll}
 | ({type:"read_receipt";room_id:number}&ChatRead)
 | {type:"settings";settings:ChatSettings}
 | {type:"pong"}
 | {type:"error";code:string;message:string;client_id?:string};
export class ChatApiError extends Error{
 constructor(public status:number,public code:string,message:string){super(message);this.name="ChatApiError"}
}
const jsonHeaders={"Content-Type":"application/json"};
export class ChatApi {
 constructor(readonly base="/api/chat"){}
 async request<T>(path:string,token?:string,init:RequestInit={}):Promise<T>{
  const headers=new Headers(init.headers);
  if(token)headers.set("Authorization","Bearer "+token);
  const queryAt=path.indexOf("?"),pathname=queryAt<0?path:path.slice(0,queryAt),query=queryAt<0?"":path.slice(queryAt);
  const res=await fetch(this.base.replace(/\/$/,"")+pathname.replace(/\/$/,"")+"/"+query,{...init,headers,cache:"no-store",credentials:"same-origin"});
  const data=await res.json().catch(()=>null);
  if(!res.ok){const d=data?.detail;throw new ChatApiError(res.status,typeof d?.code==="string"?d.code:"http_"+res.status,typeof d?.message==="string"?d.message:typeof d==="string"?d:"请求暂时失败，请重试。")}
  return data as T;
 }
 rooms(signal?:AbortSignal,token?:string){return this.request<{items:ChatRoom[];server_time:string}>("/rooms",token,{signal})}
 settings(signal?:AbortSignal){return this.request<ChatSettings>("/settings",undefined,{signal})}
 session(nickname:string,avatar_url?:string,token?:string,website_url?:string|null){return this.request<ChatSession>("/session",token,{method:"POST",headers:jsonHeaders,body:JSON.stringify({nickname,avatar_url:avatar_url||null,...website_url!==undefined?{website_url}:{}})})}
 guestConfig(signal?:AbortSignal){return this.request<ChatGuestConfig>("/guest/config",undefined,{signal})}
 guestChallenge(email:string){return this.request<{challenge_id:string;expires_in:number;retry_after:number}>("/guest/challenge",undefined,{method:"POST",headers:jsonHeaders,body:JSON.stringify({email})})}
 guestVerify(challenge_id:string,code:string,nickname:string,legacy?:string,avatar_email?:string,website_url?:string|null){return this.request<ChatSession>("/guest/verify",legacy,{method:"POST",headers:jsonHeaders,body:JSON.stringify({challenge_id,code,nickname,...avatar_email?{avatar_email}:{},...website_url!==undefined?{website_url}:{}})})}
 guestRefresh(signal?:AbortSignal){return this.request<ChatSession>("/guest/refresh",undefined,{method:"POST",headers:jsonHeaders,body:"{}",signal})}
 guestLogout(token?:string){return this.request<{ok:boolean;cleared_device_cookie?:boolean}>("/guest/logout",token,{method:"POST",headers:jsonHeaders,body:"{}"})}
 legacyMigrate(username:string,password:string,waline_token:string){return this.request<ChatSession>("/account/legacy/migrate",undefined,{method:"POST",headers:jsonHeaders,body:JSON.stringify({username,password,waline_token})})}
 accountRegister(username:string,password:string,nickname:string){return this.request<ChatSession>("/account/register",undefined,{method:"POST",headers:jsonHeaders,body:JSON.stringify({username,password,nickname})})}
 accountLogin(username:string,password:string){return this.request<ChatSession>("/account/login",undefined,{method:"POST",headers:jsonHeaders,body:JSON.stringify({username,password})})}
 walineConfig(signal?:AbortSignal){return this.request<{enabled:boolean;server_url:string|null}>("/account/waline/config",undefined,{signal})}
 accountWaline(token:string,verifiedGuestToken?:string,signal?:AbortSignal){return this.request<ChatSession>("/account/waline",verifiedGuestToken,{method:"POST",headers:jsonHeaders,body:JSON.stringify({token}),signal})}
 accountMe(token:string,signal?:AbortSignal){return this.request<{identity:ChatIdentity;expires_at:string;username:string;provider?:"waline"}>("/account/me",token,{signal})}
 accountLogout(token:string){return this.request<{ok:boolean}>("/account/logout",token,{method:"POST",headers:jsonHeaders,body:"{}"})}
 history(roomId:number,token?:string,before?:number|null,signal?:AbortSignal,limit=50,q?:string){return this.request<ChatHistory>("/rooms/"+roomId+"/messages?limit="+limit+(before?"&before="+before:"")+(q?"&q="+encodeURIComponent(q):""),token,{signal})}
 send(roomId:number,token:string,message:ChatSend){return this.request<ChatMessage>("/rooms/"+roomId+"/messages",token,{method:"POST",headers:jsonHeaders,body:JSON.stringify(message)})}
 reaction(roomId:number,messageId:number,emoji:string,active:boolean,token:string){return this.request<{message_id:number;reactions:ChatReaction[]}>("/rooms/"+roomId+"/messages/"+messageId+"/reactions",token,{method:"POST",headers:jsonHeaders,body:JSON.stringify({emoji,active})})}
 members(roomId:number,token:string|undefined,q="",after?:number,signal?:AbortSignal){const args=new URLSearchParams();if(q)args.set("q",q);if(after)args.set("after",String(after));return this.request<ChatMemberPage>("/rooms/"+roomId+"/members?"+args,token,{signal})}
 listMember(roomId:number,token:string,listed:boolean,public_listed?:boolean){return this.request<{listed:boolean;public_listed?:boolean}>("/rooms/"+roomId+"/members/me",token,{method:"PATCH",headers:jsonHeaders,body:JSON.stringify({listed,public_listed})})}
 presence(roomId:number,token?:string,signal?:AbortSignal){return this.request<ChatPresence>("/rooms/"+roomId+"/presence",token,{signal})}
 retract(roomId:number,id:number,token:string){return this.request<ChatMessage>("/rooms/"+roomId+"/messages/"+id+"/retract",token,{method:"POST",headers:jsonHeaders})}
 report(roomId:number,id:number,reason:string,token:string){return this.request<{id:number;status:string}>("/rooms/"+roomId+"/reports",token,{method:"POST",headers:jsonHeaders,body:JSON.stringify({message_id:id,reason})})}
 upload(roomId:number,token:string,file:File,signal?:AbortSignal,kind?:ChatAttachment["kind"],quality:"standard"|"original"="standard"){
  const body=new FormData();body.set("room_id",String(roomId));body.set("file",file,file.name);if(kind)body.set("kind",kind);if(quality==="original")body.set("quality",quality);
  return this.request<ChatAttachment>("/attachments",token,{method:"POST",body,signal});
 }
 message(roomId:number,id:number,token?:string,signal?:AbortSignal){return this.request<ChatMessage>("/rooms/"+roomId+"/messages/"+id,token,{signal})}
 edit(roomId:number,id:number,token:string,data:{text:string;format?:"plain"|"markdown";mention_ids?:number[]}){return this.request<ChatMessage>("/rooms/"+roomId+"/messages/"+id+"/edit",token,{method:"POST",headers:jsonHeaders,body:JSON.stringify(data)})}
 thread(roomId:number,id:number,token?:string,before?:number,signal?:AbortSignal){return this.request<ChatHistory&{root:ChatMessage}>("/rooms/"+roomId+"/messages/"+id+"/thread?limit=50"+(before?"&before="+before:""),token,{signal})}
 vote(roomId:number,id:number,token:string,option_ids:number[]){return this.request<ChatPoll>("/rooms/"+roomId+"/messages/"+id+"/poll/vote",token,{method:"POST",headers:jsonHeaders,body:JSON.stringify({option_ids})})}
 closePoll(roomId:number,id:number,token:string){return this.request<ChatPoll>("/rooms/"+roomId+"/messages/"+id+"/poll/close",token,{method:"POST",headers:jsonHeaders,body:"{}"})}
 read(roomId:number,token:string,message_id:number){return this.request<unknown>("/rooms/"+roomId+"/read",token,{method:"POST",headers:jsonHeaders,body:JSON.stringify({message_id})})}
 receipts(roomId:number,token:string,signal?:AbortSignal){return this.request<{items:ChatRead[];my_message_id:number;unread_count:number}>("/rooms/"+roomId+"/read",token,{signal})}
 favorite(roomId:number,id:number,token:string,active:boolean){return this.request<{message_id:number;active:boolean}>("/rooms/"+roomId+"/messages/"+id+"/favorite",token,{method:"POST",headers:jsonHeaders,body:JSON.stringify({active})})}
 pin(roomId:number,id:number,token:string,active:boolean){return this.request<ChatMessage>("/rooms/"+roomId+"/messages/"+id+"/pin",token,{method:"POST",headers:jsonHeaders,body:JSON.stringify({active})})}
 lists(roomId:number,type:"favorites"|"mentions"|"pinned",token?:string,before?:number,signal?:AbortSignal){return this.request<ChatHistory>("/rooms/"+roomId+"/"+type+"?limit=50"+(before?"&before="+before:""),token,{signal})}
 matrixStatus(roomId:number,signal?:AbortSignal){return this.request<{enabled:boolean;connected?:boolean;connection_state?:string;external_room_name?:string}>("/matrix/public-status?room_id="+roomId,undefined,{signal})}
}
export const MAX_IMAGE_SIZE=5*1024*1024;
export const ALLOWED_IMAGE_TYPES=new Set(["image/jpeg","image/png","image/webp","image/gif"]);
export const CHAT_AVATARS=["/images/design-preview-avatar-1.svg","/images/design-preview-avatar-2.svg","/images/design-preview-avatar-3.svg","/images/chat-guest-avatar-1.svg","/images/chat-guest-avatar-2.svg","/images/chat-guest-avatar-3.svg"];
export const errorText=(error:unknown)=>error instanceof Error?error.message:"暂时无法连接服务，请稍后重试。";
export function safeMediaURL(url:string|null|undefined):string|undefined{
 if(!url||typeof url!=="string"||/[\u0000-\u001f\\]/.test(url))return undefined;
 if(/^\/(?!\/)/.test(url))return url;
 if(typeof location==="undefined")return undefined;
 try{const u=new URL(url);if(u.origin===location.origin&&["https:","http:"].includes(u.protocol))return u.pathname+u.search;return undefined}catch{return undefined}
}
// Only avatar images, not message/media URLs, may use these exact public CDNs.
function canonicalQQG(value:string):string|undefined{
  const match=/^https:\/\/(thirdqq|q)\.qlogo\.cn\/g\?([A-Za-z0-9_&=-]+)$/.exec(value);
  if(!match)return undefined;
  const fields:Record<string,string>=Object.create(null);
  for(const pair of match[2].split('&')){
    const part=/^(b|k|s|t)=([A-Za-z0-9_-]+)$/.exec(pair);
    if(!part||Object.hasOwn(fields,part[1]))return undefined;
    fields[part[1]]=part[2];
  }
  const {b,k,s,t}=fields;
  if(b!=='oidb'&&!(b==='sdk'&&match[1]==='thirdqq'))return undefined;
  if(!k||!(b==='sdk'?/^(?=[A-Za-z0-9_-]{0,127}[A-Za-z])[A-Za-z0-9_-]{16,128}$/:/^(?=[A-Za-z0-9_-]{0,127}[A-Za-z])[A-Za-z0-9_-]{8,128}$/).test(k))return undefined;
  if(!(b==='sdk'?/^(?:40|100|140|640)$/:/^(?:40|100|140)$/).test(s||''))return undefined;
  if(t!==undefined&&!/^[0-9]{1,13}$/.test(t))return undefined;
  return 'https://'+match[1]+'.qlogo.cn/g?b='+b+'&k='+k+'&s='+s+(t===undefined?'':'&t='+t);
}

export function safeAvatarURL(url:string|null|undefined):string|undefined{
 if(typeof url!=="string"||url.length>300||/\s/.test(url))return undefined;
 if(/^\/assets\/island-passport\/avatars\/(?:rabbit|cat|dog|hamster|hedgehog|bear|fox|raccoon|otter|penguin|frog|sparrow)\.svg$/.test(url)||CHAT_AVATARS.includes(url)||/^\/api\/chat\/guest\/avatars\/[1-9][0-9]{0,15}$/.test(url)||/^\/api\/chat\/profile\/avatars\/[1-9][0-9]{0,15}\/[a-f0-9]{32}$/.test(url))return url;
 const patterns=[/^https:\/\/(?:thirdqq|q)\.qlogo\.cn\/(?=[A-Za-z0-9_-]{0,127}[A-Za-z])[A-Za-z0-9_-]{1,128}\/(?=[A-Za-z0-9_-]{0,127}[A-Za-z])[A-Za-z0-9_-]{1,128}\/(?:0|30|40|50|100|140|160|640)$/, /^https:\/\/avatars\.githubusercontent\.com\/u\/[1-9][0-9]{0,15}(?:\?v=4)?$/, /^https:\/\/lh3\.googleusercontent\.com\/(?:a|a-)\/[A-Za-z0-9_-]{1,240}(?:=s[0-9]{1,4}(?:-c)?)?$/, /^https:\/\/(?:thirdqq|q)\.qlogo\.cn\/qqapp\/[0-9]{1,20}\/(?=[A-Za-z0-9_-]{0,127}[A-Za-z])[A-Za-z0-9_-]{8,128}\/(?:40|100|140)$/, /^https:\/\/qzapp\.qlogo\.cn\/qzapp\/[0-9]{1,20}\/(?=[A-Fa-f0-9]{0,31}[A-Fa-f])[A-Fa-f0-9]{32}\/(?:30|50|100)$/];
 return patterns.some(p=>p.test(url))?url:canonicalQQG(url);
}
export function wsAddress(value?:string):string{
 const u=new URL(value||"/api/chat/ws",location.href);
 if(u.protocol==="http:")u.protocol="ws:";
 if(u.protocol==="https:")u.protocol="wss:";
 if(!["ws:","wss:"].includes(u.protocol))throw Error("无效的聊天室连接地址");
 u.username="";u.password="";u.search="";u.hash="";return u.href;
}
export {readChatSession,saveChatSession,clearChatSession,readMemberSession,readTemporaryChatSession,MEMBER_SESSION_KEY,MEMBER_SESSION_EVENT,readGuestNickname,rememberGuestNickname,rememberedGuestDevice,forgetGuestDevice} from "./chat-member-session";
export function mergeMessages(previous:ChatMessage[],incoming:ChatMessage[]):ChatMessage[]{
 const merged=new Map<number,ChatMessage>();
 for(const m of [...previous,...incoming])if(m&&Number.isSafeInteger(m.id)&&m.id>0){
  const old=merged.get(m.id);if(old?.retracted_at&&!m.retracted_at){merged.set(m.id,old);continue}if(old?.edited_at&&(!m.edited_at||Date.parse(old.edited_at)>Date.parse(m.edited_at))&&!m.retracted_at){merged.set(m.id,{...m,text:old.text,edited_at:old.edited_at,format:old.format,mention_ids:old.mention_ids});continue}merged.set(m.id,old?{...m,favorite:m.favorite??old.favorite,reactions:m.reactions?.map(r=>({...r,active:r.active??old.reactions?.find(x=>x.emoji===r.emoji)?.active})),poll:m.poll?{...m.poll,options:m.poll.options.map(o=>({...o,active:o.active??old.poll?.options.find(x=>x.id===o.id)?.active}))}:m.poll}:m);
 }
 return [...merged.values()].sort((a,b)=>a.id-b.id);
}
export function asClock(value:string):string{
 const date=new Date(value);return Number.isFinite(date.valueOf())?new Intl.DateTimeFormat("zh-CN",{hour:"2-digit",minute:"2-digit",hour12:false}).format(date):"";
}
export function asDay(value:string):string{
 const date=new Date(value),now=new Date();
 if(!Number.isFinite(date.valueOf()))return "未知日期";
 return date.toDateString()===now.toDateString()?"今天":new Intl.DateTimeFormat("zh-CN",{year:date.getFullYear()===now.getFullYear()?undefined:"numeric",month:"long",day:"numeric"}).format(date);
}