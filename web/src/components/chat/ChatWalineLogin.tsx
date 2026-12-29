import React,{useEffect,useRef,useState} from "react";
import {Icon} from "./chat-ui";
import {ChatApi,ChatApiError,errorText} from "./chat-api";
import {readWalineUser,acceptWalinePopup,resolveWalineURL,storeWalineUser,readWalineLastAccount,forgetWalineLastAccount,walineAccountId,type LastWalineAccount} from "./chat-waline-session";
import "./chat-quick-login.css";

type ConfigState="loading"|"ready"|"disabled"|"error";
export default function ChatWalineLogin({api,busy,onExchange,onAvailability,guestVerified=false}:{api:ChatApi;busy:boolean;onExchange:(token:string)=>Promise<void>;onAvailability?:(available:boolean)=>void;guestVerified?:boolean}){
 const [server,setServer]=useState<URL|null>(null),[stored,setStored]=useState(false),[pending,setPending]=useState(false),[error,setError]=useState(""),[configState,setConfigState]=useState<ConfigState>("loading"),[attempt,setAttempt]=useState(0);
 const [lastAccount,setLastAccount]=useState<LastWalineAccount|null>(null),[confirmLast,setConfirmLast]=useState(false);
 const confirmRef=useRef<HTMLDialogElement>(null);
 const cleanup=useRef<(()=>void)|null>(null),exchanging=useRef(false),availability=useRef(onAvailability);
 useEffect(()=>{if(!confirmLast)return;const d=confirmRef.current;try{d?.showModal()}catch{}return()=>{if(d?.open)d.close()}},[confirmLast]);
 availability.current=onAvailability;
 useEffect(()=>{
  const ac=new AbortController();setConfigState("loading");setServer(null);setError("");
  api.walineConfig(ac.signal).then(cfg=>{
   if(ac.signal.aborted)return;
   const resolved=cfg.enabled&&cfg.server_url?resolveWalineURL(cfg.server_url,location.href):null;
   const user=resolved?readWalineUser():null;
   const saved=resolved?readWalineLastAccount(resolved.href):null;
   const accountId=walineAccountId(user);
   setServer(resolved);setStored(Boolean(user));
   setLastAccount(saved||(accountId?{id:accountId,name:typeof user?.display_name==="string"&&!user.display_name.includes("@")?user.display_name.slice(0,64):"上次登录账号",server:null,rememberedAt:Date.now()}:null));
   setConfigState(resolved?"ready":cfg.enabled?"error":"disabled");availability.current?.(Boolean(resolved));
  }).catch(()=>{if(!ac.signal.aborted){setConfigState("error");availability.current?.(false)}});
  return()=>{ac.abort();cleanup.current?.()}
 },[api,attempt]);
 const exchange=async(token:string,user?:Record<string,unknown>)=>{
  if(exchanging.current)return;exchanging.current=true;setPending(true);setError("");
  try{await onExchange(token);if(user)storeWalineUser(user,server?.href)}
  catch(e){
   // A conflict is not an expired credential. Keep the verified guest and any valid Waline session intact.
   const conflict=e instanceof ChatApiError&&e.status===409;
   setError(errorText(e)+(conflict&&guestVerified?" 已保留当前访客。若要使用独立正式账号，请先退出访客后重新登录；记录不会丢失。":""));
   if(!conflict)setStored(false)
  }
  finally{exchanging.current=false;setPending(false)}
 };
 const open=(mode:"popup"|"tab"="popup",previous?:LastWalineAccount|null)=>{
  if(!server||busy||exchanging.current||pending&&mode==="popup")return;
  if(mode==="tab"&&cleanup.current){cleanup.current();setPending(false)}else if(pending)return;
  setConfirmLast(false);setError("");const login=new URL(server.href.replace(/\/$/,"")+"/ui/login");login.searchParams.set("lng","zh-CN");
  // A fresh account selector is the default. Only an explicit, scoped
  // previous-account confirmation may ask the provider to use its own session.
  if(!previous||previous.server!==server.href)login.searchParams.set("eysnter_choose","1");
  let popup:Window|null=null;
  try{popup=window.open(login.href,"_blank",mode==="popup"?"popup=yes,width=760,height=660":undefined)}catch{}
  if(!popup){setError("登录窗口被浏览器拦截，请允许弹出窗口或在新标签页打开。");return}
  const opened=popup;setPending(true);const started=Date.now();let closedAt=0;
  const stop=()=>{window.removeEventListener("message",receiver);window.clearInterval(timer);cleanup.current=null;try{if(!opened.closed)opened.close()}catch{}};
  const receiver=(e:MessageEvent)=>{
   const user=acceptWalinePopup(e,opened,server.origin);if(!user)return;
   stop();
   if(previous&&walineAccountId(user)!==previous.id){setPending(false);setError("本次返回的不是上次登录账号。请使用「切换 Waline 账号」重新选择，不会自动替换身份。");return}
   void exchange(user.token as string,user)
  };
  const handshake=()=>{try{if(!opened.closed)opened.postMessage({type:"TOKEN",data:null},server.origin)}catch{}};
  const timer=window.setInterval(()=>{
   if(opened.closed){if(!closedAt)closedAt=Date.now();if(Date.now()-closedAt<1000)return}
   else if(Date.now()-started<=300000){handshake();return}
   stop();setPending(false);setError("登录窗口已关闭或超时，请重新登录。")
  },500);
  cleanup.current=stop;window.addEventListener("message",receiver);handshake()
 };
 const useStored=()=>{setError("");setConfirmLast(true)};
 const dismissLast=()=>setConfirmLast(false);
 const forgetLast=()=>{forgetWalineLastAccount();setLastAccount(null);dismissLast()};
 return <section className="ec-auth-recommended" aria-label="Waline 评论账号登录">
  <header><div className="ec-auth-mark"><Icon name="users" size={19}/></div><div><h3>Waline 评论账号</h3><p>{guestVerified?"使用同一已验证邮箱的正式账号，在符合关联条件时升级访客身份。":"也可以使用评论账号进入茶室，无需再注册本站账号。"}</p></div><span className="ec-auth-recommend">正式账号</span></header>
  {configState==="loading"?<p role="status" className="ec-auth-help">正在读取正式账号登录方式…</p>:configState!=="ready"?<><p role={configState==="error"?"alert":"status"} className={configState==="error"?"ec-error":"ec-auth-help"}>{configState==="error"?"暂时无法读取 Waline 登录配置，请重试。":"本站当前未开放 Waline 登录。"}</p><button type="button" className="ec-outline ec-full" disabled={busy||pending} onClick={()=>setAttempt(v=>v+1)}>重新读取 Waline 配置</button></>:<>
   {stored||lastAccount?<><button type="button" className="ec-primary ec-full" disabled={busy||pending} onClick={useStored}>{pending?"正在验证…":stored?"使用已有 Waline 账号进入":"快捷登录"}</button><button type="button" className="ec-outline ec-full" disabled={busy||pending} onClick={()=>open()}>切换 Waline 账号</button></>:<button type="button" className="ec-primary ec-full" disabled={busy||pending} onClick={()=>open()}>{pending?"等待登录窗口…":"Waline 账号登录 / 注册"}</button>}
   {confirmLast&&<dialog ref={confirmRef} className="ec-quick-login-dialog" aria-label="是否使用上次登录账号" onCancel={e=>{e.preventDefault();dismissLast()}} onClick={e=>{if(e.target===e.currentTarget)dismissLast()}}>
    <div className="ec-quick-login-content">
     <header><div className="ec-quick-login-icon"><Icon name="users" size={22}/></div><div><h3>欢迎回来</h3><p>是否使用上次登录账号？</p></div></header>
     <div className="ec-quick-login-identity"><span aria-hidden="true">{(lastAccount?.name||"岛民").slice(0,2)}</span><div><strong>{lastAccount?.name||"上次使用的 Waline 账号"}</strong><small>上次登录 · 仅此设备记住账号提示</small></div></div>
     <p>继续后会由 Waline 重新验证身份；如果需要，仍要选择账号或重新授权。退出后不会保存旧登录凭据。</p>
     <div className="ec-quick-login-buttons"><button type="button" className="ec-primary" disabled={busy||pending} onClick={()=>open("popup",lastAccount)}>使用上次账号</button><button type="button" className="ec-outline" disabled={busy||pending} onClick={()=>open()}>选择其他账号</button><button type="button" className="ec-outline" autoFocus onClick={dismissLast}>取消</button></div>
     {lastAccount&&!stored&&<button type="button" className="ec-quick-login-forget" onClick={forgetLast}>忘记此账号提示</button>}
    </div>
   </dialog>}
   {error&&<p className="ec-error" role="alert">{error}</p>}
   <div className="ec-auth-fallback"><span>登录窗口没有打开？</span><button type="button" disabled={busy||(pending&&!cleanup.current)} onClick={()=>open("tab")}>在新标签页打开 ↗</button></div>
   <p className="ec-auth-help">登录方式以 Waline 实际配置为准。未经邮箱归属验证的临时游客，不能自动关联正式身份。</p>
  </>}
 </section>
}
