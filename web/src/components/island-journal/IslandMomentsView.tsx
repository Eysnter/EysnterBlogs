import React, { useEffect,useMemo,useState } from "react";
import { Avatar, NoData, Pagination } from "animal-island-ui";
import ChatPublicSharePicker from "../chat/ChatPublicSharePicker";
import {chatItemAnchor,chatItemUrl,chatItemTarget,scrollToChatItem} from "../chat/chat-share";
import { IslandIcon } from "./IslandIcon";
import { openIslandPhotoGallery } from "./island-photo-gallery";
import type { MomentImage } from "@utils/content-utils";
import { IslandDiaryTools,diaryMonth,diaryMonthLabel,diaryPhotoItems,getDiaryIndex } from "./island-diary-tools.tsx";
import "./island-diary-workspace.css";

export interface IslandMomentItem {
	id: string | number; encrypted?:boolean;
	date: string; html: string; markdown?: string; images?: MomentImage[];
	tags?: string[]; location?: string; mood?: string;
}
interface IslandMomentsViewProps {
	title: string; description: string; authorName: string; authorAvatar?: string;
	moments: IslandMomentItem[]; shareEnabled?:boolean;
}
const PAGE_SIZE=10;
const dayOf=(date:string)=> /^\d{4}-\d{2}-\d{2}/.test(date)?date.slice(8,10):"—";
const timeOf=(date:string)=>/^\d{4}-\d{2}-\d{2} \d{2}:\d{2}/.test(date)?date.slice(11,16):date;
export const IslandMomentsView:React.FC<IslandMomentsViewProps>=({title,description,authorName,authorAvatar,moments,shareEnabled=false})=>{
	const [query,setQuery]=useState(""),[page,setPage]=useState(1),[month,setMonth]=useState(""),[tag,setTag]=useState("");
	const [failedImgs,setFailedImgs]=useState<Record<string,boolean>>({});
	const index=useMemo(()=>getDiaryIndex(moments),[moments]);
	useEffect(()=>{
		if(!shareEnabled)return;
		const focus=()=>{const target=chatItemTarget("moment",location.hash);const idx=moments.findIndex(m=>!m.encrypted&&chatItemAnchor("moment",m.id)===target);if(idx>=0){setQuery("");setMonth("");setTag("");setPage(Math.floor(idx/PAGE_SIZE)+1);return window.setTimeout(()=>scrollToChatItem(target),120)}};
		let timer=focus();const hash=()=>{if(timer)clearTimeout(timer);timer=focus()};
		window.addEventListener("hashchange",hash);return()=>{window.removeEventListener("hashchange",hash);if(timer)clearTimeout(timer)};
	},[shareEnabled,moments]);
	const filtered=useMemo(()=>{
		const q=query.trim().toLowerCase();
		return moments.filter(m=>{
			if(m.encrypted)return !month&&!tag&&(!q||(m.date||"").toLowerCase().includes(q));
			if(month&&diaryMonth(m.date)!==month)return false;
			if(tag&&!(m.tags||[]).includes(tag))return false;
			if(!q)return true;
			return [m.markdown||"",m.html?.replace(/<[^>]*>/g," ")||"",m.date||"",m.location||"",...(m.tags||[])].some(v=>v.toLowerCase().includes(q));
		});
	},[moments,query,month,tag]);
	const currentPage=Math.min(page,Math.max(1,Math.ceil(filtered.length/PAGE_SIZE)));
	const paged=useMemo(()=>filtered.slice((currentPage-1)*PAGE_SIZE,currentPage*PAGE_SIZE),[filtered,currentPage]);
	const changeMonth=(v:string)=>{setMonth(v);setPage(1)};
	const changeTag=(v:string)=>{setTag(v);setPage(1)};
	const reset=()=>{setQuery("");setMonth("");setTag("");setPage(1)};
	return <div className="ij-diary">
		<header className="ij-diary-cover">
			<div className="ij-diary-cover-copy">
				<div className="ij-diary-kicker"><IslandIcon name="feather" size={15}/> 岛屿手帐 <span aria-hidden="true">·</span> DIARY</div>
				<h1>{title}</h1><p>{description||"把日常小事收进手帐。"}</p>
				{shareEnabled&&<ChatPublicSharePicker page={{kind:"moment",title,url:"/moments/"}} items={moments.filter(m=>!m.encrypted).map(m=>({kind:"moment",title:m.date+" 的动态",url:chatItemUrl("moment",m.id)}))}/>}
			</div>
			<div className="ij-diary-cover-stats" aria-label="公开日记统计">
				<div><IslandIcon name="notebook" size={18}/><b>{index.count}</b><span>篇日记</span></div>
				<div><IslandIcon name="albums" size={18}/><b>{index.photos.length}</b><span>张相片</span></div>
				<div><IslandIcon name="calendar" size={18}/><b>{index.months.length}</b><span>个月份</span></div>
			</div>
		</header>
		<div className="ij-diary-workspace">
			<IslandDiaryTools index={index} month={month} tag={tag} onMonth={changeMonth} onTag={changeTag}/>
			<section className="ij-diary-main" aria-label="日记时间线">
				<div className="ij-diary-toolbar">
					<div className="ij-diary-heading"><IslandIcon name="timeline" size={20}/><h2>记忆时间线</h2><span>{filtered.length} 条记录</span></div>
					<label className="ij-diary-search"><IslandIcon name="search" size={17}/><input type="search" aria-label="检索日记" value={query} onChange={e=>{setQuery(e.target.value);setPage(1)}} placeholder="搜索文字、日期、标签"/>{query&&<button type="button" onClick={()=>{setQuery("");setPage(1)}} aria-label="清除检索">×</button>}</label>
				</div>
				{(month||tag||query)&&<div className="ij-diary-filters" aria-label="当前筛选条件">{month&&<button type="button" onClick={()=>changeMonth("")}>{diaryMonthLabel(month)} ×</button>}{tag&&<button type="button" onClick={()=>changeTag("")}>#{tag} ×</button>}<button type="button" className="ij-diary-reset" onClick={reset}>重置筛选</button></div>}
				{!paged.length?<div className="ij-diary-empty"><NoData variant="default" size="small" title={moments.length?"没有找到相符的日记":"暂时还没有日记记录"}/>{moments.length>0&&<button type="button" onClick={reset}>查看全部日记</button>}</div>:<div className="ij-diary-timeline">
					{paged.map((item,i)=>{
						const m=diaryMonth(item.date),prev=i===0?null:diaryMonth(paged[i-1].date);
						const images=item.encrypted?[]:item.images||[];
						return <React.Fragment key={item.id}>
							{m!==prev&&<div className="ij-diary-month"><IslandIcon name="bookmark" size={16}/><span>{diaryMonthLabel(m)}</span><i/></div>}
							<article id={chatItemAnchor("moment",item.id)} className="ij-diary-entry">
								<div className="ij-diary-date"><span>{dayOf(item.date)}</span><small>日</small><i aria-hidden="true"/></div>
								<div className="ij-diary-paper">
									<header className="ij-diary-entry-header">
										<div className="ij-diary-author"><Avatar size={34} src={authorAvatar||undefined} alt={authorName}>{authorName.slice(0,1)}</Avatar><div><strong>{authorName}</strong><time dateTime={item.date.replace(" ","T")}><IslandIcon name="clock" size={13}/>{timeOf(item.date)}</time></div></div>
										{!item.encrypted&&item.location&&<span className="ij-diary-location"><IslandIcon name="map-pin" size={15}/>{item.location}</span>}
									</header>
									{item.encrypted?<p className="ij-diary-private"><IslandIcon name="book" size={16}/> 这篇日记已加密，请切换清新主题后解锁阅读。</p>:item.html&&<div className="ij-prose custom-md ij-diary-prose" dangerouslySetInnerHTML={{__html:item.html}}/>}
									{images.length>0&&<div className="ij-diary-images">
										<div className="ij-diary-photo-label"><IslandIcon name="albums" size={16}/>相片留念 <span>{images.length} 张</span></div>
										<div className="ij-diary-photo-grid" data-layout={images.length===1?"single":images.length===2?"pair":images.length>=5?"many":"grid"}>
											{images.map((img,j)=>{const key=item.id+"-"+j+"-"+img.src;
												return failedImgs[key]?<div key={key} className="ij-diary-photo-broken"><IslandIcon name="albums" size={22}/><span>图片暂时无法加载</span></div>:<button key={key} type="button" className="ij-polaroid ij-diary-photo" aria-label={img.alt||"查看日记配图 "+(j+1)} onClick={e=>void openIslandPhotoGallery(diaryPhotoItems(item),j,e.currentTarget,"diary")}>
													<img src={img.thumbnailSrc||img.src} alt={img.alt||"日记配图 "+(j+1)} loading="lazy" decoding="async" referrerPolicy="no-referrer" onError={()=>setFailedImgs(v=>({...v,[key]:true}))}/><span className="ij-diary-photo-no" aria-hidden="true">{String(j+1).padStart(2,"0")}</span>
												</button>
											})}
										</div>
									</div>}
									{!item.encrypted&&item.tags&&item.tags.length>0&&<footer className="ij-diary-entry-tags">{item.tags.map((t,j)=><button type="button" key={t+"-"+j} aria-pressed={tag===t} onClick={()=>changeTag(tag===t?"":t)}>#{t}</button>)}</footer>}
								</div>
							</article>
						</React.Fragment>
					})}
				</div>}
				{filtered.length>PAGE_SIZE&&<div className="ij-diary-pagination"><Pagination total={filtered.length} current={currentPage} pageSize={PAGE_SIZE} variant="teal" showTotal onChange={setPage}/></div>}
			</section>
		</div>
	</div>;
};
