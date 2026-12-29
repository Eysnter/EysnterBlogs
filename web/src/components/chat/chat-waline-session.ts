/** Shared with our managed Waline client only, isolated from external Waline providers. */
export const WALINE_USER_KEY="EYSNTER_WALINE_USER";
const WALINE_LOGOUT_KEY="EYSNTER_WALINE_LOGOUT";
export const WALINE_SESSION_EVENT="eysnter-waline-session-change";
const TOKEN=/^[A-Za-z0-9._~+/=-]{1,2048}$/;
const isToken=(value:unknown):value is string=>typeof value==="string"&&TOKEN.test(value);
export function readWalineUser(storage?:Pick<Storage,"getItem">):Record<string,unknown>|null{
 try{const raw=(storage??localStorage).getItem(WALINE_USER_KEY);const user=JSON.parse(raw||"null");return user&&typeof user==="object"&&isToken(user.token)?user:null}catch{return null}
}
/** A display-only hint. It is never an authentication credential or a source of account permissions. */
export const WALINE_LAST_ACCOUNT_KEY="EYSNTER_WALINE_LAST_ACCOUNT_V1";
export type LastWalineAccount={id:string;name:string;server:string|null;rememberedAt:number};
type LastAccountStorage=Pick<Storage,"getItem"|"setItem"|"removeItem">;
const LAST_ACCOUNT_TTL=30*24*60*60*1000;
export function walineAccountId(user:Record<string,unknown>|null|undefined):string|null{
 const id=user?.objectId;
 const value=typeof id==="number"&&Number.isSafeInteger(id)?String(id):typeof id==="string"?id:"";
 return /^[A-Za-z0-9._-]{1,128}$/.test(value)?value:null
}
function lastAccountName(value:unknown):string{
 if(typeof value!=="string")return "上次登录账号";
 const name=value.replace(/[\u0000-\u001f\u007f]/g,"").trim().slice(0,64);
 return name&&!name.includes("@")?name:"上次登录账号"
}
export function readWalineLastAccount(server?:string,storage?:Pick<Storage,"getItem">):LastWalineAccount|null{
 try{
  const value=JSON.parse((storage??localStorage).getItem(WALINE_LAST_ACCOUNT_KEY)||"null");
  const id=walineAccountId({objectId:value?.id});
  if(!id||!Number.isFinite(value.rememberedAt)||value.rememberedAt>Date.now()+300000||Date.now()-value.rememberedAt>LAST_ACCOUNT_TTL)return null;
  const scope=typeof value.server==="string"?value.server:null;
  if(scope&&server&&scope!==server)return null;
  return {id,name:lastAccountName(value.name),server:scope,rememberedAt:value.rememberedAt}
 }catch{return null}
}
export function rememberWalineLastAccount(user:Record<string,unknown>,server?:string,storage?:LastAccountStorage):boolean{
 const id=walineAccountId(user);if(!id)return false;
 try{
  const target=storage??localStorage,old=readWalineLastAccount(undefined,target);
  const hint:LastWalineAccount={id,name:lastAccountName(user.display_name),server:server||(old?.id===id?old.server:null),rememberedAt:Date.now()};
  target.setItem(WALINE_LAST_ACCOUNT_KEY,JSON.stringify(hint));return true
 }catch{return false}
}
export function forgetWalineLastAccount(storage?:Pick<Storage,"removeItem">){try{(storage??localStorage).removeItem(WALINE_LAST_ACCOUNT_KEY)}catch{}}

