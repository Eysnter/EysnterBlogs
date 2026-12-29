import React, { useEffect, useState } from "react";
import { BackTop, Footer } from "animal-island-ui";
import { IslandIcon } from "./IslandIcon";
import { translateIsland, useIslandLanguage, type IslandLanguage } from "./island-locale";

interface IslandFooterProps {
	siteName: string;
	days: number;
	initialLanguage?: IslandLanguage;
}

export const IslandFooter: React.FC<IslandFooterProps> = ({
	siteName,
	days,
	initialLanguage = "zh-CN",
}) => {
	const language = useIslandLanguage(initialLanguage);
	const t = (text:string) => translateIsland(text,language);
	const [mounted, setMounted] = useState(false);
	useEffect(() => {
		setMounted(true);
		let anchor=window.scrollY;
		const sync=()=>{
			const y=window.scrollY;
			const root=document.documentElement;
			if(window.innerWidth>=768||y<320){root.classList.remove("ij-backtop-reading");anchor=y;return;}
			if(Math.abs(y-anchor)<8)return;
			root.classList.toggle("ij-backtop-reading",y>anchor);
			anchor=y;
		};
		window.addEventListener("scroll",sync,{passive:true});
		window.addEventListener("resize",sync,{passive:true});
		return ()=>{window.removeEventListener("scroll",sync);window.removeEventListener("resize",sync);document.documentElement.classList.remove("ij-backtop-reading");};
	}, []);

	return (
		<div className="ij-footer-wrap">
			<div className="ij-footer-bar">
				<span className="ij-footer-status" style={{ display: "inline-flex", alignItems: "center", gap: 6, fontWeight: 700 }}>
					<IslandIcon name="sailboat" size={17} />
					<span>{t("{siteName} 已在温暖海岛上稳定航行 {days} 天").replace("{siteName}",siteName).replace("{days}",String(days))}</span>
				</span>
				<div style={{ display: "flex", alignItems: "center", gap: 14, flexWrap: "wrap", fontWeight: 700 }}>
					<a href="/rss/">{t("RSS 订阅")}</a>
					<a href="/guestbook/">{t("留言板")}</a>
					<a href="/dashboard/">{t("站点仪表盘")}</a>
					<a href="/friends/">{t("友人账")}</a>
				</div>
			</div>
			<div className="ij-footer-credit"><Footer text={`${siteName} · ${t("Island Journal Edition")} · Powered by Astro & animal-island-ui`} /></div>
			{mounted && <BackTop visibilityHeight={320} />}
		</div>
	);
};
