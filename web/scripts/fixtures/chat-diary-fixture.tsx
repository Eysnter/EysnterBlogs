import React,{useMemo,useState} from "react";
import {createRoot} from "react-dom/client";
import ChatRoomDiary from "../../src/components/chat/ChatRoomDiary";
import ChatMembersPanel,{useRoomMembers} from "../../src/components/chat/ChatMembersPanel";
import {ChatApi,type ChatPresence} from "../../src/components/chat/chat-api";
import "../../src/components/chat/chat.css";
import "../../src/components/chat/chat-reference.css";
const self={id:1,nickname:"本站茶友",role:"guest",source:"local"};
const remote={id:2,nickname:"海峡之外的互联茶友长名字",role:"member",source:"matrix",source_label:"互联星岛"};
function Fixture(){
 const api=useMemo(()=>new ChatApi("/api/chat"),[]);
 const dir=useRoomMembers(api,1,"fixture",0);
 const [external,setExternal]=useState(true);
 const [dark,setDark]=useState(false);
 const [profile,setProfile]=useState(0);
 const presence:ChatPresence={online_count:external?2:1,items:external?[self,remote]:[self]};
 return <div className="ec-root" data-chat-scheme={dark?"dark":"light"} style={{minHeight:"100vh"}}>
 <header className="ec-topbar"><button type="button" onClick={()=>setDark(v=>!v)}>明暗切换</button><button type="button" onClick={()=>setExternal(v=>!v)}>切换远端在线</button><output>查看成员 {profile}</output></header>
 <main className="diary-fixture" style={{display:"flex",flexWrap:"wrap",alignItems:"start",gap:12,padding:12}}>
 <div className="ec-inspector-panel" style={{width:300,maxWidth:"100%",height:"auto",position:"relative",display:"block",transform:"none"}}><ChatRoomDiary token="fixture" roomId={1} apiBase="/api/chat"/></div>
 <div className="ec-room-panel" style={{width:280,maxWidth:"100%",height:"auto",position:"relative",display:"block",transform:"none"}}><ChatMembersPanel presence={presence} directory={dir} self={self} onProfile={setProfile} federated={true}/></div>
 </main></div>
}
createRoot(document.getElementById("app")!).render(<Fixture/>);
