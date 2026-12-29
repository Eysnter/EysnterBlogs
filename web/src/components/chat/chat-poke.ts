/** Local ephemeral interaction: never creates a message or network request outside the authenticated room socket. */
import {readChatPreferences} from "./chat-preferences.ts";

export type ChatPokeTarget={id:number;nickname:string;source?:string|null};
export type ChatPokeIncoming={type:"poke";room_id:number;target_id:number;sender_id:number;sender_name:string;event_id:string};
export type ChatPokeResult={type:"poke_result";room_id:number;target_id:number|null;request_id:string;ok:boolean;code?:string;message?:string};
const validId=(id:unknown):id is number=>typeof id==="number"&&Number.isInteger(id)&&id>0&&id<=2_147_483_647;
const validUUID=(id:unknown):id is string=>typeof id==="string"&&/^[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}$/i.test(id);
const name=(value:unknown)=>typeof value==="string"?value.replace(/[\u0000-\u001f\u007f]/g," ").trim().slice(0,40):"";
export function canPokeTarget(selfId:number|undefined,target:ChatPokeTarget|undefined,online:boolean):boolean{
 return !!target&&validId(selfId)&&validId(target.id)&&target.id!==selfId&&online&&(target.source===undefined||target.source===null||target.source==="local");
}
type Store=Pick<Storage,"getItem"|"setItem">;
export const CHAT_POKE_SOUND_KEY="eysnter-chat-poke-sound-v1";
const browserStore=():Store|null=>{try{return typeof window==="undefined"?null:window.localStorage}catch{return null}};
let memorySound=false;
export function readPokeSound(store:Store|null=browserStore()):boolean{try{return store?store.getItem(CHAT_POKE_SOUND_KEY)==="1":memorySound}catch{return memorySound}}
export function writePokeSound(enabled:boolean,store:Store|null=browserStore()):boolean{
 memorySound=enabled;try{store?.setItem(CHAT_POKE_SOUND_KEY,enabled?"1":"0")}catch{}
 if(typeof window!=="undefined")window.dispatchEvent(new Event("chat-poke-sound"));return enabled;
}
let audio:AudioContext|undefined;
export async function armPokeTone():Promise<boolean>{
 if(typeof window==="undefined")return false;
 try{
  const Ctor=window.AudioContext||(window as typeof window&{webkitAudioContext?:typeof AudioContext}).webkitAudioContext;if(!Ctor)return false;
  if(!audio||audio.state==="closed")audio=new Ctor();
  if(audio.state!=="running"){let timer:ReturnType<typeof setTimeout>|undefined;try{await Promise.race([audio.resume(),new Promise<void>(r=>{timer=setTimeout(r,1200)})])}finally{if(timer!==undefined)clearTimeout(timer)}}
  return audio.state==="running";
 }catch{return false}
}
function playPokeTone(force=false):boolean{
 // Incoming socket events never create/resume an audio context or bypass autoplay.
 if(!audio||audio.state!=="running"||!force&&(!readPokeSound()||typeof document==="undefined"||document.hidden||readChatPreferences().doNotDisturb))return false;
 try{
  const at=audio.currentTime;
  for(const [freq,delay] of [[470,0],[600,.08]]){
   const osc=audio.createOscillator(),gain=audio.createGain();osc.type="sine";osc.frequency.value=freq;gain.gain.setValueAtTime(0,at+delay);gain.gain.linearRampToValueAtTime(.035,at+delay+.012);gain.gain.exponentialRampToValueAtTime(.0001,at+delay+.105);osc.connect(gain);gain.connect(audio.destination);osc.start(at+delay);osc.stop(at+delay+.12);osc.onended=()=>{osc.disconnect();gain.disconnect()};
  }
  return true;
 }catch{return false}
}
export async function previewPokeTone(){return await armPokeTone()&&playPokeTone(true)}
/** Mount once per chat entry; unlock only after a real pointer/key gesture if opted in. */
export function installPokeAudioUnlock(){
 if(typeof window==="undefined")return ()=>{};
 let arming=false;
 const unlock=()=>{if(!readPokeSound()||arming||audio?.state==="running")return;arming=true;void armPokeTone().finally(()=>{arming=false})};
 window.addEventListener("pointerdown",unlock,true);window.addEventListener("keydown",unlock,true);
 return ()=>{window.removeEventListener("pointerdown",unlock,true);window.removeEventListener("keydown",unlock,true)};
}

