import type { APIRoute } from "astro";
import { publicOrigin } from "@utils/sections";
import {isLocalDemoData,localDemoRequestAllowed,demoFriendHealth} from "@utils/local-demo-data";
import {requestProfile} from "@utils/preview";

export const prerender = false;

export const GET: APIRoute = async ({ url,request }) => {
 if(localDemoRequestAllowed(request)&&isLocalDemoData(await requestProfile(request).catch(()=>null),request))return new Response(JSON.stringify(demoFriendHealth()),{headers:{"Content-Type":"application/json; charset=utf-8","Cache-Control":"no-store"}});
	const refresh = url.searchParams.get("refresh") === "1" ? "?refresh=1" : "";
	try {
		const upstream = await fetch(`${publicOrigin}friends/health${refresh}`, {
			cache: "no-store",
			signal: AbortSignal.timeout(12000),
		});
		const text = await upstream.text();
		return new Response(text, {
			status: upstream.status,
			headers: {
				"Content-Type": "application/json; charset=utf-8",
				"Cache-Control": "no-store",
			},
		});
	} catch {
		return new Response(JSON.stringify({ checked_at: null, items: {} }), {
			status: 503,
			headers: { "Content-Type": "application/json; charset=utf-8" },
		});
	}
};
