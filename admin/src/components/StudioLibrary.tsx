import {useEffect,useState,type ReactNode,type DragEvent} from 'react';
import {ArrowLeftRight,Check,LockKeyhole,Plus,Search,X} from 'lucide-react';
import {PAGE_SCOPE_LIST,WIDGET_CATALOG,getAvailableWidgetsForScope,type CustomWidgetDef,type PageWidgetScope} from '../utils/pageWidgetsCatalog';
import {ISLAND_CENTER_REGISTRY,islandCenterCatalog} from '../utils/islandCenterLayout';
import {CustomWidgetCreator} from './WidgetStudioExtras';
import './StudioLibrary.css';

type Column='left'|'right';
export type LibraryDestination=Column|'center';
type Filter='all'|'sidebar'|'center'|'cross'|'added';
type Kind='sidebar'|'center'|'cross';
type Entry={id:string;name:string;desc:string;category:'global'|PageWidgetScope;categoryLabel:string;iconKey:string;onlyScopes?:readonly PageWidgetScope[];kind:Kind;available:boolean};
interface Props {
  id:string;onClose:()=>void;scope:PageWidgetScope;column:Column;onColumn:(col:Column)=>void;
  where:(id:string)=>LibraryDestination|null;icon:(key:string,size?:number)=>ReactNode;
  isIsland?:boolean;active?:boolean;preferredDestination?:LibraryDestination;
  onChoose:(id:string,dest:LibraryDestination,moveExisting?:boolean)=>void;onDragStart:(e:DragEvent,id:string,dest:LibraryDestination)=>void;onDragEnd:()=>void;
  customWidgets?:CustomWidgetDef[];onCreateCustomWidget?:(def:CustomWidgetDef)=>void;
}
const filters:{id:Filter;name:string}[]=[{id:'all',name:'全部组件'},{id:'sidebar',name:'侧栏组件'},{id:'center',name:'中央组件'},{id:'cross',name:'跨栏组件'},{id:'added',name:'已添加'}];
const columns={left:'左栏',right:'右栏',center:'中央栏'};
const kindNames:Record<Kind,string>={sidebar:'侧栏专用',center:'中央专用',cross:'跨栏 · 左 / 中 / 右'};
const labels:Record<PageWidgetScope,string>={default:'全站默认',home:'源自主页',post:'源自文章页',friends:'源自友人账',circle:'源自朋友圈',music:'源自音乐馆',anime:'来自追番手账',skills:'源自技能页',dashboard:'源自仪表盘'};
const icons:Record<PageWidgetScope,string>={default:'layers',home:'compass',post:'book-open',friends:'users',circle:'rss',music:'music',anime:'film',skills:'award',dashboard:'bar-chart'};
export default function StudioLibrary({id,onClose,scope,column,onColumn,where,icon,isIsland=false,active=true,preferredDestination,onChoose,onDragStart,onDragEnd,customWidgets=[],onCreateCustomWidget}:Props){
  const [query,setQuery]=useState(''),[filter,setFilter]=useState<Filter>('all'),[more,setMore]=useState(false);
  const [target,setTarget]=useState<LibraryDestination>(preferredDestination??column);
  useEffect(()=>{
    if(active)setTarget(isIsland&&preferredDestination==='center'?'center':preferredDestination==='right'?'right':preferredDestination==='left'?'left':column);
    if(!isIsland)setFilter(v=>v==='center'||v==='cross'?'all':v);
  },[isIsland,active,scope,preferredDestination]);
  const available=getAvailableWidgetsForScope(scope,customWidgets,isIsland?'island-journal':'shirone'),availableIds=new Set(available.map(w=>w.id));
  const here=isIsland?islandCenterCatalog(scope):[];
  const portableIds=new Set(here.filter(x=>x.portable).map(x=>x.id));
  // Classify by native placement capability on the current page, not where an instance sits.
  const sideRows:Entry[]=[...WIDGET_CATALOG.filter(w=>isIsland||!w.islandOnly),...available.filter(x=>!WIDGET_CATALOG.some(y=>y.id===x.id))].map(w=>({...w,kind:portableIds.has(w.id)&&availableIds.has(w.id)?'cross':'sidebar',available:availableIds.has(w.id)}));
  const centralRows:Entry[]=(isIsland?ISLAND_CENTER_REGISTRY:[]).filter(c=>!c.portable&&!sideRows.some(w=>w.id===c.id)).map(c=>{
    const origin=c.scopes[0];return {id:c.id,name:c.name,desc:'中央区域模块',category:origin,categoryLabel:labels[origin],iconKey:icons[origin],onlyScopes:c.scopes,kind:'center',available:c.scopes.includes(scope)};
  });
  const all=[...sideRows,...centralRows],term=query.trim().toLocaleLowerCase();
  const matches=(w:Entry)=>(w.name+' '+w.id+' '+w.categoryLabel+' '+w.desc+' '+kindNames[w.kind]).toLocaleLowerCase().includes(term);
  const matchesFilter=(w:Entry,f:Filter)=>f==='all'||(f==='added'?!!where(w.id):w.kind===f);
  const priority=(w:Entry)=>w.category===scope?0:w.category==='global'?1:2;
  const visible=all.filter(w=>matchesFilter(w,filter)&&w.available&&matches(w)).sort((a,b)=>priority(a)-priority(b));
  const elsewhere=all.filter(w=>matchesFilter(w,filter)&&!w.available&&matches(w)&&filter!=='added');
  const counts=Object.fromEntries(filters.map(f=>[f.id,all.filter(w=>w.available&&matchesFilter(w,f.id)).length])) as Record<Filter,number>;
  const expanded=!!term||more||elsewhere.length===1;
  const destination=(w:Entry):LibraryDestination=>w.kind==='center'?'center':w.kind==='cross'?target:target==='center'?column:target;
  const changeFilter=(value:Filter)=>{setFilter(value);setMore(false);if(value==='sidebar'&&target==='center')setTarget(column)};
  const targetChoice=filter==='sidebar'&&target==='center'?column:target;
  const hasCrossTarget=isIsland&&filter!=='sidebar'&&here.some(x=>x.portable);
  return <aside id={id} className="ws-library ws-panel" aria-label="组件库面板">
    <header className="ws-drawer-title"><h4 tabIndex={-1}>组件库</h4><button type="button" className="ws-dismiss" aria-label="关闭组件库" onClick={onClose}><X size={16}/></button></header>
    <div className="ws-library-filters" role="group" aria-label="组件分类">{filters.filter(f=>(f.id!=='center'&&f.id!=='cross')||isIsland).map(f=><button type="button" key={f.id} data-library-filter={f.id} aria-label={f.name} aria-pressed={filter===f.id} onClick={()=>changeFilter(f.id)}>{f.name}<small>{counts[f.id]}</small></button>)}</div>
    <label className="ws-search"><Search size={13}/><input type="search" className="ws-library-search" value={query} onChange={e=>setQuery(e.target.value)} placeholder="搜索组件" aria-label="搜索可用组件"/></label>
    {filter==='center'?<p className="ws-muted">中央组件只在主栏使用。点击未添加的组件，将自动置于主栏最上方，可在画布中拖动调整位置。</p>:
      <label className="ws-field">添加到栏位<select aria-label="添加到栏位" value={hasCrossTarget?targetChoice:targetChoice==='center'?column:targetChoice} onChange={e=>{const dest=e.target.value as LibraryDestination;setTarget(dest);if(dest!=='center')onColumn(dest)}}><option value="left">左栏</option>{hasCrossTarget&&<option value="center">中央栏</option>}<option value="right">右栏</option></select></label>}
    {onCreateCustomWidget&&target!=='center'&&filter!=='cross'&&filter!=='center'&&<CustomWidgetCreator onCreate={onCreateCustomWidget}/>}
    {filter==='cross'&&<p className="ws-muted">可在左右侧栏与中央栏移动并自动适配样式，选择目标栏后点击即可移入。</p>}
    <div className="ws-shelf"><h5 className="ws-lib-count" aria-live="polite">{term?'搜索结果':filter==='added'?'本页已添加':'本页可用'} <small>{visible.length}</small></h5>
      {visible.map(m=>{const side=where(m.id),dest=destination(m),moveExisting=!!(side&&side!==dest&&m.kind==='cross'&&(filter==='cross'||target==='center'));return <button type="button" key={m.id} className={'ws-swatch'+(side?' ws-added':'')} draggable={!side||moveExisting}
        onDragStart={e=>onDragStart(e,m.id,dest)} onDragEnd={onDragEnd} data-library-widget={m.id} data-library-status={side?'added':'available'} data-library-origin={m.category} data-library-kind={m.kind} data-library-central={m.kind==='center'} data-library-portable={m.kind==='cross'}
        aria-label={(moveExisting?'移动至'+columns[dest]+'：':side?'定位：':'添加：')+m.name} title={moveExisting?'已在'+columns[side!]+'，移至'+columns[dest]:side?'已在'+columns[side]+'，点击定位':m.kind==='center'?'添加到中央栏最上方':m.desc} onClick={()=>onChoose(m.id,dest,moveExisting)}>
        <span className="ws-swatch-icon" data-widget-origin={m.category}>{icon(m.iconKey,14)}</span><span>{m.name}<small className="ws-added-location">{[m.category!=='global'?m.categoryLabel:'',kindNames[m.kind],side?'已在'+columns[side]:''].filter(Boolean).join(' · ')}</small></span>{moveExisting?<ArrowLeftRight size={12}/>:side?<Check size={12}/>:<Plus size={12}/>}</button>})}
      {!visible.length&&<p className="ws-muted">{term?'无匹配组件':filter==='added'?'尚未添加组件':filter==='cross'?'本页无跨栏组件':filter==='center'?'本页暂无中央组件':filter==='sidebar'?'本页暂无侧栏组件':'没有可用组件'}</p>}
      {elsewhere.length>0&&<div className="ws-elsewhere"><button type="button" className="ws-elsewhere-toggle" aria-expanded={expanded} disabled={!!term||elsewhere.length===1} onClick={()=>setMore(v=>!v)}>其他页面可用 <small>{elsewhere.length}</small><span aria-hidden="true">{expanded?'▴':'▾'}</span></button>
        {expanded&&<ul>{elsewhere.map(m=><li key={m.id} data-unavailable-widget={m.id}><span className="ws-swatch-icon" data-widget-origin={m.category}>{icon(m.iconKey,14)}</span><span>{m.name}<small>{m.categoryLabel} · {m.kind==='center'?'中央仅限':'需要'}{m.onlyScopes?.map(s=>PAGE_SCOPE_LIST.find(p=>p.key===s)?.label??s).join('、')||'特定页面'}</small></span><LockKeyhole size={12} aria-hidden="true"/></li>)}</ul>}</div>}
    </div>
  </aside>;
}
