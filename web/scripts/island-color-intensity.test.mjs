import test from "node:test";
import assert from "node:assert/strict";
import { build } from "esbuild";

async function compiled(entry) {
 const result=await build({entryPoints:[entry],bundle:true,write:false,format:"esm",platform:"node",logLevel:"silent"});
 return await import("data:text/javascript;base64,"+Buffer.from(result.outputFiles[0].contents).toString("base64"));
}
const intensity=await compiled("src/components/island-journal/island-color-intensity.ts");
const prefs=await compiled("src/components/island-journal/island-display-prefs.ts");
test("color intensity is a closed 3-value setting, missing or invalid -> calm",()=>{
 for(const value of ["calm","journal","vivid"])assert.equal(intensity.normalizeIslandColorIntensity(value),value);
 for(const value of [undefined,null,true,1,"<script>","",[]])assert.equal(intensity.normalizeIslandColorIntensity(value),"calm");
});
test("visitor preference stores only an accepted intensity and preserves wallpaper/hue",()=>{
 assert.deepEqual(prefs.cleanIslandDisplayPrefs({colorIntensity:"journal",wallpaperMode:"overlay",hue:45,colorStyle:"expressive"}),{colorIntensity:"journal",wallpaperMode:"overlay",hue:45,colorStyle:"expressive"});
 assert.deepEqual(prefs.cleanIslandDisplayPrefs({colorIntensity:"made-up",wallpaperMode:"none"}),{wallpaperMode:"none"});
 assert.deepEqual(prefs.parseIslandDisplayPrefs(encodeURIComponent(JSON.stringify({colorIntensity:"vivid",hue:180}))),{colorIntensity:"vivid",hue:180});
 assert.deepEqual(prefs.parseIslandDisplayPrefs("garbage"),{});
});
