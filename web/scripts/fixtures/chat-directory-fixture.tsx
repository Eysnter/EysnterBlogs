import React,{useMemo,useState} from "react";
import {createRoot} from "react-dom/client";
import ChatMembersPanel,{useRoomMembers} from "../../src/components/chat/ChatMembersPanel";
import {ChatApi,type ChatIdentity,type ChatPresence} from "../../src/components/chat/chat-api";
import "../../src/components/chat/chat.css";
import "../../src/components/chat/chat-reference.css";
import "../../src/components/chat/chat-island-skin.css";
const self:ChatIdentity={id:1,nickname:"本站茶友",role:"member"};
const remote={id:2,nickname:"互联站外访客",role:"guest" as const,source:"matrix",source_label:"星岛"};
function Fixture(){
 const api=useMemo(()=>new ChatApi("/api/chat"),[]),[token,setToken]=useState<string|undefined>("fixture"),[room,setRoom]=useState(1),[output,setOutput]=useState(""),[unknown,setUnknown]=useState(false);
 const dir=useRoomMembers(api,room,token,0);
 const presence:ChatPresence={online_count:2,items:[self,remote],unknown};
 return <main className="ec-root" data-chat-scheme="light" style={{minHeight:"100vh",padding:12}}>
  <div><button onClick={()=>setToken(undefined)}>模拟游客登出</button><button onClick={()=>setToken("fixture")}>模拟登录</button><button onClick={()=>setUnknown(v=>!v)}>模拟状态未知</button><button onClick={()=>setRoom(2)}>切换房间</button><output aria-label="动作结果">{output}</output></div>
  <div className="ec-room-panel is-open" style={{width:280,maxWidth:"100%",height:"auto",position:"relative",display:"block",transform:"none"}}><ChatMembersPanel presence={presence} directory={dir} self={token?self:undefined} onProfile={id=>setOutput("profile:"+id)} onMention={p=>setOutput("draft @"+p.nickname)} federated compact/></div>
 </main>
}
createRoot(document.getElementById("app")!).render(<Fixture/>);