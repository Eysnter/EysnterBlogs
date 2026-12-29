import LiveHeightInput from './LiveHeightInput';
import {CENTER_CARD_CATALOG,centerCardBaseId,centerBackgroundSource,type CenterCardBackgrounds,type CenterCardMinHeights,type CenterCardSelectionId,type CenterCardId,type CenterCardKey,type CenterCardBackgroundTarget,type CenterCardSelectionTarget,type CardBgPreset,type PageWidgetScope,type WidgetCardBg} from '../utils/pageWidgetsCatalog';
import WidgetCardBgEditor from './WidgetCardBgEditor';
import ArticleCardInstancePicker from './ArticleCardInstancePicker';
type Props={scope:PageWidgetScope; selected:CenterCardSelectionId|null; multiSelected:readonly CenterCardSelectionId[]|null; dark:boolean; backgrounds:CenterCardBackgrounds; heights:CenterCardMinHeights;onChangeHeight:(id:CenterCardSelectionId,height?:number,target?:CenterCardSelectionTarget)=>void;presets:CardBgPreset[]; onSelect:(id:CenterCardSelectionId|null)=>void;onMultiMode:()=>void;onMultiPick:(id:CenterCardSelectionId)=>void;onClearMulti:()=>void;onCanvas:()=>void;onDark:(dark:boolean)=>void;onChange:(id:CenterCardKey,bg?:WidgetCardBg,target?:CenterCardBackgroundTarget)=>void;onPresets:(v:CardBgPreset[])=>void;repairCount?:number;onRepair?:()=>void};
export default function CenterCardBackgroundPanel({scope,selected,multiSelected,dark,backgrounds,heights,onChangeHeight,presets,onSelect,onMultiMode,onMultiPick,onClearMulti,onCanvas,onDark,onChange,onPresets,repairCount=0,onRepair}:Props){
 const cards=CENTER_CARD_CATALOG.filter(c=>c.scope===scope);if(!cards.length)return null;
 const selectedBase=centerCardBaseId(selected),chosen=cards.find(c=>c.id===selectedBase),individual=!!chosen&&selected!==chosen.id;
 const multi=multiSelected!==null,mode=multi?'multi':chosen&&!individual?'type':'single';
 const target:CenterCardSelectionTarget|undefined=multi?multiSelected:mode==='type'?'type':undefined;
 const key=chosen&&selected?(selected+(dark?':dark':'')) as CenterCardKey:undefined;
 const explicit=key?backgrounds[key]:undefined;
 const source=centerBackgroundSource(backgrounds,selected,dark);
 const bg=source?backgrounds[source]:undefined;
 const origin=source?.replace(/:dark$/,'')===chosen?.id?'同类卡片':'当前卡片';
 const theme=source?.endsWith(':dark')?'深色':'浅色';
 const mixed=multi&&multiSelected.length>1&&new Set(multiSelected.map(id=>{const k=centerBackgroundSource(backgrounds,id,dark);return JSON.stringify(k?backgrounds[k]:null)})).size>1;
 const selectedIds=multi?multiSelected:selected?[selected]:[];
 const mixedHeight=multi&&new Set(selectedIds.map(id=>heights[id]??heights[centerCardBaseId(id)!])).size>1;
 const valueHeight=selected&&!mixedHeight?heights[selected]:undefined;
 const hasHeight=mode==='type'&&chosen?Object.keys(heights).some(id=>centerCardBaseId(id)===chosen.id):selectedIds.some(id=>heights[id]!==undefined);
 return <div className="wbg-section ws-center-bg">
 {repairCount>0&&<div className="wbg-repair-note"><strong>{repairCount} 张侧栏卡片背景与主栏重复</strong><p className="wbg-note">恢复这组重复卡片，不影响布局或主栏。</p><button type="button" className="wbg-upload-btn" onClick={onRepair}>恢复重复侧栏</button></div>}
 <div className="wbg-selection-scope">
   <div className="wbg-selection-head"><strong>卡片设置范围</strong>{multi&&<span role="status" className="wbg-selected-count">已选 {multiSelected.length} 张</span>}</div>
   <div className="wbg-modes wbg-selection-mode" role="group" aria-label="中央卡片设置范围">
     <button type="button" aria-pressed={mode==='single'} className={mode==='single'?'is-active':''} onClick={()=>{if(mode!=='single')onSelect(null)}}>单张卡片</button>
     <button type="button" aria-pressed={mode==='type'} className={mode==='type'?'is-active':''} disabled={!chosen} onClick={()=>chosen&&onSelect(chosen.id)}>同类型</button>
     <button type="button" aria-pressed={mode==='multi'} className={mode==='multi'?'is-active':''} onClick={()=>{if(!multi)onMultiMode()}}>手动多选</button>
   </div>
   <p className="wbg-note">{multi?'点击画布卡片添加或取消（最多 80 张），仅修改所选。':mode==='type'?'统一本主题的同类型卡片（含原有单卡覆盖及以后新增卡片），不影响其他类型。':'单独编辑所点击的卡片，不影响同类型其他卡片。'}</p>
   {multi&&<div className="wbg-selection-actions"><button type="button" className="wbg-upload-btn" onClick={onCanvas}>返回画布点选</button><button type="button" className="wbg-reset-btn" disabled={!multiSelected.length} onClick={onClearMulti}>清空选择</button></div>}
 </div>
 <label className="wbg-select-field"><span>按类型选择</span><select aria-label="选择中央卡片" value={chosen?.id||''} onChange={e=>onSelect((e.target.value||null) as CenterCardId|null)}><option value="">点击预览或选择卡片类型</option>{cards.map(c=><option key={c.id} value={c.id}>{c.label.replace('（统一）','（同类默认）')}</option>)}</select></label>
 {scope==='home'&&(!chosen||chosen.id==='home-post-card'||multi)&&<ArticleCardInstancePicker selected={individual?selected:null} multiSelected={multiSelected} onSelect={multi?onMultiPick:onSelect}/>}
 {chosen&&key?<><div className="wbg-modes" role="group" aria-label="预览背景主题"><button type="button" className={!dark?'is-active':''} onClick={()=>onDark(false)}>浅色</button><button type="button" className={dark?'is-active':''} onClick={()=>onDark(true)}>深色</button></div>
 <p className="wbg-note" aria-live="polite">
   {mixed?'所选背景不一致，以下显示第一张的样式；调整后所有所选统一。':source ? `当前使用${origin}的${theme}设置` : '当前使用组件原始样式'}
   {bg?.mode==='inherit' && '（底色跟随全局）'}
   {bg?.mode==='default' && '（保留组件原始样式）'}
   {dark&&!explicit&&'；修改后将建立深色设置'}
 </p>
 {selected&&<><label className="wbg-select-field"><span>{multi?'所选卡片':mode==='type'?'同类型卡片':'此卡片'}最小高度（px）</span><LiveHeightInput key={selectedIds.join(',')+':'+mode} value={valueHeight} placeholder={mixedHeight?'混合高度 · 输入统一值':individual&&heights[chosen.id]?('继承 '+heights[chosen.id]+'px'):'自动 · 原尺寸'} onChange={value=>onChangeHeight(selected,value,target)}/></label>{hasHeight&&<button type="button" className="wbg-reset-btn" onClick={()=>onChangeHeight(selected,undefined,target)}>恢复自动高度</button>}</>}
 <WidgetCardBgEditor key={key+':'+mode} value={bg} dark={dark} central presets={presets} onPresets={onPresets} onChange={next=>onChange(key,next??(individual||dark||multi?{mode:'default'}:undefined),target)}/>
 {(dark||individual)&&explicit&&!multi&&<button type="button" className="wbg-reset-btn" onClick={()=>onChange(key,undefined,target)}>{individual?'恢复同类默认':'跟随浅色设置'}</button>}
 {mode==='type'&&<details className="wbg-presets"><summary>批量应用（仅中央区域）</summary><p className="wbg-note">批量修改通用背景，保留单篇文章独立设置。</p><button type="button" className="wbg-upload-btn" disabled={!bg||bg.mode==='default'} onClick={()=>onChange(key,bg,'page')}>应用到本页主栏</button><button type="button" className="wbg-upload-btn" disabled={!bg||bg.mode==='default'} onClick={()=>onChange(key,bg,'all')}>应用到全站主栏</button></details>}
 <button type="button" className="wbg-reset-btn" onClick={()=>onSelect(null)}>返回主栏模块</button></>:<p className="wbg-note">{multi?'请先选择需要一起设置的卡片。':'选择类型编辑同类背景，或点击单张卡片。'}</p>}
 </div>;
}