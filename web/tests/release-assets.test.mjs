import test from "node:test";
import assert from "node:assert/strict";
import { mkdtemp, mkdir, writeFile, access, rm } from "node:fs/promises";
import { join } from "node:path";
import { tmpdir } from "node:os";
import { pathToFileURL } from "node:url";
import { stageReleasePublic, assertReleaseOutput, PRIVATE_PUBLIC_PATHS, releaseAssets } from "../scripts/release-assets.mjs";

test("release stages only allowed public files and keeps local source untouched", async t => {
  const dir = await mkdtemp(join(tmpdir(), "release-assets-test-"));
  t.after(() => rm(dir, {recursive: true, force: true}));
  for (const path of [...PRIVATE_PUBLIC_PATHS, "images"]) {
    await mkdir(join(dir, path), {recursive:true});
    await writeFile(join(dir,path,"synthetic.txt"),"fixture");
  }
  const stage = await stageReleasePublic(dir);
  t.after(stage.clean);
  await access(join(stage.dir,"images","synthetic.txt"));
  for (const path of PRIVATE_PUBLIC_PATHS) {
    await assert.rejects(access(join(stage.dir,path)));
    await access(join(dir,path,"synthetic.txt"));
  }
  await assertReleaseOutput(stage.dir);
  await mkdir(join(stage.dir,"client","assets","music","local-default"),{recursive:true});
  await assert.rejects(assertReleaseOutput(stage.dir), /blocked local-only resource/);
});

test("release refuses a locally marked build even without private files", async t => {
  const dir = await mkdtemp(join(tmpdir(), "release-marker-test-"));
  t.after(() => rm(dir, {recursive:true,force:true}));
  await writeFile(join(dir,".blog-local-assets"),"local-only");
  await assert.rejects(assertReleaseOutput(dir), /blocked local-only resource/);
});

test("local-only build leaves public directory unchanged and marks private output root", async t => {
  const output = await mkdtemp(join(tmpdir(), "local-assets-test-"));
  t.after(() => rm(output, {recursive:true,force:true}));
  const hooks = releaseAssets({localAssets:true}).hooks;
  await hooks["astro:config:setup"]({command:"build", updateConfig(){assert.fail("local public assets must remain unchanged")}});
  hooks["astro:config:done"]({config:{outDir:pathToFileURL(output)}});
  await hooks["astro:build:done"]({});
  await access(join(output,".blog-local-assets"));
  await assert.rejects(assertReleaseOutput(output),/blocked local-only resource/);
});
