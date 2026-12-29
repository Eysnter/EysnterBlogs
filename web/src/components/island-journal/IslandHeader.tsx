import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Button, Drawer, Input, Modal, NoData, Tag } from "animal-island-ui";
import { PassportEntry } from "@components/island-passport/PassportEntry";
import {usePassport} from '@components/island-passport/passport-session';
import {DEFAULT_NAV_TOOLS,visibleNavigation,navigationOpensNewTab,isNavigationActive,navigationAvailableItems,type NavigationOptions,type IslandNavigationWidth,type NavTool} from '@utils/island-navigation';
import {updateIslandDisplayPrefs} from './island-display-prefs';
import {ISLAND_LANGUAGES} from './island-locale';
import './island-navigation-workbench.css';
import { isStandaloneChatHref } from "@utils/nav-utils";
import { IslandContextMenu } from "./IslandContextMenu";
import { IslandIcon, resolveNavIconName } from "./IslandIcon";
import type { IslandNavItem, IslandPostSummary } from "./types";
import { IslandDisplaySettings, type IslandDisplayTab, type IslandWallpaperOption } from "./IslandDisplaySettings";
import type { IslandIntroOptions } from "./island-intro-options";
import type { IslandDisplayPrefs } from "./island-display-prefs";
import { translateIsland, translateIslandNav, useIslandLanguage, type IslandLanguage } from "./island-locale";

interface IslandHeaderProps {
	siteName: string;
	avatar?: string;
	currentPath: string;
	navLinks: IslandNavItem[];
	customNavigation?: boolean;
	navigationWidth?:IslandNavigationWidth;
	options?:NavigationOptions;
	defaultNavigation?: IslandNavItem[];
	unavailableNavigationRoutes?:string[];
	disabledRoutes?:string[];
	searchablePosts: IslandPostSummary[];
	allowDisplaySettings?: boolean;
	lightCodeTheme?: string;
	darkCodeTheme?: string;
	displayDefaults?: IslandDisplayPrefs;
	wallpaperOptions?: IslandWallpaperOption[];
	introOptions?: IslandIntroOptions;
	initialLanguage?: IslandLanguage;
	passportPreview?: boolean; designNavigationPreview?:boolean;
}

const NOOK_APPS: { name: string; url: string; icon: ReturnType<typeof resolveNavIconName>; tint: string }[] = [
	{ name: "首页", url: "/", icon: "home", tint: "#e6f9f6" },
	{ name: "归档", url: "/archive/", icon: "archive", tint: "#fff8e0" },
	{ name: "友人账", url: "/friends/", icon: "friends", tint: "#fde4e8" },
	{ name: "朋友圈", url: "/circle/", icon: "circle", tint: "#e8f5e8" },
	{ name: "聊天室", url: "/chat/", icon: "chat", tint: "#e6f9f6" },
	{ name: "日记", url: "/moments/", icon: "moments", tint: "#fff0e8" },
	{ name: "追番", url: "/anime/", icon: "anime", tint: "#f0e8ff" },
	{ name: "音乐馆", url: "/music/", icon: "music", tint: "#e8edff" },
	{ name: "站点罗盘", url: "/compass/", icon: "compass", tint: "#f5f8e0" },
	{ name: "相册", url: "/albums/", icon: "albums", tint: "#fde4e8" },
	{ name: "留言板", url: "/guestbook/", icon: "guestbook", tint: "#e6f9f6" },
	{ name: "仪表盘", url: "/dashboard/", icon: "dashboard", tint: "#fff8e0" },
	{ name: "技能树", url: "/skills/", icon: "skills", tint: "#e8f5e8" },
	{ name: "时间轴", url: "/timeline/", icon: "timeline", tint: "#fff0e8" },
	{ name: "关于", url: "/about/", icon: "about", tint: "#f5f0e0" },
];

