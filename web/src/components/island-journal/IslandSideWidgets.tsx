import React, { useEffect, useMemo, useRef, useState } from "react";
import {
	Avatar,
	Button,
	Card,
	CountUp,
	NoData,
	Progress,
	Tag,
} from "animal-island-ui";
import { IslandIcon } from "./IslandIcon";
import { IslandWeatherWidget } from "./IslandWeatherWidget";
import "./island-tag-hover.css";
import "./island-seasonal.css";
import { dailyQuoteIndex, islandTimeProgress } from "./island-seasonal-time";
import { IslandSeasonPostcard, IslandYearRing } from "./IslandSeasonCards";
import { IslandMusicPlayer } from "./IslandMusicWidgets";
import {IslandTagPack,IslandSocialOverflow,IslandAnnouncement} from "./IslandDiscoveryWidgets";
import {commentHref} from "./island-discovery";
import {chatItemUrl} from "../chat/chat-share";
import { IslandChartModeProvider } from "./IslandDataVisuals";
import { renderIslandDedicatedWidget } from "./IslandDedicatedWidgets";
import { IslandWritingCalendar } from "./IslandWritingCalendar";
import { IslandClockWidget, IslandStatsWidget } from "./IslandClockStats";
import { translateIsland, useIslandLanguage, type IslandLanguage } from "./island-locale";
type Translate = (text:string)=>string;
import type { IslandCustomWidget, IslandMusicTrack, IslandSidebarData, IslandWidgetPlacement } from "./types";


const ISLAND_QUOTES = [
	{ text: "独学而无友，则孤陋而寡闻。", from: "《礼记·学记》" },
	{ text: "把每一件平凡的小事写进手账，日子就会发亮。", from: "海岛手账笔记" },
	{ text: "山高路远，但见风光无限；码字不止，自有回响。", from: "旅人随笔" },
	{ text: "保持热爱，奔赴下一场山海与晨雾。", from: "岛屿晴雨表" },
	{ text: "慢慢写，认真看，世界总会在纸页间温柔展开。", from: "手账序言" },
	{ text: "愿你在代码的逻辑里，也能听见海风与蝉鸣。", from: "Eysnter Island" },
];

export interface IslandHeading {
	depth: number;
	slug: string;
	text: string;
}

interface IslandSideWidgetsProps {
	item: IslandWidgetPlacement;
	data: IslandSidebarData;
	headings?: IslandHeading[];
	isPostPage?: boolean;
	isPreview?: boolean;
 initialNow?: number;
}

const QuoteWidget: React.FC<{ title?: string; t:Translate; now:number }> = ({ title,t,now }) => {
	const base=dailyQuoteIndex(new Date(now),ISLAND_QUOTES.length);
 const [offset,setOffset]=useState(0);
 useEffect(()=>setOffset(0),[base]);
	const current = ISLAND_QUOTES[(base+offset)%ISLAND_QUOTES.length];
	return (
		<Card type="dashed" className="ij-widget-card">
			<div className="ij-widget-head">
				<span className="ij-widget-head-title">
					<IslandIcon name="feather" size={17} />
					<span>{title || t("今日一言")}</span>
				</span>
				<button
					type="button"
					onClick={() => setOffset(p=>(p+1)%ISLAND_QUOTES.length)}
					style={{ border: "none", background: "transparent", cursor: "pointer", font: "inherit", fontSize: 12, color: "var(--ij-mint)", fontWeight: 800 }}
				>
					{t("换一句")}
				</button>
			</div>
			<p style={{ margin: "0 0 8px", fontSize: 13.5, lineHeight: 1.7, color: "var(--ij-ink)" }}>
				“{current.text}”
			</p>
			<div style={{ textAlign: "right", fontSize: 11.5, color: "var(--ij-ink-soft)", fontWeight: 700 }}>
				— {current.from}
			</div>
		</Card>
	);
};