type Notice=(text:string)=>void;
type PokeOptions={id:()=>string|undefined;now:()=>number;allowNotice:()=>boolean;sound:()=>unknown};
type PokeRequest={socket:Pick<WebSocket,"readyState"|"send">|null|undefined;ready:boolean;roomId:number;selfId:number|undefined;target:ChatPokeTarget;online:boolean;notice:Notice};
const errorLabels:Record<string,string>={rate_limit:"拍一拍过于频繁，稍等再试。",poke_unavailable:"这位茶友暂时无法接收拍一拍。",poke_self:"不能拍一拍自己。",muted:"当前账号处于禁言状态，不能拍一拍。",read_only:"当前房间仅开放阅读。",guest_email_required:"请先验证访客邮箱。",poke_room_changed:"房间已切换，请重新选择茶友。"};
export function createChatPokeController(options:Partial<PokeOptions>={}){
 const {id=()=>globalThis.crypto?.randomUUID?.(),now=Date.now,allowNotice=()=>!readChatPreferences().doNotDisturb,sound=()=>playPokeTone()}=options;
 const pending=new Map<string,{roomId:number;selfId:number;targetId:number;targetName:string;until:number}>();
 const seen=new Set<string>();
 function trim(){const stamp=now();for(const [key,value] of pending){if(value.until<=stamp)pending.delete(key)}}
 function request(args:PokeRequest):boolean{
  trim();const {roomId,selfId,target,online,socket,ready,notice}=args;
  if(!validId(roomId)||!validId(selfId)||!canPokeTarget(selfId,target,online)){notice("只能拍一拍本房间在线的本站茶友。");return false}
  if(!ready||socket?.readyState!==1){notice("实时连接未就绪，请稍后再试。");return false}
  if([...pending.values()].some(p=>p.roomId===roomId&&p.selfId===selfId&&p.targetId===target.id)){notice("正在等待拍一拍的结果。");return false}
  const requestId=id();if(!validUUID(requestId)||pending.size>=16){notice("暂时无法发起拍一拍，请稍后再试。");return false}
  pending.set(requestId,{roomId,selfId,targetId:target.id,targetName:name(target.nickname)||"茶友",until:now()+8000});
  try{socket.send(JSON.stringify({type:"poke",room_id:roomId,target_id:target.id,request_id:requestId}));return true}catch{pending.delete(requestId);notice("拍一拍未发出，请稍后再试。");return false}
 }
 function handle(raw:unknown,roomId:number,selfId:number|undefined,notice:Notice,allowSender:(id:number)=>boolean=()=>true):boolean{
  if(!raw||typeof raw!=="object")return false;const event=raw as Record<string,unknown>;
  if(event.type!=="poke"&&event.type!=="poke_result")return false;
  trim();
  if(!validId(roomId)||!validId(selfId)||event.room_id!==roomId)return true;
  if(event.type==="poke_result"){
   if(!validUUID(event.request_id)||typeof event.ok!=="boolean")return true;
   const record=pending.get(event.request_id);
   if(!record||record.roomId!==roomId||record.selfId!==selfId||event.target_id!==record.targetId)return true;
   pending.delete(event.request_id);
   notice(event.ok?"已拍了拍 "+record.targetName:typeof event.code==="string"&&Object.hasOwn(errorLabels,event.code)?errorLabels[event.code]:"拍一拍没有完成，请稍后再试。");
   return true;
  }
  if(event.target_id!==selfId||!validId(event.sender_id)||event.sender_id===selfId||!validUUID(event.event_id)||!name(event.sender_name))return true;
  const dedupe=roomId+":"+selfId+":"+event.event_id;
  if(seen.has(dedupe))return true;seen.add(dedupe);if(seen.size>256)seen.delete(seen.values().next().value!);
  if(!allowNotice()||!allowSender(event.sender_id))return true;
  notice(name(event.sender_name)+" 拍了拍你");
  try{void sound()}catch{}
  return true;
 }
 return {request,handle,clear:()=>{pending.clear();seen.clear()}};
}