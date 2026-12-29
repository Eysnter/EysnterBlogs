import React, { useLayoutEffect, useRef, type CSSProperties } from "react";
import { Card, Tag, type CardProps, type TagColor } from "animal-island-ui";
import { IslandCoverImage } from "./IslandCoverImage";
import { IslandIcon } from "./IslandIcon";
import type { IslandPostSummary } from "./types";
import { islandArticleCardVariables, DEFAULT_ISLAND_ARTICLE_CARD_SETTINGS, type IslandArticleCardSettings } from "./island-article-card-settings";
import { IslandEditorialArticleCard } from "./IslandEditorialArticleCard";
import { observeIslandReadingTime } from "./island-reading-time-fit";
import "./island-article-card.css";

const CARD_PATTERNS: NonNullable<CardProps["pattern"]>[] = ["default", "app-teal", "app-yellow", "app-pink", "app-green", "app-orange"];
const TAG_COLORS: TagColor[] = ["app-teal", "app-pink", "app-yellow", "app-green", "app-blue", "app-orange", "purple"];

interface Props {
  post: IslandPostSummary;
  index: number;
  instanceId?: string;
  preferredHeight?: number;
  settings?: IslandArticleCardSettings;
  t: (key: string) => string;
}

/** Native Island visual variants; the original journal is deliberately retained. */
export function IslandArticleCard(props: Props) {
  const settings=props.settings||DEFAULT_ISLAND_ARTICLE_CARD_SETTINGS;
  return settings.postCardTemplate==="editorial-paper"
    ? <IslandEditorialArticleCard post={props.post} instanceId={props.instanceId} preferredHeight={props.preferredHeight} settings={settings} t={props.t}/>
    : <IslandJournalArticleCard {...props}/>;
}
function IslandJournalArticleCard({ post, index, instanceId, preferredHeight, settings = DEFAULT_ISLAND_ARTICLE_CARD_SETTINGS, t }: Props) {
  const metaStyle = settings.postCardMetaStyle;
  const native = metaStyle === "journal";
  const icons = metaStyle === "icons";
  const metaIcons = icons || metaStyle === "index-tab" || metaStyle === "postmark" || metaStyle === "paper-strip";
  const detailsRef = useRef<HTMLDivElement>(null);
  const bottom = metaStyle === "bottom-text";
  const readMin = Math.max(1, Math.ceil((post.words || 250) / 250));
  const category = settings.postCardShowCategory && post.category;
  const date = settings.postCardShowDate && post.published;
  const stats = settings.postCardShowStats;
  const hasMetadata = Boolean(category || date || stats);
  useLayoutEffect(() => {
    if (icons && stats && detailsRef.current) return observeIslandReadingTime(detailsRef.current);
  }, [icons, stats, date, category, post.words, post.views, t]);
  const tags = settings.postCardShowTags ? post.tags.slice(0, settings.postCardTagLimit) : [];
  const readDetails = stats ? (
    <>
      <span>{post.words || 0} {t("字")}</span>
      <span>{readMin} {t("分钟")}</span>
      {typeof post.views === "number" && post.views > 0 && <span>{post.views} {t("浏览")}</span>}
    </>
  ) : null;

  const compactDetails = hasMetadata && (
    <div ref={icons ? detailsRef : undefined} data-island-fit-reading-time={icons && stats ? "" : undefined} className={bottom ? "ij-post-details-bottom" : "ij-post-meta-top ij-post-details"}>
      {date && <time data-island-meta-field="date" dateTime={post.published}>{metaIcons && <IslandIcon name="calendar" size={14}/>} {post.published}</time>}
      {category && <a data-island-meta-field="category" href={`/categories/?category=${encodeURIComponent(post.category)}`} title={post.category}>{metaIcons && <IslandIcon name="folder" size={14}/>} {post.category}</a>}
      {stats && <span data-island-meta-field="words">{metaIcons && <IslandIcon name="feather" size={14}/>} {post.words || 0} {t("字")}</span>}
      {stats && <span data-island-meta-field="time" data-island-reading-time={icons ? "" : undefined}>{metaIcons && <IslandIcon name="clock" size={14}/>} {readMin} {t("分钟")}</span>}
      {stats && typeof post.views === "number" && post.views > 0 && <span data-island-meta-field="views">{metaIcons && <IslandIcon name="book" size={14}/>} {post.views} {t("浏览")}</span>}
    </div>
  );

  return (
    <Card pattern={native ? CARD_PATTERNS[index % CARD_PATTERNS.length] : "default"} hoverable
      className={`ij-post-card ij-post-card--meta-${metaStyle} ij-post-card--density-${settings.postCardDensity}` + (post.image ? " ij-post-card--has-cover" : "")}
      style={islandArticleCardVariables(settings) as CSSProperties}
      data-center-card="home-post-card" data-center-card-instance={instanceId} data-widget-min-height={preferredHeight && preferredHeight > 0 ? "true" : undefined}
      data-island-card-meta={metaStyle} data-island-cover-ratio={settings.postCardCoverRatio}
      data-island-cover-fit={settings.postCardCoverFit} data-island-card-density={settings.postCardDensity}>
      {post.image && <a href={post.url} className="ij-post-cover-wrap ij-media-cover"><IslandCoverImage src={post.image} alt={post.title} icon="book"/></a>}

      {native && (post.pinned || category || date) && (
        <div className="ij-post-meta-top">
          <div className="ij-post-chips">
            {post.pinned && <Tag size="small" variant="solid" color="app-orange">{t("置顶")}</Tag>}
            {category && <a href={`/categories/?category=${encodeURIComponent(post.category)}`} title={post.category}><Tag size="small" variant="soft" color="app-teal">{post.category}</Tag></a>}
          </div>
          {date && <span className="ij-post-date"><IslandIcon name="calendar" size={14}/><time dateTime={post.published}>{post.published}</time></span>}
        </div>
      )}

      <a href={post.url} className="ij-post-title-link">
        <h3 className="ij-post-title">
          {!native && post.pinned && <span className="ij-post-pin"><IslandIcon name="pin" size={15}/><span>{t("置顶")}</span></span>}
          <span className="ij-marker-link">{post.title}</span>
        </h3>
      </a>
      {!native && !bottom && compactDetails}

      <p className="ij-post-excerpt">{post.description || t("点击展开这篇海岛手账，阅读完整笔记与代码示例。")}</p>

      {(tags.length > 0 || (native && stats) || (bottom && hasMetadata)) && (
        <div className={"ij-post-footer" + (bottom ? " ij-post-footer--bottom" : "")}>
          {tags.length > 0 && <div className="ij-post-chips">{tags.map((tag,tIdx)=>
            <a key={tag} href={`/tags/?tag=${encodeURIComponent(tag)}`} title={tag}>{native ? <Tag size="small" variant="outlined" color={TAG_COLORS[(index+tIdx)%TAG_COLORS.length]}>#{tag}</Tag> : `#${tag}`}</a>
          )}</div>}
          {native && readDetails && <span className="ij-post-stats">{readDetails}</span>}
          {bottom && compactDetails}
        </div>
      )}
    </Card>
  );
}
