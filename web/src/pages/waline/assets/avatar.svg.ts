import type { APIRoute } from "astro";
import { ALL } from "../[...path]";
export const prerender=false;
export const GET:APIRoute=(context)=>ALL({...context,params:{path:"assets/avatar.svg"}});
export const HEAD=GET;
