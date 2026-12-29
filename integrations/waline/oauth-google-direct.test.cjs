'use strict';
const assert=require('node:assert/strict'),crypto=require('node:crypto'),jwt=require('jsonwebtoken');
const {Readable}=require('node:stream');
const {createOAuth,STATE_COOKIE,TICKET_COOKIE}=require('./oauth.cjs');
const local='http://127.0.0.1:13471/waline',production='https://blog.eysnter.cn/waline';
const googleAuth='https://accounts.google.com/o/oauth2/v2/auth';
const googleToken='https://oauth2.googleapis.com/token',googleUser='https://openidconnect.googleapis.com/v1/userinfo';
const issuer='https://accounts.google.com',gate='https://oauth.lithub.cc',googleJwks='https://www.googleapis.com/oauth2/v3/certs';
const clientId='123456789-fixture.apps.googleusercontent.com',clientSecret='GOCSPX-synthetic-fixture-only';
const jwtKey='synthetic-jwt-key-for-our-service';
const marker='SYNTHETIC_PRIVATE_DO_NOT_EXPOSE';
const subject='100000000000000000001';
const env={WALINE_OAUTH_ENABLED:'true',WALINE_X_LOGIN_ENABLED:'false',WALINE_FACEBOOK_LOGIN_ENABLED:'false',WALINE_OAUTH_GATEWAY:gate,WALINE_OAUTH_IDENTITY_SECRET:'fixture-identity-secret-0123456789',JWT_TOKEN:jwtKey,WALINE_GOOGLE_CLIENT_ID:clientId,WALINE_GOOGLE_CLIENT_SECRET:clientSecret};
const {privateKey,publicKey}=crypto.generateKeyPairSync('rsa',{modulusLength:2048});
const attacker=crypto.generateKeyPairSync('rsa',{modulusLength:2048}).privateKey;
const kid='synthetic-key-1';
const jwk={...publicKey.export({format:'jwk'}),kid,alg:'RS256',use:'sig'};
const json=(value,status=200)=>new Response(JSON.stringify(value),{status});
const rows=new Map();let id=1,insertions=0,dbCalls=0,tokenCalls=0,userCalls=0,jwksCalls=0,relayAvailable=true;
const pool={async getConnection(){dbCalls++;return {
 async execute(sql,args){
  if(sql.startsWith('SELECT GET_LOCK'))return [[{acquired:1}]];
  if(sql.startsWith('SELECT id,type,email')){assert.ok(sql.includes('BINARY `google`'));return [[...rows.values()].filter(x=>x.identity===args[0])];}
  if(sql.startsWith('INSERT INTO wl_Users')){assert.ok(sql.includes('`google`'));const [name,email,password,type,identity,avatar]=args;assert.equal(avatar,"https://lh3.googleusercontent.com/a/synthetic_google_picture=s96-c");assert.equal(name,'Synthetic Google User');assert.match(email,/^oauth-google-[a-f0-9]{64}@accounts\.invalid$/);assert.match(password,/^oauth-only\$/);assert.equal(type,'guest');assert.match(identity,/^v1:[a-f0-9]{64}$/);assert.ok(!JSON.stringify(args).includes(marker));const newId=id++;rows.set(identity,{id:newId,type,email,identity,avatar,display_name:name});insertions++;return [{insertId:newId}];}
  if(sql.startsWith('UPDATE wl_Users SET avatar=')){const row=[...rows.values()].find(r=>String(r.id)===args[1]);assert.ok(row);row.avatar=args[0];return [{affectedRows:1}];}
  if(sql.startsWith('UPDATE wl_Users SET display_name=')){const row=[...rows.values()].find(r=>String(r.id)===args[1]);assert.ok(row);row.display_name=args[0];return [{affectedRows:1}];}
  if(sql.startsWith('SELECT RELEASE_LOCK'))return [[{released:1}]];
  throw Error('Unexpected SQL');
 },
 async query(sql){assert.ok(sql.includes("type='administrator'"));return [[{total:1}]];},
 async beginTransaction(){},async commit(){},async rollback(){},release(){}
};}};
const grants=new Map(),tokens=new Map();
async function network(url,options){
 assert.equal(options.redirect,'error');assert.ok(options.signal instanceof AbortSignal);
 if(url===gate+'/'){assert.equal(options.headers.authorization,undefined);if(!relayAvailable)throw Error('fixture outage');return json({services:[{name:'github',origin:'github.com'},{name:'qq',origin:'graph.qq.com'},{name:'facebook',origin:'www.facebook.com'},{name:'twitter',origin:'x.com'}]});}
 if(url===googleJwks){++jwksCalls;assert.equal(options.method,'GET');assert.equal(options.headers.authorization,undefined);return new Response(JSON.stringify({keys:[jwk]}),{headers:{'cache-control':'public, max-age=300','content-type':'application/json'}});}
 if(url===googleToken){
  ++tokenCalls;assert.equal(options.method,'POST');assert.equal(options.headers['content-type'],'application/x-www-form-urlencoded');assert.equal(options.headers.authorization,undefined);
  const p=new URLSearchParams(options.body);assert.deepEqual([...p.keys()].sort(),['client_id','client_secret','code','code_verifier','grant_type','redirect_uri']);
  const grant=grants.get(p.get('code'));assert.ok(grant);assert.equal(p.get('grant_type'),'authorization_code');assert.equal(p.get('redirect_uri'),grant.callback);assert.equal(p.get('client_id'),clientId);assert.equal(p.get('client_secret'),clientSecret);assert.match(p.get('code_verifier'),/^[A-Za-z0-9_-]{43,128}$/);assert.equal(crypto.createHash('sha256').update(p.get('code_verifier')).digest('base64url'),grant.challenge);
  grants.delete(p.get('code'));
  if(grant.tokenStatus)return json({error:'invalid_grant',error_description:marker},grant.tokenStatus);
  const access=crypto.randomBytes(32).toString('base64url'),atHash=crypto.createHash('sha256').update(access).digest().subarray(0,16).toString('base64url');
  const claims={iss:issuer,aud:clientId,azp:clientId,nonce:grant.oidcNonce,sub:subject,at_hash:atHash,exp:Math.floor(Date.now()/1000)+3600,...grant.claimOverride};
  const id_token=jwt.sign(claims,grant.forged?attacker:privateKey,{algorithm:'RS256',keyid:grant.unknownKid?'untrusted-key':kid});
  if(grant.invalidToken)return json({token_type:'bad',access_token:marker,id_token});
  tokens.set(access,grant);return json({token_type:'Bearer',access_token:access,id_token,expires_in:3600,scope:'openid https://www.googleapis.com/auth/userinfo.profile'});
 }
 if(url===googleUser){
  ++userCalls;assert.equal(options.method,'GET');const access=options.headers.authorization?.slice('Bearer '.length);const grant=tokens.get(access);assert.ok(grant);tokens.delete(access);
  if(grant.userStatus)return json({error:'invalid_token',error_description:marker},grant.userStatus);
  return json({sub:grant.userSub===undefined?subject:grant.userSub,name:grant.providerName??'Synthetic Google User',email:marker,picture:grant.providerAvatar??'https://lh3.googleusercontent.com/a/synthetic_google_picture=s96-c'});
 }
 throw Error('Unexpected network target');
}
const make=(config=env,serverURL=local,fetchImpl=network)=>createOAuth({env:config,pool,serverURL,fetchImpl});
async function route(oauth,url,{method='GET',headers={},body}={}){
 const u=new URL(url,local);const req=Readable.from(body?[Buffer.from(JSON.stringify(body))]:[]);req.url=u.pathname.replace(/^\/waline/,'')+u.search;req.method=method;req.headers=headers;
 let status,responseHeaders,result;const res={writeHead(s,h){status=s;responseHeaders=h;},end(d=''){result=d;}};
 assert.equal(await oauth.handle(req,res,req.url.split('?')[0]),true);
 return {status,headers:responseHeaders,body:result};
}
const getCookie=(r,name)=>{const raw=r.headers['set-cookie'];assert.ok(raw?.startsWith(name+'='));return raw.split(';')[0];};
async function start(oauth,serverURL=local,oldCookie){
 const start=await route(oauth,serverURL+'/api/oauth/?type=google',{headers:{origin:new URL(serverURL).origin,...oldCookie?{cookie:oldCookie}:{}}});
 assert.equal(start.status,303);const url=new URL(start.headers.location),p=url.searchParams;
 assert.equal(url.origin+url.pathname,googleAuth);
 assert.deepEqual([...p.keys()].sort(),['client_id','code_challenge','code_challenge_method','nonce','prompt','redirect_uri','response_type','scope','state']);
 assert.equal(p.get('client_id'),clientId);assert.equal(p.get('redirect_uri'),serverURL+'/api/oauth/?type=google');assert.equal(p.get('scope'),'openid profile');assert.equal(p.get('response_type'),'code');assert.equal(p.get('code_challenge_method'),'S256');assert.equal(p.get('prompt'),'select_account');assert.match(p.get('state'),/^[a-f0-9]{64}$/);assert.match(p.get('nonce'),/^[a-f0-9]{64}$/);assert.notEqual(p.get('nonce'),p.get('state'));assert.match(p.get('code_challenge'),/^[A-Za-z0-9_-]{43}$/);
 assert.ok(!url.href.includes(clientSecret));assert.equal(start.headers['referrer-policy'],'no-referrer');
 return {callback:p.get('redirect_uri'),state:p.get('state'),oidcNonce:p.get('nonce'),challenge:p.get('code_challenge'),cookie:getCookie(start,STATE_COOKIE),secure:start.headers['set-cookie'].includes('; Secure')};
}
function callback(flow,options={}){
 const url=new URL(flow.callback),code='fixture-code+'+crypto.randomBytes(12).toString('hex')+'/=';
 grants.set(code,{...flow,...options});url.searchParams.set('code',code);url.searchParams.set('state',flow.state);url.searchParams.set('iss',issuer);
 return url.href;
}
async function finish(oauth,started,options={}){const url=callback(started,options);return {url,response:await route(oauth,url,{headers:{cookie:started.cookie}})};}
async function consume(oauth,flow,response){
 const ticket=getCookie(response,TICKET_COOKIE),flowId=response.headers.location.split('=')[1];assert.match(response.headers.location,/^\/waline\/ui\/profile\/#oauth-flow=[a-f0-9]{32}$/);
 const headers={origin:new URL(flow.callback).origin,cookie:flow.cookie+'; '+ticket},body={flowId};
 const consumed=await route(oauth,local+'/api/oauth/consume/',{method:'POST',headers,body});assert.equal(consumed.status,200);assert.equal((await route(oauth,local+'/api/oauth/consume/',{method:'POST',headers,body})).status,401);return jwt.verify(JSON.parse(consumed.body).data.token,jwtKey);
}
(async()=>{
 assert.throws(()=>make({...env,WALINE_GOOGLE_CLIENT_SECRET:''}),/Google OAuth/);
 assert.throws(()=>make({...env,WALINE_GOOGLE_CLIENT_ID:''}),/Google OAuth/);
 const oauth=make();const catalog=await oauth.refreshCatalog();assert.equal(catalog.filter(x=>x.name==='google').length,1);assert.ok(!catalog.some(x=>['twitter','facebook'].includes(x.name)));assert.ok(catalog.some(x=>x.name==='qq')&&catalog.some(x=>x.name==='github'));
 const initial=await start(oauth),flow=await start(oauth,local,initial.cookie);assert.notEqual(initial.state,flow.state);assert.notEqual(initial.oidcNonce,flow.oidcNonce);assert.notEqual(initial.challenge,flow.challenge);
 assert.equal((await finish(oauth,initial)).response.status,403);
 const url=callback(flow);
 assert.equal((await route(oauth,url)).status,403);
 const wrongIssuer=new URL(url);wrongIssuer.searchParams.set('iss','https://evil.example');assert.equal((await route(oauth,wrongIssuer.href,{headers:{cookie:flow.cookie}})).status,403);
 assert.equal(tokenCalls,0);const returned=await route(oauth,url,{headers:{cookie:flow.cookie}});assert.equal(returned.status,303);assert.equal(await consume(oauth,flow,returned),'1');assert.equal(tokenCalls,1);assert.equal(userCalls,1);assert.equal(insertions,1);
 assert.equal((await route(oauth,url,{headers:{cookie:flow.cookie}})).status,403);assert.equal(tokenCalls,1);
 const repeat=await start(oauth),again=await finish(oauth,repeat);assert.equal(again.response.status,303);assert.equal(await consume(oauth,repeat,again.response),'1');assert.equal(insertions,1);
 const accountRow=[...rows.values()][0];
 const newAvatar='https://lh3.googleusercontent.com/a/synthetic_google_new=s96-c';
 accountRow.avatar=null;accountRow.display_name='google 用户';
 const missingFlow=await start(oauth),missing=await finish(oauth,missingFlow,{providerAvatar:newAvatar,providerName:'Official New Name'});
 assert.equal(missing.response.status,303);assert.equal(await consume(oauth,missingFlow,missing.response),'1');
 assert.equal(accountRow.avatar,newAvatar);assert.equal(accountRow.display_name,'Official New Name');
 accountRow.avatar='https://custom.example.test/avatar.png';accountRow.display_name='Manual nickname';
 const manualFlow=await start(oauth),manual=await finish(oauth,manualFlow,{providerAvatar:newAvatar,providerName:'Another Official Name'});
 assert.equal(manual.response.status,303);assert.equal(await consume(oauth,manualFlow,manual.response),'1');
 assert.equal(accountRow.avatar,'https://custom.example.test/avatar.png');assert.equal(accountRow.display_name,'Manual nickname');
 accountRow.avatar='https://lh3.googleusercontent.com/a/unknown_opaque_subject=s96-c';
 const opaqueFlow=await start(oauth),opaque=await finish(oauth,opaqueFlow,{providerAvatar:newAvatar});
 assert.equal(opaque.response.status,303);assert.equal(await consume(oauth,opaqueFlow,opaque.response),'1');
 assert.equal(accountRow.avatar,'https://lh3.googleusercontent.com/a/unknown_opaque_subject=s96-c');assert.equal(accountRow.display_name,'Manual nickname');
 const beforeDB=dbCalls,beforeUser=userCalls;
 for(const override of [{iss:'https://evil.example'},{aud:'other-client'},{azp:'other-client'},{nonce:'wrong'},{sub:''},{exp:0},{iat:Math.floor(Date.now()/1000)+120},{at_hash:'bad'}]){
  const result=await finish(oauth,await start(oauth),{claimOverride:override});assert.equal(result.response.status,502);assert.equal(JSON.parse(result.response.body).reason,'google_identity_invalid');assert.ok(!result.response.body.includes(marker));assert.ok(!result.response.headers['set-cookie']);
 }
 for(const options of [{forged:true},{unknownKid:true}]){const result=await finish(oauth,await start(oauth),options);assert.equal(result.response.status,502);assert.equal(JSON.parse(result.response.body).reason,'google_identity_invalid');}
 assert.equal(userCalls,beforeUser);assert.ok(jwksCalls>=1);
 let mismatch=await finish(oauth,await start(oauth),{userSub:'different-account'});assert.equal(JSON.parse(mismatch.response.body).reason,'google_identity_invalid');
 mismatch=await finish(oauth,await start(oauth),{userSub:''});assert.equal(JSON.parse(mismatch.response.body).reason,'google_identity_invalid');
 for(const [options,phase] of [[{tokenStatus:400},'token'],[{userStatus:403},'profile'],[{userStatus:429},'profile']]){
  const result=await finish(oauth,await start(oauth),options);assert.equal(result.response.status,502);assert.ok(!result.response.body.includes(marker));assert.ok(oauth.diagnostics().exchangeFailures.some(x=>x.provider==='google'&&x.phase===phase&&x.status===(options.tokenStatus||options.userStatus)));
 }
 assert.equal(dbCalls,beforeDB);assert.ok(!JSON.stringify(oauth.diagnostics()).includes(marker));
 relayAvailable=false;const offline=make();assert.deepEqual(await offline.refreshCatalog(),[{name:'google',origin:'accounts.google.com'}]);await start(offline);
 const prod=await start(make(env,production),production);assert.equal(prod.callback,production+'/api/oauth/?type=google');assert.equal(prod.secure,true);
 relayAvailable=true;const previous=make({...env,WALINE_GOOGLE_CLIENT_ID:'',WALINE_GOOGLE_CLIENT_SECRET:''});assert.ok(!(await previous.refreshCatalog()).some(x=>x.name==='google'));assert.equal((await route(previous,local+'/api/oauth/?type=google',{headers:{origin:new URL(local).origin}})).status,503);
 for(const provider of ['qq','github']){const r=await route(oauth,local+'/api/oauth/?type='+provider,{headers:{origin:new URL(local).origin}});assert.equal(r.status,303);assert.equal(new URL(r.headers.location).pathname,'/'+provider);}
 console.log('PASS direct Google confidential OAuth2 PKCE + OIDC nonce, RS256/JWKS signature, issuer/audience/sub/access-token binding, stable identity/replay, errors, exact callback, relay outage independence; no real DB/network.');
})().catch(e=>{console.error(e.stack);process.exitCode=1;});