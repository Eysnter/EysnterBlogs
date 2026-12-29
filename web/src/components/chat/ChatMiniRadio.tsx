import React from "react";
import {createPortal} from "react-dom";
import "./chat-mini-radio.css";

export type MiniRadioProps={
 host?:HTMLElement|null; visible?:boolean; mode:"shared"|"private"; title:string; artist?:string; position:number; duration:number;
 playing:boolean; active?:boolean; canPlay:boolean; busy?:boolean; status?:string; onToggle:()=>void; onOpen:()=>void;
 onNext?:()=>void; canNext?:boolean; onRoomToggle?:()=>void; roomPaused?:boolean; error?:string;
};
const clamp=(pos:number,duration:number)=>Math.min(100,Math.max(0,duration>0&&Number.isFinite(pos)?pos/duration*100:0));
const stamp=(ms:number)=>{const sec=Math.max(0,Math.floor(Number.isFinite(ms)?ms/1000:0));return Math.floor(sec/60)+":"+String(sec%60).padStart(2,"0")};
function Glyph({name}:{name:"radio"|"play"|"pause"|"next"|"expand"}){return <svg aria-hidden="true" viewBox="0 0 24 24" width="19" height="19" fill="none" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round">
{name==="radio"?<><path d="M8 18V6l12-3v12M8 9l12-3"/><ellipse cx="5.5" cy="18.5" rx="2.5" ry="2"/><ellipse cx="17.5" cy="15.5" rx="2.5" ry="2"/></>:name==="play"?<path d="m8 5 12 7-12 7z"/>:name==="pause"?<><path d="M8 5v14M16 5v14"/></>:name==="next"?<><path d="m5 5 12 7-12 7zM20 5v14"/></>:<><path d="m8 9 4-4 4 4m-8 6 4 4 4-4"/></>}
</svg>}
export function MiniRadioBar({host,visible,mode,title,artist,position,duration,playing,active=playing,canPlay,busy,status,onToggle,onOpen,onNext,canNext,onRoomToggle,roomPaused,error}:MiniRadioProps){
 if(!host||!visible)return null;
 const shared=mode==="shared",progress=clamp(position,duration),localLabel=shared?(playing?"停止本机收听":"开启本机收听"):(playing?"私人暂停":"私人播放");
 return createPortal(<section className="ec-mini-radio" aria-label="迷你电台" data-mode={mode} data-playing={active}>
  <div className="ec-mini-radio-main">
   <span className="ec-mini-radio-disc"><Glyph name="radio"/></span>
   <button type="button" className="ec-mini-radio-label" onClick={onOpen} aria-label="展开完整电台"><span><strong title={title}>{title}</strong><span className="ec-mini-radio-mode">{shared?"共听":"私人"}</span></span><small title={error||status||artist}>{error||status||artist||"点击打开电台"}</small></button>
   <div className="ec-mini-radio-controls">
    <button type="button" title={localLabel} aria-label={localLabel} className="ec-mini-radio-play" disabled={!canPlay} onClick={onToggle}><Glyph name={playing?"pause":"play"}/></button>
    {onRoomToggle&&<button type="button" title={roomPaused?"全房恢复":"全房暂停"} aria-label={roomPaused?"迷你全房恢复":"迷你全房暂停"} disabled={busy||!canNext} onClick={onRoomToggle}><Glyph name={roomPaused?"play":"pause"}/></button>}
    {onNext&&<button type="button" title={shared?"全房切歌（管理权限）":"私人下一首"} aria-label={shared?"迷你全房切歌":"迷你私人下一首"} disabled={busy||!canNext} onClick={onNext}><Glyph name="next"/></button>}
    <button type="button" title="展开完整电台" aria-label="打开电台面板" onClick={onOpen}><Glyph name="expand"/></button>
   </div>
  </div>
  <div className="ec-mini-radio-progress"><span role="progressbar" aria-label="迷你播放进度" aria-valuemin={0} aria-valuemax={100} aria-valuenow={Math.round(progress)}><i style={{width:progress+"%"}}/></span><small>{stamp(position)} / {stamp(duration)}</small></div>
 </section>,host)
}
