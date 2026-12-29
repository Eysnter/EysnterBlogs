import React,{useState} from "react";
import {createRoot} from "react-dom/client";
import {ChatBlockedList,ChatBlockMemberButton,ChatMutedMessageBoundary,useChatBlocks} from "../../src/components/chat/ChatBlockedList";
import "../../src/components/chat/chat.css";
import "../../src/components/chat/chat-reference.css";
import "../../src/components/chat/chat-island-skin.css";
const one={id:1,nickname:"岛民甲",public_id:"11111111-1111-4111-8111-111111111111"};
const two={id:2,nickname:"岛民乙",public_id:"22222222-2222-4222-8222-222222222222"};
const target={id:3,nickname:"晚茶",public_id:"33333333-3333-4333-8333-333333333333"};
function Fixture(){
 const [owner,setOwner]=useState<typeof one|null>(one),[show,setShow]=useState(false),[notice,setNotice]=useState(""),blocks=useChatBlocks(owner);
 return <main className="ec-root" data-chat-scheme="light" style={{minHeight:"100vh",padding:12}}>
  <div><button onClick={()=>setOwner(one)}>账号甲</button><button onClick={()=>setOwner(two)}>账号乙</button><button onClick={()=>setOwner(null)}>退出</button><button onClick={()=>setShow(true)}>显示时间线</button><button onClick={()=>setNotice(blocks.allowsLiveMessage(target,owner||one)?"提醒已允许":"提醒已抑制")}>模拟实时消息</button><button onClick={()=>setNotice(blocks.allowsLiveMessage(target,one)?"旧会话被允许":"旧会话已抑制")}>模拟旧账号事件</button><output>{notice}</output></div>
  <div aria-label="用户资料"><ChatBlockMemberButton blocks={blocks} target={target}/></div>
  <ChatBlockedList blocks={blocks}/>
  {show&&<section aria-label="主聊天流"><ChatMutedMessageBoundary blocked={blocks.isBlocked(target)} messageId={71} scope={blocks.scope} authorNickname={target.nickname}><div data-message-id={71}><p>样例消息内容</p><img src="/synthetic.png" alt="合成测试图片"/></div></ChatMutedMessageBoundary></section>}
 </main>
}
createRoot(document.getElementById("app")!).render(<Fixture/>);