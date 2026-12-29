import React,{useEffect,useState} from "react";
import {createRoot} from "react-dom/client";
import {ChatZoneWallpaperSettings} from "../../src/components/chat/ChatZoneWallpaperSettings";
import {chatZoneWallpaperAttrs,chatZoneWallpaperStyle,readChatZoneWallpapers,type ChatZoneWallpapers} from "../../src/components/chat/chat-zone-wallpaper";
import "../../src/components/chat/chat.css";
import "../../src/components/chat/chat-reference.css";
import "../../src/components/chat/chat-island-skin.css";
import "../../src/components/chat/chat-island-tearoom.css";
const key="zone-fixture-v1";
function Fixture(){
 const [zones,setZones]=useState<ChatZoneWallpapers|undefined>(()=>{try{return readChatZoneWallpapers(JSON.parse(localStorage.getItem(key)||"{}"))}catch{return undefined}});
 const [scheme,setScheme]=useState<"light"|"dark">("light"),[left,setLeft]=useState(false),[right,setRight]=useState(false);
 useEffect(()=>{localStorage.setItem(key,JSON.stringify(zones||{}))},[zones]);
 return <div className="ec-root" data-chat-scheme={scheme} data-chat-background="dots" {...chatZoneWallpaperAttrs(zones)} style={chatZoneWallpaperStyle(zones) as React.CSSProperties}>
  <header className="ec-topbar"><button type="button" onClick={()=>setScheme(s=>s==="light"?"dark":"light")}>切换明暗</button><button type="button" onClick={()=>{setLeft(v=>!v);setRight(false)}}>左面板</button><button type="button" onClick={()=>{setRight(v=>!v);setLeft(false)}}>右面板</button></header>
  <div className="ec-workspace"><aside className={"ec-room-panel"+(left?" is-open":"")}><header className="ec-room-header">房间与成员</header><div className="ec-rooms"><button className="ec-outline" type="button">房间一</button></div></aside>
   <main className="ec-main"><header className="ec-room-top">聊天</header><section className="ec-chat-surface"><div className="ec-timeline"><p>茶室模拟消息</p></div></section><section className="ec-composer-area"><div className="ec-composer"><textarea aria-label="消息内容"/></div></section></main>
   <aside className={"ec-inspector"+(right?" is-open":"")}><header className="ec-inspector-head">设置</header><div className="ec-inspector-content ec-prefs"><ChatZoneWallpaperSettings zones={zones} onChange={f=>setZones(f)}/></div></aside>
  </div></div>
}
createRoot(document.getElementById("app")!).render(<Fixture/>);
