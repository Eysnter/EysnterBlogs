import {siteConfig} from "../config/siteConfig";
import {readArticles, type Article} from "./preview";
import {isSitemapPageAllowed} from "../config/sitemapFilter";
import {escapeXml} from "./feed";
export function canonicalSiteRoot(site?: URL): URL {
 const root=new URL(process.env.BLOG_PUBLIC_ORIGIN || site?.href || siteConfig.site);
 if(!["https:","http:"].includes(root.protocol)||root.username||root.password)throw new Error("Invalid canonical site");
 root.hash=""; root.search="";
 if(!root.pathname.endsWith("/"))root.pathname+="/";
 return root;
}
export function publicPostPath(post: Pick<Article,"id"|"slug">): string | null {
 return Number.isSafeInteger(post.id)&&post.id>0&&post.slug==="article-"+post.id ? "posts/"+post.slug+"/" : null;
}
export function filterPublicDiscovery(rows: unknown, now = new Date()): Article[] {
 if(!Array.isArray(rows))throw new Error("Invalid public article list");
 const day=now.toISOString().slice(0,10);
 return rows.filter((row): row is Article=>{
  if(!row||typeof row!=="object"||!publicPostPath(row)||typeof row.title!=="string")return false;
  if(row.is_public===false||row.draft||row.hidden||row.private||row.encrypted||row.password)return false;
  const published=typeof row.published==="string"?row.published.slice(0,10):"";
  return /^\d{4}-\d{2}-\d{2}$/.test(published)&&Number.isFinite(Date.parse(published))&&published<=day;
 });
}
export async function discoveryPosts(query="") {
 return filterPublicDiscovery(await readArticles(query));
}
const publicCore=["","archive/","about/","categories/","tags/","friends/","circle/","moments/","anime/","albums/","skills/","projects/","timeline/","compass/","music/","series/","devices/","games/","sponsors/","bills/","changelog/","guestbook/"];
export function allowedCorePaths() {
 return publicCore.filter(path=>isSitemapPageAllowed("/"+path,"/"));
}
export function publicSitemap(posts:Article[],root:URL):string {
 const urls=new Set(allowedCorePaths().map(path=>new URL(path,root).href));
 for(const post of posts){const path=publicPostPath(post);if(path)urls.add(new URL(path,root).href)}
 return '<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n'+[...urls].map(url=>"<url><loc>"+escapeXml(url)+"</loc></url>").join("\n")+"\n</urlset>";
}
export const discoveryHeaders={"Cache-Control":"no-store","X-Content-Type-Options":"nosniff"};
