import React,{useEffect,useRef,useState} from "react";
import {Avatar,Modal} from "./chat-ui";
import {ChatApi,CHAT_AVATARS,readGuestNickname,errorText,type ChatSession,type ChatGuestConfig} from "./chat-api";
import ChatWalineLogin from "./ChatWalineLogin";
import {ANIMAL_AVATARS,animalAvatarURL,avatarAnimalFor} from "../island-passport/island-avatar";
import {validGuestEmail,validGuestWebsite} from "./chat-guest-form";
import "./chat-personal.css";

type Mode="login"|"register";
export type MemberCredentials={username:string;password:string;nickname?:string};
type Props={api:ChatApi;session:ChatSession|null;busy:boolean;error:string;onGuest:(nickname:string,avatar:string,website?:string)=>void;
/** Retained for source compatibility with existing callers; not exposed as a third login entry. */
onMember?:(mode:Mode,input:MemberCredentials)=>void;onWaline:(token:string)=>Promise<void>;onSession:(session:ChatSession)=>void;onClose:()=>void;onClearError:()=>void};

export default function ChatAuthModal({api,session,busy,error,onGuest,onWaline,onSession,onClose,onClearError}:Props){
 const verifiedSession=session?.identity.role==="guest"&&session.guest_verified===true;
 const temporarySession=session?.identity.role==="guest"&&!verifiedSession;
 const [config,setConfig]=useState<ChatGuestConfig|null>(null),[configError,setConfigError]=useState(false),[configAttempt,setConfigAttempt]=useState(0);
 const [email,setEmail]=useState(""),[website,setWebsite]=useState(""),[guestNick,setGuestNick]=useState(()=>session?.identity.role==="guest"?session.identity.nickname:readGuestNickname());
 const [verifyRequested,setVerifyRequested]=useState(false),[guestOpen,setGuestOpen]=useState(true);
 const [code,setCode]=useState(""),[challenge,setChallenge]=useState(""),[challengeBusy,setChallengeBusy]=useState(false),[challengeError,setChallengeError]=useState(""),[cooldown,setCooldown]=useState(0),[avatarLookup,setAvatarLookup]=useState(false);
 const [avatar,setAvatar]=useState<string|null>(()=>temporarySession&&(CHAT_AVATARS.includes(session.identity.avatar_url||"")||ANIMAL_AVATARS.some(a=>a.src===session.identity.avatar_url))?session.identity.avatar_url||"":null);
 const mounted=useRef(true),action=useRef(false);
 useEffect(()=>{mounted.current=true;return()=>{mounted.current=false}},[]);
 useEffect(()=>{
  const c=new AbortController();setConfig(null);setConfigError(false);
  api.guestConfig(c.signal).then(v=>{if(!c.signal.aborted)setConfig(v)}).catch(()=>{if(!c.signal.aborted)setConfigError(true)});
  return()=>c.abort();
 },[api,configAttempt]);
 useEffect(()=>{if(cooldown<=0)return;const timer=window.setTimeout(()=>setCooldown(v=>Math.max(0,v-1)),1000);return()=>window.clearTimeout(timer)},[cooldown]);

 const temporaryAllowed=config?.legacy_guest_allowed===true&&!config.required;
 const verifiedFlow=config?.enabled===true&&(config.required===true||!temporaryAllowed||verifyRequested);
 const guestAvailable=!verifiedSession&&(verifiedFlow||temporaryAllowed);
 const selectedAvatar=avatar??animalAvatarURL(avatarAnimalFor(validGuestEmail(email)?email.trim().toLowerCase():guestNick.trim()||"visitor"));
 const avatarChoices=[...ANIMAL_AVATARS.map(a=>({url:a.src,title:a.label})),...(avatar&&CHAT_AVATARS.includes(avatar)?[{url:avatar,title:"目前头像"}]:[])];
 const resetCode=()=>{setChallenge("");setCode("");setChallengeError("")};
 const switchVerification=(value:boolean)=>{setVerifyRequested(value);setAvatarLookup(false);resetCode();onClearError()};
 const requestCode=async()=>{
  if(action.current||busy||cooldown||!config?.enabled||!verifiedFlow||!validGuestEmail(email))return;
  action.current=true;setChallengeBusy(true);setChallengeError("");
  try{const result=await api.guestChallenge(email.trim());if(mounted.current){setChallenge(result.challenge_id);setCode("");setCooldown(result.retry_after)}}catch(e){if(mounted.current)setChallengeError(errorText(e))}finally{action.current=false;if(mounted.current)setChallengeBusy(false)}
 };
 const guestSubmit=async(e:React.FormEvent)=>{
  e.preventDefault();if(busy||action.current||!config||!guestAvailable)return;
  onClearError();setChallengeError("");
  if(!guestNick.trim()||!validGuestEmail(email)){setChallengeError("请填写昵称和有效的邮箱地址。");return}
  if(!validGuestWebsite(website)){setChallengeError("请输入有效的 HTTP(S) 网站地址或留空。");return}
  if(!verifiedFlow){if(temporaryAllowed)onGuest(guestNick.trim(),selectedAvatar,website.trim()||undefined);return}
  if(!challenge||!/^\d{6}$/.test(code)){setChallengeError("请先获取并填写6位验证码。");return}
  action.current=true;setChallengeBusy(true);
  try{
   const next=await api.guestVerify(challenge,code,guestNick.trim(),temporarySession?session?.token:undefined,avatarLookup?email.trim():undefined,website.trim()||undefined);
   if(next.identity.role!=="guest"||!next.guest_verified)throw Error("未确认邮箱验证");
   if(mounted.current)onSession(next)
  }catch(e){if(mounted.current)setChallengeError(errorText(e))}finally{action.current=false;if(mounted.current)setChallengeBusy(false)}
 };
 const blocked=busy||challengeBusy;
 const ready=guestAvailable&&validGuestEmail(email)&&!!guestNick.trim()&&validGuestWebsite(website)&&(!verifiedFlow||!!challenge&&/^\d{6}$/.test(code));
 return <Modal className="ec-auth-dialog" subtitle="为自己取个名字，来岛屿茶室坐坐。" title={session?.identity.role==="guest"?"身份与登录":"欢迎来喝杯茶"} onClose={()=>{if(!blocked)onClose()}}>
  <section className="ec-auth-guest" aria-label="游客入口">
   <button type="button" className="ec-auth-guest-toggle" aria-expanded={guestOpen} disabled={blocked} onClick={()=>{setGuestOpen(v=>!v);onClearError()}}>
    <div><strong>{verifiedSession?"已验证的游客身份":temporarySession?"访客资料":"游客进入（无需账号）"}</strong><small>{verifiedSession?"邮箱验证已完成，可使用下方正式账号关联身份。":config?.required?"填写昵称与邮箱，验证后即可进入。":temporaryAllowed?"填个昵称和邮箱，就可以开始聊天。":"填写访客资料，按当前站点规则进入。"}</small></div><span aria-hidden="true" className={guestOpen?"is-open":""}>⌄</span>
   </button>
   {guestOpen&&(verifiedSession?<div className="ec-auth-local-body"><div className="ec-auth-card-preview"><Avatar identity={session!.identity} size={52}/><div><b>{session!.identity.nickname}</b><small>邮箱已验证 · 访客</small></div></div><p className="ec-auth-help">使用同一个已验证邮箱的 Waline 正式账号，可在符合关联条件时升级身份；已存在的独立账号不会被自动合并或覆盖。</p></div>:<form className="ec-auth-form ec-auth-guest-form" onSubmit={guestSubmit}>
    {!config&&(configError?<div className="ec-auth-config-state"><p role="alert" className="ec-error">访客配置暂时不可用，请重试。</p><button type="button" className="ec-outline ec-full" disabled={blocked} onClick={()=>setConfigAttempt(v=>v+1)}>重新读取访客配置</button></div>:<p role="status" className="ec-muted">正在读取访客配置…</p>)}
    {guestAvailable&&<>
     <div className="ec-auth-card-preview"><Avatar identity={{id:0,nickname:guestNick||"访客",role:"guest",avatar_url:verifiedFlow?animalAvatarURL(avatarAnimalFor(guestNick||"visitor")):selectedAvatar}} size={52}/><div><b>{guestNick.trim()||"访客名片"}</b><small>{verifiedFlow?"邮箱验证后保留访客身份":"未认证 · 临时游客"}</small></div></div>
     <label className="ec-field">昵称<input name="guestNickname" autoComplete="nickname" maxLength={40} required value={guestNick} disabled={blocked} onChange={e=>setGuestNick(e.target.value)} placeholder="你的名字或昵称"/></label>
     <label className="ec-field">邮箱<input name="guestEmail" type="email" autoComplete={verifiedFlow?"email":"off"} value={email} maxLength={254} required disabled={blocked} onChange={e=>{setEmail(e.target.value);resetCode()}} placeholder="you@example.com"/></label>
     <small className="ec-auth-help">{verifiedFlow?"用于邮箱归属验证与访客恢复，不公开显示。":"邮箱只在本地推荐头像，不上传、不保存、不验证。临时游客不会关联正式账号。"}</small>
     <label className="ec-field">网站（选填）<input name="guestWebsite" type="url" autoComplete="url" maxLength={512} value={website} disabled={blocked} onChange={e=>setWebsite(e.target.value)} placeholder="https://你的博客地址"/></label>
     <small className="ec-auth-help">选填，公开显示在个人资料中。</small>
     {verifiedFlow?<><button type="button" className="ec-outline ec-full" disabled={blocked||cooldown>0||!validGuestEmail(email)} onClick={()=>void requestCode()}>{cooldown>0?cooldown+" 秒后重发":"获取邮箱验证码"}</button><label className="ec-field">验证码<input name="guestCode" inputMode="numeric" autoComplete="one-time-code" maxLength={6} value={code} onChange={e=>setCode(e.target.value.replace(/[^0-9]/g,""))} required disabled={blocked||!challenge}/></label>
      {config?.avatar_lookup_enabled&&<label className="ec-auth-lookup"><input type="checkbox" checked={avatarLookup} onChange={e=>setAvatarLookup(e.target.checked)} disabled={blocked}/> 验证后查找 Gravatar 公开头像（发送邮箱摘要，找不到则使用本站头像）</label>}
     </>:<><fieldset className="ec-avatar-grid ec-island-guest-avatars"><legend>选择海岛头像</legend>{avatarChoices.map(({url,title},i)=><button type="button" key={url} title={title} aria-label={"预设头像 "+(i+1)} aria-pressed={selectedAvatar===url} disabled={blocked} onClick={()=>setAvatar(url)}><Avatar identity={{id:0,nickname:guestNick||"访客",avatar_url:url,role:"guest"}} size={42}/></button>)}</fieldset><button type="button" className="ec-auth-recommend-avatar" disabled={blocked} onClick={()=>setAvatar(null)}>使用自动推荐头像</button></>}
     {(challengeError||error)&&<p className="ec-error" role="alert">{challengeError||error}</p>}
     <button type="submit" className="ec-primary ec-full" disabled={blocked||!ready}>{blocked?"正在处理…":verifiedFlow?"验证并进入聊天室":temporarySession?"保存临时访客资料":"进入茶室"}</button>
     {temporaryAllowed&&config?.enabled&&<button type="button" className="ec-auth-verify-link" disabled={blocked} onClick={()=>switchVerification(!verifiedFlow)}>{verifiedFlow?"暂不验证，直接作为游客进入":"验证邮箱并记住访客 / 恢复访客"}</button>}
     {!config?.enabled&&<p className="ec-auth-help ec-auth-unverified-note">当前邮箱验证服务尚未启用，临时游客仍可直接进入；如需正式身份，请使用下方 Waline 账号。</p>}
    </>}
    {config&&!guestAvailable&&<p className="ec-muted">暂不开放游客加入，请使用下方正式账号。</p>}
   </form>)}
  </section>
  <ChatWalineLogin api={api} busy={blocked} onExchange={onWaline} guestVerified={verifiedSession}/>
 </Modal>
}
