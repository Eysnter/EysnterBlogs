import {useEffect,useRef,useState,type FormEvent,type ReactNode} from 'react';
import {Link} from 'react-router-dom';
import {BadgeCheck,BookOpen,ChevronLeft,ChevronRight,CircleAlert,ClipboardList,Clock3,LockKeyhole,RefreshCw,Search,Shield,ShieldCheck,UserRound,Users,X,Plus,MessageSquare,ArrowUpRight} from 'lucide-react';
import {PaperButton} from '../components/PaperIslandPrimitives';
import {ConfirmModal} from '../components/Modal';
import {passportAdminApi,passportConflict,passportError,type PassportAdminApi} from '../services/passportAdminApi';
import {KIND_LABEL,ROLE_LABEL,SOURCE_LABEL,buildAuthorization,capabilityLabel,equalGrants,grantKey,type AuthorizationPatch,type AuthorizationSnapshot,type DirectoryPage,type Grant,type IdentityDetail,type IdentityKind,type IdentityRow} from '../utils/passportAdminData';
import './PublicIdentityAdmin.css';

const KINDS=Object.entries(KIND_LABEL) as [IdentityKind,string][];
const displayDate=(str:string)=>{const d=new Date(str);return Number.isNaN(+d)?'—':d.toLocaleString('zh-CN',{hour12:false})};
const labelScope=(g:Grant,dir:DirectoryPage)=>{if(g.scope.startsWith('room:')){const id=Number(g.scope.slice(5));return dir.rooms.find(r=>r.id===id)?.title||'房间 #'+id+'（不在当前可授予范围）'}return g.scope};
const labelGrant=(g:Grant,d:DirectoryPage)=>ROLE_LABEL[g.role]+' · '+labelScope(g,d);
const auditDelta=(before:AuthorizationSnapshot,after:AuthorizationSnapshot,d:DirectoryPage)=>{
 const lines:string[]=[];
 if(before.verified_badge!==after.verified_badge)lines.push(after.verified_badge?'授予站主认证标识':'撤销站主认证标识');
 for(const g of after.grants)if(!before.grants.some(x=>grantKey(x)===grantKey(g)))lines.push('授予 '+labelGrant(g,d));
 for(const g of before.grants)if(!after.grants.some(x=>grantKey(x)===grantKey(g)))lines.push('撤销 '+labelGrant(g,d));
 return lines;
};
function IdentityChips({row}:{row:IdentityRow}){return <div className="pa-badges">
 <span className={'pa-chip pa-chip--'+row.kind}>{KIND_LABEL[row.kind]}</span>
 {row.verified_badge&&<span className="pa-chip pa-chip--verified"><BadgeCheck size={13}/>站主认证</span>}
 <span className={'pa-chip '+(row.active?'pa-chip--active':'pa-chip--inactive')}>{row.active?'身份可用':'身份停用'}</span>
 {row.grants.length>0&&<span className="pa-chip pa-chip--grant"><Shield size={12}/>授权 {row.grants.length}</span>}
 </div>}
function Status({title,children,action,error=false}:{title:string;children?:ReactNode;action?:ReactNode;error?:boolean}){return <div className={'pa-status'+(error?' pa-status--error':'')} role={error?'alert':'status'}><span className="pa-status-mark">{error?<CircleAlert size={24}/>:<BookOpen size={24}/>}</span><strong>{title}</strong>{children&&<p>{children}</p>}{action}</div>}

