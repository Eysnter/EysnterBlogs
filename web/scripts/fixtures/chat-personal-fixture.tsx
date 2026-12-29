import React from "react";
import {createRoot} from "react-dom/client";
import ChatAuthModal from "../../src/components/chat/ChatAuthModal";
import ChatPersonalCenter from "../../src/components/chat/ChatPersonalCenter";
import ChatPreferencesPanel,{useChatPreferences} from "../../src/components/chat/ChatPreferencesPanel";
import {ChatApi} from "../../src/components/chat/chat-api";
import "../../src/components/chat/chat.css";
import "../../src/components/chat/chat-reference.css";
import "../../src/components/chat/chat-personal.css";
const api=new ChatApi("/api/chat");
const profile={id:101,nickname:"茶室测试成员",role:"member",avatar_url:""} as const;
const session={token:"synthetic-token-not-a-real-credential",identity:profile,expires_at:"2099-01-01T00:00:00Z",provider:"waline" as const};
const root=createRoot(document.getElementById("app")!);
const center=location.hash==="#profile";
function Fixture(){const {preferences,setPreference}=useChatPreferences();return <div className="ec-root" data-chat-scheme={location.search.includes("dark")?"dark":"light"} style={{minHeight:"100vh"}}><div className="ec-topbar">Eysnter Blog · 茶室组件隔离测试</div>{center?<ChatPersonalCenter api={api} apiBase="/api/chat" session={session} roomId={1} busy={false} onClose={()=>{}} onLogout={()=>{}} onIdentityChange={()=>{}} preferencesPanel={<ChatPreferencesPanel preferences={preferences} setPreference={setPreference}/>}/>:<ChatAuthModal api={api} session={null} busy={false} error="" onGuest={()=>{}} onMember={()=>{}} onWaline={async(token)=>{document.body.dataset.walineExchanged=String(token==="fixture-token")}} onClose={()=>{}} onClearError={()=>{}}/>}</div>};root.render(<Fixture/>);


