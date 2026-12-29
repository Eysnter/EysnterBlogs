export type IslandArticleCardTemplate = "journal" | "editorial-paper";
export type IslandArticleMetaStyle = "journal" | "icons" | "bottom-text" | "top-text" | "index-tab" | "postmark" | "paper-strip";
export type IslandArticleCoverRatio = "auto" | "16:9" | "3:2" | "4:3" | "1:1";
export type IslandArticleCardDensity = "auto" | "compact" | "comfortable";
export interface IslandArticleCardSettings {
  postCardTemplate: IslandArticleCardTemplate;
  postCardMetaStyle: IslandArticleMetaStyle;
  postCardDensity: IslandArticleCardDensity;
  postCardCoverFit: "cover" | "contain";
  postCardCoverRatio: IslandArticleCoverRatio;
  postCardCoverWidth: number;
  postCardExcerptLines: number;
  postCardTagLimit: number;
  postCardShowTags: boolean;
  postCardShowDate: boolean;
  postCardShowCategory: boolean;
  postCardShowStats: boolean;
}

export const DEFAULT_ISLAND_ARTICLE_CARD_SETTINGS: IslandArticleCardSettings = {
  postCardTemplate: "journal", postCardMetaStyle: "journal", postCardDensity: "auto",
  postCardCoverFit: "cover", postCardCoverRatio: "auto", postCardCoverWidth: 36,
  postCardExcerptLines: 3, postCardTagLimit: 2,
  postCardShowTags: true, postCardShowDate: true, postCardShowCategory: true, postCardShowStats: true,
};

export function normalizeIslandArticleCardSettings(raw: unknown): IslandArticleCardSettings {
  const r = raw && typeof raw === "object" && !Array.isArray(raw) ? raw as Record<string, unknown> : {};
  const choice = <T extends string>(key: string, values: readonly T[], fallback: T): T =>
    values.includes(r[key] as T) ? r[key] as T : fallback;
  const count = (key: string, min: number, max: number, fallback: number) => {
    const n = r[key];
    return typeof n === "number" && Number.isFinite(n) ? Math.round(Math.max(min, Math.min(max, n))) : fallback;
  };
  const toggle = (key: string) => r[key] !== false;
  return {
    postCardTemplate: choice("postCardTemplate", ["journal", "editorial-paper"], "journal"),
    postCardMetaStyle: choice("postCardMetaStyle", ["journal", "icons", "bottom-text", "top-text", "index-tab", "postmark", "paper-strip"], "journal"),
    postCardDensity: choice("postCardDensity", ["auto", "compact", "comfortable"], "auto"),
    postCardCoverFit: choice("postCardCoverFit", ["cover", "contain"], "cover"),
    postCardCoverRatio: choice("postCardCoverRatio", ["auto", "16:9", "3:2", "4:3", "1:1"], "auto"),
    postCardCoverWidth: count("postCardCoverWidth", 25, 50, 36),
    postCardExcerptLines: count("postCardExcerptLines", 1, 6, 3),
    postCardTagLimit: count("postCardTagLimit", 0, 12, 2),
    postCardShowTags: toggle("postCardShowTags"), postCardShowDate: toggle("postCardShowDate"),
    postCardShowCategory: toggle("postCardShowCategory"), postCardShowStats: toggle("postCardShowStats"),
  };
}

export const ISLAND_POST_CARD_TEMPLATE_CHOICES=[{value:'journal',label:'海岛手账',desc:'原有文章卡片，保留全部元信息样式'},{value:'editorial-paper',label:'海岛书页',desc:'标题优先，横幅封面与纸页分隔线'}] as const;

/** Island's old top-cover single column now aliases the right-cover list. */
export const ISLAND_POST_LIST_CHOICES=[{value:'grid',label:'双栏'},{value:'grid-wide-3',label:'三栏卡片',desc:'宽屏加宽，不压缩卡片'},{value:'list-right',label:'列表'}] as const;
export function normalizeIslandPostList(value:unknown):'grid'|'list-right'|'grid-wide-3'{
  return value==='grid-wide-3'?'grid-wide-3':value==='list'||value==='list-right'?'list-right':'grid';
}