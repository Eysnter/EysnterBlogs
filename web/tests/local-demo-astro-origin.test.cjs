const test=require('node:test'),assert=require('node:assert/strict'),http=require('node:http'),fs=require('node:fs'),ts=require('typescript');
const {pathToFileURL}=require('node:url'),path=require('node:path');
const mod={exports:{}};new Function('module','exports',ts.transpileModule(fs.readFileSync('src/utils/local-demo-data.ts','utf8'),{compilerOptions:{module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2022}}).outputText)(mod,mod.exports);
const {isLocalDemoData}=mod.exports,profile={visitAnalytics:{demoDataAllowed:true,demoDataEnabled:true}};
test('actual Astro Node adapter normalizes loopback Host to localhost; same fixed runtime port only',async()=>{
 const {createRequestFromNodeRequest}=await import(pathToFileURL(path.resolve('node_modules/astro/dist/core/app/node.js')));
 const env=process.env,original=Object.fromEntries(['HOST','PORT','BLOG_LOCAL_DEMO_ALLOWED','BLOG_PUBLIC_ORIGIN'].map(k=>[k,env[k]]));
 Object.assign(env,{HOST:'127.0.0.1',PORT:'13471',BLOG_LOCAL_DEMO_ALLOWED:'true',BLOG_PUBLIC_ORIGIN:'http://127.0.0.1:13471'});
 const server=http.createServer((req,res)=>{const astro=createRequestFromNodeRequest(req,{allowedDomains:[],port:13471});res.setHeader('content-type','application/json');res.end(JSON.stringify({origin:new URL(astro.url).origin,allowed:isLocalDemoData(profile,astro)}));});
 try{await new Promise(r=>server.listen(0,'127.0.0.1',r));const actual=await (await fetch('http://127.0.0.1:'+server.address().port+'/dashboard/')).json();assert.equal(actual.origin,'http://localhost:13471');assert.equal(actual.allowed,true);
 const req=new Request('http://localhost:13471/dashboard/');assert.equal(isLocalDemoData(profile,req),true);
 for(const url of ['https://localhost:13471/dashboard/','http://localhost:9999/dashboard/','http://127.0.0.1:9999/dashboard/','http://example.invalid:13471/dashboard/'])assert.equal(isLocalDemoData(profile,new Request(url,{headers:{host:'127.0.0.1:13471','x-forwarded-host':'127.0.0.1:13471'}})),false);
 env.HOST='0.0.0.0';assert.equal(isLocalDemoData(profile,req),false);env.HOST='127.0.0.1';env.PORT='13472';assert.equal(isLocalDemoData(profile,req),false);env.PORT='13471';assert.equal(isLocalDemoData({visitAnalytics:{demoDataAllowed:false,demoDataEnabled:true}},req),false);assert.equal(isLocalDemoData({visitAnalytics:{demoDataAllowed:true,demoDataEnabled:false}},req),false);
 env.BLOG_LOCAL_DEMO_ALLOWED='false';assert.equal(isLocalDemoData(profile,req),false);
 }finally{await new Promise(r=>server.close(r));for(const [k,v] of Object.entries(original)){if(v===undefined)delete env[k];else env[k]=v}}
});
