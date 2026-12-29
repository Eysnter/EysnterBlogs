/** Device-local interaction preferences. Persist only bounded local values. */
export type ChatSendMode="enter"|"ctrl-enter";
export type ChatThreadMode="panel"|"modal";
export interface ChatPreferences {sendMode:ChatSendMode;mentionSound:boolean;threadMode:ChatThreadMode;newMessageSound:boolean;doNotDisturb:boolean;autoLoadImages:boolean}
type PrefStore=Pick<Storage,"getItem"|"setItem">;
export const CHAT_PREFERENCES_KEY="eysnter-chat-interaction-v1";
export const CHAT_PREFERENCES_EVENT="chat-interaction-preferences";
export const DEFAULT_CHAT_PREFERENCES:Readonly<ChatPreferences>=Object.freeze({sendMode:"enter",mentionSound:false,threadMode:"panel",newMessageSound:false,doNotDisturb:false,autoLoadImages:true});
let memory:ChatPreferences={...DEFAULT_CHAT_PREFERENCES};
const storageFallbacks=new WeakMap<PrefStore,ChatPreferences>();
function browserStore():PrefStore|null{try{return typeof window==="undefined"?null:window.localStorage}catch{return null}}
export function normalizeChatPreferences(value:unknown):ChatPreferences{
 const input=value&&typeof value==="object"?value as Partial<ChatPreferences>:{};
 return {sendMode:input.sendMode==="ctrl-enter"?"ctrl-enter":"enter",mentionSound:input.mentionSound===true,threadMode:input.threadMode==="modal"?"modal":"panel",newMessageSound:input.newMessageSound===true,doNotDisturb:input.doNotDisturb===true,autoLoadImages:input.autoLoadImages!==false};
}
export function readChatPreferences(store:PrefStore|null=browserStore()):ChatPreferences{
 if(!store)return {...memory};
 const transient=storageFallbacks.get(store);if(transient)return {...transient};
 try{
  const raw=store.getItem(CHAT_PREFERENCES_KEY);
  if(!raw)return {...DEFAULT_CHAT_PREFERENCES};
  try{return normalizeChatPreferences(JSON.parse(raw))}catch{return {...DEFAULT_CHAT_PREFERENCES}}
 }catch{return {...memory}}
}
export function writeChatPreference<K extends keyof ChatPreferences>(key:K,value:ChatPreferences[K],store:PrefStore|null=browserStore()):ChatPreferences{
 const next=normalizeChatPreferences({...readChatPreferences(store),[key]:value});
 memory=next;
 try{if(store){store.setItem(CHAT_PREFERENCES_KEY,JSON.stringify(next));storageFallbacks.delete(store)}}catch{if(store)storageFallbacks.set(store,next)}
 if(typeof window!=="undefined")window.dispatchEvent(new Event(CHAT_PREFERENCES_EVENT));
 return {...next};
}
export const CHAT_MESSAGE_SIZES=[12,13,14,15,16,17,18] as const;
export type ChatMessageSize="small"|"medium"|"large"|typeof CHAT_MESSAGE_SIZES[number];
export function normalizeChatMessageSize(value:unknown):ChatMessageSize{
 return value==="small"||value==="large"||value==="medium"||CHAT_MESSAGE_SIZES.some(size=>size===value)?value as ChatMessageSize:"medium";
}
/** Loading the image is a network request, not merely a visibility decision. */
export function shouldLoadChatAttachment(kind:string|undefined,autoLoadImages:boolean,inViewport:boolean,explicit:boolean):boolean{
 return explicit||inViewport&&(autoLoadImages||kind!==undefined&&kind!=="image"&&kind!=="sticker");
}
export function allowChatLiveNotice(preferences:ChatPreferences=readChatPreferences()):boolean{return !preferences.doNotDisturb;}
type ComposeKeyEvent={key:string;ctrlKey?:boolean;shiftKey?:boolean;metaKey?:boolean;altKey?:boolean;repeat?:boolean;defaultPrevented?:boolean;isComposing?:boolean;keyCode?:number;nativeEvent?:{isComposing?:boolean;keyCode?:number}};
export function shouldSendChatMessage(mode:ChatSendMode,event:ComposeKeyEvent):boolean{
 if(event.key!=="Enter"||event.defaultPrevented||event.repeat||event.isComposing||event.nativeEvent?.isComposing||event.keyCode===229||event.nativeEvent?.keyCode===229||event.shiftKey||event.altKey||event.metaKey)return false;
 return mode==="ctrl-enter"?event.ctrlKey===true:event.ctrlKey!==true;
}
export const CHAT_THREAD_MOBILE_QUERY="(max-width: 767px)";
export function effectiveChatThreadMode(mode:ChatThreadMode,mobile:boolean):ChatThreadMode{return mobile?"modal":mode;}
type MessageAddress={id:number;room_id:number;author:{id:number};mention_ids?:number[];addressed_ids?:number[];reply_to_id?:number|null;thread_root_id?:number|null;retracted_at?:string|null};
const positive=(id:unknown):id is number=>typeof id==="number"&&Number.isSafeInteger(id)&&id>0;
export function isAddressedChatMessage(message:MessageAddress,selfId:number,known:readonly MessageAddress[]=[]):boolean{
 if(!positive(selfId)||!positive(message.author?.id)||!positive(message.room_id)||message.author.id===selfId||message.retracted_at)return false;
   if(Array.isArray(message.addressed_ids))return message.addressed_ids.includes(selfId);
 if(message.mention_ids?.includes(selfId))return true;
 const parentIds=[message.reply_to_id,message.thread_root_id].filter(positive);
 return known.some(parent=>parent.room_id===message.room_id&&parent.author.id===selfId&&!parent.retracted_at&&parentIds.includes(parent.id));
}
export interface MentionSoundNotice {roomId:number;messageId:number;own?:boolean;mention?:boolean;reply?:boolean}
function createSoundNotifier(enabled:(notice:MentionSoundNotice)=>boolean,play:()=>Promise<boolean>,now:()=>number){
 const recent=new Set<string>();
 let lastAt=-Infinity;
 return async(notice:MentionSoundNotice):Promise<boolean>=>{
  if(!enabled(notice)||notice.own||!positive(notice.roomId)||!positive(notice.messageId))return false;
  const key=notice.roomId+":"+notice.messageId;
  if(recent.has(key))return false;
  recent.add(key);if(recent.size>512)recent.delete(recent.values().next().value!);
  const stamp=now();if(stamp-lastAt<1200)return false;
  lastAt=stamp;
  try{return await play()}catch{return false}
 };
}
export function createMentionSoundNotifier(enabled:()=>boolean,play:()=>Promise<boolean>,now:()=>number=Date.now){
 return createSoundNotifier(notice=>enabled()&&Boolean(notice.mention||notice.reply),play,now);
}
export function createLiveChatSoundNotifier(preferences:()=>ChatPreferences,play:()=>Promise<boolean>,now:()=>number=Date.now){
 return createSoundNotifier(notice=>{const p=preferences();return !p.doNotDisturb&&(p.newMessageSound||p.mentionSound&&Boolean(notice.mention||notice.reply));},play,now);
}
let audioContext:AudioContext|undefined;
/** Unlock only from an explicit user gesture (setting switch, audition, pointer/key). */
export async function armMentionSound():Promise<boolean>{
 if(typeof window==="undefined")return false;
 try{
  const Ctor=window.AudioContext||(window as typeof window&{webkitAudioContext?:typeof AudioContext}).webkitAudioContext;
  if(!Ctor)return false;
  if(!audioContext||audioContext.state==="closed")audioContext=new Ctor();
  if(audioContext.state!=="running"){
   const ctx=audioContext;
   let timeout:ReturnType<typeof setTimeout>|undefined;
   try{await Promise.race([ctx.resume(),new Promise<void>(resolve=>{timeout=setTimeout(resolve,1200)})])}finally{if(timeout!==undefined)clearTimeout(timeout)}
  }
  return audioContext.state==="running";
 }catch{return false}
}
function playMentionTone():boolean{
 const ctx=audioContext;if(!ctx||ctx.state!=="running")return false;
 try{
  // Quiet, short synthesized interface ping; no asset, playback tracking or network.
  const tone=ctx.createOscillator(),level=ctx.createGain();
  const t=ctx.currentTime+.01;
  tone.type="sine";tone.frequency.setValueAtTime(760,t);
  level.gain.setValueAtTime(.0001,t);level.gain.exponentialRampToValueAtTime(.045,t+.018);level.gain.exponentialRampToValueAtTime(.0001,t+.14);
  tone.connect(level);level.connect(ctx.destination);
  tone.onended=()=>{tone.disconnect();level.disconnect()};
  tone.start(t);tone.stop(t+.15);return true;
 }catch{return false}
}
/** Explicit audition works even while the automatic mention switch is off. */
export async function previewMentionSound():Promise<boolean>{return await armMentionSound()&&playMentionTone()}
/** Never resumes/creates audio in response to an unsolicited inbound message. */
export const notifyMessageSound=createLiveChatSoundNotifier(readChatPreferences,async()=>playMentionTone());
export const notifyMentionSound=notifyMessageSound; // legacy caller shares the same deduplication