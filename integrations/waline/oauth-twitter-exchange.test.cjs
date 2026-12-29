'use strict';
const assert=require('node:assert/strict'),crypto=require('node:crypto'),http=require('node:http'),qs=require('node:querystring');
const {createOAuth}=require('./oauth.cjs');
const gateway='https://oauth.lithub.cc', origin='http://127.0.0.1:18419';
const lookup=new Map();let exchanges=0,dbCalls=0;
const profile=(body,status=200)=>new Response(JSON.stringify(body),{status,headers:{'content-type':'application/json'}});
const oauth=createOAuth({env:{WALINE_OAUTH_ENABLED:'true',WALINE_OAUTH_GATEWAY:gateway,WALINE_OAUTH_IDENTITY_SECRET:'synthetic-secret-do-not-use-production-0123456789'},pool:{getConnection(){dbCalls++;throw Error('unexpected DB call');}},serverURL:origin,fetchImpl:async(url,opts)=>{
  const target=new URL(url);assert.equal(target.origin,gateway);assert.equal(opts.headers['user-agent'],'@waline');assert.equal(opts.redirect,'error');
  if(target.pathname==='/')return profile({services:[{name:'twitter',origin:'x.com'}]});
  assert.equal(target.pathname,'/twitter');
  // Official auth uses node:querystring.parse(ctx.search.slice(1)).
  const params=qs.parse(target.search.slice(1));assert.deepEqual(Object.keys(params).sort(),['code','state']);
  const expected=lookup.get(params.code);assert.ok(expected);assert.equal(params.state,expected.state,'original encoded state must not be altered');
  const decoded=JSON.parse(Buffer.from(params.state,'base64url').toString('utf8'));assert.deepEqual(decoded,expected.decoded);assert.equal(crypto.createHash('sha256').update(decoded.verifier).digest('base64url'),expected.challenge);
  exchanges++;lookup.delete(params.code);
  if(expected.error)return profile({errno:500,message:'400 - '+JSON.stringify({error:'invalid_grant',error_description:'PRIVATE-MARKER'})},500);
  return profile({name:'fixture-with-no-id'}); // valid exchange then safe identity failure, no DB
}});
const server=http.createServer(async(req,res)=>{if(await oauth.handle(req,res,req.url.split('?')[0]))return;res.writeHead(404);res.end();});
async function run(error){
  const begin=await fetch(origin+'/api/oauth/?type=twitter&redirect=%2Fui%2Fprofile',{headers:{Origin:origin},redirect:'manual'});assert.equal(begin.status,303);
  const auth=new URL(begin.headers.get('location')),callback=auth.searchParams.get('redirect'),nonce=auth.searchParams.get('state');
  const decoded={verifier:crypto.randomBytes(32).toString('base64url'),redirect:callback,state:nonce,callbackUrl:gateway+'/twitter'};
  const state=Buffer.from(JSON.stringify(decoded)).toString('base64url'),challenge=crypto.createHash('sha256').update(decoded.verifier).digest('base64url'),code='synthetic-code+'+crypto.randomBytes(10).toString('hex')+'/=';
  lookup.set(code,{state,decoded,challenge,error});
  const cb=new URL(callback);cb.searchParams.set('code',code);cb.searchParams.set('state',state);
  const returned=await fetch(cb,{headers:{Cookie:begin.headers.getSetCookie()[0].split(';')[0],Accept:'application/json'},redirect:'manual'});assert.equal(returned.status,502);assert.equal(returned.headers.getSetCookie().length,0);
  const data=await returned.json();assert.equal(data.reason,error?'gateway_rejected':'missing_subject');assert.ok(!JSON.stringify(data).includes('PRIVATE-MARKER'));
}
(async()=>{await new Promise(r=>server.listen(18419,'127.0.0.1',r));try{await run(true);await run(false);assert.equal(exchanges,2);assert.equal(dbCalls,0);const diagnostics=oauth.diagnostics();assert.ok(diagnostics.events.some(x=>x.provider==='twitter'&&x.reason==='gateway_rejected'));assert.ok(diagnostics.events.some(x=>x.provider==='twitter'&&x.reason==='missing_subject'));assert.deepEqual(diagnostics.exchangeFailures,[{provider:'twitter',status:500,shape:'broker_error',oauthError:'invalid_grant',upstreamStatus:400,count:1}]);assert.ok(!JSON.stringify(diagnostics).includes('PRIVATE'));console.log('PASS exact X broker exchange query/state/PKCE challenge with synthetic callback and Koa rejection, no DB or external requests');}finally{await new Promise(r=>server.close(r));}})().catch(e=>{console.error(e.message);process.exitCode=1});