export default function PublicIdentityAdmin({api=passportAdminApi}:{api?:PassportAdminApi}){
 const [directory,setDirectory]=useState<DirectoryPage|null>(null),[listLoading,setListLoading]=useState(true),[listError,setListError]=useState('');
 const [searchText,setSearchText]=useState(''),[query,setQuery]=useState(''),[kind,setKind]=useState<IdentityKind|''>(''),[page,setPage]=useState(1),[listRevision,setListRevision]=useState(0);
 const [selected,setSelected]=useState<number|null>(null),[detail,setDetail]=useState<IdentityDetail|null>(null),[detailLoading,setDetailLoading]=useState(false),[detailError,setDetailError]=useState(''),[detailRevision,setDetailRevision]=useState(0);
 const [verified,setVerified]=useState(false),[grants,setGrants]=useState<Grant[]>([]),[room,setRoom]=useState(''),[reason,setReason]=useState('');
 const [saving,setSaving]=useState(false),[conflict,setConflict]=useState(false),[saveError,setSaveError]=useState(''),[feedback,setFeedback]=useState(''),[confirmation,setConfirmation]=useState<AuthorizationPatch|null>(null);
 const detailPanel=useRef<HTMLElement>(null),saveLock=useRef(false);
 const revision=useRef(0);

 useEffect(()=>{
  const ctrl=new AbortController();setListLoading(true);setListError('');setDirectory(null);
  api.list({page,size:25,...(query?{q:query}:{}),...(kind?{kind}:{})},ctrl.signal).then(result=>{
   if(ctrl.signal.aborted)return;
   if(!result.items.length&&page>1){setPage(page-1);return}
   setDirectory(result);
   setSelected(current=>result.items.some(x=>x.id===current)?current:null);
  }).catch(e=>{if(!ctrl.signal.aborted){setDirectory(null);setListError(passportError(e,'list'));setSelected(null)}}).finally(()=>{if(!ctrl.signal.aborted)setListLoading(false)});
  return()=>ctrl.abort();
 },[api,page,query,kind,listRevision]);
 useEffect(()=>{
  revision.current++;const currentRevision=revision.current;
  setDetail(null);setDetailError('');setSaveError('');setConflict(false);setReason('');setRoom('');setConfirmation(null);
  if(selected===null){setDetailLoading(false);return}
  const ctrl=new AbortController();setDetailLoading(true);
  api.detail(selected,ctrl.signal).then(result=>{if(ctrl.signal.aborted||revision.current!==currentRevision)return;if(result.id!==selected)throw Error('身份不一致');setDetail(result);setVerified(result.verified_badge);setGrants(result.grants);setFeedback(text=>text==="授权已保存，正在重新读取最新状态。"?"授权已保存，最新状态已核对。":text)}).catch(e=>{if(!ctrl.signal.aborted)setDetailError(passportError(e,'detail'))}).finally(()=>{if(!ctrl.signal.aborted)setDetailLoading(false)});
  return()=>ctrl.abort();
 },[api,selected,detailRevision]);
 const changed=!!detail&&(verified!==detail.verified_badge||!equalGrants(grants,detail.grants));
 const editable=!!detail&&detail.kind!=='owner'&&!conflict&&!saving;
 const roomRole=directory?.available_roles.find(r=>r.role==='chat_moderator'&&r.enabled&&r.scope_kind==='room');
 const availableRooms=directory?.rooms.filter(r=>!grants.some(g=>g.role==='chat_moderator'&&g.scope==='room:'+r.id))??[];
 const choose=(row:IdentityRow)=>{if(saving)return;setFeedback('');setSelected(row.id);if(window.matchMedia('(max-width: 820px)').matches)window.setTimeout(()=>detailPanel.current?.scrollIntoView({block:'start',behavior:'smooth'}),0)};
 const reload=()=>{if(saving)return;setFeedback('');setListRevision(v=>v+1);setDetailRevision(v=>v+1)};
 const search=(e:FormEvent)=>{e.preventDefault();if(saving)return;if(query===searchText.trim()&&page===1){setListRevision(v=>v+1);return}setPage(1);setSelected(null);setQuery(searchText.trim())};
 const requestSave=()=>{
  if(!detail||!directory||!changed||!editable)return;
  try{const patch=buildAuthorization(detail,verified,grants,reason,directory);setSaveError('');setConfirmation(patch)}catch(e){setSaveError(e instanceof Error?e.message:'授权验证失败')}
 };
 const doSave=async()=>{
  if(!detail||!confirmation||saveLock.current)return;
  const target=detail.id,patch=confirmation;saveLock.current=true;setSaving(true);setConfirmation(null);setFeedback('');setSaveError('');
  try{await api.authorize(target,patch);setFeedback('授权已保存，正在重新读取最新状态。');setListRevision(v=>v+1);setDetailRevision(v=>v+1)}
  catch(e){setSaveError(passportError(e,'save'));if(passportConflict(e))setConflict(true)}
  finally{saveLock.current=false;setSaving(false)}
 };
 const confirmLines=detail&&directory&&confirmation?auditDelta({verified_badge:detail.verified_badge,grants:detail.grants},confirmation,directory):[];
 const reasonDescription=confirmation?'本次修改：'+confirmLines.join('；')+'。理由：'+confirmation.reason+'。授权仅限公开身份，不授予后台账号权限。':'';

 return <div className="pa-page wc-page" data-public-identity-admin>
  <header className="pa-hero"><div className="pa-hero-copy"><div className="pa-overline"><ShieldCheck size={16}/> 岛民管理处 · 身份与授权</div><h1>用户与权限</h1><p>管理访客身份、站主认证与已启用的功能授权。认证标识不等于管理员权限。</p><div className="pa-hero-actions"><PaperButton onClick={reload} disabled={listLoading||saving}><RefreshCw size={16}/>刷新名册</PaperButton><Link to="/users" className="pa-link"><LockKeyhole size={15}/>后台账号管理 <ArrowUpRight size={14}/></Link></div></div><div className="pa-register-art" aria-hidden="true"><div className="pa-register-ring"><BookOpen size={52} strokeWidth={1.4}/><i/><i/></div><span>ISLAND REGISTER</span></div></header>
  <div className="pa-note" role="note"><Shield size={18}/><div><strong>安全分区</strong><span>名册仅使用公开昵称和身份编号；隐藏邮箱、地址及登录凭据。禁言与封禁由聊天室管理负责，不在这里推断状态。</span></div><Link to="/chat-admin" className="pa-link"><MessageSquare size={15}/>聊天室管理</Link></div>
  {feedback&&<div className="pa-feedback" role="status"><BadgeCheck size={17}/>{feedback}</div>}
  <div className="pa-workspace">
   <section className="pa-roster" aria-label="岛民名册">
    <header className="pa-section-head"><div><span className="pa-overline"><Users size={15}/> 登岛记录</span><h2>岛民名册</h2></div>{directory&&<span className="pa-count">共 {directory.total} 位</span>}</header>
    <form className="pa-filters" onSubmit={search}><label className="pa-search"><Search size={17}/><input value={searchText} maxLength={80} onChange={e=>setSearchText(e.target.value)} aria-label="搜索岛民昵称或公开编号" placeholder="昵称 / 公开编号" disabled={saving}/></label><PaperButton disabled={saving} type="submit">搜索</PaperButton><label className="pa-kind-filter"><span>身份类型</span><select aria-label="身份类型" value={kind} onChange={e=>{setKind(e.target.value as IdentityKind|'');setSelected(null);setPage(1)}} disabled={saving}><option value="">全部身份</option>{KINDS.map(([value,label])=><option key={value} value={value}>{label}</option>)}</select></label></form>
    {listLoading?<Status title="正在读取岛民名册">请稍候，核对最新授权状态。</Status>:listError?<Status title="名册暂不可用" error action={<PaperButton onClick={reload}>重试</PaperButton>}>{listError}</Status>:directory?.items.length===0?<Status title={query||kind?'没有匹配的岛民':'还没有登记岛民'}>{query||kind?'试试清除筛选或搜索关键词。':'访客通过支持的身份流程登记后会出现在这里。'}</Status>:directory&&<><ul className="pa-rows" aria-label="岛民记录">{directory.items.map(row=><li key={row.id}><button type="button" className="pa-person" aria-pressed={selected===row.id} aria-label={'查看 '+row.nickname+' 的身份和权限'} onClick={()=>choose(row)} disabled={saving}><span className={'pa-person-art pa-person-art--'+row.kind}><UserRound size={21}/></span><div className="pa-person-body"><strong title={row.nickname}>{row.nickname}</strong><small>#{row.public_id} · {SOURCE_LABEL[row.source]}</small><IdentityChips row={row}/></div><ChevronRight size={20} className="pa-person-arrow"/></button></li>)}</ul><div className="pa-pagination"><PaperButton disabled={page===1||saving} onClick={()=>setPage(p=>Math.max(1,p-1))}><ChevronLeft size={15}/>上一页</PaperButton><span>第 {directory.page} / {Math.max(1,Math.ceil(directory.total/directory.size))} 页</span><PaperButton disabled={directory.page*directory.size>=directory.total||saving} onClick={()=>setPage(p=>p+1)}>下一页<ChevronRight size={15}/></PaperButton></div></>}
   </section>
   <section className="pa-detail" aria-label="身份与权限详情" ref={detailPanel}>
    <header className="pa-section-head"><div><span className="pa-overline"><ClipboardList size={15}/> 通行证档案</span><h2>身份与权限</h2></div>{selected!==null&&<PaperButton aria-label="关闭岛民详情" disabled={saving} onClick={()=>setSelected(null)}><X size={16}/></PaperButton>}</header>
    {selected===null?<Status title="选择左侧一位岛民">查看其实际授权、有效能力及审计记录。</Status>:detailLoading?<Status title="正在读取身份档案">加载当前身份状态和授权历史。</Status>:detailError?<Status title="档案暂不可用" error action={<PaperButton onClick={()=>setDetailRevision(v=>v+1)}>重新读取</PaperButton>}>{detailError}</Status>:detail&&directory&&<>
     <div className="pa-profile"><span className={'pa-person-art pa-person-art--'+detail.kind}><UserRound size={25}/></span><div><h3>{detail.nickname}</h3><small>公开编号 #{detail.public_id} · {SOURCE_LABEL[detail.source]}</small><IdentityChips row={detail}/></div></div>
     <section className="pa-detail-block"><h3><BadgeCheck size={17}/>站主认证标识</h3><p>认证是公开徽章，不自动授予版主或后台权限。</p><label className="pa-toggle"><span><strong>站主认证</strong><small>{verified?'已标记可信身份':'未授予认证标识'}</small></span><input type="checkbox" role="switch" aria-label="站主认证标识" checked={verified} disabled={!editable} onChange={e=>setVerified(e.target.checked)}/></label></section>
     <section className="pa-detail-block"><h3><Shield size={17}/>模块授权 <span className="pa-quiet">{grants.length} 项</span></h3><p>仅授予后端已经启用的功能和明确范围；不提升为后台账号。</p>
       <div className="pa-role-list">{directory.available_roles.map(r=><div key={r.role} className="pa-role-row"><div><strong>{ROLE_LABEL[r.role]}</strong><small>{r.enabled?r.capabilities.map(capabilityLabel).join(' · ')||'由后端执行授权':r.reason||'功能尚未接入'}</small></div><span className={'pa-chip '+(r.enabled?'pa-chip--active':'pa-chip--inactive')}>{r.enabled?'已支持':'未启用'}</span></div>)}</div>
       {grants.length?<ul className="pa-grants">{grants.map(g=><li key={grantKey(g)}><div><strong>{ROLE_LABEL[g.role]}</strong><small>{labelScope(g,directory)}</small></div>{editable&&<PaperButton tone="danger" onClick={()=>setGrants(v=>v.filter(x=>grantKey(x)!==grantKey(g)))} aria-label={'撤销 '+labelGrant(g,directory)}>撤销</PaperButton>}</li>)}</ul>:<p className="pa-empty-inline">当前无额外模块授权。</p>}
       {roomRole&&detail.kind!=='owner'&&availableRooms.length>0&&grants.length<20&&<div className="pa-add-grant"><label><span>选择公开房间</span><select aria-label="选择公开房间" value={room} disabled={!editable} onChange={e=>setRoom(e.target.value)}><option value="">请选择</option>{availableRooms.map(r=><option key={r.id} value={r.id}>{r.title}</option>)}</select></label><PaperButton disabled={!editable||!room} onClick={()=>{if(!availableRooms.some(r=>String(r.id)===room))return;setGrants(v=>[...v,{role:'chat_moderator',scope:'room:'+room}]);setRoom('')}}><Plus size={15}/>授予版主</PaperButton></div>}
       <div className="pa-effective"><LockKeyhole size={17}/><div><strong>当前有效能力（已保存）</strong><p>{detail.capabilities.length?detail.capabilities.map(capabilityLabel).join(' · '):'暂无额外授权能力'}</p></div></div>
       <p className="pa-sub-note">禁言与封禁状态不在通行证接口返回范围内。<Link to="/chat-admin">前往聊天室成员管理</Link>。</p>
     </section>
     {detail.kind==='owner'?<div className="pa-warn"><LockKeyhole size={17}/>站主身份在此仅可查看，不允许变更角色或认证。</div>:<section className="pa-detail-block pa-save"><h3><ClipboardList size={17}/>保存授权变更</h3><label className="pa-reason"><span>授权理由 <small>{reason.length}/200</small></span><textarea rows={2} maxLength={200} aria-label="授权理由" placeholder="记录本次授权或收回权限的原因" value={reason} disabled={!editable} onChange={e=>setReason(e.target.value)}/></label>
       {saveError&&<div className="pa-error" role="alert"><CircleAlert size={16}/>{saveError}</div>}
       {conflict?<PaperButton onClick={()=>setDetailRevision(v=>v+1)}>重新读取最新授权</PaperButton>:<div className="pa-save-actions"><small>{changed?'有未保存修改':'暂无授权变化'}</small><PaperButton disabled={!editable||!changed} onClick={()=>{setVerified(detail.verified_badge);setGrants(detail.grants);setReason('');setSaveError('')}}>放弃修改</PaperButton><PaperButton tone="primary" disabled={!editable||!changed||!reason.trim()} onClick={requestSave}>{saving?'保存中…':'保存授权'}</PaperButton></div>}
     </section>}
     <section className="pa-detail-block pa-audit"><h3><Clock3 size={17}/>授权审计 <span className="pa-quiet">只读记录</span></h3>{detail.audits.length?<ol>{detail.audits.map(a=><li key={a.id}><time dateTime={a.created_at}>{displayDate(a.created_at)}</time><strong>后台管理员 #{a.actor_admin_id}</strong><ul>{auditDelta(a.before,a.after,directory).map((text,i)=><li key={i}>{text}</li>)}</ul>{a.reason&&<p>理由：{a.reason}</p>}</li>)}</ol>:<p className="pa-empty-inline">暂无授权变更记录。</p>}</section>
    </>}
   </section>
  </div>
  <ConfirmModal isOpen={!!confirmation} title="确认修改这位岛民的授权？" message={reasonDescription} confirmText="确认保存授权" variant="warning" onConfirm={()=>void doSave()} onCancel={()=>setConfirmation(null)}/>
 </div>;
}
