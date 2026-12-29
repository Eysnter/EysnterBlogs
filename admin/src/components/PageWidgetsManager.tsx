import {widgetType,islandCenterCatalog,isIslandCenterPortable,resolveIslandCenterItems,moveIslandCenterItem,islandWidgetDestinationAllowed} from '../utils/islandCenterLayout';
import IslandCenterLayoutEditor from './IslandCenterLayoutEditor';
import StudioLibrary,{type LibraryDestination} from './StudioLibrary';
import { useEffect, useMemo, useState } from 'react';
import { createPortal } from 'react-dom';
import {
  Activity,
  ArrowDown,
  ArrowLeftRight,
  ArrowUp,
  Award,
  BarChart3,
  BookOpen,
  Brain,
  Calendar,
  Clock,
  CloudSun,
  Compass,
  Copy,
  Database,
  Disc3,
  Flame,
  FolderOpen,
  GitBranch,
  GripVertical,
  IdCard,
  Layers,
  ListTree,
  Megaphone,
  MessageSquareText,
  MessagesSquare,
  Music2,
  PieChart,
  PlayCircle,
  Plus,
  Radio,
  RotateCcw,
  Rss,
  Search,
  Settings2,
  Sparkles,
  Tag,
  TrendingUp,
  User,
  Users,
  X,
} from 'lucide-react';
import {
  BUILTIN_LAYOUT_PRESETS,
  DEFAULT_ISLAND_PAGE_WIDGETS,
  DEFAULT_PAGE_WIDGETS,
  PAGE_SCOPE_LIST,
  resolveWidgetCatalogEntry,
  copyCompatibleSidebarLayout,
  normalizeAdminIslandPageWidgets,
  normalizeAdminPageWidgets,
  type CustomWidgetDef,
  type PageWidgetId,
  type PageWidgetItem,
  type PageWidgetScope,
  type PageWidgetsConfig,
} from '../utils/pageWidgetsCatalog';
import WidgetStudio, { type StudioProps } from './WidgetStudio';
import { useAppearanceConfirmation } from './AppearanceSafeguard';
import './PageWidgetsManager.css';
import './PaperIslandWorkbench.css';

interface PageWidgetsManagerProps {
  initialTheme?: 'shirone'|'island-journal';
  value: PageWidgetsConfig;
  islandValue?: PageWidgetsConfig;
  onIslandChange?: (next: PageWidgetsConfig) => void;
  customWidgets?: CustomWidgetDef[];
  onCustomWidgetsChange?: (next: CustomWidgetDef[]) => void;
  centerConfig?: StudioProps['centerConfig'];
  islandCenterConfig?: StudioProps['centerConfig'];
  fullscreenActions?:StudioProps['fullscreenActions'];
  appearance:StudioProps['appearance'];
  island?:StudioProps['island'];
  onChangeIsland?:StudioProps['onChangeIsland'];
  renderQuick:StudioProps['renderQuick'];
  renderContext:StudioProps['renderContext'];
  onConfigure: (id: PageWidgetId, scope: PageWidgetScope, col: "left" | "right", theme?: "shirone" | "island-journal") => void;
  onChange: (next: PageWidgetsConfig) => void;
  onNotify?: (msg: string) => void;
}

function renderWidgetIcon(key: string, size = 16) {
  switch (key) {
    case 'user': return <User size={size} />;
    case 'megaphone': return <Megaphone size={size} />;
    case 'music': return <Music2 size={size} />;
    case 'folder': return <FolderOpen size={size} />;
    case 'book':
    case 'book-open': return <BookOpen size={size} />;
    case 'tag':
    case 'tags': return <Tag size={size} />;
    case 'bar-chart': return <BarChart3 size={size} />;
    case 'calendar': return <Calendar size={size} />;
    case 'list': return <ListTree size={size} />;
    case 'id-card': return <IdCard size={size} />;
    case 'compass': return <Compass size={size} />;
    case 'rss': return <Rss size={size} />;
    case 'search': return <Search size={size} />;
    case 'pie-chart': return <PieChart size={size} />;
    case 'users': return <Users size={size} />;
    case 'flame': return <Flame size={size} />;
    case 'radio': return <Radio size={size} />;
    case 'disc': return <Disc3 size={size} />;
    case 'play-circle': return <PlayCircle size={size} />;
    case 'list-music': return <Music2 size={size} />;
    case 'clock': return <Clock size={size} />;
    case 'brain': return <Brain size={size} />;
    case 'award': return <Award size={size} />;
    case 'layers': return <Layers size={size} />;
    case 'git-branch': return <GitBranch size={size} />;
    case 'activity': return <Activity size={size} />;
    case 'database': return <Database size={size} />;
    case 'trending-up': return <TrendingUp size={size} />;
    case 'moments': return <MessageSquareText size={size} />;
    case 'chat': return <MessagesSquare size={size} />;
    case 'weather': return <CloudSun size={size} />;
    case 'quote': return <Sparkles size={size} />;
    default: return <Layers size={size} />;
  }
}

