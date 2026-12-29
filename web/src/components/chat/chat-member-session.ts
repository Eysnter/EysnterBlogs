import type {ChatSession} from "./chat-api";
export const MEMBER_SESSION_KEY="eysnter-member-session-v1";
const TEMP_SESSION_KEY="eysnter-chat-session-v1";
export const GUEST_DEVICE_HINT="eysnter-chat-guest-device-v1";
export function rememberedGuestDevice(){try{return localStorage.getItem(GUEST_DEVICE_HINT)==="1"}catch{return false}}
export function forgetGuestDevice(){try{if(localStorage.getItem(GUEST_DEVICE_HINT)!==null){localStorage.removeItem(GUEST_DEVICE_HINT);broadcastMember()}}catch{}}
export const MEMBER_SESSION_EVENT="eysnter-member-session-change";
export const GUEST_NICKNAME_KEY="eysnter-guest-nickname-v1";
const TOKEN=/^[A-Za-z0-9._~+/=-]{1,2048}$/;
function parsed(store:Storage,key:string):unknown{try{return JSON.parse(store.getItem(key)||"null")}catch{return null}}
function valid(value:unknown):ChatSession|null{
 const s=value as ChatSession|null;return s&&typeof s.token==="string"&&TOKEN.test(s.token)&&typeof s.identity?.id==="number"&&Number.isSafeInteger(s.identity.id)&&s.identity.id>0&&typeof s.identity.nickname==="string"&&typeof s.identity.role==="string"&&Number.isFinite(Date.parse(s.expires_at))&&Date.parse(s.expires_at)>Date.now()?s:null;
}
export function readMemberSession():ChatSession|null{if(typeof localStorage==="undefined")return null;try{const s=valid(parsed(localStorage,MEMBER_SESSION_KEY));return s?.identity.role==="member"?s:null}catch{return null}}
export function readTemporaryChatSession():ChatSession|null{if(typeof sessionStorage==="undefined")return null;try{const s=valid(parsed(sessionStorage,TEMP_SESSION_KEY));return s&&["guest","admin","owner","moderator"].includes(s.identity.role)?s:null}catch{return null}}
export function readChatSession():ChatSession|null{const temp=readTemporaryChatSession();return temp&&temp.identity.role!=="guest"?temp:readMemberSession()||temp}
function broadcastMember(){try{window.dispatchEvent(new Event(MEMBER_SESSION_EVENT))}catch{}}
export function saveChatSession(session:ChatSession):boolean{
 const s=valid(session);if(!s)return false;
 try{
  if(s.identity.role==="member"){const before=localStorage.getItem(MEMBER_SESSION_KEY),next=JSON.stringify(s);localStorage.setItem(MEMBER_SESSION_KEY,next);const temp=readTemporaryChatSession();if(temp?.identity.role==="guest")sessionStorage.removeItem(TEMP_SESSION_KEY);if(before!==next)broadcastMember();return true}
  if(!["guest","admin","owner","moderator"].includes(s.identity.role))return false;
  sessionStorage.setItem(TEMP_SESSION_KEY,JSON.stringify(s));if(s.identity.role==="guest"&&s.guest_verified){try{if(localStorage.getItem(GUEST_DEVICE_HINT)!=="1"){localStorage.setItem(GUEST_DEVICE_HINT,"1");broadcastMember()}}catch{}}return true;
 }catch{return false}
}
/** A stale logout/expiry must never remove a different member logged in in another tab. */
export function clearChatSession(session:ChatSession|null):boolean{
 if(!session)return false;
 try{
  const member=session.identity.role==="member",store=member?localStorage:sessionStorage,key=member?MEMBER_SESSION_KEY:TEMP_SESSION_KEY;
  const old=parsed(store,key) as ChatSession|null;if(old?.token!==session.token)return false;store.removeItem(key);if(member)broadcastMember();return true;
 }catch{return false}
}
function cleanNick(value:unknown){return typeof value==="string"?value.replace(/[\u0000-\u001f\u007f]/g,"").trim().slice(0,40):""}
export function readGuestNickname(){
 if(typeof localStorage==="undefined")return "";
 try{const stored=cleanNick(localStorage.getItem(GUEST_NICKNAME_KEY));if(stored)return stored;
  for(const key of ["eysnter_nc_visitor","eysnter_comment_visitor_v1"]){const candidate=parsed(localStorage,key) as {nickname?:unknown;name?:unknown}|null;const nick=cleanNick(candidate?.nickname??candidate?.name);if(nick)return nick}
 }catch{}
 return "";
}
export function rememberGuestNickname(nick:string){try{const value=cleanNick(nick);if(value)localStorage.setItem(GUEST_NICKNAME_KEY,value)}catch{}}


