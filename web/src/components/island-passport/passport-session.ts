import {useEffect,useSyncExternalStore} from "react";
import {ChatApi,ChatApiError,readMemberSession,readTemporaryChatSession,saveChatSession,clearChatSession,rememberedGuestDevice,forgetGuestDevice,MEMBER_SESSION_KEY,MEMBER_SESSION_EVENT,rememberGuestNickname,type ChatSession,type ChatIdentity} from "@components/chat/chat-api";
import {exchangeWalineMember,restoreStoredWaline,walineMatchesSession} from "@components/chat/chat-shared-auth";
import {clearWalineUser,observeWalineCredential,readWalineToken,blockWalineRestore} from "@components/chat/chat-waline-session";
export type PassportKind="verified_guest"|"waline"|"member";
export type PassportProfile={identity:ChatIdentity;kind:PassportKind;verified_email:boolean;website_name:string|null;website_url:string|null;status:string;bio:string;availability?:string;avatar_animal:string|null;avatar_source:"animal"|"upload"|"provider"|null};
export type PassportPatch={nickname:string;website_name:string|null;website_url:string|null;status:string;bio:string;avatar_animal?:string|null};
export type PassportState={phase:"loading"|"anonymous"|"ready"|"error";session:ChatSession|null;profile:PassportProfile|null;error:string};
export const passportApi=new ChatApi();
const initial:PassportState={phase:"loading",session:null,profile:null,error:""};
let state=initial,started=false,revision=0,ownChange=false;
const listeners=new Set<()=>void>();
function set(next:PassportState){state=next;listeners.forEach(fn=>fn())}
function subscribe(fn:()=>void){listeners.add(fn);return()=>{listeners.delete(fn)}}
function accepted(s:ChatSession|null|undefined):s is ChatSession{return !!s&&(s.identity.role==="member"||s.identity.role==="guest"&&s.guest_verified===true)}
function selected(){return readMemberSession()||(()=>{const s=readTemporaryChatSession();return accepted(s)?s:null})()}
function checked(value:PassportProfile,session:ChatSession):PassportProfile{
 if(!value?.identity||value.identity.id!==session.identity.id||value.identity.role!==session.identity.role||!accepted({...session,identity:value.identity})||!["waline","member","verified_guest"].includes(value.kind)||session.identity.role==="guest"&&(value.kind!=="verified_guest"||!value.verified_email)||session.identity.role==="member"&&value.kind==="verified_guest")throw Error("未能验证岛民身份，请重新登录。");return value
}
function commit(session:ChatSession,profile:PassportProfile){
 const next={...session,identity:profile.identity};
 ownChange=true;try{if(!saveChatSession(next))throw Error("浏览器阻止保存本网站登录，请检查存储设置。")}finally{ownChange=false}
 set({phase:"ready",session:next,profile,error:""});return next
}
function anonymous(){set({phase:"anonymous",session:null,profile:null,error:""})}
function message(e:unknown){return e instanceof Error?e.message:"暂时无法连接岛民服务，请稍后重试。"}
function expired(e:unknown){return e instanceof ChatApiError&&[401,403].includes(e.status)}
async function get(session:ChatSession,signal?:AbortSignal){return checked(await passportApi.request<PassportProfile>("/passport/me",session.token,{signal}),session)}
export async function refreshPassport(preferWaline=false){
 const rev=++revision;let session=selected();
 // Same valid session may revalidate without destroying forms or dismissing the navigation menu.
 // A changed/expired session always clears the previously visible identity before validation.
 if(state.phase!=="ready"||!session||state.session?.token!==session.token)set({...initial});
 try{
  if(preferWaline&&session?.identity.role!=="guest"){const restored=await restoreStoredWaline(passportApi);if(rev!==revision)return;if(restored)session=restored}
  if(!session&&rememberedGuestDevice()){try{const restored=await passportApi.guestRefresh();if(rev!==revision)return;if(accepted(restored))session=restored}catch(e){if(rev!==revision)return;if(expired(e))forgetGuestDevice();else throw e}}
  if(rev!==revision)return;
  if(!accepted(session)){const restored=await restoreStoredWaline(passportApi);if(rev!==revision)return;if(!restored){anonymous();return}session=restored}
  const profile=await get(session);if(rev!==revision)return;commit(session,profile)
 }catch(e){
  if(rev!==revision)return;
  if(expired(e)&&session){
   ownChange=true;try{clearChatSession(session);if(session.identity.role==="guest")forgetGuestDevice()}finally{ownChange=false}
   // A previously remembered guest or a newer session may still be available.
   if(session.identity.role==="member"){const next=selected();if(next?next.token!==session.token:rememberedGuestDevice()){await refreshPassport();return}const restored=await restoreStoredWaline(passportApi).catch(()=>null);if(rev!==revision)return;if(restored){const profile=await get(restored);if(rev!==revision)return;commit(restored,profile);return}}
   anonymous()
  }else set({phase:"error",session:null,profile:null,error:message(e)})
 }
}
function start(){if(started)return;started=true;void refreshPassport();
 const sync=()=>{if(!ownChange)void refreshPassport()};
 window.addEventListener(MEMBER_SESSION_EVENT,sync);
 observeWalineCredential((next,old)=>{if(ownChange)return;void (async()=>{
  const current=selected();
  if(!next&&old&&current?.provider==="waline"&&await walineMatchesSession(old,current)&&!readWalineToken()&&selected()?.token===current.token){++revision;ownChange=true;try{clearChatSession(current);forgetGuestDevice()}finally{ownChange=false}anonymous();void passportApi.accountLogout(current.token).catch(()=>{});return}
  if(!next||current?.identity.role==="guest")return;
  if(current?.waline_token_fingerprint&&await walineMatchesSession(next,current))return;
  await refreshPassport(true);
 })()});
 window.addEventListener("storage",e=>{if(e.key===MEMBER_SESSION_KEY||e.key==="eysnter-chat-guest-device-v1"||e.key===null)sync()});
 window.addEventListener("focus",()=>{if(state.phase==="ready"&&state.session&&Date.parse(state.session.expires_at)<=Date.now())sync()})
}
/** Read-only observer for managed non-React comment runtime. */
export function observePassport(listener:(value:PassportState)=>void){const unsubscribe=subscribe(()=>listener(state));start();listener(state);return unsubscribe}
export function usePassport(preview=false){const s=useSyncExternalStore(subscribe,()=>preview?initial:state,()=>initial);useEffect(()=>{if(!preview)start()},[preview]);return s}
export async function loginPassportWaline(token:string){
 const current=selected();
 const next=await exchangeWalineMember(passportApi,token,current?.guest_verified?current:null);
 if(selected()?.token!==current?.token)throw Error("登录身份已变化，请重新操作。");
 const result=await acceptPassport(next);if(next.guest_upgraded)forgetGuestDevice();return result;
}
export async function acceptPassport(session:ChatSession){
 if(!accepted(session))throw Error("仅已验证的访客和正式岛民可以领取通行证。");
 const rev=++revision,profile=await get(session);if(rev!==revision)throw Error("登录状态已变化，请重新登录。");
 if(session.identity.role==="guest")rememberGuestNickname(session.identity.nickname);
 return commit(session,profile)
}
export async function updatePassport(patch:PassportPatch){
 const current=state.session;if(state.phase!=="ready"||!accepted(current))throw Error("请先登录岛民通行证。");
 const profile=checked(await passportApi.request<PassportProfile>("/passport/me",current.token,{method:"PATCH",headers:{"Content-Type":"application/json"},body:JSON.stringify(patch)}),current);
 if(state.session?.token!==current.token||selected()?.token!==current.token)throw Error("登录会话已变更，未覆盖当前资料。");
 // A same-token refresh is not an identity change. The authoritative PATCH response
 // supersedes any earlier GET still in flight so a saved profile cannot be reverted.
 ++revision;commit(current,profile);return profile
}
export async function logoutPassport(){
 const current=state.session;if(!accepted(current))return;const providerToken=readWalineToken();
 try{const r=current.identity.role==="guest"?await passportApi.guestLogout(current.token):await passportApi.accountLogout(current.token);if(!r.ok)throw Error("服务端尚未确认退出，请重试。")}catch(e){if(!expired(e))throw e}
 if(state.session?.token!==current.token)return;
 // A remembered guest cookie may predate a member login. Do not silently
 // resurrect that old visitor on the next page after a site-level logout.
 if(current.identity.role==="member"&&rememberedGuestDevice()){
  try{await passportApi.guestLogout()}catch{/* Member session was revoked; remove the device hint regardless. */}
 }
 if(state.session?.token!==current.token)return;
 const matchingProvider=providerToken&&current.provider==="waline"&&await walineMatchesSession(providerToken,current);if(state.session?.token!==current.token)return;if(current.provider==="waline")await blockWalineRestore(providerToken);if(state.session?.token!==current.token)return;
 ++revision;ownChange=true;
 try{if(matchingProvider)clearWalineUser(providerToken);clearChatSession(current);forgetGuestDevice()}finally{ownChange=false}
 anonymous()
}
