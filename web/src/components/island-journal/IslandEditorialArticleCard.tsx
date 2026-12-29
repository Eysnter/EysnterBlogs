import React, {type CSSProperties} from "react";
import type {IslandPostSummary} from "./types";
import {IslandCoverImage} from "./IslandCoverImage";
import {IslandIcon} from "./IslandIcon";
import {islandArticleCardVariables, type IslandArticleCardSettings} from "./island-article-card-settings";
import "./island-editorial-article-card.css";

interface Props {post:IslandPostSummary;instanceId?:string;preferredHeight?:number;settings:IslandArticleCardSettings;t:(key:string)=>string}
/** Title-first paper editorial template, independent of the original journal card. */
export function IslandEditorialArticleCard({post,instanceId,preferredHeight,settings,t}:Props){
 const category=settings.postCardShowCategory&&post.category;
 const date=settings.postCardShowDate&&post.published;
 const tags=settings.postCardShowTags?post.tags.slice(0,settings.postCardTagLimit):[];
 const stats=settings.postCardShowStats;
 const readMin=Math.max(1,Math.ceil((post.words||250)/250));
 return <article
  className={`ij-post-card ij-editorial-card ij-post-card--density-${settings.postCardDensity}${post.image?" ij-post-card--has-cover":""}`}
  data-center-card="home-post-card" data-center-card-instance={instanceId} data-widget-min-height={preferredHeight && preferredHeight > 0 ? "true" : undefined}
  data-island-card-template="editorial-paper" data-island-card-meta="editorial-paper"
  data-island-cover-ratio={settings.postCardCoverRatio} data-island-cover-fit={settings.postCardCoverFit} data-island-card-density={settings.postCardDensity}
  style={islandArticleCardVariables(settings) as CSSProperties}>
  <header className="ij-editorial-heading" data-editorial-part="heading">
   {(category||date||post.pinned)&&<div className="ij-editorial-kicker">
    {category&&<a className="ij-editorial-category" data-editorial-part="category" href={`/categories/?category=${encodeURIComponent(post.category)}`}><IslandIcon name="folder" size={14}/>{post.category}</a>}
    {post.pinned&&<span className="ij-editorial-pin"><IslandIcon name="pin" size={14}/>{t("置顶")}</span>}
    {date&&<time className="ij-editorial-date" data-editorial-part="date" dateTime={post.published}>{post.published}</time>}
   </div>}
   <a className="ij-editorial-title-link" data-editorial-part="title" href={post.url}><h3 className="ij-post-title">{post.title}</h3></a>
  </header>
  {post.image&&<a className="ij-post-cover-wrap ij-media-cover ij-editorial-cover" data-editorial-part="cover" href={post.url}><IslandCoverImage src={post.image} alt={post.title} icon="book"/></a>}
  <p className="ij-post-excerpt ij-editorial-summary" data-editorial-part="summary">{post.description||t("点击展开这篇海岛手账，阅读完整笔记与代码示例。")}</p>
  {(tags.length>0||stats)&&<footer className="ij-editorial-footer" data-editorial-part="footer">
   {tags.length>0&&<div className="ij-editorial-tags">{tags.map(tag=><a key={tag} data-editorial-part="tag" href={`/tags/?tag=${encodeURIComponent(tag)}`}>#{tag}</a>)}</div>}
   {stats&&<div className="ij-editorial-stats" data-editorial-part="stats"><span>{post.words||0} {t("字")}</span><span><IslandIcon name="clock" size={13}/>{readMin} {t("分钟")}</span>{typeof post.views==="number"&&post.views>0&&<span>{post.views} {t("浏览")}</span>}</div>}
  </footer>}
 </article>;
}