export function storeWalineUser(user:Record<string,unknown>,server?:string){
 // Only official userInfo fields; no arbitrary messages, URLs or native bearer.
 try{const safe:Record<string,unknown>={token:user.token};if(!isToken(user.token))return false;
 for(const field of ["display_name","email","url","avatar","type","label","github","mailMd5"]){const value=user[field];if(typeof value==="string"&&value.length<=2048)safe[field]=value}
 if(typeof user.objectId==="string"&&user.objectId.length<=128||typeof user.objectId==="number"&&Number.isSafeInteger(user.objectId))safe.objectId=user.objectId;
 if(typeof user.remember==="boolean")safe.remember=user.remember;
 localStorage.removeItem(WALINE_LOGOUT_KEY);
 const before=localStorage.getItem(WALINE_USER_KEY),after=JSON.stringify(safe);if(before!==after){localStorage.setItem(WALINE_USER_KEY,after);emitWalineChange(before,after)}rememberWalineLastAccount(safe,server);return true}catch{return false}
}
export function resolveWalineURL(input:string,page:string):URL|null{
 try{if(/[\u0000-\u0020\\]/.test(input)||input.startsWith("//"))return null;
 const base=new URL(page),url=new URL(input,base);
 if(url.username||url.password||url.search||url.hash||!["http:","https:"].includes(url.protocol))return null;
 if(url.protocol==="http:"&&!["127.0.0.1","localhost","[::1]"].includes(url.hostname))return null;
 if(input.startsWith("/")&&url.origin!==base.origin)return null;
 return url}catch{return null}
}
export function acceptWalinePopup(event:Pick<MessageEvent,"origin"|"source"|"data">,popup:Window,origin:string):Record<string,unknown>|null{
 if(event.source!==popup||event.origin!==origin)return null;
 const data=event.data;
 return data&&typeof data==="object"&&data.type==="userInfo"&&data.data&&typeof data.data==="object"&&isToken(data.data.token)?data.data:null
}

export function readWalineToken():string|null {const user=readWalineUser();return isToken(user?.token)?user.token:null}
function emitWalineChange(oldValue:string|null,newValue:string|null){
 try{window.dispatchEvent(new StorageEvent("storage",{key:WALINE_USER_KEY,oldValue,newValue,storageArea:localStorage}))}catch{}
 try{window.dispatchEvent(new Event(WALINE_SESSION_EVENT))}catch{}
}
/** Only clear the matching provider credential. A late logout must not clear a newer login. */
export function clearWalineUser(expectedToken:string|null){if(!expectedToken||readWalineToken()!==expectedToken)return false;try{const before=localStorage.getItem(WALINE_USER_KEY),user=readWalineUser();if(user)rememberWalineLastAccount(user);localStorage.removeItem(WALINE_USER_KEY);if(localStorage.getItem("TOKEN")===expectedToken)localStorage.removeItem("TOKEN");if(sessionStorage.getItem("TOKEN")===expectedToken)sessionStorage.removeItem("TOKEN");emitWalineChange(before,null);return true}catch{return false}}
export async function walineFingerprint(token:string):Promise<string|undefined>{try{const bytes=await crypto.subtle.digest("SHA-256",new TextEncoder().encode(token));return Array.from(new Uint8Array(bytes),v=>v.toString(16).padStart(2,"0")).join("")}catch{return undefined}}
/** Explicit site logout blocks a stale credential reappearing after cross-tab synchronization. */
export async function blockWalineRestore(token:string|null){
 if(!token)return;const fingerprint=await walineFingerprint(token);
 if(readWalineToken()!==token)return;
 try{localStorage.setItem(WALINE_LOGOUT_KEY,fingerprint||"blocked")}catch{}
}
export async function canRestoreWaline(token:string){
 try{const blocked=localStorage.getItem(WALINE_LOGOUT_KEY);return !blocked||blocked!=="blocked"&&blocked!==await walineFingerprint(token)}catch{return true}
}
/** The managed Waline SDK emits a storage event in the current document as well as other tabs.
 * A microtask reads storage after the SDK's actual mutation; dispatches are deduplicated by credential. */
export function observeWalineCredential(onChange:(next:string|null,previous:string|null)=>void){
 let previous=readWalineToken(),closed=false,queued=false;
 const sync=()=>{if(closed||queued)return;queued=true;queueMicrotask(()=>{queued=false;if(closed)return;const next=readWalineToken();if(next===previous)return;const old=previous;previous=next;onChange(next,old)})};
 const storage=(event:StorageEvent)=>{if(event.key===WALINE_USER_KEY||event.key===null)sync()};
 window.addEventListener("storage",storage);window.addEventListener(WALINE_SESSION_EVENT,sync);
 return ()=>{closed=true;window.removeEventListener("storage",storage);window.removeEventListener(WALINE_SESSION_EVENT,sync)};
}