const TimeProgressWidget: React.FC<{ title?: string; now:number; style?: "bars"|"year-ring"; t:Translate }> = ({ title, now, style,t }) => {
	const progress=islandTimeProgress(new Date(now));
	const rows=progress?[
		{label:"今日已过",pct:progress.day,tone:"mint" as const},
		{label:"本周进度",pct:progress.week,tone:"yellow" as const},
		{label:"本月进度",pct:progress.month,tone:"pink" as const},
		{label:"今年进度",pct:progress.year,tone:"green" as const},
	]:[];
	return <Card pattern="app-yellow" className="ij-widget-card">
		<div className="ij-widget-head"><span className="ij-widget-head-title"><IslandIcon name="clock" size={18}/><span>{title||t("时光沙漏进度")}</span></span><small className="ij-season-timezone">UTC+8</small></div>
		{!progress?<div className="ij-season-time-unavailable">—</div>:style==="year-ring"?<IslandYearRing year={progress.yearNumber} pct={progress.year} rows={rows.slice(0,3)} t={t}/>:<div style={{display:"grid",gap:9}}>
			{rows.map(row=><div key={row.label} style={{display:"grid",gap:3}}><div style={{display:"flex",justifyContent:"space-between",fontSize:11.5,fontWeight:700,color:"var(--ij-ink-soft)"}}><span>{t(row.label)}</span><span>{Math.round(row.pct)}%</span></div><Progress percent={row.pct} size="small" tone={row.tone} showInfo={false}/></div>)}
		</div>}
	</Card>;
};
const CustomWidgetCard: React.FC<{ def: IslandCustomWidget; customTitle?: string; mounted: boolean; t:Translate }> = ({
	def,
	customTitle,
	mounted,
	t,
}) => {
	const daysLeft = useMemo(() => {
		if (!mounted || def.kind !== "countdown" || !def.targetDate) return null;
		const diff = Date.parse(`${def.targetDate}T00:00:00`) - Date.now();
		if (!Number.isFinite(diff)) return null;
		return Math.ceil(diff / 86400000);
	}, [mounted, def]);

	return (
		<Card pattern="default" className="ij-widget-card">
			<div className="ij-widget-head">
				<span className="ij-widget-head-title">
					<IslandIcon name="sparkle" size={17} />
					<span>{customTitle || def.name}</span>
				</span>
			</div>
			{def.kind === "poster" && def.imageUrl && (
				<div className="ij-polaroid" style={{ marginBottom: 10 }}>
					<img
						src={def.imageUrl}
						alt={def.name}
						referrerPolicy="no-referrer"
						style={{ width: "100%", borderRadius: 10, display: "block" }}
					/>
				</div>
			)}
			{def.kind === "countdown" && daysLeft !== null && (
				<div style={{ textAlign: "center", marginBottom: 8 }}>
					<CountUp end={Math.abs(daysLeft)} isCounting={true} duration={1} variant="island" size="middle" suffix={t("天")} />
					<div className="ij-stat-label">
						{t(daysLeft >= 0 ? "距离 {date}" : "已过 {date}").replace("{date}",def.targetDate||"")}
					</div>
				</div>
			)}
			{def.content && (
				<div style={{ fontSize: 13, lineHeight: 1.7, color: "var(--ij-ink)", whiteSpace: "pre-line" }}>
					{def.content}
				</div>
			)}
			{def.linkUrl && (
				<div style={{ marginTop: 10 }}>
					<a href={def.linkUrl} target="_blank" rel="noopener noreferrer">
						<Button size="small" type="default">
							{def.linkText || t("前往查看")}
						</Button>
					</a>
				</div>
			)}
		</Card>
	);
};

