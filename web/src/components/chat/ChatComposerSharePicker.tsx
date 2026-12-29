import React,{useEffect,useState,useRef} from "react";
import {Icon,Modal} from "./chat-ui";
import {acceptCatalogPage,buildComposerShareDraft,CHAT_CATALOG_PAGE_SIZE,CHAT_SHARE_KINDS,CHAT_SHARE_LABELS,type ChatCatalogKind,type ChatCatalogPage} from "./chat-share-catalog";
import "./chat-composer-share.css";

type Props={currentDraft:string;messageLimit:number;onClose:()=>void;onInsert:(text:string)=>void};
const EMPTY:ChatCatalogPage={items:[],total:0,nextOffset:null};
function Glyph({kind}:{kind:ChatCatalogKind}){
 return <svg viewBox="0 0 24 24" width="19" height="19" fill="none" stroke="currentColor" strokeWidth="1.65" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
  {kind==="article"?<><path d="M7 3h8l4 4v14H7z"/><path d="M14 3v5h5M10 12h6m-6 4h6"/></>:kind==="friend"?<><path d="M9 15l6-6m-5 8-3 3a4 4 0 01-6-6l5-5a4 4 0 016 0m2-2 3-3a4 4 0 016 6l-5 5a4 4 0 01-6 0" transform="translate(1 0) scale(.92)"/></>:kind==="moment"?<><rect x="4" y="5" width="16" height="16" rx="3"/><path d="M8 3v4m8-4v4M4 11h16m-11 4h6m-6 3h4"/></>:kind==="music"?<><path d="M9 18V5l11-2v13M9 8l11-2"/><ellipse cx="6" cy="18" rx="3" ry="2.5"/><ellipse cx="17" cy="16" rx="3" ry="2.5"/></>:<><rect x="3" y="5" width="18" height="14" rx="3"/><path d="m4 7 8 6 8-6"/></>}
 </svg>
}
export default function ChatComposerSharePicker({currentDraft,messageLimit,onClose,onInsert}:Props){
 const [kind,setKind]=useState<ChatCatalogKind>("article"),[search,setSearch]=useState(""),[query,setQuery]=useState(""),[offset,setOffset]=useState(0),[refresh,setRefresh]=useState(0);
 const [state,setState]=useState<{key:string;page:ChatCatalogPage;error:string}|null>(null);
 const [selected,setSelected]=useState(""),[confirmation,setConfirmation]=useState<{text:string;url:string}|null>(null);
 const searchRef=useRef<HTMLInputElement>(null),tabs=useRef<Array<HTMLButtonElement|null>>([]);
 const key=kind+"\0"+query+"\0"+offset+"\0"+refresh;
 const matching=state?.key===key?state:null,busy=!matching,page=matching?.page??EMPTY,error=matching?.error??"";
 const chosen=page.items.find(i=>i.url===selected);
 const replaceRequired=currentDraft.length>0;
 const confirmed=!replaceRequired||confirmation?.text===currentDraft&&confirmation?.url===chosen?.url;
 const prepared=chosen&&buildComposerShareDraft(chosen,currentDraft,confirmed,messageLimit,window.location.origin);
 const tooLong=!!chosen&&buildComposerShareDraft(chosen,"",true,messageLimit,window.location.origin)===null;
 useEffect(()=>{
  const ctrl=new AbortController();
  const params=new URLSearchParams({kind,q:query,offset:String(offset)});
  (async()=>{
   try{
    const response=await fetch("/api/chat-share-catalog/?"+params,{method:"GET",credentials:"omit",cache:"no-store",signal:ctrl.signal});
    if(!response.ok)throw Error("公开分享目录暂不可用，请稍后重试。");
    const parsed=acceptCatalogPage(await response.json(),kind,window.location.origin);
    if(!ctrl.signal.aborted)setState({key,page:parsed,error:""});
   }catch{
    if(!ctrl.signal.aborted)setState({key,page:EMPTY,error:"公开分享目录暂不可用，请稍后重试。"});
   }
  })();
  return ()=>ctrl.abort();
 },[key,kind,query,offset]);
 function deselect(){setSelected("");setConfirmation(null)}
 function changeKind(next:ChatCatalogKind){
  if(next===kind)return;setKind(next);setSearch("");setQuery("");setOffset(0);deselect();
 }
 function changePage(next:number){setOffset(next);deselect()}
 function submitSearch(e:React.FormEvent){e.preventDefault();const next=search.trim();setQuery(next);setOffset(0);if(next===query&&offset===0)setRefresh(r=>r+1);deselect()}
 function choose(url:string){setSelected(url);setConfirmation(null)}
 return <Modal title="分享文章或友链" className="ec-share-catalog" subtitle="把岛上的一页、一次相遇，带进茶室。" onClose={onClose}>
  <div className="ec-share-catalog-tabs" role="tablist" aria-label="分享内容类型">
   {CHAT_SHARE_KINDS.map((tab,index)=><button type="button" role="tab" key={tab} id={"ec-share-tab-"+tab} aria-controls="ec-share-panel" aria-selected={kind===tab} tabIndex={kind===tab?0:-1} ref={node=>{tabs.current[index]=node}} onClick={()=>changeKind(tab)} onKeyDown={e=>{
    const next=e.key==="ArrowRight"?(index+1)%CHAT_SHARE_KINDS.length:e.key==="ArrowLeft"?(index-1+CHAT_SHARE_KINDS.length)%CHAT_SHARE_KINDS.length:e.key==="Home"?0:e.key==="End"?CHAT_SHARE_KINDS.length-1:-1;
    if(next>=0){e.preventDefault();changeKind(CHAT_SHARE_KINDS[next]);tabs.current[next]?.focus()}
   }}><Glyph kind={tab}/><span>{CHAT_SHARE_LABELS[tab]}</span></button>)}
  </div>
  <div role="tabpanel" id="ec-share-panel" aria-labelledby={"ec-share-tab-"+kind} className="ec-share-catalog-panel">
   <form className="ec-share-catalog-search" onSubmit={submitSearch}><label><Icon name="search" size={18}/><input ref={searchRef} autoFocus type="search" aria-label="搜索公开内容" maxLength={100} value={search} onChange={e=>setSearch(e.target.value)} placeholder={"搜索"+CHAT_SHARE_LABELS[kind]+"的标题、描述或分类…"}/></label><button className="ec-outline" type="submit">搜索</button></form>
   <div className="ec-share-catalog-status" role="status" aria-live="polite">{busy?"正在翻阅公开目录…":error?"目录加载失败":page.total?("找到 "+page.total+" 条 · 第 "+(Math.floor(offset/CHAT_CATALOG_PAGE_SIZE)+1)+" 页"):"暂无匹配内容"}</div>
   <div className="ec-share-catalog-list" aria-busy={busy}>
    {busy?<div className="ec-share-catalog-empty"><Glyph kind={kind}/><b>稍等一会儿</b><span>正在整理岛上公开内容。</span></div>:error?<div className="ec-share-catalog-empty" role="alert"><Glyph kind={kind}/><b>{error}</b><button type="button" className="ec-outline" onClick={()=>setRefresh(r=>r+1)}>重新读取</button></div>:page.items.length===0?<div className="ec-share-catalog-empty"><Glyph kind={kind}/><b>没有找到符合条件的公开内容</b><span>试试其他关键词，或切换内容分类。</span>{query&&<button type="button" className="ec-outline" onClick={()=>{setSearch("");setQuery("");setOffset(0);deselect();searchRef.current?.focus()}}>清空搜索</button>}</div>:page.items.map(item=><button type="button" key={item.url} className="ec-share-catalog-card" aria-pressed={selected===item.url} onClick={()=>choose(item.url)}>
     <span className="ec-share-catalog-icon"><Glyph kind={item.kind}/></span>
     <span className="ec-share-catalog-copy"><strong>{item.title}</strong>{item.description&&<span className="ec-share-catalog-description">{item.description}</span>}<span className="ec-share-catalog-meta">{item.category&&<span>{item.category}</span>}{item.date&&<time dateTime={item.date}>{item.date}</time>}{!item.category&&!item.date&&<span>{CHAT_SHARE_LABELS[item.kind]}</span>}</span></span>
     <span className="ec-share-catalog-check">{selected===item.url?<Icon name="check" size={17}/>:<span>选择</span>}</span>
    </button>)}
   </div>
   {(offset>0||page.nextOffset!==null)&&<nav className="ec-share-catalog-pagination" aria-label="目录分页"><button type="button" className="ec-outline" disabled={busy||offset===0} onClick={()=>changePage(Math.max(0,offset-CHAT_CATALOG_PAGE_SIZE))}>上一页</button><span>第 {Math.floor(offset/CHAT_CATALOG_PAGE_SIZE)+1} 页</span><button type="button" className="ec-outline" disabled={busy||page.nextOffset===null||page.nextOffset<=offset} onClick={()=>{if(page.nextOffset!==null&&page.nextOffset>offset)changePage(page.nextOffset)}}>下一页</button></nav>}
  </div>
  <div className="ec-share-catalog-footer">
   <div className="ec-share-catalog-selection"><span>{chosen?"已选择："+chosen.title:"请先选中一条公开内容"}</span><small>仅插入分享草稿，不会自动发送、访问外部链接或播放媒体。</small></div>
   {replaceRequired&&<label className="ec-share-catalog-confirm"><input type="checkbox" checked={!!confirmed&&!!chosen} disabled={!chosen} onChange={e=>setConfirmation(e.target.checked&&chosen?{text:currentDraft,url:chosen.url}:null)}/><span>确认替换现有文字草稿<small>分享卡片需要占用整条消息正文；未确认或取消不会改变原文字，也不会删除附件。</small></span></label>}
   {tooLong&&<p className="ec-error" role="alert">分享卡片超过此房间的消息长度限制。</p>}
   <div className="ec-modal-actions"><button type="button" className="ec-outline" onClick={onClose}>取消</button><button type="button" className="ec-primary" disabled={!prepared||busy||!!error} onClick={()=>{if(prepared&&!busy&&!error)onInsert(prepared)}}>插入草稿</button></div>
  </div>
 </Modal>
}