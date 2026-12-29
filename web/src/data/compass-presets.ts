import type { CompassShelf,CompassEntry } from "./compass.ts";
function entry(label:string,href:string,note:string,icon:string):CompassEntry{return {label,href,note,icon:icon.includes(":")?icon:"simple-icons:"+icon};}
const e=entry;
/** Curated local read-only directory, never written into the site owner's database.
 * Google product links are from https://about.google/products/ ; other links
 * point to each provider's official domain, not search results or trackers. */
export const compassPresets: CompassShelf[]=[
 {key:"daily",name:"国内常用",icon:"material-symbols:home-rounded",blurb:"搜索、生活与资讯",entries:[
 e("百度","https://www.baidu.com/","中文搜索","baidu"),e("知乎","https://www.zhihu.com/","知识问答与讨论","zhihu"),
 e("微博","https://weibo.com/","热点与公共讨论","sinaweibo"),e("小红书","https://www.xiaohongshu.com/","生活经验与灵感","xiaohongshu"),
 e("淘宝","https://www.taobao.com/","在线购物","taobao"),e("京东","https://www.jd.com/","购物与物流","material-symbols:account-balance-wallet-outline-rounded"),
 e("铁路 12306","https://www.12306.cn/","铁路出行","material-symbols:location-on-outline-rounded"),e("抖音","https://www.douyin.com/","短视频与创作","tiktok"),
 ]},
 {key:"google",name:"Google 全家桶",icon:"simple-icons:google",blurb:"日常、工作与资讯",entries:[
 e("Google 搜索","https://www.google.com/","网页与图片搜索","google"),e("Gmail","https://mail.google.com/","电子邮件","gmail"),
 e("Drive 网盘","https://drive.google.com/","云端文件","googledrive"),e("Docs 文档","https://docs.google.com/document/","在线文档","googledocs"),
 e("Sheets 表格","https://docs.google.com/spreadsheets/","电子表格","googlesheets"),e("Slides 幻灯片","https://docs.google.com/presentation/","在线演示","googleslides"),
 e("Forms 表单","https://docs.google.com/forms/","表单与问卷","googleforms"),e("Calendar 日历","https://calendar.google.com/","日程管理","googlecalendar"),
 e("Keep 便签","https://keep.google.com/","快速记笔记","googlekeep"),e("Tasks 待办","https://tasks.google.com/","待办事项","googletasks"),
 e("Google 地图","https://maps.google.com/","地点与导航","googlemaps"),e("Google 地球","https://earth.google.com/","探索地球","googleearth"),
 e("Google 翻译","https://translate.google.com/","跨语言翻译","googletranslate"),e("Google 相册","https://photos.google.com/","照片与回忆","googlephotos"),
 e("Google 新闻","https://news.google.com/","新闻与专题","googlenews"),e("Google 学术","https://scholar.google.com/","学术论文检索","googlescholar"),
 e("Gemini","https://gemini.google.com/","AI 助手","googlegemini"),e("NotebookLM","https://notebooklm.google/","研究与资料整理","notebooklm"),
 e("Google Meet","https://meet.google.com/","视频会议","googlemeet"),e("Google Play","https://play.google.com/","Android 应用与游戏","googleplay"),
 e("Chrome","https://www.google.com/chrome/","网页浏览器","googlechrome"),e("Google 账号","https://myaccount.google.com/","账号与安全设置","google"),
 e("Google Trends","https://trends.google.com/","搜索趋势","google"),e("全部 Google 产品","https://about.google/products/","官方完整产品目录","google"),
 ]},
 {key:"google-create",name:"Google 创作与开发",icon:"material-symbols:code-rounded",blurb:"开发、站长与发布工具",entries:[
 e("Google Fonts","https://fonts.google.com/","开放字体库","googlefonts"),e("Google Developers","https://developers.google.com/","开发者文档","google"),
 e("Google Cloud","https://cloud.google.com/","云服务","googlecloud"),e("Firebase","https://firebase.google.com/","应用开发平台","firebase"),
 e("Google Analytics","https://analytics.google.com/","网站分析","googleanalytics"),e("Search Console","https://search.google.com/search-console/","网站搜索表现","googlesearchconsole"),
 e("Blogger","https://www.blogger.com/","博客发布","blogger"),e("Google AI Studio","https://aistudio.google.com/","模型与开发工具","googlegemini"),
 ]},
 {key:"video",name:"视频与娱乐",icon:"material-symbols:movie-outline-rounded",blurb:"追番、视频和影像",entries:[
 e("哔哩哔哩","https://www.bilibili.com/","番剧与创作视频","bilibili"),e("腾讯视频","https://v.qq.com/","剧集、综艺与电影","material-symbols:play-circle-outline-rounded"),
 e("爱奇艺","https://www.iqiyi.com/","在线视频","material-symbols:movie-outline-rounded"),e("优酷","https://www.youku.com/","剧集与综艺","material-symbols:play-circle-outline-rounded"),
 e("YouTube","https://www.youtube.com/","国际视频平台","youtube"),e("YouTube Studio","https://studio.youtube.com/","视频创作后台","youtube"),
 ]},
 {key:"blog",name:"博客与社区",icon:"material-symbols:edit-note-rounded",blurb:"文章、经验与开发交流",entries:[
 e("博客园","https://www.cnblogs.com/","开发者博客","material-symbols:menu-book-rounded"),e("CSDN","https://www.csdn.net/","开发者技术社区","csdn"),
 e("稀土掘金","https://juejin.cn/","开发者文章与讨论","juejin"),e("V2EX","https://www.v2ex.com/","技术与生活社区","v2ex"),
 e("Hacker News","https://news.ycombinator.com/","科技与创业讨论","ycombinator"),e("Stack Overflow","https://stackoverflow.com/","编程问答","stackoverflow"),
 ]},
 {key:"dev",name:"开发与设计",icon:"material-symbols:code-rounded",blurb:"文档、代码仓库与创作",entries:[
 e("GitHub","https://github.com/","开源代码与协作","github"),e("Gitee","https://gitee.com/","代码托管与协作","gitee"),
 e("MDN","https://developer.mozilla.org/","Web 开发文档","mdnwebdocs"),e("Iconify","https://icon-sets.iconify.design/","图标查询","iconify"),
 e("Excalidraw","https://excalidraw.com/","手绘白板","excalidraw"),
 ]},
 {key:"games",name:"游戏与论坛",icon:"material-symbols:sports-esports-outline-rounded",blurb:"游戏资讯、攻略和玩家社区",entries:[
 e("Steam","https://store.steampowered.com/","游戏商店","steam"),e("Steam 社区","https://steamcommunity.com/","攻略、讨论与创意工坊","steam"),
 e("NGA 玩家社区","https://www.nga.cn/","玩家论坛","material-symbols:forum-outline-rounded"),e("TapTap","https://www.taptap.cn/","游戏发现和评价","material-symbols:star-rounded"),
 e("米游社","https://www.miyoushe.com/","米哈游游戏社区","material-symbols:star-outline-rounded"),e("游民星空","https://www.gamersky.com/","游戏资讯与攻略","material-symbols:menu-book-rounded"),
 e("3DM 论坛","https://bbs.3dmgame.com/","单机游戏玩家论坛","material-symbols:chat-bubble-outline-rounded"),
 ]},
];
