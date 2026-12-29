import React,{useId,useMemo,useState} from "react";
import {Card,Input,NoData,Tabs,Tag,Title} from "animal-island-ui";
import {IslandIcon} from "./IslandIcon";
import {archiveYearOpen,archiveMonthOpen,groupArchivePosts,normalizeArchiveFold,type ArchiveOpenOverrides,type IslandArchiveFold} from "./island-archive-fold";
import "./island-archive.css";
export interface IslandArchivePost{slug:string;url:string;title:string;published:string;category:string;tags:string[];words?:number}
interface IslandArchiveViewProps{defaultTab?:"year"|"category"|"tag";initialCategory?:string;initialTag?:string;posts:IslandArchivePost[];defaultFold?:IslandArchiveFold;designPreview?:boolean}
function ArchiveFilters({items,selected,select,total,tags=false}:{items:{name:string;count:number}[];selected:string;select:(name:string)=>void;total:number;tags?:boolean}){
 return <Card pattern="default" className="ij-widget-card"><div className="ij-tag-cloud" role="group" aria-label={tags?"按标签筛选":"按分类筛选"}>
  <button className="ij-filter-chip" type="button" aria-pressed={!selected} onClick={()=>select("")}>{tags?"全部标签":"全部分类"} ({total})</button>{items.map(({name,count})=><button key={name} className="ij-filter-chip" type="button" aria-pressed={selected===name} onClick={()=>select(selected===name?"":name)}>{tags&&"#"}{name} ({count})</button>)}
 </div></Card>
}
function TaxonomyDisclosure({label,count,children}:{label:string;count:number;children:()=>React.ReactNode}){
 const [open,setOpen]=useState(false);return <details onToggle={e=>setOpen(e.currentTarget.open)}><summary><span>{label}</span><span>{count} 篇</span></summary>{open&&children()}</details>
}
export const IslandArchiveView:React.FC<IslandArchiveViewProps>=({defaultTab="year",initialCategory="",initialTag="",posts,defaultFold="all-open",designPreview=false})=>{
 const [activeTab,setActiveTab]=useState<string>(defaultTab),[query,setQuery]=useState(""),[selectedCategory,setSelectedCategory]=useState(initialCategory),[selectedTag,setSelectedTag]=useState(initialTag);
 const [overrides,setOverrides]=useState<ArchiveOpenOverrides>({}),[searchOverrides,setSearchOverrides]=useState<ArchiveOpenOverrides>({});
 const searching=Boolean(query.trim()),activeOverrides=searching?searchOverrides:overrides,setActiveOverrides=searching?setSearchOverrides:setOverrides,ids=useId();
 const changeQuery=(next:string)=>{setQuery(next);setSearchOverrides({})};
 const categories=useMemo(()=>{const map=new Map<string,number>();for(const p of posts){const c=p.category?.trim()||"未分类";map.set(c,(map.get(c)||0)+1);}return [...map].map(([name,count])=>({name,count})).sort((a,b)=>b.count-a.count);},[posts]);
 const tags=useMemo(()=>{const map=new Map<string,number>();for(const p of posts){for(const t of new Set(p.tags||[]))map.set(t,(map.get(t)||0)+1);}return [...map].map(([name,count])=>({name,count})).sort((a,b)=>b.count-a.count);},[posts]);
 const filteredPosts=useMemo(()=>{const q=query.trim().toLowerCase();return posts.filter(p=>{if(activeTab==="category"&&selectedCategory&&(p.category?.trim()||"未分类")!==selectedCategory)return false;if(activeTab==="tag"&&selectedTag&&!(p.tags||[]).includes(selectedTag))return false;return !q||p.title.toLowerCase().includes(q)||(p.category||"").toLowerCase().includes(q)||(p.tags||[]).some(t=>t.toLowerCase().includes(q));});},[posts,activeTab,selectedCategory,selectedTag,query]);
 const groupedByYear=useMemo(()=>groupArchivePosts(filteredPosts),[filteredPosts]);
 const fold=normalizeArchiveFold(defaultFold),latest=groupedByYear.find(group=>group.year!=="unknown")?.year||groupedByYear[0]?.year||"";
 const isYearOpen=(year:string)=>archiveYearOpen(fold,year,latest,activeOverrides,searching),isMonthOpen=(id:string)=>archiveMonthOpen(id,activeOverrides,searching);
 const toggle=(id:string,open:boolean)=>setActiveOverrides(old=>({...old,[id]:!open}));
 const all=(open:boolean)=>setActiveOverrides(old=>({...old,...Object.fromEntries(groupedByYear.flatMap(group=>[["year:"+group.year,open],...group.months.map(month=>["month:"+month.id,open])]))}));
 const renderPostRows=(list:IslandArchivePost[],byYear=false)=>list.length===0?<NoData variant="search" size="small" title="没有符合条件的手账文章"/>:<ol className="ij-archive-rows">{list.map(p=><li key={p.slug}><a href={p.url}><time dateTime={p.published||undefined}>{(byYear?p.published?.slice(5,10):p.published?.slice(0,10))||p.published||"—"}</time><strong className="ij-marker-link">{p.title}</strong>{p.category&&<span className="ij-archive-category">{p.category}</span>}</a></li>)}</ol>;
 const renderTaxonomyIndex=(items:{name:string;count:number}[],tagMode=false)=><details className="ij-taxonomy-index"><summary>{tagMode?"按名称展开全部标签":"按名称展开全部分类"} ({items.length})</summary><div className="ij-taxonomy-groups">{[...items].sort((a,b)=>a.name.localeCompare(b.name,"zh-CN")).map(item=><TaxonomyDisclosure key={item.name} label={(tagMode?"# ":"")+item.name} count={item.count}>{()=>renderPostRows(posts.filter(p=>tagMode?p.tags.includes(item.name):(p.category?.trim()||"未分类")===item.name))}</TaxonomyDisclosure>)}</div></details>;
 const tabItems=[
  {key:"year",label:<span className="ij-archive-tab-label" style={{display:"inline-flex",alignItems:"center",gap:6}}><IslandIcon name="archive" size={16}/><span>按年份归档</span></span>,children:<div className="ij-archive-years">
   {groupedByYear.length===0?<NoData variant="search" size="small" title="暂无匹配文章"/>:<>
    <div className="ij-archive-fold-tools"><span aria-live="polite">{groupedByYear.length} 组 · {filteredPosts.length} 篇{searching?"匹配文章":"公开手账"}</span><div><button type="button" onClick={()=>all(true)}>全部展开</button><button type="button" onClick={()=>all(false)}>全部收起</button></div></div>
    {groupedByYear.map(group=>{const open=isYearOpen(group.year),yearId=ids+"-year-"+group.year;return <Card key={group.year} pattern="default" className="ij-widget-card ij-archive-year" data-archive-year={group.year}>
     <button type="button" className="ij-archive-year-toggle" aria-expanded={open} aria-controls={yearId} onClick={()=>toggle("year:"+group.year,open)}><span className="ij-archive-year-label"><Title variant="tab" size="small" color="app-teal">{group.year==="unknown"?"日期未知":group.year+" 年"}</Title></span><span className="ij-archive-fold-meta"><Tag size="small" variant="soft" color="app-yellow">{group.count} 篇</Tag><span className="ij-archive-chevron" aria-hidden="true"/></span></button>
     <div id={yearId} className="ij-archive-year-body" hidden={!open}>{group.months.map(month=>{const expanded=isMonthOpen(month.id),monthId=ids+"-month-"+month.id;return <section className="ij-archive-month" key={month.id} data-archive-month={month.id}>
       <button type="button" className="ij-archive-month-toggle" aria-expanded={expanded} aria-controls={monthId} onClick={()=>toggle("month:"+month.id,expanded)}><span><strong>{month.month==="unknown"?"日期未知":Number(month.month)+" 月"}</strong></span><span>{month.posts.length} 篇<span className="ij-archive-chevron" aria-hidden="true"/></span></button>
       <div id={monthId} hidden={!expanded}>{renderPostRows(month.posts,true)}</div>
      </section>})}</div>
    </Card>})}
   </>}
  </div>},
  {key:"category",label:<span className="ij-archive-tab-label" style={{display:"inline-flex",alignItems:"center",gap:6}}><IslandIcon name="folder" size={16}/><span>按分类 ({categories.length})</span></span>,children:<div style={{display:"grid",gap:16,paddingTop:12}}><ArchiveFilters items={categories} selected={selectedCategory} select={setSelectedCategory} total={posts.length}/><Card pattern="default" className="ij-widget-card">{renderPostRows(filteredPosts)}</Card>{!query.trim()&&renderTaxonomyIndex(categories)}</div>},
  {key:"tag",label:<span className="ij-archive-tab-label" style={{display:"inline-flex",alignItems:"center",gap:6}}><IslandIcon name="tags" size={16}/><span>按标签 ({tags.length})</span></span>,children:<div style={{display:"grid",gap:16,paddingTop:12}}><ArchiveFilters tags items={tags} selected={selectedTag} select={setSelectedTag} total={posts.length}/><Card pattern="default" className="ij-widget-card">{renderPostRows(filteredPosts)}</Card>{!query.trim()&&renderTaxonomyIndex(tags,true)}</div>}
 ];
 return <div className="ij-archive-root" data-archive-default-fold={fold} style={{display:"grid",gap:18}}>
  <div className="ij-tape-wrap"><span className="ij-washi-tape" aria-hidden="true"/><div className="ij-torn-card" style={{padding:"22px 24px"}}><h1 className="ij-welcome-title"><IslandIcon name="archive" size={24}/><span>海岛手账档案室</span></h1><p className="ij-welcome-sub">共收录 {posts.length} 篇公开手账 · {categories.length} 个分类 · {tags.length} 枚贴纸标签。{designPreview&&<small className="ij-archive-design-note">设计示例 · 日期仅用于预览折叠</small>}</p></div><div className="ij-torn-edge" aria-hidden="true"/></div>
  <div className="ij-comment-inputs"><Input value={query} onChange={e=>changeQuery(e.target.value)} placeholder="快速检索归档标题、分类或标签..." allowClear onClear={()=>changeQuery("")} prefix={<IslandIcon name="search" size={16}/>}/></div>
  <Tabs items={tabItems} activeKey={activeTab} onChange={setActiveTab} aria-label="档案室视图切换"/>
 </div>
};