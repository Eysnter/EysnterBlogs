import {ChatApi,ChatApiError,type ChatSession} from "./chat-api";
import {readWalineToken,clearWalineUser,walineFingerprint,canRestoreWaline} from "./chat-waline-session";
/** The provider credential is verified by the backend; fingerprint is browser correlation only, never authorization. */
export async function exchangeWalineMember(api:ChatApi,token:string,guest?:ChatSession|null,signal?:AbortSignal):Promise<ChatSession>{
 const proof=guest?.identity.role==="guest"&&guest.guest_verified?guest.token:undefined;
 const next=await api.accountWaline(token,proof,signal);
 if(next?.identity?.role!=="member"||next.provider!=="waline"||!next.token||!Number.isFinite(Date.parse(next.expires_at))||Date.parse(next.expires_at)<=Date.now())throw new Error("未能验证为正式 Waline 岛民。");
 const fingerprint=await walineFingerprint(token);
 return {...next,...fingerprint?{waline_token_fingerprint:fingerprint}:{}};
}
/** Restore a signed-in Waline account without a guest binding. Explicit upgrade alone may send guest proof. */
const pending=new Map<string,Promise<ChatSession>>();
export async function restoreStoredWaline(api:ChatApi,signal?:AbortSignal):Promise<ChatSession|null>{
 const token=readWalineToken();if(!token||!await canRestoreWaline(token))return null;
 try{if(signal?.aborted)return null;const key=api.base+"\n"+token;let request=pending.get(key);if(!request){request=exchangeWalineMember(api,token).finally(()=>pending.delete(key));pending.set(key,request)}const next=await request;return !signal?.aborted&&readWalineToken()===token&&await canRestoreWaline(token)?next:null}
 catch(e){if(!signal?.aborted&&e instanceof ChatApiError&&e.status===401){clearWalineUser(token);return null}throw e}
}
export async function walineMatchesSession(token:string,session:ChatSession):Promise<boolean>{
 if(session.provider!=="waline")return false;
 if(!session.waline_token_fingerprint)return true; // legacy member: correlate only on explicit credential deletion
 return session.waline_token_fingerprint===await walineFingerprint(token);
}