import { readProfile, type Article } from "./preview";
import {discoveryPosts,publicPostPath} from "./public-discovery";
import { escapeXml } from "./feed";

export async function liveFeed(origin: URL) {
 const [posts, profile]:[Article[],Awaited<ReturnType<typeof readProfile>>] =
  await Promise.all([discoveryPosts("?feed=true"),readProfile()]);
 const items=posts.map(post=>({
  id:post.slug, title:post.title, link:new URL(publicPostPath(post)!,origin).href,
  pubDate:new Date(post.published), updated:new Date(post.updated),
  description:post.description, contentHtml:"<p>"+escapeXml(post.description)+"</p>",
  category:post.category,tags:post.tags,isEncrypted:false,
 }));
 return {items,profile};
}
