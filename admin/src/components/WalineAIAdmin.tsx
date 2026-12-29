import {useCallback,useEffect,useState} from 'react';
import axios from 'axios';
import {Bot,CheckCircle2,Clock3,RefreshCw,ShieldAlert,ThumbsDown} from 'lucide-react';
import {API_BASE_URL,getAuthToken} from '../config/api';
import {requestError} from '../utils/requestError';
import './WalineAIAdmin.css';

type Settings={enabled:boolean;provider:'glm'|'deepseek';model:string;daily_limit:number;revision:number;daily_requests:number;provider_available:boolean;hook_configured:boolean};
type Status='queued'|'running'|'review'|'approved'|'rejected'|'failed'|'removed';
type Task={task_id:number;id:string;path:string;status:Status;revision:number;emotions:string[];intents:string[];reply:string|null;excerpt:string|null;risk:'normal'|'review'|'spam'|null;updated_at:string};
type Page={items:Task[];total:number;page:number};
const base=API_BASE_URL+'/api/v1/waline-ai/admin';
const headers=()=>({Authorization:'Bearer '+(getAuthToken()??'')});
const names:Record<Status,string>={queued:'排队中',running:'生成中',review:'待审核',approved:'已展示',rejected:'已拒绝',failed:'失败或过期',removed:'原评论已变更'};
const risks={normal:'常规留言',review:'建议复核',spam:'疑似垃圾留言'};
const formats=(time:string)=>new Date(time).toLocaleString('zh-CN',{month:'2-digit',day:'2-digit',hour:'2-digit',minute:'2-digit'});

