import {ChatPokeSoundSetting} from "./ChatPokeSoundSetting";
import React,{useCallback,useEffect,useId,useRef,useState} from "react";
import {Icon,Modal,ChatFontSizeSelect,type Preferences} from "./chat-ui";
import {armMentionSound,CHAT_PREFERENCES_EVENT,CHAT_PREFERENCES_KEY,CHAT_THREAD_MOBILE_QUERY,DEFAULT_CHAT_PREFERENCES,effectiveChatThreadMode,previewMentionSound,readChatPreferences,writeChatPreference,type ChatPreferences,type ChatThreadMode} from "./chat-preferences";
import "./chat-preferences.css";

export type SetChatPreference=<K extends keyof ChatPreferences>(key:K,value:ChatPreferences[K])=>void;
export function useChatPreferences(){
 const [preferences,setPreferences]=useState<ChatPreferences>(()=>typeof window==="undefined"?({...DEFAULT_CHAT_PREFERENCES}):readChatPreferences());
 useEffect(()=>{
  const sync=()=>setPreferences(readChatPreferences());
  const onStorage=(event:StorageEvent)=>{if(event.key===null||event.key===CHAT_PREFERENCES_KEY)sync()};
  sync();window.addEventListener(CHAT_PREFERENCES_EVENT,sync);window.addEventListener("storage",onStorage);
  return()=>{window.removeEventListener(CHAT_PREFERENCES_EVENT,sync);window.removeEventListener("storage",onStorage)};
 },[]);
 const setPreference=useCallback(<K extends keyof ChatPreferences,>(key:K,value:ChatPreferences[K])=>{setPreferences(writeChatPreference(key,value))},[]);
 // A remembered opt-in cannot bypass browser autoplay policy. Wait for a real
 // user action on this page, then silently unlock the local interface sound.
 useEffect(()=>{
  if(preferences.doNotDisturb||(!preferences.mentionSound&&!preferences.newMessageSound))return;
  let closed=false,arming=false;
  const stop=()=>{window.removeEventListener("pointerdown",unlock,true);window.removeEventListener("keydown",unlock,true)};
  const unlock=()=>{if(closed||arming)return;arming=true;void armMentionSound().then(ok=>{arming=false;if(ok&&!closed)stop()})};
  window.addEventListener("pointerdown",unlock,true);window.addEventListener("keydown",unlock,true);
  return()=>{closed=true;stop()};
 },[preferences.mentionSound,preferences.newMessageSound,preferences.doNotDisturb]);
 return {preferences,setPreference};
}
export function useChatThreadMode(mode:ChatThreadMode){
 const [mobile,setMobile]=useState(false);
 useEffect(()=>{
  const media=window.matchMedia(CHAT_THREAD_MOBILE_QUERY),change=()=>setMobile(media.matches);
  change();if(media.addEventListener)media.addEventListener("change",change);else media.addListener(change);
  return()=>{if(media.removeEventListener)media.removeEventListener("change",change);else media.removeListener(change)};
 },[]);
 return effectiveChatThreadMode(mode,mobile);
}
export default function ChatPreferencesPanel({preferences,setPreference,appearance,setAppearance}:{preferences:ChatPreferences;setPreference:SetChatPreference;appearance?:Preferences;setAppearance?:React.Dispatch<React.SetStateAction<Preferences>>}){
 const [testing,setTesting]=useState(false),[feedback,setFeedback]=useState("");
 const audition=async()=>{if(testing)return;setTesting(true);setFeedback("");try{
  const ok=await previewMentionSound();setFeedback(ok?"已播放试听。":"浏览器未能播放，请检查音频权限后重试。");
 }finally{setTesting(false)}};
 const toggleSound=(key:"mentionSound"|"newMessageSound")=>{const next=!preferences[key];setPreference(key,next);setFeedback("");if(next&&!preferences.doNotDisturb)void armMentionSound()};
 const toggleQuiet=()=>{const next=!preferences.doNotDisturb;setPreference("doNotDisturb",next);if(!next&&(preferences.mentionSound||preferences.newMessageSound))void armMentionSound()};
 const switchButton=(label:string,checked:boolean,onClick:()=>void)=><button type="button" className="ec-interaction-toggle" role="switch" aria-label={label} aria-checked={checked} onClick={onClick}><i aria-hidden="true"/></button>;
 return <section className="ec-interaction-prefs" aria-label="交互偏好">
  <h3>阅读与提醒 <small>仅此设备 · 即时生效</small></h3>
  <div className="ec-interaction-card">
   {appearance&&setAppearance&&<div className="ec-interaction-block">
    <ChatFontSizeSelect size={appearance.size} onChange={size=>setAppearance(p=>({...p,size}))}/>
    <div className="ec-interaction-line"><strong>消息间距</strong></div>
    <div className="ec-interaction-segment" role="group" aria-label="消息间距">{(["comfortable","compact"] as const).map(density=><button type="button" key={density} aria-pressed={appearance.density===density} onClick={()=>setAppearance(p=>({...p,density}))}>{density==="comfortable"?"宽松":"紧凑"}</button>)}</div>
   </div>}
   <div className="ec-interaction-block ec-interaction-sound"><div className="ec-interaction-note"><strong>自动加载聊天图片</strong><small>关闭后点击单张图片或贴纸才下载，不影响头像与草稿。</small></div>{switchButton("自动加载聊天图片",preferences.autoLoadImages,()=>setPreference("autoLoadImages",!preferences.autoLoadImages))}</div>
   <div className="ec-interaction-block ec-interaction-sound"><div className="ec-interaction-note"><strong>开启免打扰</strong><small>暂停当前页面的新消息提示音与后台通知。离线推送仍由设备与通知单独管理。</small></div>{switchButton("开启免打扰",preferences.doNotDisturb,toggleQuiet)}</div>
   <div className="ec-interaction-block ec-interaction-sound"><div className="ec-interaction-note"><strong>新消息提示音</strong><small>其他成员发来的新消息播放轻提示音，不会重复响铃。</small></div>{switchButton("新消息提示音",preferences.newMessageSound,()=>toggleSound("newMessageSound"))}</div>
   <div className="ec-interaction-block">
    <div className="ec-interaction-line"><strong>发送快捷键</strong><small>{preferences.sendMode==="ctrl-enter"?"Enter 换行":"Shift+Enter 换行"}</small></div>
    <div className="ec-interaction-segment" role="group" aria-label="发送快捷键">
     <button type="button" aria-pressed={preferences.sendMode==="enter"} onClick={()=>setPreference("sendMode","enter")}>Enter 发送</button>
     <button type="button" aria-pressed={preferences.sendMode==="ctrl-enter"} onClick={()=>setPreference("sendMode","ctrl-enter")}>Ctrl+Enter 发送</button>
    </div>
   </div>
   <div className="ec-interaction-block ec-interaction-sound">
    <div className="ec-interaction-note"><div className="ec-interaction-line"><strong>被提及时提示音</strong><button type="button" className="ec-interaction-audition" disabled={testing} onClick={()=>void audition()}>{testing?"试听中…":"试听"}</button></div><small>收到他人 @ 或引用回复时播放提示音。</small></div>
    {switchButton("被提及时提示音",preferences.mentionSound,()=>toggleSound("mentionSound"))}
    {feedback&&<span className="ec-interaction-feedback" role="status">{feedback}</span>}
   </div>
   <ChatPokeSoundSetting/>
   <div className="ec-interaction-block">
    <div className="ec-interaction-line"><strong>线程回复默认打开方式</strong></div>
    <div className="ec-interaction-segment" role="group" aria-label="线程显示方式">
     <button type="button" aria-pressed={preferences.threadMode==="panel"} onClick={()=>setPreference("threadMode","panel")}>侧栏查看</button>
     <button type="button" aria-pressed={preferences.threadMode==="modal"} onClick={()=>setPreference("threadMode","modal")}>弹窗显示</button>
    </div>
    <small>手机自动使用弹窗，桌面遵循以上选择。</small>
   </div>
  </div>
 </section>;
}
/** Mount panel mode inside the existing right inspector; modal uses the native dialog. */
export function ChatThreadSurface({mode,onClose,children,title="消息讨论串"}:{mode:ChatThreadMode;onClose:()=>void;children:React.ReactNode;title?:string}){
 const heading=useId(),close=useRef<HTMLButtonElement>(null);
 useEffect(()=>{if(mode==="panel")close.current?.focus({preventScroll:true})},[mode]);
 if(mode==="modal")return <Modal title={title} onClose={onClose}>{children}</Modal>;
 return <section className="ec-thread-side" aria-labelledby={heading} onKeyDown={event=>{if(event.key==="Escape"&&!event.nativeEvent.isComposing){event.preventDefault();event.stopPropagation();onClose()}}}><header><h3 id={heading}>{title}</h3><button ref={close} type="button" className="ec-icon-btn" aria-label="关闭讨论串侧栏" title="关闭讨论串" onClick={onClose}><Icon name="close" size={18}/></button></header><div className="ec-thread-side-body">{children}</div></section>;
}