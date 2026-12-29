import React,{useEffect,useState} from "react";
import {armPokeTone,previewPokeTone,readPokeSound,writePokeSound,CHAT_POKE_SOUND_KEY,canPokeTarget,type ChatPokeTarget} from "./chat-poke";

/** Optional, device-local; DND suppresses the inbound tone and quiet toast. */
export function ChatPokeSoundSetting(){
 const [enabled,setEnabled]=useState(false),[busy,setBusy]=useState(false),[feedback,setFeedback]=useState("");
 useEffect(()=>{const sync=()=>setEnabled(readPokeSound());const storage=(e:StorageEvent)=>{if(e.key===null||e.key===CHAT_POKE_SOUND_KEY)sync()};sync();window.addEventListener("storage",storage);window.addEventListener("chat-poke-sound",sync);return ()=>{window.removeEventListener("storage",storage);window.removeEventListener("chat-poke-sound",sync)}},[]);
 const toggle=()=>{const next=writePokeSound(!enabled);setEnabled(next);setFeedback("");if(next)void armPokeTone()};
 const audition=async()=>{if(busy)return;setBusy(true);setFeedback("");try{setFeedback(await previewPokeTone()?"已播放试听。":"当前浏览器未能播放提示音。")}finally{setBusy(false)}};
 return <div className="ec-interaction-block ec-interaction-sound">
  <div className="ec-interaction-note"><div className="ec-interaction-line"><strong>有人拍我时提示音</strong><button type="button" className="ec-interaction-audition" disabled={busy} onClick={()=>void audition()}>{busy?"试听中…":"试听"}</button></div><small>仅本站同房茶友的轻提醒；免打扰时不响铃、不弹提示。</small></div>
  <button type="button" className="ec-interaction-toggle" role="switch" aria-label="有人拍我时提示音" aria-checked={enabled} onClick={toggle}><i aria-hidden="true"/></button>
  {feedback&&<span className="ec-interaction-feedback" role="status">{feedback}</span>}
 </div>
}
export function ChatPokeButton({target,selfId,online,onPoke,disabled=false}:{target:ChatPokeTarget;selfId?:number;online:boolean;onPoke:(target:ChatPokeTarget)=>void;disabled?:boolean}){
 if(!canPokeTarget(selfId,target,online))return null;
 return <button type="button" className="ec-outline" title="只给这位本站在线茶友发送轻提醒，不发送聊天消息。" aria-label={"拍一拍 "+target.nickname} disabled={disabled} onClick={()=>onPoke(target)}><svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M8 13V6a1.5 1.5 0 013 0v5-7a1.5 1.5 0 013 0v7-5a1.5 1.5 0 013 0v7-3a1.5 1.5 0 013 0v6a6 6 0 01-6 6h-2a5 5 0 01-4-2l-4-5a2 2 0 012-3z"/></svg> 拍一拍</button>;
}