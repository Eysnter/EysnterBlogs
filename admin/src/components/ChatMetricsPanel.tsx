import {useEffect,useRef,useState} from 'react';
import {Activity,Clock3,Cpu,Database,HardDrive,MessageSquare,Radio,RefreshCw,Users,Wifi} from 'lucide-react';
import axios from 'axios';
import {API_BASE_URL,getAuthToken} from '../config/api';
import './ChatMetricsPanel.css';

type Snapshot={scope:'api_process';sampled_at:string;
 connections:{websockets:number;unique_identities:number;room_seats:number;occupied_rooms:number};
 process:{cpu_percent_one_core:number|null;cpu_sample_seconds:number|null;rss_bytes:number|null};
 database:{rooms:number;active_rooms:number;messages_total:number;messages_retracted:number;messages_24h:number;query_ms:number}};
const REFRESH_MS=30000;
const integer=(v:number|null|undefined)=>typeof v==='number'&&Number.isFinite(v)?v.toLocaleString('zh-CN'):'—';
const duration=(v:number|null|undefined)=>typeof v==='number'&&Number.isFinite(v)?v.toLocaleString('zh-CN',{maximumFractionDigits:1})+' ms':'—';
const memory=(v:number|null|undefined)=>typeof v==='number'&&Number.isFinite(v)?(v/(1024*1024)).toFixed(1)+' MiB':'—';
const timestamp=(v:string)=>new Date(v).toLocaleString('zh-CN',{hour12:false});
export default function ChatMetricsPanel(){
 const [data,setData]=useState<Snapshot|null>(null),[latency,setLatency]=useState<number|null>(null),[busy,setBusy]=useState(false),[error,setError]=useState('');
 const refreshRef=useRef<()=>void>(()=>{});
 useEffect(()=>{
  let stopped=false,controller:AbortController|null=null,timer:number|undefined;
  const schedule=()=>{if(timer!==undefined)window.clearTimeout(timer);if(!stopped&&document.visibilityState==='visible')timer=window.setTimeout(load,REFRESH_MS)};
  const load=()=>{if(stopped||controller||document.visibilityState!=='visible')return;if(timer!==undefined)window.clearTimeout(timer);
   controller=new AbortController();const active=controller,t0=performance.now();setBusy(true);setError('');
   void axios.get<Snapshot>(API_BASE_URL+'/api/v1/chat-admin/metrics',{headers:{Authorization:'Bearer '+(getAuthToken()??'')},signal:active.signal,timeout:15000})
    .then(r=>{if(!stopped&&!active.signal.aborted){const ms=performance.now()-t0;if(r.data?.scope!=='api_process')throw Error('Unexpected metrics response');setData(r.data);setLatency(ms)}})
    .catch(()=>{if(!stopped&&!active.signal.aborted)setError('读取监控失败，暂保留上次成功采样。')})
    .finally(()=>{if(controller===active)controller=null;if(!stopped){setBusy(false);schedule()}})
  };
  const visibility=()=>{if(document.visibilityState==='hidden'){if(timer!==undefined)window.clearTimeout(timer);controller?.abort()}else load()};
  refreshRef.current=load;document.addEventListener('visibilitychange',visibility);timer=window.setTimeout(load,0);
  return()=>{stopped=true;refreshRef.current=()=>{};if(timer!==undefined)window.clearTimeout(timer);controller?.abort();document.removeEventListener('visibilitychange',visibility)};
 },[]);
 const c=data?.connections,p=data?.process,d=data?.database;
 const metrics=[
  {label:'WebSocket 连接',value:integer(c?.websockets),desc:'含同一身份的多窗口连接',icon:Wifi,tone:'mint'},
  {label:'在线身份',value:integer(c?.unique_identities),desc:'本进程内按聊天身份去重',icon:Users,tone:'sky'},
  {label:'房间在线席位',value:integer(c?.room_seats),desc:'每个房间内去重后相加',icon:Radio,tone:'lav'},
  {label:'有连接的房间',value:integer(c?.occupied_rooms),desc:'本进程当前有连接的房间数',icon:MessageSquare,tone:'peach'},
  {label:'进程 CPU',value:p?.cpu_percent_one_core==null?'—':p.cpu_percent_one_core.toFixed(1)+'%',desc:p?.cpu_sample_seconds==null?'等待第二次采样':'过去 '+p.cpu_sample_seconds+' 秒平均 · 单核 100%',icon:Cpu,tone:'sky'},
  {label:'进程驻留内存',value:memory(p?.rss_bytes),desc:'当前 RSS / Windows 工作集',icon:HardDrive,tone:'lav'},
  {label:'数据库聚合耗时',value:duration(d?.query_ms),desc:'本次两条统计查询的真实耗时',icon:Database,tone:'mint'},
  {label:'后台往返耗时',value:duration(latency),desc:'浏览器到 API 完成响应，非网络 Ping',icon:Clock3,tone:'peach'}
 ];
 return <section className="wc-card cha-card cha-metrics"><header className="cha-card-head"><div><span className="cha-card-icon"><Activity size={20}/></span><div><h2>聊天室运行监控</h2><p>API 进程与数据库聚合 · 只读 · 每 30 秒刷新（本页可见时）</p></div></div><button type="button" className="wc-btn wc-btn-secondary" disabled={busy} onClick={()=>refreshRef.current()}><RefreshCw className={busy?'cha-metrics-spin':''} size={16}/>{busy?'采样中…':'立即刷新'}</button></header>
 <div className="cha-card-body"><aside className="cha-metrics-note"><Activity size={18}/><div><strong>当前 API 进程，不代表整台服务器</strong><p>在线连接仅统计此进程；房间与消息来自当前数据库。CPU 按单核计量，可能高于 100%。没有探测外部站点或采集访客 IP、令牌、消息正文。</p></div></aside>
 <div className="cha-metrics-state" role="status">{error?<strong className="cha-metrics-error">{error}</strong>:busy&&!data?'正在读取实时采样…':data?'采样时间：'+timestamp(data.sampled_at):'尚未采样'}{error&&data&&<small>上次成功：{timestamp(data.sampled_at)}</small>}</div>
 <div className="cha-metrics-grid">{metrics.map(m=><article className="cha-metrics-card" key={m.label}><span className={'cha-stat-icon '+m.tone}><m.icon size={18}/></span><div><small>{m.label}</small><strong>{m.value}</strong><p>{m.desc}</p></div></article>)}</div>
 <h3>聊天室数据概况</h3><div className="cha-metrics-summary">{[{label:'房间总数',value:integer(d?.rooms)},{label:'启用房间',value:integer(d?.active_rooms)},{label:'历史消息 (含撤回)',value:integer(d?.messages_total)},{label:'过去 24 小时消息 (含撤回)',value:integer(d?.messages_24h)},{label:'已撤回消息',value:integer(d?.messages_retracted)}].map(v=><div key={v.label}><small>{v.label}</small><strong>{v.value}</strong></div>)}</div>
 </div></section>
}