export const IslandSideWidgets: React.FC<IslandSideWidgetsProps> = ({
	item,
	data,
	headings = [],
	isPostPage = false,
	isPreview = false,
 initialNow,
}) => {
	const language = useIslandLanguage((data as IslandSidebarData & { language?: IslandLanguage }).language);
	const t:Translate = (text)=>translateIsland(text,language);
	const [mounted, setMounted] = useState(false);
 const [seasonNow,setSeasonNow]=useState(()=>initialNow??Date.now());
 useEffect(()=>{if(!["quote","time-progress","greeting-card"].includes(item.id))return;const refresh=()=>setSeasonNow(Date.now());refresh();const timer=window.setInterval(refresh,15000);document.addEventListener("visibilitychange",refresh);return()=>{window.clearInterval(timer);document.removeEventListener("visibilitychange",refresh)}},[item.id]);
	const [activeSlug, setActiveSlug] = useState<string>(headings[0]?.slug || "");

	useEffect(() => {
		setMounted(true);
	}, []);

	useEffect(() => {
		if (item.id !== "toc" || !isPostPage || headings.length === 0) return;
		const targets = headings
			.filter((h) => h.depth >= 1 && h.depth <= 3)
			.map((h) => document.getElementById(h.slug))
			.filter((el): el is HTMLElement => Boolean(el));
		if (targets.length === 0) return;

		const observer = new IntersectionObserver(
			(entries) => {
				const visible = entries
					.filter((e) => e.isIntersecting)
					.sort((a, b) => a.boundingClientRect.top - b.boundingClientRect.top);
				if (visible.length > 0 && visible[0].target.id) {
					setActiveSlug(visible[0].target.id);
				}
			},
			{ rootMargin: "-90px 0px -65% 0px", threshold: [0, 1] },
		);
		targets.forEach((el) => observer.observe(el));
		return () => observer.disconnect();
	}, [item.id, isPostPage, headings]);

	const customMap = useMemo(() => {
		const m = new Map<string, IslandCustomWidget>();
		for (const cw of data.customWidgets || []) m.set(cw.id, cw);
		return m;
	}, [data.customWidgets]);

	const renderWidget = (w: IslandWidgetPlacement) => {
		const id = w.id;
		const title = w.customTitle;

		if (id.startsWith("custom:")) {
			const def = customMap.get(id);
			if (!def) return null;
			return <CustomWidgetCard key={id} def={def} customTitle={title} mounted={mounted || isPreview} t={t} />;
		}

		const dedicatedNode = renderIslandDedicatedWidget(w, data, isPreview, language);
		if (dedicatedNode !== undefined) {
			return dedicatedNode;
		}

		switch (id) {
			case "profile": {
				const variant = data.profile.cardStyle || "witchcat";
				const isRound = variant === "witchcat";
				const showStats = isRound || variant === "reference";
				return (
					<div key={id} className="ij-tape-wrap">
						<span className="ij-washi-tape" aria-hidden="true" />
						<Card pattern="default" className="ij-widget-card">
							<div className={"ij-profile-card ij-profile-card--"+variant} data-island-profile-style={variant}>
								<div className="ij-polaroid ij-profile-avatar">
									{data.profile.avatar ? <img src={data.profile.avatar} alt={data.profile.siteName} referrerPolicy="no-referrer" /> : <Avatar size={isRound ? 82 : 48} alt={data.profile.siteName}>{data.profile.siteName.slice(0,1)}</Avatar>}
								</div>
								<div className="ij-profile-copy">
									<div className="ij-profile-name">{title || data.profile.siteName}</div>
									<p className="ij-profile-bio">{data.profile.bio}</p>
								</div>
								{showStats && <div className="ij-profile-stats">
									<Tag size="small" variant="soft" color="app-teal">{t("{count} 篇手账").replace("{count}",String(data.stats.posts))}</Tag>
									{variant === "reference" && <Tag size="small" variant="soft" color="app-pink">{t("{count} 个标签").replace("{count}",String(data.stats.tags))}</Tag>}
									<Tag size="small" variant="soft" color="app-yellow">{t("运行 {count} 天").replace("{count}",String(data.stats.days))}</Tag>
								</div>}
								<IslandSocialOverflow links={data.profile.socialLinks} t={t}/>
							</div>
						</Card>
					</div>
				);
			}

			case "announcement":
                return <IslandAnnouncement key={id} site={data.profile.siteName} text={data.profile.announcement} closable={data.profile.announcementClosable===true} duration={data.profile.announcementDuration} title={title} preview={isPreview} t={t}/>;

			case "music":
				return <IslandMusicPlayer key={id} tracks={data.musicTracks || []} title={title} preview={isPreview} t={t} />;

			case "weather":
				return <IslandWeatherWidget key={id} title={title} isPreview={isPreview} simulated={data.localDemoData===true} style={w.weatherStyle} locationMode={w.weatherLocationMode} selectedRegion={w.weatherRegion} t={t} />;

			case "quote":
				return <QuoteWidget key={id} title={title} t={t} now={seasonNow} />;

			case "time-progress":
				return <TimeProgressWidget key={id} title={title} now={seasonNow} style={w.timeProgressStyle} t={t} />;

			case "greeting-card": {
                 if(w.greetingStyle==="postcard")return <IslandSeasonPostcard key={id} now={seasonNow} title={title} signature={data.profile.greetingSignature||data.profile.bio} language={language} t={t}/>;
				const hour = new Date(seasonNow+8*3600000).getUTCHours();
				const greet =
					hour < 6 ? "夜深了，早点休息" : hour < 12 ? "早安，海风正轻" : hour < 18 ? "午安，喝杯热茶" : "晚安，岛屿灯火已亮";
				return (
					<Card key={id} pattern="app-pink" className="ij-widget-card">
						<div className="ij-widget-head">
							<span className="ij-widget-head-title">
								<IslandIcon name="sunflower" size={18} />
								<span>{title || t(greet)}</span>
							</span>
						</div>
						<p style={{ margin: 0, fontSize: 13, lineHeight: 1.7, color: "var(--ij-ink)" }}>
							{data.profile.greetingSignature || data.profile.bio}
						</p>
					</Card>
				);
			}

			case "island-clock":
				return <IslandClockWidget key={id} title={title} t={t} language={language} style={w.clockStyle??data.clockStyle} isPreview={isPreview} />;


			case "toc":
				if (!isPostPage || headings.length === 0) return null;
				return (
					<div key={id} className="ij-tape-wrap">
						<span className="ij-washi-tape ij-washi-tape--peach" aria-hidden="true" />
						<Card pattern="app-yellow" className="ij-widget-card">
							<div className="ij-widget-head">
								<span className="ij-widget-head-title">
									<IslandIcon name="bookmark" size={18} />
									<span>{title || t("本文目录索引")}</span>
								</span>
							</div>
							<nav aria-label={t("文章目录")} style={{ display: "grid", gap: 4, maxHeight: 300, overflowY: "auto" }}>
								{headings
									.filter((h) => h.depth >= 1 && h.depth <= 3)
									.map((h) => (
										<a
											key={h.slug}
											href={`#${h.slug}`}
											className={`ij-toc-link${activeSlug === h.slug ? " is-active" : ""}`}
											style={{
												paddingLeft: `${(h.depth - 1) * 12 + 10}px`,
												fontSize: h.depth === 2 ? 13 : 12.2,
												fontWeight: activeSlug === h.slug ? 800 : h.depth <= 2 ? 700 : 600,
											}}
										>
											{h.text.replace(/#+\s*$/, "").trim()}
										</a>
									))}
							</nav>
						</Card>
					</div>
				);

			case "categories":
				if (data.categories.length === 0) return null;
				return (
					<Card key={id} pattern="app-green" className="ij-widget-card ij-height-list-card">
						<div className="ij-widget-head">
							<span className="ij-widget-head-title">
								<IslandIcon name="folder" size={18} />
								<span>{title || t("手账分类夹")}</span>
							</span>
							<a href="/categories/" className="ij-widget-jump">
								{t("全部")}
							</a>
						</div>
						<div className="ij-cat-list">
							{data.categories.slice(0, w.collapseAfter || 7).map((cat) => (
								<a key={cat.name} href={cat.url} className="ij-cat-item">
									<span style={{ overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>
										{cat.name}
									</span>
									<Tag size="small" variant="soft" color="app-green">
										{cat.count}
									</Tag>
								</a>
							))}
						</div>
					</Card>
				);

			case "series":
				if (!data.series || data.series.length === 0) return null;
				return (
					<Card key={id} pattern="purple" className="ij-widget-card ij-height-list-card">
						<div className="ij-widget-head">
							<span className="ij-widget-head-title">
								<IslandIcon name="book" size={18} />
								<span>{title || t("专栏合集")}</span>
							</span>
							<a href="/series/" className="ij-widget-jump">
								{t("全部")}
							</a>
						</div>
						<div className="ij-cat-list">
							{data.series.slice(0, w.collapseAfter || 5).map((s) => (
								<a key={s.slug} href={`/series/${s.slug}/`} className="ij-cat-item">
									<span>{s.name}</span>
									<Tag size="small" variant="soft" color="purple">
										{s.count}
									</Tag>
								</a>
							))}
						</div>
					</Card>
				);

			case "tags":
				if (data.tags.length === 0) return null;
				return (
					<Card key={id} pattern="default" className="ij-widget-card ij-height-list-card">
						<div className="ij-widget-head">
							<span className="ij-widget-head-title">
								<IslandIcon name="tags" size={18} />
								<span>{title || t("贴纸标签墙")}</span>
							</span>
							<a href="/tags/" className="ij-widget-jump">
								{t("全部")}
							</a>
						</div>
						<IslandTagPack tags={data.tags} limit={w.collapseAfter} mode={data.tagSortMode} width={data.tagFitWidth} preview={isPreview}/>
					</Card>
				);

			case "stats":
				return <IslandStatsWidget key={id} title={title} t={t} language={language} stats={data.stats} />;


			case "calendar":
				return (
					<IslandWritingCalendar
						key={id}
						events={data.calendarEvents}
						title={title}
						initialLanguage={language}
                        calendarStyle={w.calendarStyle}
						isPreview={isPreview}
					/>
				);

			case "latest-moments":
				return (
					<Card key={id} pattern="app-pink" className="ij-widget-card ij-height-list-card">
						<div className="ij-widget-head">
							<span className="ij-widget-head-title">
								<IslandIcon name="notebook" size={18} />
								<span>{title || t("最新岛屿日记")}</span>
							</span>
							<a href="/moments/" className="ij-widget-jump">
								{t("全部")}
							</a>
						</div>
						{data.latestMoments.length === 0 ? (
							<NoData variant="simple" size="small" title={t("暂无日记")} />
						) : (
							<div className="ij-widget-height-body" style={{ display: "grid", gap: 8 }}>
								{data.latestMoments.slice(0, w.collapseAfter || 3).map((m) => (
									<a
										key={m.id}
										href={chatItemUrl("moment",m.id)}
										style={{
											display: "grid",
											gap: 3,
											padding: "8px 10px",
											borderRadius: 14,
											background: "color-mix(in srgb, var(--ij-paper) 82%, transparent)",
											border: "1px solid var(--ij-border)",
										}}
									>
										<span style={{ fontSize: 11, fontWeight: 700, color: "var(--ij-mint)" }}>{m.date}</span>
										<span style={{ fontSize: 12.5, color: "var(--ij-ink)", display: "-webkit-box", WebkitLineClamp: 2, WebkitBoxOrient: "vertical", overflow: "hidden" }}>
											{m.text}
										</span>
									</a>
								))}
							</div>
						)}
					</Card>
				);

			case "recent-comments":
				return (
					<Card key={id} pattern="app-blue" className="ij-widget-card ij-height-list-card">
						<div className="ij-widget-head">
							<span className="ij-widget-head-title">
								<IslandIcon name="comment" size={18} />
								<span>{title || t("岛民近来留言")}</span>
							</span>
							<a href="/guestbook/" className="ij-widget-jump">
								{t("留言板")}
							</a>
						</div>
						{data.recentComments.length === 0 ? (
							<NoData variant="simple" size="small" title={t("还没有新留言")} />
						) : (
							<div className="ij-widget-height-body" style={{ display: "grid", gap: 8 }}>
								{data.recentComments.slice(0, w.collapseAfter || 4).map((c) => {
									const href=commentHref(c);
									return (
										<a
											key={c.id}
											href={href}
											style={{
												display: "grid",
												gap: 3,
												padding: "8px 10px",
												borderRadius: 14,
												background: "color-mix(in srgb, var(--ij-paper) 82%, transparent)",
												border: "1px solid var(--ij-border)",
											}}
										>
											<div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: 6 }}>
												<strong style={{ fontSize: 12.5, color: "var(--ij-ink-strong)" }}>{c.nickname}</strong>
												<span style={{ fontSize: 11, color: "var(--ij-ink-soft)" }}>{(c.created_at || "").slice(0, 10)}</span>
											</div>
											<span style={{ fontSize: 12, color: "var(--ij-ink-soft)", display: "-webkit-box", WebkitLineClamp: 2, WebkitBoxOrient: "vertical", overflow: "hidden" }}>
												{c.content}
											</span>
										</a>
									);
								})}
							</div>
						)}
					</Card>
				);

			default:
				return null;
		}
	};

	return (
		<IslandChartModeProvider value={item.chartTooltipMode || data.chartTooltipMode || "docked"}>
			{renderWidget(item)}
		</IslandChartModeProvider>
	);
};
