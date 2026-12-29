import { cp, lstat, mkdtemp, readdir, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join, relative, sep } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

export const PRIVATE_PUBLIC_PATHS = Object.freeze([
  "_reference-aemeath",
  "assets/music/local-default",
  "assets/shirone-examples",
]);
const normalized = path => path.replaceAll("\\", "/").toLowerCase();
export const isPrivatePublicPath = path => {
  const value = normalized(path);
  return PRIVATE_PUBLIC_PATHS.some(prefix => value === prefix || value.startsWith(prefix + "/"));
};

export async function stageReleasePublic(source) {
  const dir = await mkdtemp(join(tmpdir(), "eysnter-release-public-"));
  const clean = () => rm(dir, { recursive: true, force: true });
  try {
    await cp(source, dir, {
      recursive: true,
      filter: async path => {
        if (isPrivatePublicPath(relative(source, path))) return false;
        if ((await lstat(path)).isSymbolicLink())
          throw new Error("Release public directory cannot contain symbolic links.");
        return true;
      },
    });
    return { dir, clean };
  } catch (error) {
    await clean();
    throw error;
  }
}

export async function assertReleaseOutput(root) {
  // Scan names only; never open a local-only asset's contents.
  async function walk(path) {
    for (const entry of await readdir(path, { withFileTypes: true })) {
      const child = join(path, entry.name);
      const parts = normalized(relative(root, child)).split("/");
      if (parts.includes(".blog-local-assets") || parts.some((_, i) => isPrivatePublicPath(parts.slice(i).join("/"))))
        throw new Error("Release includes blocked local-only resource: " + relative(root, child));
      if (entry.isSymbolicLink())
        throw new Error("Release contains an unexpected symbolic link: " + relative(root, child));
      if (entry.isDirectory()) await walk(child);
    }
  }
  await walk(root);
}

export function releaseAssets({ localAssets = process.env.BLOG_LOCAL_ASSETS === "1" } = {}) {
  let staged, output;
  return {
    name: "eysnter-release-assets",
    hooks: {
      "astro:config:setup": async ({ command, config, updateConfig, logger }) => {
        if (command !== "build" || localAssets) return;
        staged = await stageReleasePublic(fileURLToPath(config.publicDir));
        // Astro only reads this sanitized public directory during a release.
        updateConfig({ publicDir: pathToFileURL(staged.dir + sep) });
        process.once("exit", () => {
          // Process exit may occur after a failed Astro build; sync cleanup.
          try { process.getBuiltinModule("node:fs").rmSync(staged.dir, {recursive: true, force: true}); } catch {}
        });
        logger.info("Release public directory isolated (local-only assets excluded).");
      },
      "astro:config:done": ({ config }) => { output = fileURLToPath(config.outDir); },
      "astro:build:done": async ({ logger }) => {
        if (localAssets) {
          await writeFile(join(output, ".blog-local-assets"), "local-only\n");
          return;
        }
        try {
          await assertReleaseOutput(output);
          logger.info("Release asset exclusion verified.");
        } finally {
          await staged?.clean();
        }
      },
    },
  };
}
