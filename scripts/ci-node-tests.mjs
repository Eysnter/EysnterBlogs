import {readdirSync} from "node:fs";
import {resolve, join} from "node:path";
import {spawnSync} from "node:child_process";
const root = process.cwd();
for (const app of process.argv.slice(2).length ? process.argv.slice(2) : ["web","admin"]) {
  if (!["web","admin"].includes(app)) throw new Error("Unknown test suite: "+app);
  const base = resolve(root,app,"tests");
  const files = readdirSync(base,{recursive:true,withFileTypes:true})
    .filter(e=>e.isFile() && /\.test\.[mc]js$/.test(e.name))
    .map(e=>join(e.parentPath,e.name)).sort();
  if (!files.length) throw new Error("No tests found: "+app);
  console.log(app+": "+files.length+" test files");
  const result=spawnSync(process.execPath,["--test","--test-reporter=spec",...files],{cwd:resolve(root,app),stdio:"inherit"});
  if (result.error) throw result.error;
  if (result.status!==0) process.exit(result.status??1);
}