export const IslandHeader: React.FC<IslandHeaderProps> = ({
	siteName,
	avatar,
	currentPath,
	navLinks,
	customNavigation = false,
	navigationWidth='content',
	options={},
	defaultNavigation,
	unavailableNavigationRoutes,
	disabledRoutes=[],
	searchablePosts,
	allowDisplaySettings = true,
	lightCodeTheme = "github-light",
	darkCodeTheme = "github-dark",
	displayDefaults,
	wallpaperOptions,
	introOptions,
	initialLanguage = "zh-CN",
	passportPreview = false,designNavigationPreview=false,
}) => {
	const language = useIslandLanguage(initialLanguage);
 const declaredTools=(options.tools??DEFAULT_NAV_TOOLS).filter(tool=>tool!=='music'||!disabledRoutes.includes('/music'));
 const hasIdentityRules=[...navLinks,...(options.shortcuts??[])].some(r=>[r,...(r.children??[])].some(x=>x.visibility&&x.visibility!=='all'&&x.visibility!=='hidden'));
 const passport=usePassport(passportPreview||!hasIdentityRules);
 // The public passport backend intentionally rejects CMS administrator sessions.
 // Never infer a site owner from a nickname or guest credential.
 const identity=passport.phase==='ready'&&passport.profile?.identity.role==='member'?'member':'guest';
 const availableLinks=navigationAvailableItems(navLinks,disabledRoutes);
 const availableShortcuts=navigationAvailableItems(options.shortcuts??[],disabledRoutes);
 const desktopLinks=visibleNavigation(availableLinks,'desktop',identity);
 const mobileLinks=visibleNavigation(availableLinks,'mobile',identity);
 const desktopShortcuts=visibleNavigation(availableShortcuts,'desktop',identity);
 const mobileShortcuts=visibleNavigation(availableShortcuts,'mobile',identity);
 const [small,setSmall]=useState(false);
 const [hiddenOnScroll,setHiddenOnScroll]=useState(false);
 const headerStyles=Object.fromEntries(([['maxWidth','--nav-max-width','px'],['height','--nav-height','px'],['padding','--nav-padding','px'],['gap','--nav-gap','px'],['textSize','--nav-text-size','px'],['iconSize','--nav-icon-size','px'],['radius','--nav-radius','px'],['border','--nav-border','px'],['opacity','--nav-opacity','%'],['blur','--nav-blur','px'],['lightBackground','--nav-light-bg',''],['darkBackground','--nav-dark-bg',''],['lightText','--nav-light-text',''],['darkText','--nav-dark-text',''],['accent','--nav-accent','']] as const).flatMap(([k,css,unit])=>options[k]===undefined?[]:[[css,String(options[k])+unit]])) as React.CSSProperties;
 const regionOrder=options.regionOrder??['brand','menu','tools'];
 const orderStyle=(key:'brand'|'menu'|'tools')=>options.regionOrder?{order:regionOrder.indexOf(key),'--nav-region':regionOrder.indexOf(key)+1} as React.CSSProperties:undefined;
 const tools=declaredTools.includes('drawer')?declaredTools:[...declaredTools,'drawer'] as NavTool[];
 useEffect(()=>{const mq=window.matchMedia('(max-width:1023px)');const sync=()=>setSmall(mq.matches);sync();mq.addEventListener('change',sync);return()=>mq.removeEventListener('change',sync)},[]);
 useEffect(()=>{if(options.behavior!=='hide'){setHiddenOnScroll(false);return}let previous=window.scrollY,travel=0;const scroll=()=>{const y=window.scrollY,delta=y-previous;previous=y;if(y<80){setHiddenOnScroll(false);travel=0;return}travel=Math.sign(delta)===Math.sign(travel)?travel+delta:delta;if(travel>36){setHiddenOnScroll(true);travel=0}else if(travel< -16){setHiddenOnScroll(false);travel=0}};window.addEventListener('scroll',scroll,{passive:true});return()=>window.removeEventListener('scroll',scroll)},[options.behavior]);
 const itemIcon=(item:IslandNavItem,size=17)=>options.showIcons!==false?<IslandIcon name={item.icon??resolveNavIconName(item.pageKey,item.url,item.name)} size={size}/>:null;
 const badge=(item:IslandNavItem)=>{if(!item.badge)return null;let color:string|undefined;if(item.badgeColor){const channels=item.badgeColor.slice(1).match(/.{2}/g)?.map(v=>Number.parseInt(v,16)/255).map(v=>v<=.04045?v/12.92:((v+.055)/1.055)**2.4)??[];const lum=.2126*channels[0]+.7152*channels[1]+.0722*channels[2];color=lum>.179?'#212121':'#fff'}return <small className="ij-nav-badge" style={item.badgeColor?{backgroundColor:item.badgeColor,color}:undefined}>{item.badge}</small>};

	const t = (text: string) => translateIsland(text, language);
	const [openMenu, setOpenMenu] = useState<string | null>(null);
 const menuButtons=useRef<Record<string,HTMLButtonElement|null>>({});
 const openMenuRef=useRef<string|null>(null);openMenuRef.current=openMenu;
 useEffect(()=>{if(!openMenu)return;const group=menuButtons.current[openMenu]?.parentElement,dropdown=group?.querySelector<HTMLElement>('.ij-nav-dropdown');if(!group||!dropdown)return;const fit=()=>{const r=group.getBoundingClientRect(),below=innerHeight-r.bottom-14,above=r.top-14,up=below<180&&above>below;dropdown.dataset.navDropUp=String(up);dropdown.style.setProperty('--nav-menu-height',Math.max(80,Math.min(420,up?above:below))+'px');dropdown.style.removeProperty('--nav-dropdown-shift');const menu=dropdown.getBoundingClientRect(),shift=Math.max(12-menu.left,Math.min(0,innerWidth-12-menu.right));if(shift)dropdown.style.setProperty('--nav-dropdown-shift',Math.round(shift)+'px')};fit();const ro=new ResizeObserver(fit);ro.observe(group);ro.observe(dropdown);window.addEventListener('resize',fit);return()=>{ro.disconnect();window.removeEventListener('resize',fit)}},[openMenu]);
 const focusMenu=(key:string,end=false)=>requestAnimationFrame(()=>{const links=menuButtons.current[key]?.parentElement?.querySelectorAll<HTMLAnchorElement>('.ij-nav-dropdown a');if(links?.length)links[end?links.length-1:0]?.focus()});
 const menuKeyDown=(event:React.KeyboardEvent<HTMLButtonElement>,key:string)=>{if(event.key!=='ArrowDown'&&event.key!=='ArrowUp')return;event.preventDefault();setOpenMenu(key);focusMenu(key,event.key==='ArrowUp')};
 const dropdownKeyDown=(event:React.KeyboardEvent<HTMLDivElement>)=>{if(!['ArrowDown','ArrowUp','Home','End'].includes(event.key))return;const links=[...event.currentTarget.querySelectorAll<HTMLAnchorElement>('a')];if(!links.length)return;const pos=links.indexOf(document.activeElement as HTMLAnchorElement);event.preventDefault();links[event.key==='Home'?0:event.key==='End'?links.length-1:(pos+(event.key==='ArrowDown'?1:-1)+links.length)%links.length]?.focus()};
	const [searchOpen, setSearchOpen] = useState(false);
	const [drawerOpen, setDrawerOpen] = useState(false);
	const [query, setQuery] = useState("");
	const [isDark, setIsDark] = useState(false);
	const [mounted, setMounted] = useState(false);
	const navRef = useRef<HTMLDivElement>(null);
	const [menuOverflow,setMenuOverflow]=useState(false);
	
 useEffect(()=>{
  const bar=navRef.current,shell=bar?.closest<HTMLElement>('.ij-header-shell');if(!bar||!shell||(!Object.keys(options).length&&navigationWidth!=='custom'))return;
  const root=document.documentElement;let last='';
  const sync=()=>{const amount=Math.max(86,Math.ceil(bar.getBoundingClientRect().height)+26)+'px';if(last===amount&&root.style.getPropertyValue('--ij-owner-nav-clearance')===amount)return;last=amount;root.style.setProperty('--ij-owner-nav-clearance',amount)};
  sync();const observer=new ResizeObserver(sync);observer.observe(bar);return()=>{observer.disconnect();if(!document.querySelector('.ij-header-shell')||document.querySelector('.ij-header-shell')===shell)root.style.removeProperty('--ij-owner-nav-clearance')};
 },[options,navigationWidth]);
const searchButtonRef = useRef<HTMLButtonElement>(null);
	const searchInputWrap = useRef<HTMLDivElement>(null);
	const searchWasOpen = useRef(false);
	const settingsButtonRef = useRef<HTMLButtonElement>(null);
	const [settingsOpen, setSettingsOpen] = useState(false);
	const [settingsTab, setSettingsTab] = useState<IslandDisplayTab>("appearance");
	const closeSettings = useCallback(() => setSettingsOpen(false), []);

	useEffect(() => {
		setMounted(true);
		try {
			const reopen = sessionStorage.getItem("eysnter-island-reopen-display");
			if (allowDisplaySettings && (reopen === "appearance" || reopen === "wallpaper" || reopen === "preferences")) {
				sessionStorage.removeItem("eysnter-island-reopen-display");
				setSettingsTab(reopen);
				setSettingsOpen(true);
			}
		} catch {}
		setIsDark(document.documentElement.classList.contains("dark"));
		const onKeyDown = (e: KeyboardEvent) => {
			if (declaredTools.includes('search') && (e.ctrlKey || e.metaKey) && !e.altKey && !e.shiftKey && !e.isComposing && !e.defaultPrevented && e.key.toLowerCase() === "k") {
				if (e.target instanceof Element && e.target.closest("input, textarea, select, [contenteditable]:not([contenteditable=false]), [role=textbox]")) return;
				e.preventDefault();
				setSearchOpen(true);
			}
			if (e.key === "Escape") {
				const current=openMenuRef.current;if(current!==null){setOpenMenu(null);menuButtons.current[current]?.focus({preventScroll:true});e.preventDefault();}
				setSearchOpen(false);
			}
		};
		const onClickOutside = (e: MouseEvent) => {
			if (navRef.current && !navRef.current.contains(e.target as Node)) {
				setOpenMenu(null);
			}
		};
		window.addEventListener("keydown", onKeyDown);
		document.addEventListener("mousedown", onClickOutside);
		return () => {
			window.removeEventListener("keydown", onKeyDown);
			document.removeEventListener("mousedown", onClickOutside);
		};
	}, [declaredTools.includes('search'),allowDisplaySettings]);

	useEffect(() => {
        if (searchOpen) {
            searchWasOpen.current = true;
            const timer = window.setTimeout(() => searchInputWrap.current?.querySelector("input")?.focus(), 100);
            return () => window.clearTimeout(timer);
        }
        if (searchWasOpen.current) {
            searchWasOpen.current = false;
            searchButtonRef.current?.focus({preventScroll:true});
        }
    }, [searchOpen]);

    // React closes (and unmounts) these links before Swup's delegated click arrives.
	const followMenuLink = (event: React.MouseEvent<HTMLAnchorElement>, close: () => void) => {
		const anchor = event.currentTarget;
        // Let the browser perform modified and named-window activation before unmounting the link.
        if(anchor.target&&anchor.target!=='_self'||event.ctrlKey||event.metaKey||event.shiftKey||event.altKey||event.button!==0){window.setTimeout(close,0);return;}
		const swup = window.swup;
		if(isStandaloneChatHref(anchor.getAttribute("href")||"")&&!event.defaultPrevented&&event.button===0&&!event.ctrlKey&&!event.metaKey&&!event.shiftKey&&!event.altKey){
		 event.preventDefault();close();window.location.assign(anchor.href);return;
		}
		if (!event.defaultPrevented && event.button === 0 && !event.ctrlKey && !event.metaKey && !event.shiftKey && !event.altKey && swup && !anchor.hasAttribute("download") && !swup.shouldIgnoreVisit(anchor.href, { el: anchor, event: event.nativeEvent })) {
			event.preventDefault();
			swup.navigate(anchor.href, { animate: false });
		}
		close();
	};

	const toggleDark = () => {
		const next = !isDark;
		setIsDark(next);
		document.documentElement.classList.toggle("dark", next);
		document.documentElement.setAttribute("data-theme", next ? darkCodeTheme : lightCodeTheme);
		try {
			localStorage.setItem("theme", next ? "dark" : "light");
		} catch {}
	};


 // Oversized custom menus move into the fully labelled drawer instead of
 // overlapping the brand/actions or clipping a dropdown.
 useEffect(()=>{
  if(!customNavigation&&!Object.keys(options).length&&navigationWidth==='content'){setMenuOverflow(false);return}
  const bar=navRef.current,nav=bar?.querySelector<HTMLElement>('.ij-nav-desktop'),brand=bar?.querySelector<HTMLElement>('.ij-brand'),actions=bar?.querySelector<HTMLElement>('.ij-header-actions');
  if(!bar||!nav||!brand||!actions)return;
  const measure=()=>{const shell=bar.closest<HTMLElement>('.ij-header-shell');if(!shell)return;const style=getComputedStyle(bar),available=bar.clientWidth-parseFloat(style.paddingLeft||'0')-parseFloat(style.paddingRight||'0')-(options.style==='capsule'||options.layout==='left'||options.layout==='right'||options.layout==='compact'||options.regionOrder?brand.scrollWidth+actions.scrollWidth:Math.max(brand.scrollWidth,actions.scrollWidth)*2)-24;shell.removeAttribute('data-nav-density');if(nav.scrollWidth>available)shell.dataset.navDensity='compact';setMenuOverflow(nav.scrollWidth>available)};
  const observer=new ResizeObserver(measure);observer.observe(bar);observer.observe(nav);observer.observe(actions);
  const fonts=document.fonts;fonts?.ready.then(measure);measure();
  return()=>observer.disconnect();
 },[customNavigation,navLinks,language,identity,options,navigationWidth]);
	const filteredPosts = useMemo(() => {
		const q = query.trim().toLowerCase();
		if (!q) return searchablePosts.slice(0, 8);
		return searchablePosts.filter((p) => {
			return (
				p.title.toLowerCase().includes(q) ||
				p.description.toLowerCase().includes(q) ||
				p.category.toLowerCase().includes(q) ||
				p.tags.some((t) => t.toLowerCase().includes(q))
			);
		});
	}, [query, searchablePosts]);

	const isPathActive = (url?: string) => isNavigationActive(currentPath,url);

  const drawerLink=(item:IslandNavItem,key:number)=><a key={key} href={item.url||"/"} data-no-swup={isStandaloneChatHref(item.url)?"true":undefined} target={navigationOpensNewTab(item)?"_blank":undefined} rel={navigationOpensNewTab(item)?"noopener noreferrer":undefined} className="ij-nook-app" title={item.name} aria-current={isPathActive(item.url)?"page":undefined} onClick={event=>followMenuLink(event,()=>setDrawerOpen(false))}>{options.showIcons!==false&&<span className="ij-nook-custom-icon">{itemIcon(item,22)}</span>}<span>{translateIslandNav(item.name,language,item.pageKey,item.url)}{badge(item)}</span></a>;
 const regionNodes:Record<'brand'|'menu'|'tools',React.ReactNode>={brand:(<a href="/" className="ij-brand" data-display-name={options.showName!==false?"true":undefined} title={siteName} aria-label={siteName} style={orderStyle('brand')}>
						{options.showLogo!==false&&<span className="ij-brand-badge">
							{avatar ? (
								<img src={avatar} alt={siteName} referrerPolicy="no-referrer" />
							) : (
								<IslandIcon name="sailboat" size={20} />
							)}
						</span>}
						{options.tagline?<span className="ij-brand-copy">{options.showName!==false&&<span>{siteName}</span>}<small>{options.tagline}</small></span>:options.showName!==false?<span>{siteName}</span>:null}
					</a>),menu:(<nav className="ij-nav-desktop" aria-label={t("海岛手账主导航")} style={orderStyle('menu')}>
						{desktopLinks.map((item,index) => {
							if(item.separator)return <span key={index} className="ij-nav-separator" role="separator"/>;
							if (item.children && item.children.length > 0) {
								const menuKey=item.id??String(index);
							const expanded = openMenu === menuKey;
								const active = item.children.some((c) => isPathActive(c.url));
								return (
									<div key={index} className="ij-nav-group" onMouseEnter={options.trigger==='hover'?()=>setOpenMenu(menuKey):undefined} onMouseLeave={options.trigger==='hover'?event=>{if(!event.currentTarget.contains(document.activeElement))setOpenMenu(null)}:undefined} onBlur={event=>{if(event.relatedTarget&&!event.currentTarget.contains(event.relatedTarget))setOpenMenu(null)}}>
										<button
											type="button"
											className={`ij-nav-pill${active ? " is-active" : ""}`}
											aria-expanded={expanded} aria-controls={expanded?'ij-nav-dropdown-'+menuKey:undefined} ref={node=>{menuButtons.current[menuKey]=node}} onKeyDown={event=>menuKeyDown(event,menuKey)}
											onClick={() => setOpenMenu(expanded ? null : menuKey)}
										>
											{itemIcon(item)}
											<span title={translateIslandNav(item.name,language,item.pageKey,item.url,Boolean(item.children?.length))}>{translateIslandNav(item.name,language,item.pageKey,item.url,Boolean(item.children?.length))}</span>{badge(item)}
											<IslandIcon name="chevron-down" size={14} />
										</button>
										{(expanded||designNavigationPreview) && (
											<div className="ij-nav-dropdown" data-studio-nav-menu={designNavigationPreview?"true":undefined} hidden={!expanded} id={'ij-nav-dropdown-'+menuKey} onKeyDown={dropdownKeyDown}>
												{item.children.map((child,childIndex) => child.separator?<hr key={childIndex} className="ij-nav-dropdown-separator"/>:(
													<a
														key={childIndex}
														href={child.url || "/"}
												data-no-swup={isStandaloneChatHref(child.url)?"true":undefined}
														target={navigationOpensNewTab(child) ? "_blank" : undefined}
														rel={navigationOpensNewTab(child) ? "noopener noreferrer" : undefined}
														className="ij-nav-dropdown-item"
														aria-current={isPathActive(child.url)?'page':undefined}
														onClick={(event) => followMenuLink(event, () => setOpenMenu(null))}
													>
														{itemIcon(child,16)}
														<span title={translateIslandNav(child.name,language,child.pageKey,child.url)}>{translateIslandNav(child.name,language,child.pageKey,child.url)}</span>{badge(child)}
													</a>
												))}
											</div>
										)}
									</div>
								);
							}
							return (
								<a
									key={index}
									href={item.url || "/"}
									data-no-swup={isStandaloneChatHref(item.url)?"true":undefined}
									target={navigationOpensNewTab(item) ? "_blank" : undefined}
									rel={navigationOpensNewTab(item) ? "noopener noreferrer" : undefined}
									aria-current={isPathActive(item.url)?'page':undefined} className={`ij-nav-pill${isPathActive(item.url) ? " is-active" : ""}`}
								>
									{itemIcon(item)}
									<span title={translateIslandNav(item.name,language,item.pageKey,item.url,Boolean(item.children?.length))}>{translateIslandNav(item.name,language,item.pageKey,item.url,Boolean(item.children?.length))}</span>{badge(item)}
								</a>
							);
						})}
					</nav>),tools:(<div className="ij-header-actions" style={orderStyle('tools')}>
      {tools.map(tool=>{
       if(tool==='passport')return <PassportEntry key={tool} preview={passportPreview}/>;
       if(tool==='search')return <button key={tool} type="button" className="ij-icon-pill" ref={searchButtonRef} aria-keyshortcuts="Control+K Meta+K" aria-label={t("站内搜索")} title={t("站内搜索 (Ctrl+K)")} onClick={()=>setSearchOpen(true)}><IslandIcon name="search" size={17}/><span className="ij-icon-pill--label">{t("搜索")}</span></button>;
       if(tool==='theme')return <button key={tool} type="button" className="ij-icon-pill" aria-label={t(isDark?"切换暖纸日间模式":"切换暖炭暗夜模式")} onClick={toggleDark}><IslandIcon name={isDark?"sun":"moon"} size={17}/></button>;
       if(tool==='appearance')return allowDisplaySettings?<button key={tool} ref={settingsButtonRef} type="button" id="ij-display-settings-switch" className="ij-icon-pill" aria-label={t("外观设置")} title={t("外观设置")} aria-expanded={settingsOpen} aria-haspopup="dialog" aria-controls={settingsOpen?"ij-display-settings-panel":undefined} onClick={()=>{setOpenMenu(null);setSettingsTab("appearance");setSettingsOpen(prev=>!prev)}}><IslandIcon name="palette" size={17}/></button>:null;
       if(tool==='language')return <label key={tool} className="ij-nav-language ij-icon-pill" title={t("语言")}><IslandIcon name="globe" size={17}/><select aria-label={t("语言")} value={language} onChange={e=>updateIslandDisplayPrefs({language:e.target.value as IslandLanguage})} disabled={!allowDisplaySettings||passportPreview}>{ISLAND_LANGUAGES.map(l=><option key={l.value} value={l.value}>{l.label}</option>)}</select></label>;
       if(tool==='messages')return <a key={tool} href="/passport/#interactions" data-no-swup="true" className="ij-icon-pill ij-nav-extra-tool" aria-label={t("互动与消息")} title={t("互动与消息")}><IslandIcon name="comment" size={17}/></a>;
       if(tool==='music')return <a key={tool} href="/music/" className="ij-icon-pill ij-nav-extra-tool" aria-label={t("音乐馆")} title={t("音乐馆")}><IslandIcon name="music" size={17}/></a>;
       return <button key={tool} type="button" className="ij-icon-pill ij-nav-drawer-button" data-required={!declaredTools.includes('drawer')?'true':undefined} aria-haspopup="dialog" aria-expanded={drawerOpen} aria-label={t("打开岛屿便携导航")} title={t("岛屿便携导航")} onClick={()=>setDrawerOpen(true)}><svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" aria-hidden="true"><path d="M4 6h16M4 12h16M4 18h16"/></svg></button>;
      })}
      {desktopShortcuts.map((item,index)=><a key={'shortcut-'+index} href={item.url} target={navigationOpensNewTab(item)?'_blank':undefined} rel={navigationOpensNewTab(item)?'noopener noreferrer':undefined} className="ij-icon-pill ij-nav-shortcut" aria-label={item.name} title={item.name}>{itemIcon(item)??<IslandIcon name="link" size={17}/>}</a>)}
     </div>)};
	return (
		<>
			<IslandContextMenu />
			<header className="ij-header-shell" data-ij-nav-config={defaultNavigation?JSON.stringify(defaultNavigation):undefined} data-ij-nav-unavailable={unavailableNavigationRoutes?JSON.stringify(unavailableNavigationRoutes):undefined} data-ij-nav-custom={customNavigation?"true":undefined} data-ij-nav-overflow={menuOverflow?"true":undefined} data-nav-enhanced={Object.keys(options).length>0||navigationWidth==='custom'?'true':undefined} data-nav-style={options.style} data-nav-layout={options.layout} data-nav-regions={options.regionOrder?'custom':undefined} data-nav-active={options.active} data-nav-trigger={options.trigger} data-nav-behavior={options.behavior==='inherit'?undefined:options.behavior} data-nav-hero-transparent={options.heroTransparent===true?'true':undefined} data-nav-top-blur={options.topBlur===false?'false':undefined} data-nav-shadow={options.shadow===undefined?undefined:String(options.shadow)} data-nav-scroll-hidden={hiddenOnScroll?'true':undefined} style={headerStyles}>
				<div className="ij-header-bar" ref={navRef}>
					{regionOrder.map(key=><React.Fragment key={key}>{regionNodes[key]}</React.Fragment>)}
				</div>
			</header>

			{mounted && allowDisplaySettings && <IslandDisplaySettings open={settingsOpen} anchorRef={settingsButtonRef} onClose={closeSettings} defaults={displayDefaults} wallpaperOptions={wallpaperOptions} introOptions={introOptions} avatar={avatar} initialTab={settingsTab} initialLanguage={initialLanguage} />}

			{mounted && (
				<Modal
					open={searchOpen}
				variant="game"
				typewriter={false}
				width={580}
				title={
					<span style={{ display: "inline-flex", alignItems: "center", gap: 8 }}>
						<IslandIcon name="search" size={20} />
						<span>{t("在海岛手账中检索文章")}</span>
					</span>
				}
				footer={null}
				onClose={() => setSearchOpen(false)}
			>
				<div ref={searchInputWrap} className="ij-search-content" style={{ display: "grid", gap: 14 }}>
					<Input
						value={query}
						onChange={(e) => setQuery(e.target.value)}
						placeholder={t("输入标题、摘要、分类或标签关键词...")} aria-label={t("输入标题、摘要、分类或标签关键词...")}
						allowClear
						onClear={() => setQuery("")}
						prefix={<IslandIcon name="search" size={16} />}
					/>

					<div className="ij-search-results" style={{ maxHeight: 320, overflowY: "auto", display: "grid", gap: 8, paddingRight: 4 }}>
						{filteredPosts.length === 0 ? (
							<NoData
								variant="search"
								size="small"
								title={t("没有翻到相关手账页")}
								description={t("换个关键词试试吧")}
							/>
						) : (
							filteredPosts.map((post) => (
								<a
									key={post.slug} className="ij-search-result"
									href={post.url}
									style={{
										display: "grid",
										gap: 4,
										padding: "10px 14px",
										borderRadius: 16,
										border: "1.5px solid var(--ij-border)",
										background: "var(--ij-paper-warm)",
										transition: "border-color 0.16s ease",
									}}
									onClick={(event) => followMenuLink(event, () => setSearchOpen(false))}
								>
									<div className="ij-search-result-heading" style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: 8 }}>
										<strong title={post.title} style={{ fontSize: 14, color: "var(--ij-ink-strong)" }}>{post.title}</strong>
										<span style={{ fontSize: 11.5, color: "var(--ij-ink-soft)", flexShrink: 0 }}>{post.published}</span>
									</div>
									{post.description && (
										<span className="ij-search-result-summary" style={{ fontSize: 12.5, color: "var(--ij-ink-soft)", lineHeight: 1.45 }}>
											{post.description.slice(0, 90)}
										</span>
									)}
									<div style={{ display: "flex", gap: 6, flexWrap: "wrap", marginTop: 2 }}>
										{post.category && (
											<Tag size="small" variant="soft" color="app-teal">
												{post.category}
											</Tag>
										)}
										{post.tags.slice(0, 3).map((tag) => (
											<Tag key={tag} size="small" variant="outlined" color="brown">
												#{tag}
											</Tag>
										))}
									</div>
								</a>
							))
						)}
					</div>
				</div>
			</Modal>
			)}

			{mounted && (
			<Drawer
				className="ij-nook-drawer"
				open={drawerOpen}
				placement={options.drawerSide??'right'}
				width={360}
				pushBackground={true}
				title={
					<span style={{ display: "inline-flex", alignItems: "center", gap: 8 }}>
						<IslandIcon name="sailboat" size={20} />
						<span>{t("岛屿便携手册")}</span>
					</span>
				}
				onClose={() => setDrawerOpen(false)}
			>
				<div style={{ display: "grid", gap: 16 }}>
					<p style={{ margin: 0, fontSize: 13, color: "var(--ij-ink-soft)" }}>
						{t("快速前往博客各个功能角落，或一键切换页面风格与明暗主题。")}
					</p>

					{customNavigation?<div className={'ij-nook-custom '+(options.mobileLayout==='list'?'ij-nook-list':'')}>
						{(small?mobileLinks:desktopLinks).map((item,index)=>item.separator?<hr key={index} className="ij-nav-dropdown-separator"/>:item.children?.length?<section key={index} className="ij-nook-group"><strong>{translateIslandNav(item.name,language,item.pageKey,item.url,true)}{badge(item)}</strong><div className={'ij-nook-grid '+(options.mobileLayout==='list'?'ij-nook-list':'')}>{item.children.map((child,i)=>child.separator?<hr key={i} className="ij-nav-dropdown-separator"/>:drawerLink(child,i))}</div></section>:drawerLink(item,index))}
					</div>:<div className={'ij-nook-grid '+(options.mobileLayout==='list'?'ij-nook-list':'')}>
						{(small?mobileLinks:desktopLinks).flatMap(item=>item.children??[item]).filter(item=>item.url&&!item.separator).map((item,index)=>{
 const app=NOOK_APPS.find(x=>x.url===item.url);
 return <a key={item.id??index} href={item.url} data-no-swup={isStandaloneChatHref(item.url)?"true":undefined} target={navigationOpensNewTab(item)?"_blank":undefined} rel={navigationOpensNewTab(item)?"noopener noreferrer":undefined} className="ij-nook-app" title={item.name} aria-current={isPathActive(item.url)?"page":undefined} onClick={event=>followMenuLink(event,()=>setDrawerOpen(false))}>{options.showIcons!==false&&<span className="ij-nook-custom-icon" style={{background:isDark?'var(--ij-paper-deep)':app?.tint??'var(--ij-mint-soft)'}}><IslandIcon name={item.icon??app?.icon??resolveNavIconName(item.pageKey,item.url,item.name)} size={22}/></span>}<span>{translateIslandNav(item.name,language,item.pageKey,item.url)}{badge(item)}</span></a>
})}
					</div>}

					{(small?mobileShortcuts:desktopShortcuts).length>0&&<section className="ij-nook-group"><strong>{t('快捷入口')}</strong><div className={'ij-nook-grid '+(options.mobileLayout==='list'?'ij-nook-list':'')}>{(small?mobileShortcuts:desktopShortcuts).map(drawerLink)}</div></section>}
					<div style={{ display: "flex", gap: 10, flexWrap: "wrap", paddingTop: 6 }}>
						{declaredTools.includes('theme')&&<Button type="default" size="small" onClick={toggleDark} icon={<IslandIcon name={isDark ? "sun" : "moon"} size={15} />}>
							{t(isDark ? "切换日间暖纸" : "切换暗夜木炭")}
						</Button>}
					</div>
				</div>
			</Drawer>
			)}
		</>
	);
};
