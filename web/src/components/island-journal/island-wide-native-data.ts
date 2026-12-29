import { profileConfig, siteConfig } from "@/config";
import { announcementConfig } from "@/config/announcementConfig";
import type { AppearanceSettings } from "@utils/appearance";
import type { Article, requestProfile } from "@utils/preview";
import { isLocalDemoData } from "@utils/local-demo-data";
import type { IslandSidebarData, IslandSiteStats } from "./types";
import type { IslandLanguage } from "./island-locale";

/** Only public data required by the new wide native cards, never another widget's private settings. */
export function islandWideNativeData({
 request, appearance, profile, categories, stats, posts, design, preview, language
}:{
 request:Request; appearance:AppearanceSettings; profile:Awaited<ReturnType<typeof requestProfile>>|null;
 categories:IslandSidebarData["categories"]; stats:IslandSiteStats; posts:readonly Article[];
 design:boolean; preview:boolean; language?:IslandLanguage;
}):IslandSidebarData{
 const bio=profile?.site_signature||profileConfig.bio||"记录灵感、代码与生活的海岛手账。";
 const today=new Date();
 return {
 localDemoData:isLocalDemoData(profile,request)&&!preview,language,
 profile:{
  siteName:profile?.site_name||siteConfig.title,bio,avatar:"",
  cardStyle:appearance.island.profileCardStyle,
  announcement:profile?.site_announcement||(design?"欢迎来到本站！这是设计预览中的公告示例。":""),
  announcementClosable:appearance.sidebar.announcementClosable,
  announcementDuration:Number(announcementConfig.closeDuration??86400),
  socialLinks:[],siteStartDate:appearance.extras.siteStartDate||"2025-03-20",
  greetingSignature:appearance.extras.greetingSignature||bio,
 },
 stats,categories,tags:[],series:[],
 calendarEvents:design?[3,8,16,24].map((day,i)=>({title:"示例文章 "+(i+1),date:today.getFullYear()+"-"+String(today.getMonth()+1).padStart(2,"0")+"-"+day.toString().padStart(2,"0"),url:"/posts/design-preview-markdown/"})):posts.map(p=>({title:p.title,date:p.published.slice(0,10),url:"/posts/"+p.slug+"/"})),
 recentComments:[],latestMoments:[],musicTracks:[],customWidgets:[],leftWidgets:[],rightWidgets:[],
 clockStyle:appearance.island.clockStyle,chartTooltipMode:appearance.island.chartTooltipMode
 };
}
