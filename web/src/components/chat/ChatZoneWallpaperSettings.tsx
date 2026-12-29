import React,{useEffect,useRef,useState} from "react";
import {CHAT_WALLPAPER_ZONES,CHAT_ZONE_DEFAULT,chatZoneWallpaperAttrs,chatZoneWallpaperStyle,encodeChatZoneFile,normalizeChatZoneWallpaper,type ChatWallpaperZone,type ChatZoneMode,type ChatZoneWallpaper,type ChatZoneWallpapers,type ChatZoneUpdater} from "./chat-zone-wallpaper";
import "./chat-zone-wallpaper.css";
const zoneLabels:Record<ChatWallpaperZone,string>={left:"左侧栏",center:"聊天区",right:"右侧栏",composer:"输入框"};
const modes:readonly [ChatZoneMode,string][]=[["inherit","沿用全局"],["plain","素色"],["dots","微点"],["paper","方格"],["glow","极光"],["meadow","海岛草地"],["twilight","暮色海岸"]];
export function ChatZoneWallpaperSettings({zones,onChange}:{zones?:ChatZoneWallpapers;onChange:(update:ChatZoneUpdater)=>void}){
 const [active,setActive]=useState<ChatWallpaperZone>("center"),[warning,setWarning]=useState(""),[loading,setLoading]=useState(false);
 const request=useRef(0),mounted=useRef(true);useEffect(()=>{mounted.current=true;return()=>{mounted.current=false;request.current++}},[]);
 const current=normalizeChatZoneWallpaper(zones?.[active]);
 const change=(change:Partial<ChatZoneWallpaper>)=>onChange(previous=>({...previous,[active]:{...normalizeChatZoneWallpaper(previous?.[active]),...change}}));
 const reset=(all=false)=>{request.current++;setLoading(false);setWarning("");onChange(previous=>{if(all)return undefined;const next={...previous};delete next[active];return Object.keys(next).length?next:undefined})};
 const upload=async(file?:File)=>{if(!file)return;const id=++request.current,target=active;setLoading(true);setWarning("");try{
  const data=await encodeChatZoneFile(file);if(mounted.current&&id===request.current)onChange(previous=>({...previous,[target]:{...normalizeChatZoneWallpaper(previous?.[target]),mode:"custom",customImage:data}}));
 }catch(e){if(mounted.current&&id===request.current)setWarning(e instanceof Error?e.message:"无法加载图片")}finally{if(mounted.current&&id===request.current)setLoading(false)}};
 const chooseZone=(zone:ChatWallpaperZone)=>{request.current++;setLoading(false);setWarning("");setActive(zone)};
 const previewZone:ChatZoneWallpapers={[active]:current};
 return <fieldset className="ec-zone-wallpaper-settings"><legend>分区壁纸 · 独立外观</legend>
  <p className="ec-zone-help">沿用全局时保持原样。选择独立壁纸后即刻预览，设置仅保存在本机。</p>
  <div className="ec-zone-tabs" role="group" aria-label="壁纸区域">{CHAT_WALLPAPER_ZONES.map(z=><button type="button" key={z} aria-pressed={active===z} onClick={()=>chooseZone(z)}>{zoneLabels[z]}{zones?.[z]&&zones[z]?.mode!=="inherit"&&<i aria-hidden="true"/>}</button>)}</div>
  <div className="ec-zone-preview" data-zone-preview={active} {...chatZoneWallpaperAttrs(previewZone)} style={chatZoneWallpaperStyle(previewZone) as React.CSSProperties}>
   <div className="ec-zone-preview-surface"><span>{zoneLabels[active]} · 预览</span><b>一杯温热的茶 🍵</b></div></div>
  <div className="ec-zone-choices" role="group" aria-label={zoneLabels[active]+"壁纸"}>
   {[...modes,...(current.customImage?[["custom","已选图片"] as const]:[])].map(([mode,label])=><button type="button" key={mode} aria-pressed={current.mode===mode} onClick={()=>{request.current++;setLoading(false);setWarning("");change({mode})}}><span className={"ec-zone-option-preview ec-zone-option-"+mode}/><span>{label}</span></button>)}
  </div>
  <label className="ec-zone-upload">{loading?"正在本地压缩…":"选择本地图片（可选）"}<input type="file" disabled={loading} accept="image/png,image/jpeg,image/webp" onChange={e=>{const f=e.currentTarget.files?.[0];e.currentTarget.value="";void upload(f)}}/></label>
  {warning&&<p className="ec-error" role="alert">{warning}</p>}
  {current.mode!=="inherit"&&current.mode!=="plain"&&<>
   <label className="ec-zone-range"><span>壁纸浓度（透明度）</span><input type="range" min={0} max={.8} step={.05} value={current.opacity} onChange={e=>change({opacity:Number(e.target.value)})}/><output>{Math.round(current.opacity*100)}%</output></label>
   <label className="ec-zone-range"><span>背景明暗</span><input type="range" min={.6} max={1.3} step={.05} value={current.brightness} onChange={e=>change({brightness:Number(e.target.value)})}/><output>{Math.round(current.brightness*100)}%</output></label>
   {["meadow","twilight","custom"].includes(current.mode)&&<div className="ec-zone-fit" role="group" aria-label="图片适配"><button type="button" aria-pressed={current.fit==="cover"} onClick={()=>change({fit:"cover"})}>填满</button><button type="button" aria-pressed={current.fit==="contain"} onClick={()=>change({fit:"contain"})}>完整显示</button></div>}
  </>}
  <div className="ec-zone-reset"><button type="button" className="ec-outline" onClick={()=>reset()}>还原此区</button><button type="button" className="ec-outline" onClick={()=>reset(true)}>还原全部分区</button></div>
 </fieldset>
}