export default function PageWidgetsManager({
  initialTheme:_initialTheme,
  value,
  islandValue,
  onIslandChange,
  customWidgets = [],
  onCustomWidgetsChange,
  centerConfig, islandCenterConfig,
  appearance, island, onChangeIsland, renderQuick, renderContext, fullscreenActions,
  onConfigure,
  onChange,
  onNotify,
}: PageWidgetsManagerProps) {
  const confirmation=useAppearanceConfirmation();
  const [mode,setMode]=useState<'visual'|'list'>('visual');
  const [activeTheme, setActiveTheme] = useState<'shirone' | 'island-journal'>(() =>
    'island-journal',
  );
  const [activeScope, setActiveScope] = useState<PageWidgetScope>('home');
  const [defaultPreviewPage,setDefaultPreviewPage]=useState<'about'|'archive'>('about');
  const isIslandTheme = activeTheme === 'island-journal';
  useEffect(()=>{if(!isIslandTheme&&activeScope==='anime')setActiveScope('default')},[isIslandTheme,activeScope]);
  const themeLabel = isIslandTheme ? '海岛手账风' : '清新风';
  const activeConfig = isIslandTheme ? (islandValue ?? DEFAULT_ISLAND_PAGE_WIDGETS) : value;
  const activeDefaults = isIslandTheme ? DEFAULT_ISLAND_PAGE_WIDGETS : DEFAULT_PAGE_WIDGETS;
  const commitConfig = (next:PageWidgetsConfig)=>isIslandTheme?(onIslandChange??(()=>{}))(Object.fromEntries(Object.entries(next).map(([key,layout])=>[key,{...layout,clockPlacementVersion:1 as const}])) as PageWidgetsConfig):onChange(next);
  const [pickerCol, setPickerCol] = useState<LibraryDestination | null>(null);
  const [pickerSide,setPickerSide]=useState<'left'|'right'>('left');
  const [dragState, setDragState] = useState<{ id: string; fromCol: 'left' | 'center' | 'right' } | null>(null);
  const [dropCol, setDropCol] = useState<'left' | 'right' | null>(null);
  const [dropTarget, setDropTarget] = useState<{ col: 'left' | 'right'; index: number } | null>(null);

  const scopeMeta = useMemo(
    () => PAGE_SCOPE_LIST.find((s) => s.key === activeScope) || PAGE_SCOPE_LIST[0],
    [activeScope],
  );
  const currentLayout = activeConfig[activeScope] || activeDefaults[activeScope];

  useEffect(() => {
    if (!pickerCol) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setPickerCol(null);
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [pickerCol]);

  const updateCurrentLayout = (updater: (prev: { left: PageWidgetItem[]; right: PageWidgetItem[] }) => { left: PageWidgetItem[]; right: PageWidgetItem[] }) => {
    const nextScopeLayout = updater({
      left: currentLayout.left.map((x) => ({ ...x, ...(x.cardBg ? { cardBg: { ...x.cardBg } } : {}) })),
      right: currentLayout.right.map((x) => ({ ...x, ...(x.cardBg ? { cardBg: { ...x.cardBg } } : {}) })),
    });
    commitConfig({
      ...activeConfig,
      [activeScope]: {...currentLayout,...nextScopeLayout},
    });
  };

  const openPicker=(dest:LibraryDestination)=>{
    setPickerCol(dest);if(dest!=='center')setPickerSide(dest);
  };
  const centerRows=resolveIslandCenterItems(currentLayout,activeScope,islandCenterConfig?.dashboardSections);
  const pickerId=(id:string)=>{
    if(!isIslandTheme)return id;
    const placed=[...currentLayout.left,...currentLayout.right,...centerRows];
    if(placed.some(item=>item.id===id))return id;
    return placed.find(item=>widgetType(item.id)===id)?.id??id;
  };
  const pickerWhere=(id:string):LibraryDestination|null=>{
    const instance=pickerId(id);
    return centerRows.some(x=>x.id===instance)?'center':currentLayout.left.some(x=>x.id===instance)?'left':currentLayout.right.some(x=>x.id===instance)?'right':null;
  };
  const allowDestination=(id:string,dest:LibraryDestination)=>{
    if(!isIslandTheme||islandWidgetDestinationAllowed(currentLayout,activeScope,id,dest,islandCenterConfig?.dashboardSections))return true;
    const name=dest==='left'?'左栏':dest==='right'?'右栏':'中央栏';
    onNotify?.(`${name}已有同类组件，请选择其他栏位。`);
    return false;
  };
  const handleLibraryPick=(key:string,dest:LibraryDestination,moveExisting=false)=>{
    const id=pickerId(key),from=pickerWhere(key);
    const locate=(region:LibraryDestination)=>{
      setPickerCol(null);
      requestAnimationFrame(()=>document.querySelector<HTMLElement>(region==='center'?'[data-center-layout-item="'+id+'"]':'[data-pwm-widget="'+id+'"]')?.scrollIntoView({block:'nearest'}));
    };
    if(from&&(!moveExisting||from===dest)){locate(from);return;}
    if(!allowDestination(id,dest))return;
    if(dest==='center'||from==='center'){
      const next=moveIslandCenterItem(currentLayout,activeScope,id,dest,dest==='center'?0:currentLayout[dest].length,islandCenterConfig?.dashboardSections);
      if(next===currentLayout)return;
      commitConfig({...activeConfig,[activeScope]:next});locate(dest);return;
    }
    const meta=resolveWidgetCatalogEntry(id as PageWidgetId,customWidgets);
    updateCurrentLayout(prev=>{
      const existing=from?prev[from].find(w=>w.id===id):undefined;
      if(from)prev[from]=prev[from].filter(w=>w.id!==id);
      prev[dest].push(existing??{id:id as PageWidgetId,slot:id==='toc'?'sticky':'top',...(id==='island-clock'?{clockStyle:'digital' as const}:{}),...(meta?.defaultCollapseAfter?{collapseAfter:meta.defaultCollapseAfter}:{})});
      return prev;
    });locate(dest);
  };

  const handleRemove = (col: 'left' | 'right', id: PageWidgetId) => {
    updateCurrentLayout((prev) => {
      prev[col] = prev[col].filter((w) => w.id !== id);
      return prev;
    });
  };

  const handleSwapCol = (fromCol: 'left' | 'right', id: PageWidgetId) => {
    const toCol = fromCol === 'left' ? 'right' : 'left';
    if(!allowDestination(id,toCol))return;
    updateCurrentLayout((prev) => {
      const item = prev[fromCol].find((w) => w.id === id);
      if (!item) return prev;
      prev[fromCol] = prev[fromCol].filter((w) => w.id !== id);
      prev[toCol].push(item);
      return prev;
    });
  };

  const handleMoveInCol = (col: 'left' | 'right', index: number, delta: -1 | 1) => {
    const target = index + delta;
    updateCurrentLayout((prev) => {
      const arr = prev[col];
      if (target < 0 || target >= arr.length) return prev;
      const [moved] = arr.splice(index, 1);
      arr.splice(target, 0, moved);
      return prev;
    });
  };

  const handleSetSlot = (col: 'left' | 'right', id: PageWidgetId, nextSlot: 'top' | 'sticky') => {
    updateCurrentLayout((prev) => {
      prev[col] = prev[col].map((w) => (w.id === id ? { ...w, slot: nextSlot } : w));
      return prev;
    });
  };


  const handleResetScope = async () => {
    // Restore membership, column, order and docking; keep retained widgets' own settings.
    const existing=new Map([...currentLayout.left,...currentLayout.right,...(isIslandTheme?resolveIslandCenterItems(currentLayout,activeScope,islandCenterConfig?.dashboardSections):[])].map(it=>[it.id,it]));
    const restoreItem=(factory:PageWidgetItem):PageWidgetItem=>{
      const old=existing.get(factory.id);
      return old ? {...old, id:factory.id, slot:factory.slot} : {...factory};
    };
    const next={
      left: activeDefaults[activeScope].left.map(restoreItem),
      right: activeDefaults[activeScope].right.map(restoreItem),
      ...(isIslandTheme?{center:resolveIslandCenterItems(activeDefaults[activeScope],activeScope).map(item=>{const old=existing.get(item.id);return old?{...old,id:item.id,slot:item.slot}:item}),clockPlacementVersion:1 as const}:{}),
    };
    if(JSON.stringify(next)===JSON.stringify(currentLayout)){onNotify?.(`「${themeLabel} · ${scopeMeta.label}」已是默认布局`);return;}
    if(!await confirmation.request({
      title:`恢复「${themeLabel}」当前页默认布局？`,
      message:`将仅恢复「${themeLabel} · ${scopeMeta.label}」的默认组件列表、三栏位置、顺序和停靠，不会影响另一套主题或其他页面。`,
      detail:'这只是本次编辑草稿，可以撤销，点击保存后才会生效。',
      confirmText:'恢复默认',cancelText:'保留现状',danger:true,
    }))return;
    commitConfig({...activeConfig,[activeScope]:next});
    onNotify?.(`已恢复「${themeLabel} · ${scopeMeta.label}」默认布局草稿，保存后生效`);
  };

  const handleCopyFromOtherTheme = async () => {
    const otherConfig = isIslandTheme ? value : (islandValue ?? DEFAULT_ISLAND_PAGE_WIDGETS);
    const otherDefaults = isIslandTheme ? DEFAULT_PAGE_WIDGETS : DEFAULT_ISLAND_PAGE_WIDGETS;
    const otherLabel = isIslandTheme ? '清新风' : '海岛手账风';
    const src = otherConfig[activeScope] || otherDefaults[activeScope];
    const next = {
      ...(isIslandTheme&&currentLayout.discoveryPlacementVersion===1?{discoveryPlacementVersion:1 as const}:{}),...(isIslandTheme&&currentLayout.center?{center:currentLayout.center.filter(x=>![...src.left,...src.right].some(w=>w.id===x.id))}:{}),
      left: src.left.filter(w=>isIslandTheme||widgetType(w.id)===w.id).map((w) => ({ ...w, ...(w.cardBg ? { cardBg: { ...w.cardBg } } : {}), ...(w.visibility ? { visibility: { ...w.visibility } } : {}) })),
      right: src.right.filter(w=>isIslandTheme||widgetType(w.id)===w.id).map((w) => ({ ...w, ...(w.cardBg ? { cardBg: { ...w.cardBg } } : {}), ...(w.visibility ? { visibility: { ...w.visibility } } : {}) })),
    };
    if (!await confirmation.request({
      title: `从「${otherLabel}」复制本页布局？`,
      message: `将把「${otherLabel} · ${scopeMeta.label}」的左右栏组件复制到当前「${themeLabel}」草稿中（两套主题后续仍独立保存）。`,
      confirmText: '确认复制',
      cancelText: '取消',
    })) return;
    commitConfig({ ...activeConfig, [activeScope]: next });
    onNotify?.(`已将「${otherLabel} · ${scopeMeta.label}」布局复制到「${themeLabel}」`);
  };

  const handleCopyFromScope = async (sourceScope: PageWidgetScope) => {
    if (!sourceScope || sourceScope === activeScope) return;
    const src = activeConfig[sourceScope] || activeDefaults[sourceScope];
    const next=copyCompatibleSidebarLayout(currentLayout,src,activeScope,activeTheme,customWidgets,islandCenterConfig?.dashboardSections);
    const srcLabel = PAGE_SCOPE_LIST.find((s) => s.key === sourceScope)?.label || sourceScope;
    if(JSON.stringify(next)===JSON.stringify(currentLayout)){onNotify?.('两个页面的兼容组件布局已一致');return;}
    const retained=next.left.length+next.right.length,skipped=src.left.length+src.right.length-retained;
    if(!await confirmation.request({
      title:'复制页面布局？',
      message:`将「${srcLabel}」的 ${retained} 个兼容侧栏组件复制到「${scopeMeta.label}」，保留本页中央组件，只替换左右侧栏。`,
      detail:(skipped>0?`其中 ${skipped} 个组件因不适用或与本页中央及其他栏位冲突而跳过。`:'')+'这只是本次编辑草稿，可以撤销，保存后才会生效。',
      confirmText:'复制并替换',cancelText:'保留现状',danger:true,
    }))return;
    commitConfig({...activeConfig,[activeScope]:next});
    onNotify?.(`已复制「${srcLabel}」的兼容组件草稿，保存后生效`);
  };

  const handleDropToPosition = (toCol: 'left' | 'right', toIndex: number) => {
    if (!dragState) return;
    const { id, fromCol } = dragState;
    if(!allowDestination(id,toCol)){setDragState(null);setDropCol(null);setDropTarget(null);return;}
    if(fromCol==='center'){if(isIslandTheme&&isIslandCenterPortable(id))commitConfig({...activeConfig,[activeScope]:moveIslandCenterItem(currentLayout,activeScope,id,toCol,toIndex,islandCenterConfig?.dashboardSections)});setDragState(null);setDropCol(null);setDropTarget(null);return;}
    updateCurrentLayout((prev) => {
      const fromIdx = prev[fromCol].findIndex((w) => w.id === id);
      if (fromIdx === -1) return prev;
      const [item] = prev[fromCol].splice(fromIdx, 1);
      let insertAt = toIndex;
      if (fromCol === toCol && fromIdx < insertAt) {
        insertAt = Math.max(0, insertAt - 1);
      }
      insertAt = Math.max(0, Math.min(prev[toCol].length, insertAt));
      prev[toCol].splice(insertAt, 0, item);
      return prev;
    });
    setDragState(null);
    setDropCol(null);
    setDropTarget(null);
  };

  const handleApplyPreset = async (presetId: string) => {
    const preset = BUILTIN_LAYOUT_PRESETS.find((p) => p.id === presetId);
    if (!preset) return;
    const next=copyCompatibleSidebarLayout(currentLayout,preset.build(activeTheme)[activeScope],activeScope,activeTheme,customWidgets,islandCenterConfig?.dashboardSections,true);
    if (!await confirmation.request({
      title: `应用布局方案「${preset.name}」？`,
      message: preset.desc,
      detail: '仅替换当前页面的左右栏布局，保留中央组件及仍在侧栏的组件设置，其他页面不受影响。点击保存配置后才生效。',
      confirmText: '应用方案',
      cancelText: '取消',
    })) return;
    commitConfig({...activeConfig,[activeScope]:next});
    onNotify?.(`已为「${themeLabel}」应用「${preset.name}」布局方案草稿`);
  };

  const handleExportWidgetsJson = () => {
    const blob = new Blob([JSON.stringify({ theme: activeTheme, pageWidgets: activeConfig, customWidgets }, null, 2)], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `eysnter-${activeTheme}-widgets-${new Date().toISOString().slice(0, 10)}.json`;
    a.click();
    URL.revokeObjectURL(url);
    onNotify?.(`已导出「${themeLabel}」页面组件布局 JSON`);
  };

  const handleImportWidgetsJson = async (file: File) => {
    try {
      const parsed = JSON.parse(await file.text()) as Record<string, unknown>;
      const rawPw = parsed.pageWidgets || parsed;
      commitConfig(isIslandTheme ? normalizeAdminIslandPageWidgets(rawPw,island) : normalizeAdminPageWidgets(rawPw));
      if (Array.isArray(parsed.customWidgets) && onCustomWidgetsChange) {
        onCustomWidgetsChange(parsed.customWidgets as CustomWidgetDef[]);
      }
      onNotify?.(`已导入「${themeLabel}」页面组件布局草稿，点击保存后生效`);
    } catch {
      onNotify?.('导入失败：JSON 文件格式无效');
    }
  };

  const handleSyncStyleToAllPages = (widgetId: PageWidgetId, sourceItem: PageWidgetItem) => {
    const next = {} as PageWidgetsConfig;
    let touched = 0;
    for (const s of PAGE_SCOPE_LIST) {
      const lay = activeConfig[s.key] || activeDefaults[s.key];
      const syncArr = (arr: PageWidgetItem[]) =>
        arr.map((w) => {
          if (w.id !== widgetId) return { ...w };
          touched++;
          const updated: PageWidgetItem = { ...w };
          if (sourceItem.cardBg) updated.cardBg = { ...sourceItem.cardBg };
          else delete updated.cardBg;
          if (sourceItem.surfaceStyle) updated.surfaceStyle = sourceItem.surfaceStyle;
          else delete updated.surfaceStyle;
          return updated;
        });
      next[s.key] = {...lay,left:syncArr(lay.left),right:syncArr(lay.right)};
    }
    commitConfig(next);
    onNotify?.(`已将该卡片的背景与质感同步到「${themeLabel}」全站 ${touched} 处同名组件`);
  };

  const handleApplyBgToScope = async (cardBg: PageWidgetItem['cardBg']) => {
    if(!await confirmation.request({title:'应用到本页全部左右栏？',message:'仅复制当前侧栏卡片的背景到本页其他左右栏组件，中央主栏不会改变。',confirmText:'确认应用左右栏',cancelText:'取消'}))return;
    const applyArr = (arr: PageWidgetItem[]) =>
      arr.map((w) => {
        const nextItem: PageWidgetItem = { ...w };
        if (cardBg) nextItem.cardBg = { ...cardBg };
        else delete nextItem.cardBg;
        return nextItem;
      });
    commitConfig({
      ...activeConfig,
      [activeScope]: {
        ...currentLayout,
        left: applyArr(currentLayout.left),
        right: applyArr(currentLayout.right),
      },
    });
    onNotify?.(`已将当前背景风格批量应用到「${themeLabel} · ${scopeMeta.label}」全部左右栏卡片`);
  };

  const navigation = (
    <div className="pwm-navigation">
      <label className="pwm-scope-select-wrap" title={scopeMeta.routeHint}>
        <Layers size={15} aria-hidden="true" />
        <select className="pwm-scope-select" aria-label="页面组件作用域" value={activeScope}
          onChange={e=>{setActiveScope(e.target.value as PageWidgetScope);setPickerCol(null);setDragState(null);setDropCol(null);setDropTarget(null)}}>
          {PAGE_SCOPE_LIST.filter(scope=>isIslandTheme||scope.key!=='anime').map(scope=><option key={scope.key} value={scope.key}>{scope.label}</option>)}
        </select>
      </label>
      {activeScope==='default'&&isIslandTheme&&mode==='visual'&&<label className="pwm-scope-select-wrap"><select className="pwm-scope-select" aria-label="全站默认预览页面" value={defaultPreviewPage} onChange={e=>setDefaultPreviewPage(e.currentTarget.value==='archive'?'archive':'about')}><option value="about">关于页预览</option><option value="archive">归档页预览</option></select></label>}
      <div className="ws-modes pwm-mode-toggle" aria-label="编辑方式">
        <button type="button" aria-pressed={mode==='visual'} onClick={()=>setMode('visual')}>可视画布</button>
        <button type="button" aria-pressed={mode==='list'} onClick={()=>setMode('list')}>列表编排</button>
      </div>
      {mode==="list"&&<button type="button" className="wc-btn wc-btn-secondary pwm-reset-btn" aria-label="组件库" onClick={()=>openPicker(islandCenterCatalog(activeScope).length?"center":pickerSide)}><Layers size={15}/>组件库</button>}
      <details className="pwm-layout-menu">
        <summary aria-label="布局选项" title="布局选项"><Settings2 size={15} aria-hidden="true"/><span>布局</span></summary>
        <div className="pwm-layout-popup">
          <strong>{themeLabel} · 独立布局</strong>
          <small>{scopeMeta.label} · 左{currentLayout.left.length} · 右{currentLayout.right.length}</small>
          {false && <button
            type="button"
            className="wc-btn wc-btn-secondary pwm-reset-btn"
            onClick={(e) => {
              void handleCopyFromOtherTheme();
              e.currentTarget.closest('details')?.removeAttribute('open');
            }}
          >
            <Copy size={13} aria-hidden="true" /> 从{isIslandTheme ? '清新风' : '海岛手账'}复制本页
          </button>}
          <label className="pwm-copy-wrap">
            <Copy size={13} aria-hidden="true" />
            <select className="pwm-copy-select" value="" aria-label="复制其他页面布局"
              onChange={e=>{
                if(e.target.value)void handleCopyFromScope(e.target.value as PageWidgetScope);
                e.currentTarget.closest('details')?.removeAttribute('open');
              }}>
              <option value="">复制其他页面...</option>
              {PAGE_SCOPE_LIST.filter(s=>s.key!==activeScope).map(s=>
                <option key={s.key} value={s.key}>复制「{s.label}」</option>
              )}
            </select>
          </label>
          <label className="pwm-copy-wrap">
            <Sparkles size={13} aria-hidden="true" />
            <select className="pwm-copy-select" value="" aria-label="一键切换布局预设方案"
              onChange={e=>{
                if(e.target.value)void handleApplyPreset(e.target.value);
                e.currentTarget.closest('details')?.removeAttribute('open');
              }}>
              <option value="">切换布局方案预设...</option>
              {BUILTIN_LAYOUT_PRESETS.map(p=>
                <option key={p.id} value={p.id}>{p.name}</option>
              )}
            </select>
          </label>
          <div style={{display:'grid',gridTemplateColumns:'1fr 1fr',gap:6}}>
            <button type="button" className="wc-btn wc-btn-secondary pwm-reset-btn" onClick={handleExportWidgetsJson}>导出布局</button>
            <label className="wc-btn wc-btn-secondary pwm-reset-btn" style={{cursor:'pointer',justifyContent:'center'}}>
              导入布局
              <input type="file" accept=".json,application/json" style={{display:'none'}} onChange={e=>{const f=e.target.files?.[0];e.target.value='';if(f)void handleImportWidgetsJson(f);e.currentTarget.closest('details')?.removeAttribute('open')}}/>
            </label>
          </div>
          <button type="button" className="wc-btn wc-btn-secondary pwm-reset-btn"
            onClick={e=>{void handleResetScope();e.currentTarget.closest('details')?.removeAttribute('open')}}>
            <RotateCcw size={13} aria-hidden="true"/> 恢复本页布局
          </button>
        </div>
      </details>
    </div>
  );

  return (
    <div className="pwm-root">
      {confirmation.dialog}
      {mode==='list' && (
        <div className="pwm-list-navigation">
          {navigation}
          <div className="ws-modes" role="group" aria-label="列表主题切换">
            <button type="button" aria-pressed={isIslandTheme} onClick={() => setActiveTheme('island-journal')}>海岛手账独立组件</button>
          </div>
        </div>
      )}
      {/* 3. 左栏 | 右栏 宽敞双栏拖拽编排画布 */}
      {mode==='visual' ? <WidgetStudio fullscreenActions={fullscreenActions} navigation={navigation} scope={activeScope} previewPage={activeScope==='default'&&isIslandTheme&&defaultPreviewPage==='archive'?'archive':undefined} layout={currentLayout} canvasTheme={activeTheme} onCanvasThemeChange={()=>setActiveTheme('island-journal')} customWidgets={customWidgets} onCustomWidgetsChange={onCustomWidgetsChange} onSyncStyleToAllPages={handleSyncStyleToAllPages} onApplyBgToScope={handleApplyBgToScope} centerConfig={isIslandTheme ? islandCenterConfig : centerConfig} appearance={appearance} island={island} onChangeIsland={onChangeIsland} renderQuick={renderQuick} renderContext={renderContext} icon={renderWidgetIcon} onConfigure={onConfigure} onLayout={layout=>commitConfig({...activeConfig,[activeScope]:layout})}/> : <div className={'pwm-board'+(isIslandTheme&&islandCenterCatalog(activeScope).length?' pwm-board-three':'')}>
        {(['left', ...(isIslandTheme&&islandCenterCatalog(activeScope).length?['center' as const]:[]), 'right'] as const).map((colKey) => {
          if(colKey==='center')return <div key="center" className="pwm-col-shell pwm-col-center"><IslandCenterLayoutEditor layout={currentLayout} scope={activeScope} defaultLayout={activeDefaults[activeScope]} sections={islandCenterConfig?.dashboardSections} onLayout={layout=>commitConfig({...activeConfig,[activeScope]:layout})} onDragStart={(e,id)=>{e.dataTransfer.setData('application/x-blog-center-module',id);e.dataTransfer.effectAllowed='move';setDragState({id,fromCol:'center'});}} onDragEnd={()=>{setDragState(null);setDropCol(null);setDropTarget(null)}} dragged={dragState?.id??null}/></div>;
          const items = currentLayout[colKey] || [];
          const isLeft = colKey === 'left';
          return (
            <div key={colKey} className={`pwm-col-shell ${isLeft ? 'pwm-col-left' : 'pwm-col-right'}`}>
              <div
                className={`pwm-column ${dropCol === colKey ? 'is-drop-col' : ''}`}
                onDragOver={(e) => {
                  if(dragState?.fromCol==='center'&&!isIslandCenterPortable(dragState.id))return;
                  e.preventDefault();
                  setDropCol(colKey);
                }}
                onDragLeave={(e) => {
                  if (!e.currentTarget.contains(e.relatedTarget as Node)) {
                    setDropCol((prev) => (prev === colKey ? null : prev));
                  }
                }}
                onDrop={(e) => {
                  e.preventDefault();
                  if (dropTarget && dropTarget.col === colKey) {
                    handleDropToPosition(colKey, dropTarget.index);
                  } else {
                    handleDropToPosition(colKey, items.length);
                  }
                }}
              >
                <div className="pwm-col-head">
                  <strong>{isLeft ? '左栏' : '右栏'}</strong>
                  <span className="pwm-col-badge">{items.length} 个</span>
                </div>

                <div className="pwm-col-list">
                  {items.length === 0 ? (
                    <div className="pwm-col-empty">暂无组件（清空后自动隐藏）</div>
                  ) : (
                    items.map((item, idx) => {
                      const meta = resolveWidgetCatalogEntry(item.id,customWidgets);
                      const isDedicated = meta && meta.category !== 'global';
                      const isDragging = dragState?.id === item.id;
                      const isDropBefore =
                        dropTarget?.col === colKey && dropTarget.index === idx;
                      return (
                        <div
                          key={item.id} data-pwm-widget={item.id}
                          draggable
                          title={meta?.desc || undefined}
                          onDragStart={(e) => {
                            e.dataTransfer.effectAllowed = 'move';
                            e.dataTransfer.setData('text/plain', item.id);
                            e.dataTransfer.setData('application/x-blog-widget',item.id);
                            setDragState({ id: item.id, fromCol: colKey });
                          }}
                          onDragEnd={() => {
                            setDragState(null);
                            setDropCol(null);
                            setDropTarget(null);
                          }}
                          onDragOver={(e) => {
                            if(dragState?.fromCol==='center'&&!isIslandCenterPortable(dragState.id))return;
                            e.preventDefault();
                            e.stopPropagation();
                            const rect = e.currentTarget.getBoundingClientRect();
                            const after = e.clientY > rect.top + rect.height / 2;
                            setDropCol(colKey);
                            setDropTarget({ col: colKey, index: after ? idx + 1 : idx });
                          }}
                          onDrop={(e) => {
                            if(dragState?.fromCol==='center'&&!isIslandCenterPortable(dragState.id))return;
                            e.preventDefault();
                            e.stopPropagation();
                            const rect = e.currentTarget.getBoundingClientRect();
                            const after = e.clientY > rect.top + rect.height / 2;
                            handleDropToPosition(colKey, after ? idx + 1 : idx);
                          }}
                          className={`pwm-card pwm-card-compact ${isDragging ? 'is-dragging' : ''} ${isDropBefore ? 'drop-before' : ''}`}
                        >
                          <div className="pwm-compact-left">
                            <span className="pwm-grip" title="按住拖拽排序">
                              <GripVertical size={14} />
                            </span>
                            <span className={`pwm-icon-box ${isDedicated ? 'is-ded' : ''}`} data-widget-origin={meta?.category||'global'}>
                              {renderWidgetIcon(meta?.iconKey || 'layers', 14)}
                            </span>
                            <strong className="pwm-compact-name">{item.customTitle ? item.customTitle+(item.id!==widgetType(item.id)?' · 副本':'') : meta.name}</strong>
                            {isDedicated && <span className="pwm-tag pwm-tag-ded">{meta?.categoryLabel}</span>}
                            {item.cardBg && item.cardBg.mode !== 'default' && (
                              <span className="pwm-tag" title="已配置独立卡片背景">背景</span>
                            )}
                          </div>

                          <div className="pwm-compact-right">
                            {(meta?.collapsible || (isIslandTheme?item.id==='profile'||item.id==='island-clock':['profile','tags','announcement','toc'].includes(item.id))) && (
                              <button type="button" className="pwm-mini-btn pwm-widget-settings" title={`设置：${meta.name}`} aria-label={`设置：${meta.name}`} onClick={()=>onConfigure(item.id,activeScope,colKey,activeTheme)}>
                                <Settings2 size={14}/><span>设置</span>
                              </button>
                            )}
                            <div className="pwm-slot-seg" role="group" aria-label="停靠方式">
                              <button
                                type="button"
                                className={`pwm-slot-seg-btn ${item.slot !== 'sticky' ? 'is-active' : ''}`}
                                onClick={() => handleSetSlot(colKey, item.id, 'top')}
                                title="固定在页面顶部区域，不随屏幕滚动"
                              >
                                吸顶
                              </button>
                              <button
                                type="button"
                                className={`pwm-slot-seg-btn ${item.slot === 'sticky' ? 'is-active is-follow' : ''}`}
                                onClick={() => handleSetSlot(colKey, item.id, 'sticky')}
                                title="向下滚动时吸附在顶栏下方一直跟随"
                              >
                                跟随
                              </button>
                            </div>
                            <button
                              type="button"
                              className="pwm-mini-btn"
                              title={isLeft ? '移至右栏' : '移至左栏'}
                              onClick={() => handleSwapCol(colKey, item.id)}
                            >
                              <ArrowLeftRight size={13} />
                            </button>
                            <button
                              type="button"
                              className="pwm-mini-btn"
                              title="上移"
                              disabled={idx === 0}
                              onClick={() => handleMoveInCol(colKey, idx, -1)}
                            >
                              <ArrowUp size={13} />
                            </button>
                            <button
                              type="button"
                              className="pwm-mini-btn"
                              title="下移"
                              disabled={idx === items.length - 1}
                              onClick={() => handleMoveInCol(colKey, idx, 1)}
                            >
                              <ArrowDown size={13} />
                            </button>
                            <button
                              type="button"
                              className="pwm-remove-btn"
                              title="移除"
                              onClick={() => handleRemove(colKey, item.id)}
                            >
                              <X size={13} />
                            </button>
                          </div>
                        </div>
                      );
                    })
                  )}
                </div>

                <button
                  type="button"
                  className="pwm-add-btn"
                  data-pwm-add={colKey}
                  onClick={() => openPicker(colKey)}
                >
                  <Plus size={15} />
                  <span>添加{isLeft ? '左栏' : '右栏'}组件</span>
                </button>
              </div>
            </div>
          );
        })}
      </div>

      }
      {/* 列表编排与可视画布共用同一套组件库，中央组件不单独提供添加按钮。 */}
      {pickerCol&&createPortal(
        <div className="pwm-modal-backdrop" role="dialog" aria-modal="true" aria-label="添加页面组件" onClick={e=>{if(e.target===e.currentTarget)setPickerCol(null)}}>
          <div className="pwm-list-library-modal">
            <StudioLibrary id="pwm-list-library" onClose={()=>setPickerCol(null)} scope={activeScope} column={pickerSide} onColumn={setPickerSide} preferredDestination={pickerCol} where={pickerWhere} icon={renderWidgetIcon} isIsland={isIslandTheme} customWidgets={customWidgets} onChoose={handleLibraryPick} onDragStart={e=>e.preventDefault()} onDragEnd={()=>{}}/>
          </div>
        </div>,document.body)}
    </div>
  );
}