export default function WalineAIAdmin(){
 const [draft,setDraft]=useState<Settings|null>(null),[consent,setConsent]=useState(false);
 const [tasks,setTasks]=useState<Page|null>(null),[filter,setFilter]=useState<Status|'all'>('review'),[page,setPage]=useState(1);
 const [busy,setBusy]=useState(false),[loading,setLoading]=useState(true),[notice,setNotice]=useState(''),[error,setError]=useState('');
 const loadSettings=useCallback(async(signal?:AbortSignal)=>{
   const result=await axios.get<Settings>(base+'/settings',{headers:headers(),signal});
   setDraft(result.data);setConsent(result.data.enabled);
 },[]);
 const loadTasks=useCallback(async(signal?:AbortSignal)=>{
   const result=await axios.get<Page>(base+'/tasks',{headers:headers(),params:{status:filter,page},signal});
   setTasks(result.data);
 },[filter,page]);
 useEffect(()=>{const controller=new AbortController();void loadSettings(controller.signal).catch(e=>{if(!controller.signal.aborted)setError(requestError(e).message||'读取设置失败')});return()=>controller.abort()},[loadSettings]);
 useEffect(()=>{const controller=new AbortController();setLoading(true);void loadTasks(controller.signal).catch(e=>{if(!controller.signal.aborted)setError(requestError(e).message||'读取任务失败')}).finally(()=>{if(!controller.signal.aborted)setLoading(false)});return()=>controller.abort()},[loadTasks]);
 function edit<K extends keyof Settings>(key:K,value:Settings[K]){setDraft(old=>old?{...old,[key]:value}:old)}
 const refresh=async()=>{setBusy(true);setError('');try{await Promise.all([loadSettings(),loadTasks()]);setNotice('已刷新')}catch(e){setError(requestError(e).message||'刷新失败')}finally{setBusy(false)}};
 const save=async()=>{
   if(!draft)return;
   setBusy(true);setError('');setNotice('');
   try{
     const {enabled,provider,model,daily_limit,revision}=draft;
     const response=await axios.patch<Settings>(base+'/settings',{enabled,provider,model,daily_limit,revision,consent},{headers:headers()});
     setDraft(response.data);setNotice(enabled?'已开启，仅生成待审核建议，不会自动公开回复':'已关闭 AI 评论处理');await loadTasks();
   }catch(e){setError(requestError(e).message||'保存设置失败')}finally{setBusy(false)}
 };
 const review=async(task:Task,action:'approve'|'reject')=>{
   setBusy(true);setError('');setNotice('');
   try{
     await axios.post(base+'/tasks/'+task.task_id+'/review',{action,revision:task.revision},{headers:headers()});
     setNotice(action==='approve'?'标签和 AI 回复已批准展示':'建议已拒绝，原留言不受影响');
     await loadTasks();
   }catch(e){setError(requestError(e).message||'审核失败，刷新任务后重试')}finally{setBusy(false)}
 };
 return <section className="wc-card waline-ai-panel">
  <header className="waline-ai-head">
   <div className="waline-ai-title"><Bot size={22}/><div><h2>AI 评论助手</h2><p>给留言生成情绪标签、意图分类、审核建议与友好回复。</p></div></div>
   <button className="wc-btn wc-btn-secondary" type="button" disabled={busy} onClick={()=>void refresh()}><RefreshCw size={15}/>刷新</button>
  </header>
  {error&&<p role="alert" className="waline-ai-error">{error}</p>}
  {notice&&<p role="status" className="waline-ai-notice">{notice}</p>}
  {draft?<form className="waline-ai-settings" onSubmit={e=>{e.preventDefault();void save()}}>
   <div className="waline-ai-switch-row">
    <div><strong>自动生成 AI 建议</strong><p>只处理已公开的新 Waline 留言，默认关闭。所有建议须人工批准才会展示。</p></div>
    <button type="button" role="switch" aria-label="自动生成 AI 建议" aria-checked={draft.enabled} className="waline-ai-switch" onClick={()=>edit('enabled',!draft.enabled)} disabled={busy}><span/></button>
   </div>
   <div className="waline-ai-meta"><span className={draft.hook_configured?'wai-ok':'wai-warn'}>{draft.hook_configured?'Waline 连接已配置':'Waline 连接未配置'}</span><span className={draft.provider_available?'wai-ok':'wai-warn'}>{draft.provider_available?'模型可用':'模型未配置'}</span><span>{draft.daily_requests} / {draft.daily_limit} 今日调用</span></div>
   <div className="waline-ai-form">
    <label>模型服务<select className="appearance-input" value={draft.provider} onChange={e=>{edit('provider',e.target.value as Settings['provider']);edit('model','')}} disabled={busy}><option value="glm">智谱 GLM</option><option value="deepseek">DeepSeek</option></select></label>
    <label>模型标识<input className="appearance-input" value={draft.model} maxLength={100} placeholder="留空使用站点默认模型" onChange={e=>edit('model',e.target.value)} disabled={busy}/></label>
    <label>每日调用上限<input className="appearance-input" type="number" min={1} max={100} required value={draft.daily_limit} onChange={e=>edit('daily_limit',Number(e.target.value))} disabled={busy}/></label>
   </div>
   {draft.enabled&&<label className="waline-ai-consent"><input type="checkbox" checked={consent} onChange={e=>setConsent(e.target.checked)}/>我确认公开留言的脱敏文本将发给所选 AI 服务；昵称、邮箱字段、IP、账号令牌不会被发送。自由文本仍可能包含未知敏感信息。</label>}
   <button className="wc-btn wc-btn-primary" type="submit" disabled={busy||(draft.enabled&&(!consent||!draft.hook_configured))}><CheckCircle2 size={16}/>保存设置</button>
  </form>:<p className="waline-ai-muted">正在读取 AI 设置…</p>}
  <div className="waline-ai-inbox">
   <div className="waline-ai-inbox-head"><div><h3>建议收件箱</h3><p>复核 AI 建议，不自动删除原评论，也不会冒充站主发言。</p></div>
    <select className="appearance-input" aria-label="建议筛选" value={filter} onChange={e=>{setFilter(e.target.value as Status|'all');setPage(1)}}>
     <option value="review">待审核</option><option value="queued">排队中</option><option value="running">生成中</option><option value="approved">已展示</option><option value="rejected">已拒绝</option><option value="failed">失败或过期</option><option value="all">全部</option>
    </select>
   </div>
   {loading?<p className="waline-ai-muted">读取任务中…</p>:!tasks?.items.length?<div className="waline-ai-empty"><Clock3 size={25}/><strong>暂无{filter==='all'?'':names[filter]}建议</strong><span>启用后，新公开留言的 AI 建议会出现在这里。</span></div>:<ul className="waline-ai-list">
    {tasks.items.map(task=><li key={task.task_id}>
      <div className="waline-ai-task-head"><div><strong>留言 #{task.id}</strong><span>{task.path}</span></div><span className="waline-ai-muted">{names[task.status]} · {formats(task.updated_at)}</span></div>
      {task.excerpt&&<blockquote>{task.excerpt}</blockquote>}
      <div className="waline-ai-meta">
       {task.risk&&<span className={task.risk==='normal'?'wai-ok':'wai-warn'}><ShieldAlert size={13}/>{risks[task.risk]}</span>}
       {task.emotions.map((v,i)=><span className="wai-emotion" key={'e'+i}>{v}</span>)}{task.intents.map((v,i)=><span className="wai-intent" key={'i'+i}>{v}</span>)}
      </div>
      {task.reply&&<p className="waline-ai-reply"><Bot size={15}/><span><strong>AI 回复建议：</strong>{task.reply}</span></p>}
      {(task.status==='review'||task.status==='approved')&&<div className="waline-ai-actions">
       {task.status==='review'&&<button type="button" className="wc-btn wc-btn-primary" disabled={busy||!draft?.enabled} onClick={()=>void review(task,'approve')}><CheckCircle2 size={15}/>批准展示</button>}
       <button type="button" className="wc-btn wc-btn-secondary" disabled={busy} onClick={()=>void review(task,'reject')}><ThumbsDown size={14}/>{task.status==='approved'?'撤回展示':'拒绝建议'}</button>
      </div>}
    </li>)}
   </ul>}
   {!!tasks&&tasks.total>30&&<nav className="waline-ai-actions" aria-label="AI 建议分页"><span className="waline-ai-muted">共 {tasks.total} 条 · {page}/{Math.ceil(tasks.total/30)}</span><button type="button" className="wc-btn wc-btn-secondary" disabled={page<=1||loading} onClick={()=>setPage(p=>p-1)}>上一页</button><button type="button" className="wc-btn wc-btn-secondary" disabled={tasks.total<=page*30||loading} onClick={()=>setPage(p=>p+1)}>下一页</button></nav>}
  </div>
 </section>
}

