'use strict';
const assert=require('node:assert/strict'),crypto=require('node:crypto'),jwt=require('jsonwebtoken');
const {Readable}=require('node:stream');
const {createOAuth,STATE_COOKIE,TICKET_COOKIE}=require('./oauth.cjs');
const base='http://127.0.0.1:13471/waline';
const prod='https://blog.eysnter.cn/waline';
const gate='https://oauth.lithub.cc',marker='SYNTHETIC_PRIVATE_DO_NOT_EXPOSE';
const clientId='synthetic-client-id',clientSecret='synthetic-client-secret',jwtKey='synthetic-jwt-key-for-fixture-only';
const providers=['github','weibo','twitter','facebook','qq','google','oidc','huawei'];
const env={WALINE_OAUTH_ENABLED:'true',WALINE_OAUTH_GATEWAY:gate,WALINE_OAUTH_IDENTITY_SECRET:'fixture-identity-secret-0123456789',JWT_TOKEN:jwtKey,WALINE_X_CLIENT_ID:clientId,WALINE_X_CLIENT_SECRET:clientSecret};
const json=(data,status=200)=>new Response(JSON.stringify(data),{status});
const records=new Map();let nextId=1,dbCalls=0,insertions=0;
const pool={async getConnection(){dbCalls++;return {
  async execute(sql,args){if(sql.startsWith('SELECT GET_LOCK'))return [[{acquired:1}]];
    if(sql.startsWith('SELECT id,type,email')){assert.ok(sql.includes('BINARY `twitter`'));return [[...records.values()].filter(x=>x.identity===args[0])];}
    if(sql.startsWith('INSERT INTO wl_Users')){assert.ok(sql.includes('`twitter`'));const [name,email,password,type,identity]=args;assert.equal(name,'Synthetic User');assert.equal(type,'guest');assert.match(email,/^oauth-twitter-[a-f0-9]{64}@accounts\.invalid$/);assert.match(password,/^oauth-only\$/);assert.match(identity,/^v1:[a-f0-9]{64}$/);const id=nextId++;records.set(identity,{id,type,email,identity});insertions++;return [{insertId:id}];}
    if(sql.startsWith('SELECT RELEASE_LOCK'))return [[{released:1}]];throw Error('Unexpected SQL');},
  async query(sql){assert.ok(sql.includes("type='administrator'"));return [[{total:1}]];},async beginTransaction(){},async commit(){},async rollback(){},release(){}
};}};
let relayOnline=true,tokenCalls=0,profileCalls=0;
const grants=new Map(),access=new Map();
const X_AUTHORIZE='https://x.com/i/oauth2/authorize';
const X_TOKEN='https://api.x.com/2/oauth2/token';
const X_USER='https://api.x.com/2/users/me';
async function network(url,options){
  const target=new URL(url);
  assert.equal(options.redirect,'error');assert.ok(options.signal instanceof AbortSignal);
  if(url===gate+'/'){assert(!options.headers.authorization);if(!relayOnline)throw Error('fixture relay outage');return json({services:[{name:'twitter',origin:'x.com'},{name:'github',origin:'github.com'},{name:'qq',origin:'graph.qq.com'},{name:'weibo',origin:'api.weibo.com'},{name:'facebook',origin:'www.facebook.com'}]});}
  if(url===X_TOKEN){++tokenCalls;assert.equal(options.method,'POST');assert.equal(options.headers.authorization,'Basic '+Buffer.from(clientId+':'+clientSecret).toString('base64'));assert.equal(options.headers['content-type'],'application/x-www-form-urlencoded');
    const query=new URLSearchParams(options.body);assert.deepEqual([...query.keys()].sort(),['code','code_verifier','grant_type','redirect_uri']);const grant=grants.get(query.get('code'));assert.ok(grant);assert.equal(query.get('grant_type'),'authorization_code');assert.equal(query.get('redirect_uri'),grant.callback);assert.match(query.get('code_verifier'),/^[A-Za-z0-9_-]{43,128}$/);assert.equal(crypto.createHash('sha256').update(query.get('code_verifier')).digest('base64url'),grant.challenge);grants.delete(query.get('code'));
    if(grant.stage==='token')return json({error:'invalid_client',error_description:marker,access_token:marker},grant.status);
    if(grant.status===201)return json({token_type:'wrong',access_token:marker});
    const token=crypto.randomBytes(32).toString('base64url');access.set(token,grant);return json({token_type:'bearer',access_token:token,expires_in:7200,scope:'users.read tweet.read'});
  }
  if(target.origin+target.pathname===X_USER){++profileCalls;assert.equal(options.method,'GET');assert.equal(target.searchParams.get('user.fields'),'id,name');assert.deepEqual([...target.searchParams.keys()],['user.fields']);const grant=access.get(options.headers.authorization?.slice('Bearer '.length));assert.ok(grant);access.delete(options.headers.authorization.slice('Bearer '.length));
    if(grant.stage==='profile')return json({title:'Forbidden',detail:marker,errors:[{message:marker}]},grant.status);
    return json({data:{id:grant.invalidId?'mutable-username':'18446744073709551615',name:'Synthetic User',username:'synth_account'}});
  }
  throw Error('Unexpected external request');
}
function make(settings=env,serverURL=base){return createOAuth({env:settings,pool,serverURL,fetchImpl:network});}
async function route(oauth,url,{method='GET',headers={},body}={}){
  const u=new URL(url,base),req=Readable.from(body?[Buffer.from(JSON.stringify(body))]:[]);
  req.url=u.pathname.replace(/^\/waline/,'')+u.search;req.method=method;req.headers=headers;
  let status,responseHeaders,result;const res={writeHead(s,h){status=s;responseHeaders=h;},end(d=''){result=d;}};
  assert.equal(await oauth.handle(req,res,req.url.split('?')[0]),true);
  return {status,headers:responseHeaders,body:result};
}
const getCookie=(r,name)=>{let raw=r.headers['set-cookie'];assert.ok(raw?.startsWith(name+'='));return raw.split(';')[0];};
async function start(oauth,serverURL=base,oldCookie){
  const r=await route(oauth,serverURL+'/api/oauth/?type=twitter',{headers:{origin:new URL(serverURL).origin,...oldCookie?{cookie:oldCookie}:{}}});
  assert.equal(r.status,303);const target=new URL(r.headers.location);
  assert.equal(target.origin+target.pathname,X_AUTHORIZE);
  assert.deepEqual([...target.searchParams.keys()].sort(),['client_id','code_challenge','code_challenge_method','redirect_uri','response_type','scope','state']);
  assert.equal(target.searchParams.get('client_id'),clientId);assert.equal(target.searchParams.get('redirect_uri'),serverURL+'/api/oauth/?type=twitter');assert.equal(target.searchParams.get('response_type'),'code');assert.equal(target.searchParams.get('scope'),'tweet.read users.read');assert.equal(target.searchParams.get('code_challenge_method'),'S256');
  const state=target.searchParams.get('state'),challenge=target.searchParams.get('code_challenge');assert.match(state,/^[a-f0-9]{64}$/);assert.match(challenge,/^[A-Za-z0-9_-]{43}$/);
  assert.ok(!r.headers.location.includes(clientSecret));assert.equal(r.headers['referrer-policy'],'no-referrer');
  return {state,challenge,callback:target.searchParams.get('redirect_uri'),cookie:getCookie(r,STATE_COOKIE)};
}
function callback(flow,opts={}){
 const code='synthetic-code+'+crypto.randomBytes(12).toString('hex')+'/=';
 grants.set(code,{...flow,...opts});let url=new URL(flow.callback);url.searchParams.set('code',code);url.searchParams.set('state',flow.state);return url.href;
}
async function finish(oauth,started,opts={}){
 const url=callback(started,opts);return {url,response:await route(oauth,url,{headers:{cookie:started.cookie,origin:'https://x.com'}})};
}
async function consume(oauth,flow,returned){
 const ticket=getCookie(returned,TICKET_COOKIE);assert.match(returned.headers.location,/^\/waline\/ui\/profile\/#oauth-flow=[a-f0-9]{32}$/);const flowId=returned.headers.location.split('=')[1],headers={origin:new URL(flow.callback).origin,cookie:flow.cookie+'; '+ticket};
 const result=await route(oauth,new URL(flow.callback).origin+'/waline/api/oauth/consume/',{method:'POST',headers,body:{flowId}});
 assert.equal(result.status,200);const payload=JSON.parse(result.body);assert.equal(payload.errno,0);assert.equal(await route(oauth,new URL(flow.callback).origin+'/waline/api/oauth/consume/',{method:'POST',headers,body:{flowId}}).then(r=>r.status),401);return jwt.verify(payload.data.token,jwtKey);
}
async function relayRegression(direct){
  const custom='https://mock-relay.example.invalid',origins={github:'github.com',weibo:'api.weibo.com',twitter:'x.com',facebook:'www.facebook.com',qq:'graph.qq.com',google:'accounts.google.com',oidc:'oidc.example.invalid',huawei:'oauth-login.cloud.huawei.com'};
  const expected=new Map(),tested=[];let dbAccess=0;
  const oauth=createOAuth({env:{...env,WALINE_OAUTH_GATEWAY:custom,WALINE_OAUTH_ISSUER_NAMESPACE:'synthetic-relay-v1',...(!direct?{WALINE_X_CLIENT_ID:'',WALINE_X_CLIENT_SECRET:''}:{})},pool:{getConnection(){dbAccess++;throw Error('Unexpected DB');}},serverURL:base,fetchImpl:async(url,options)=>{
    const target=new URL(url);assert.equal(target.origin,custom);assert.equal(options.headers['user-agent'],'@waline');assert.equal(options.headers.authorization,undefined);
    if(target.pathname==='/')return json({services:Object.entries(origins).map(([name,origin])=>({name,origin}))});
    assert.equal(options.redirect,'error');
    const code=target.searchParams.get('code'),entry=expected.get(code);assert.ok(entry);
    assert.equal(target.pathname,'/'+entry.provider);
    const expectedParams={code,state:entry.provider==='facebook'?require('node:querystring').stringify({redirect:entry.returnUrl,state:entry.nonce}):entry.rawState};
    if(['oidc','qq','huawei'].includes(entry.provider))expectedParams.redirect=entry.returnUrl;
    assert.deepEqual(Object.fromEntries(target.searchParams),expectedParams);expected.delete(code);tested.push(entry.provider);
    return json({name:'Synthetic without stable ID'}); // no SQL; expected safe failure.
  }});
  assert.equal((await oauth.refreshCatalog()).length,8);
  for(const provider of providers.filter(x=>!direct||x!=='twitter')){
    const begin=await route(oauth,base+'/api/oauth/?type='+provider,{headers:{origin:new URL(base).origin}});assert.equal(begin.status,303);const auth=new URL(begin.headers.location);assert.equal(auth.origin,custom);assert.equal(auth.pathname,'/'+provider);assert.ok(!auth.href.includes(clientId));assert.ok(!auth.href.includes(clientSecret));
    const returnUrl=auth.searchParams.get('redirect'),nonce=auth.searchParams.get('state');
    const rawState=provider==='twitter'?Buffer.from(JSON.stringify({state:nonce,redirect:returnUrl,callbackUrl:custom+'/twitter',verifier:crypto.randomBytes(32).toString('base64url')})).toString('base64url'):nonce;
    const code=crypto.randomBytes(20).toString('hex');expected.set(code,{provider,returnUrl,nonce,rawState});
    const cb=new URL(returnUrl);cb.searchParams.set('code',code);cb.searchParams.set('state',rawState);
    const response=await route(oauth,cb.href,{headers:{cookie:getCookie(begin,STATE_COOKIE)}});
    assert.equal(response.status,502);assert.equal(JSON.parse(response.body).reason,provider==='github'?'github_stable_id_required':'missing_subject');
  }
  assert.equal(tested.length,direct?7:8);assert.equal(dbAccess,0);assert.equal(expected.size,0);
}
(async()=>{
 assert.throws(()=>make({...env,WALINE_X_CLIENT_SECRET:''}),/X OAuth/);
 assert.throws(()=>make({...env,WALINE_X_CLIENT_ID:''}),/X OAuth/);
 const oauth=make();
 assert.equal((await oauth.refreshCatalog()).filter(x=>x.name==='twitter').length,1);
 assert.ok((await oauth.refreshCatalog()).some(x=>x.name==='qq'));
 const flow=await start(oauth);const second=await start(oauth,base,flow.cookie);assert.notEqual(second.challenge,flow.challenge);assert.notEqual(second.state,flow.state);
 let result=await finish(oauth,flow);assert.equal(result.response.status,403);assert.equal(tokenCalls,0,'superseded state must not exchange');
 const cb=callback(second);
 assert.equal((await route(oauth,cb)).status,403);assert.equal((await route(oauth,cb,{headers:{cookie:STATE_COOKIE+'='+'a'.repeat(64)}})).status,403);
 const wrapped=Buffer.from(JSON.stringify({state:second.state,redirect:second.callback,verifier:second.challenge,callbackUrl:gate+'/twitter'})).toString('base64url');
 const bad=new URL(cb);bad.searchParams.set('state',wrapped);assert.equal((await route(oauth,bad.href,{headers:{cookie:second.cookie}})).status,403);assert.equal(tokenCalls,0,'wrong browser/relay state must never exchange');
 result={url:cb,response:await route(oauth,cb,{headers:{cookie:second.cookie}})};assert.equal(result.response.status,303);assert.equal(await consume(oauth,second,result.response),'1');assert.equal(insertions,1);assert.equal(tokenCalls,1);assert.equal(profileCalls,1);assert.equal((await route(oauth,result.url,{headers:{cookie:second.cookie}})).status,403);assert.equal(tokenCalls,1);
 const repeat=await start(oauth);result=await finish(oauth,repeat);assert.equal(result.response.status,303);assert.equal(await consume(oauth,repeat,result.response),'1');assert.equal(insertions,1);
 const beforeDB=dbCalls;
 for(const [stage,status,reason] of [['token',402,'x_payment_required'],['profile',403,'x_permissions_denied'],['profile',429,'x_rate_limited']]){
   const started=await start(oauth);const failed=await finish(oauth,started,{stage,status});assert.equal(failed.response.status,502);assert.equal(JSON.parse(failed.response.body).reason,reason);assert.ok(!failed.response.body.includes(marker));assert.ok(!failed.response.headers['set-cookie']);
   assert.ok(oauth.diagnostics().exchangeFailures.some(e=>e.provider==='twitter'&&e.phase===stage&&e.status===status));assert.ok(!JSON.stringify(oauth.diagnostics()).includes(marker));
 }
 result=await finish(oauth,await start(oauth),{invalidId:true});assert.equal(JSON.parse(result.response.body).reason,'missing_subject');
 result=await finish(oauth,await start(oauth),{status:201});assert.equal(JSON.parse(result.response.body).reason,'gateway_invalid_response');assert.equal(dbCalls,beforeDB,'failed profile/token must never touch DB');
 // Direct X does not rely on the shared relay catalog; relay outage cannot suppress X.
 relayOnline=false;const offline=make();assert.deepEqual(await offline.refreshCatalog(),[{name:'twitter',origin:'x.com'}]);await start(offline);
 // HTTPS deployment uses its exact separately registered callback and secure cookie.
 const production=make(env,prod);const p=await start(production,prod);assert.equal(p.callback,'https://blog.eysnter.cn/waline/api/oauth/?type=twitter');
 // Configuration absent preserves the relay and X broker state compatibility.
 relayOnline=true;const legacy=make({...env,WALINE_X_CLIENT_ID:'',WALINE_X_CLIENT_SECRET:''});for(const provider of ['twitter','github','qq','weibo','facebook']){
   const r=await route(legacy,base+'/api/oauth/?type='+provider,{headers:{origin:new URL(base).origin}});assert.equal(r.status,303);assert.equal(new URL(r.headers.location).origin,gate);assert.equal(new URL(r.headers.location).pathname,'/'+provider);assert.ok(!r.headers.location.includes(clientSecret));
 }
 const qq=await route(oauth,base+'/api/oauth/?type=qq',{headers:{origin:new URL(base).origin}});assert.equal(new URL(qq.headers.location).origin,gate);
 // Turning X off removes it from both the official catalog and direct opt-in.
 // A disabled server must not redirect, exchange a stale callback, or issue a session.
 const pending=await start(oauth);result=await finish(oauth,pending);
 const oldTicket=getCookie(result.response,TICKET_COOKIE),oldFlow=result.response.headers.location.split('=')[1];
 const exchangeCounts=[tokenCalls,profileCalls,dbCalls];
 for(const settings of [env,{...env,WALINE_X_CLIENT_ID:'',WALINE_X_CLIENT_SECRET:''},{...env,WALINE_X_CLIENT_SECRET:''}]){
  const disabled=make({...settings,WALINE_X_LOGIN_ENABLED:'false'});
  assert.ok(!disabled.getCatalog().some(x=>x.name==='twitter'));
  const list=await disabled.refreshCatalog();assert.ok(!list.some(x=>x.name==='twitter'));assert.ok(list.some(x=>x.name==='github')&&list.some(x=>x.name==='qq'));
  const rejectStart=await route(disabled,base+'/api/oauth/?type=twitter',{headers:{origin:new URL(base).origin}});assert.equal(rejectStart.status,404);assert.equal(JSON.parse(rejectStart.body).reason,'provider_unavailable');assert.ok(!rejectStart.headers.location&&!rejectStart.headers['set-cookie']);
  const rejectCallback=await route(disabled,result.url,{headers:{cookie:pending.cookie}});assert.equal(rejectCallback.status,404);assert.equal(JSON.parse(rejectCallback.body).reason,'provider_unavailable');
  const legacyState=Buffer.from(JSON.stringify({state:pending.state,redirect:pending.callback,callbackUrl:gate+'/twitter',verifier:crypto.randomBytes(32).toString('base64url')})).toString('base64url');
  const legacyCallback=new URL(result.url);legacyCallback.searchParams.set('state',legacyState);
  assert.equal((await route(disabled,legacyCallback.href,{headers:{cookie:pending.cookie}})).status,404);
  assert.equal((await route(disabled,base+'/api/oauth/consume/',{method:'POST',headers:{origin:new URL(base).origin,cookie:pending.cookie+'; '+oldTicket},body:{flowId:oldFlow}})).status,401);
  for(const provider of ['github','qq']){const other=await route(disabled,base+'/api/oauth/?type='+provider,{headers:{origin:new URL(base).origin}});assert.equal(other.status,303);assert.equal(new URL(other.headers.location).pathname,'/'+provider);}
 }
 assert.deepEqual([tokenCalls,profileCalls,dbCalls],exchangeCounts);
 console.log('PASS explicit X opt-out hides catalog entry and rejects direct/relay X starts, stale callbacks and tickets; QQ/GitHub remain enabled.');
 const bothDisabled=make({...env,WALINE_X_LOGIN_ENABLED:'false',WALINE_FACEBOOK_LOGIN_ENABLED:'false'});
 const fbCatalog=await bothDisabled.refreshCatalog();assert.ok(!fbCatalog.some(x=>['twitter','facebook'].includes(x.name)));assert.ok(fbCatalog.some(x=>x.name==='github')&&fbCatalog.some(x=>x.name==='qq'));
 const fbStart=await route(bothDisabled,base+'/api/oauth/?type=facebook',{headers:{origin:new URL(base).origin}});assert.equal(fbStart.status,404);assert.ok(!fbStart.headers.location&&!fbStart.headers['set-cookie']);
 const fbCallback=await route(bothDisabled,base+'/api/oauth/?type=facebook&state='+'a'.repeat(64)+'&code=private-code',{headers:{cookie:STATE_COOKIE+'='+'b'.repeat(64)}});assert.equal(fbCallback.status,404);assert.equal(JSON.parse(fbCallback.body).reason,'provider_unavailable');
 for(const provider of ['github','qq']){const other=await route(bothDisabled,base+'/api/oauth/?type='+provider,{headers:{origin:new URL(base).origin}});assert.equal(other.status,303);assert.equal(new URL(other.headers.location).pathname,'/'+provider);}
 console.log('PASS optional Facebook opt-out with X disabled, other providers unaffected.');
 await relayRegression(false);await relayRegression(true);
 console.log('PASS all eight legacy relay protocols; seven non-X custom relay protocols unchanged with direct X enabled.');
 console.log('PASS direct X exact OAuth2+PKCE, browser/replay protection, immutable string ID, one-time ticket, repeat identity, token/profile failures, relay fallback, HTTPS callback; no live DB/network.');
})().catch(e=>{console.error(e.stack);process.exitCode=1;});