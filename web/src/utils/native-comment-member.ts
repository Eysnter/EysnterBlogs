/** Shared native comment identity state. Do not read chat guest/owner sessions or plugin credentials. */
export const MEMBER_SESSION_KEY="eysnter-member-session-v1";
const SESSION_CHANGE="eysnter-member-session-change";
export type CommentMember={nickname:string;avatar_url:string};
export type MemberState={kind:"anonymous";notice?:string;rejectedToken?:string}|{kind:"checking";token:string}|{kind:"member";token:string;profile:CommentMember}|{kind:"error";token:string;notice:string};
export function commentMemberToken():string|null{
 try{const s=JSON.parse(localStorage.getItem(MEMBER_SESSION_KEY)||"null");
  return s?.identity?.role==="member"&&typeof s.token==="string"&&/^eychat_[A-Za-z0-9_-]{43}$/.test(s.token)&&Date.parse(s.expires_at)>Date.now()?s.token:null
 }catch{return null}
}
export function savedGuestNickname():string{
 try{return (localStorage.getItem("eysnter-guest-nickname-v1")||"").trim().slice(0,40)}catch{return ""}
}
export async function verifyCommentMember(token:string,signal:AbortSignal):Promise<MemberState>{
 try{
  const response=await fetch("/api/comments-identity/",{headers:{Authorization:"Bearer "+token},cache:"no-store",credentials:"same-origin",redirect:"error",signal});
  if(response.status===401)return {kind:"anonymous",rejectedToken:token,notice:"正式账号已失效，请重新登录或填写匿名资料。"};
  if(!response.ok)throw Error("verification failed");
  const profile=await response.json() as CommentMember;
  if(typeof profile.nickname!=="string"||!profile.nickname||typeof profile.avatar_url!=="string")throw Error("invalid profile");
  return {kind:"member",token,profile};
 }catch(e){
  if(signal.aborted)throw e;
  return {kind:"error",token,notice:"暂时无法验证正式账号，请重试或前往聊天室退出。"};
 }
}
export function subscribeCommentMemberChanges(callback:()=>void){
 const storage=(e:StorageEvent)=>{if(e.key===MEMBER_SESSION_KEY||e.key===null)callback()};
 window.addEventListener("storage",storage);window.addEventListener(SESSION_CHANGE,callback);window.addEventListener("pageshow",callback);
 return()=>{window.removeEventListener("storage",storage);window.removeEventListener(SESSION_CHANGE,callback);window.removeEventListener("pageshow",callback)}
}

