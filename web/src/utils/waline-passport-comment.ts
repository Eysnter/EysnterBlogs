import {observePassport,passportApi,refreshPassport,type PassportState,type PassportProfile} from "@components/island-passport/passport-session";
import {ChatApiError} from "@components/chat/chat-api";
import "./waline-passport-comment.css";
type Options={path?:unknown;turnstileKey?:unknown;recaptchaV3Key?:unknown;wordLimit?:unknown};
type Result={ok:boolean;comment_id:number|null;status:"approved"|"waiting"|"spam"|null};
const validPath=(p:unknown):p is string=>typeof p==="string"&&(p==="/guestbook/"||p==="/friends/"||/^\/posts\/[a-zA-Z0-9_-]{1,120}\/$/.test(p));
const blockedChallenge=(options:Options)=>Boolean(options.turnstileKey||options.recaptchaV3Key);
function el<K extends keyof HTMLElementTagNameMap>(tag:K,cls="",text=""){const node=document.createElement(tag);if(cls)node.className=cls;if(text)node.textContent=text;return node}
function verified(value:PassportProfile,state:PassportState){return value?.identity?.id===state.session?.identity.id&&value.identity.role===state.session?.identity.role&&(value.kind==="verified_guest"&&value.verified_email&&value.identity.role==="guest"||["member","waline"].includes(value.kind)&&value.identity.role==="member")}
/** Managed comments only. No Waline callback, token substitution, or global fetch mutation. */
export class WalinePassportComment {
 private readonly controller=new AbortController();
 private readonly root=el("section","waline-passport-comment");
 private readonly heading=el("div","wpc-heading");
 private readonly toggle=el("button","wpc-toggle","以岛民通行证署名");
 private readonly hint=el("p","wpc-hint");
 private readonly form=el("form","wpc-form");
 private readonly textarea=el("textarea","wpc-editor");
 private readonly submit=el("button","wpc-submit","寄出岛民留言");
 private readonly result=el("p","wpc-result");
 private readonly reload=el("button","wpc-reload","刷新评论列表");
 private readonly cancel=el("button","wpc-cancel","收起");
 private readonly login=el("a","wpc-login","领取岛民通行证");
 private state:PassportState|null=null;
 private unsubscribe?:()=>void;
 private activeIdentity:number|null=null;
 private busy=false;
 private opened=false;
 private path:string;
 private maxLength:number;
 constructor(private host:HTMLElement,private container:HTMLElement,private options:Options,private refresh:()=>Promise<boolean>){
  this.path=validPath(options.path)?options.path:"";
  const limit=typeof options.wordLimit==="number"?options.wordLimit:1000;this.maxLength=Math.min(1000,Math.max(1,limit||1000));
  if(!this.path||window.self!==window.top)return;
  const title=el("strong","","岛民通行证留言");this.heading.append(title,this.toggle);
  this.root.hidden=true;this.root.setAttribute("aria-label","岛民通行证留言");
  this.toggle.type="button";this.toggle.setAttribute("aria-expanded","false");this.submit.type="submit";this.cancel.type=this.reload.type="button";
  this.login.href="/passport/";this.login.dataset.noSwup="true";
  this.form.hidden=true;this.reload.hidden=true;this.result.setAttribute("role","status");this.result.setAttribute("aria-live","polite");
  this.textarea.rows=4;this.textarea.maxLength=this.maxLength;this.textarea.required=true;this.textarea.placeholder="写下想对小岛说的话…";this.textarea.setAttribute("aria-label","通行证留言");
  const foot=el("div","wpc-actions");foot.append(this.cancel,this.submit);this.form.append(this.textarea,foot);
  this.root.append(this.heading,this.hint,this.login,this.form,this.result,this.reload);
  this.container.before(this.root);
  const {signal}=this.controller;
  this.toggle.addEventListener("click",()=>{this.opened=!this.opened;this.render();if(this.opened)this.textarea.focus()},{signal});
  this.cancel.addEventListener("click",()=>{this.opened=false;this.render();this.toggle.focus()},{signal});
  this.form.addEventListener("submit",e=>{e.preventDefault();void this.send()},{signal});
  this.reload.addEventListener("click",()=>void this.refreshList(),{signal});
  void this.initialize();
 }
 destroy(){this.controller.abort();this.unsubscribe?.();this.root.remove()}
 private async initialize(){
  try{
   const cfg=await passportApi.request<{comment_bridge_enabled:boolean}>("/passport/config",undefined,{signal:this.controller.signal});
   if(this.controller.signal.aborted||cfg.comment_bridge_enabled!==true)return;
   this.root.hidden=false;
   if(blockedChallenge(this.options)){this.hint.textContent="岛民通行证留言暂未接入验证码，请使用下方原 Waline 留言。";this.toggle.hidden=this.login.hidden=true;return}
   this.unsubscribe=observePassport(state=>{this.state=state;this.render()});
  }catch{/* Bridge unavailable: original Waline flow remains unchanged. */}
 }
 private render(){
  if(this.controller.signal.aborted)return;
  const state=this.state,ready=state?.phase==="ready"&&!!state.profile&&!!state.session;
  const id=ready?state!.profile!.identity.id:null;
  if(this.activeIdentity!==null&&id!==null&&this.activeIdentity!==id||state?.phase==="anonymous"&&this.activeIdentity!==null){this.textarea.value="";this.result.textContent="";this.reload.hidden=true;this.opened=false}
  if(id!==null)this.activeIdentity=id;else if(state?.phase==="anonymous")this.activeIdentity=null;
  this.toggle.hidden=!ready;this.login.hidden=ready||state?.phase==="loading";
  if(ready){const profile=state!.profile!;this.hint.textContent="已验证身份："+profile.identity.nickname+"。新留言可使用通行证署名；回复、编辑和原有留言仍由下方 Waline 处理。"}
  else this.hint.textContent=state?.phase==="loading"?"正在确认岛民身份…":state?.phase==="error"?"暂时无法确认岛民身份，请先领取岛民通行证或使用下方原留言方式。":"请先领取岛民通行证；也可以使用下方原 Waline 留言。";
  this.form.hidden=!ready||!this.opened;this.toggle.setAttribute("aria-expanded",String(ready&&this.opened));this.textarea.disabled=this.busy;this.submit.disabled=this.busy;this.cancel.disabled=this.busy;
  this.submit.textContent=this.busy?"正在提交…":"寄出岛民留言";
 }
 private async refreshList(){
  if(this.controller.signal.aborted)return;
  try{if(await this.refresh())this.reload.hidden=true;else{this.reload.hidden=false;this.reload.textContent="刷新评论列表（请先处理下方 Waline 草稿）"}}catch{this.reload.hidden=false}
 }
 private async send(){
  const state=this.state,value=this.textarea.value.trim(),session=state?.session;
  if(this.busy||!state||state.phase!=="ready"||!session||!state.profile||!value||value.length>this.maxLength||blockedChallenge(this.options)||!validPath(this.path))return;
  this.busy=true;this.result.textContent="";this.reload.hidden=true;this.reload.textContent="刷新评论列表";this.render();
  const signal=this.controller.signal,token=session.token;
  try{
   // Revalidate on each send, not just on form render; never pass a native
   // token or profile biology into the Waline SDK or managed third-party route.
   const fresh=await passportApi.request<PassportProfile>("/passport/me",token,{signal});
   if(signal.aborted||this.state?.session?.token!==token||!verified(fresh,state))throw Error("会话身份已变化，请重新登录后提交。");
   const result=await passportApi.request<Result>("/passport/comment",token,{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify({path:this.path,comment:value}),signal});
   if(signal.aborted||this.state?.session?.token!==token)return;
   if(result?.ok!==true)throw Error("服务未确认提交成功。");
   this.textarea.value="";this.opened=false;
   this.result.textContent=result.status==="waiting"?"留言已提交，等待审核。":result.status==="spam"?"留言已提交，暂未公开，请勿重复发送。":"留言已提交"+(result.status==="approved"?"。":"，公开状态以评论列表为准。");
   if(result.status==="approved"||result.status===null){this.reload.hidden=false;await this.refreshList()}
  }catch(e){
   if(signal.aborted||this.state?.session?.token!==token)return;
   if(e instanceof ChatApiError&&[401,403].includes(e.status)){this.result.textContent="身份或评论验证未通过，请检查通行证。身份仍有效时会保留未发送的内容，也可手动使用原 Waline 入口。";void refreshPassport()}
   else if(e instanceof ChatApiError&&e.status===429)this.result.textContent="留言过于频繁，请稍后再试。草稿已保留。";
   else if(e instanceof ChatApiError&&e.status===503)this.result.textContent="岛民留言服务暂不可用，草稿已保留。";
   else this.result.textContent="暂未确认留言是否提交，请先查看下方评论记录，再决定是否重试。草稿已保留。";
  }finally{this.busy=false;this.render()}
 }
}
