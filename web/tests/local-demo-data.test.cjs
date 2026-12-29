const test=require("node:test"),assert=require("node:assert/strict");
const fs=require("node:fs"),ts=require("./../node_modules/typescript");
const source=fs.readFileSync(require("path").join(__dirname,"../src/utils/local-demo-data.ts"),"utf8");
const mod={exports:{}};new Function("module","exports",ts.transpileModule(source,{compilerOptions:{module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2022}}).outputText)(mod,mod.exports);
const {isLocalDemoData,localDemoRequestAllowed,demoFriendHealth}=mod.exports;
test("fixture opt-in requires operator-configured loopback and backend effective flags",()=>{
const saved={...process.env};try{
process.env.BLOG_PUBLIC_ORIGIN="http://127.0.0.1:13471";process.env.BLOG_LOCAL_DEMO_ALLOWED="true";
const local=new Request("http://127.0.0.1:13471/dashboard/"),remote=new Request("https://blog.example.invalid/dashboard/",{headers:{"x-forwarded-host":"127.0.0.1:13471",host:"127.0.0.1:13471"}});
const profile={visitAnalytics:{demoDataAllowed:true,demoDataEnabled:true}};
assert.equal(isLocalDemoData(profile,local),true);assert.equal(isLocalDemoData(profile,remote),false);assert.equal(isLocalDemoData({visitAnalytics:{demoDataEnabled:true}},local),false);assert.equal(isLocalDemoData(profile),false);
process.env.BLOG_PUBLIC_ORIGIN="https://example.invalid";assert.equal(isLocalDemoData(profile,local),false);
process.env.BLOG_PUBLIC_ORIGIN="http://127.0.0.1:13471";delete process.env.BLOG_LOCAL_DEMO_ALLOWED;assert.equal(localDemoRequestAllowed(local),false);
}finally{for(const k of ["BLOG_PUBLIC_ORIGIN","BLOG_LOCAL_DEMO_ALLOWED"]){if(saved[k]===undefined)delete process.env[k];else process.env[k]=saved[k]}}});
test("health fixtures contain no real friend IDs and have explicit provenance",()=>{const a=demoFriendHealth();assert.deepEqual(a,demoFriendHealth());assert.equal(a.simulated,true);assert.equal(a.checked_at,null);assert.equal(Object.keys(a.items).length,8);assert.ok(Object.keys(a.items).every(k=>k.startsWith("demo-")));});
