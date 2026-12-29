import React, { useMemo, useState } from "react";
import { IslandIcon } from "./IslandIcon";
import { openIslandPhotoGallery } from "./island-photo-gallery";
import type { IslandMomentItem } from "./IslandMomentsView";

export const diaryMonth = (date: string) => /^\d{4}-\d{2}/.test(date) ? date.slice(0, 7) : "";
export function getDiaryIndex(moments: IslandMomentItem[]) {
	const months = new Map<string, number>(), tags = new Map<string, number>();
	const publicMoments = moments.filter(m => !m.encrypted);
	for (const item of publicMoments) {
		const month = diaryMonth(item.date);
		if (month) months.set(month, (months.get(month) || 0) + 1);
		for (const tag of new Set(item.tags || [])) if (tag) tags.set(tag, (tags.get(tag) || 0) + 1);
	}
	const photos = publicMoments.flatMap(item => (item.images || []).map((photo,index) => ({item,photo,index})));
	return {
		months: Array.from(months, ([value,count]) => ({value,count})).sort((a,b) => b.value.localeCompare(a.value)),
		tags: Array.from(tags, ([value,count]) => ({value,count})).sort((a,b) => b.count - a.count || a.value.localeCompare(b.value)),
		photos, count: publicMoments.length,
	};
}
export function diaryMonthLabel(month: string) {
	const [year,m] = month.split("-");
	return year && m ? year + " 年 " + Number(m) + " 月" : "未标记日期";
}
export function diaryPhotoItems(item: IslandMomentItem) {
	return (item.images || []).map(photo => ({ src: photo.src, caption: photo.alt, thumbnail: photo.thumbnailSrc }));
}
type Props = {
	index: ReturnType<typeof getDiaryIndex>;
	month: string;
	tag: string;
	onMonth: (value: string) => void;
	onTag: (value: string) => void;
};
export function IslandDiaryTools({index,month,tag,onMonth,onTag}:Props) {
	const [expanded,setExpanded] = useState(false);
	const [failed,setFailed] = useState<Record<string,boolean>>({});
	// Only images belonging to one diary are opened together. The recent-photo
	// panel keeps the original item and index rather than flattening galleries.
	const previews=useMemo(()=>index.photos.slice(0,4),[index]);
	return <aside className="ij-diary-tools" aria-label="日记专属工具">
		<button className="ij-diary-tools-toggle" type="button" aria-expanded={expanded} onClick={()=>setExpanded(v=>!v)}>
			<IslandIcon name="bookmark" size={17}/><span>日记索引与回忆</span><IslandIcon name="chevron-down" size={17}/>
		</button>
		<div className="ij-diary-tools-content" data-expanded={expanded}>
			<section className="ij-diary-note ij-diary-index">
				<header><IslandIcon name="calendar" size={20}/><h2>翻阅月份</h2><span>{index.months.length}</span></header>
				{index.months.length ? <div className="ij-diary-month-list">
					<button type="button" aria-pressed={!month} onClick={()=>onMonth("")}><span>全部日期</span><b>{index.count}</b></button>
					{index.months.map(m=><button type="button" key={m.value} aria-pressed={month===m.value} onClick={()=>onMonth(month===m.value?"":m.value)}><span>{diaryMonthLabel(m.value)}</span><b>{m.count}</b></button>)}
				</div>:<p className="ij-diary-note-empty">还没有可以索引的日期。</p>}
			</section>
			<section className="ij-diary-note ij-diary-labels">
				<header><IslandIcon name="tag" size={19}/><h2>生活标签</h2><span>{index.tags.length}</span></header>
				{index.tags.length ? <div className="ij-diary-tag-list">{index.tags.map(t=><button type="button" key={t.value} aria-pressed={tag===t.value} onClick={()=>onTag(tag===t.value?"":t.value)}>#{t.value}<small>{t.count}</small></button>)}</div>:<p className="ij-diary-note-empty">有标签的日记会出现在这里。</p>}
			</section>
			{previews.length>0 && <section className="ij-diary-note ij-diary-memories">
				<header><IslandIcon name="albums" size={20}/><h2>最近的相片</h2><span>{index.photos.length}</span></header>
				<div className="ij-diary-memory-grid">{previews.map(({item,photo,index:i})=>{
					const key=item.id+"-"+i;
					return <button key={key} type="button" className="ij-diary-memory" aria-label={photo.alt||"查看日记相片 "+(i+1)} disabled={Boolean(failed[key])}
						onClick={e=>void openIslandPhotoGallery(diaryPhotoItems(item),i,e.currentTarget,"diary")}>
						{failed[key]?<IslandIcon name="albums" size={17}/>:<img src={photo.thumbnailSrc||photo.src} alt="" loading="lazy" decoding="async" referrerPolicy="no-referrer" onError={()=>setFailed(v=>({...v,[key]:true}))}/>}
					</button>;
				})}</div><p>点击相片，回到它所属的那本日记。</p>
			</section>}
		</div>
	</aside>;
}

