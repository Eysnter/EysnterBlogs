'use strict';
const assert=require('node:assert/strict'),{Readable}=require('node:stream'),jwt=require('jsonwebtoken');
const {createOAuth,STATE_COOKIE,TICKET_COOKIE}=require('./oauth.cjs');
const local='http://127.0.0.1:19094/waline',gate='https://oauth.lithub.cc',secret='synthetic-jwt-key-for-qq-fixture';
const env={WALINE_OAUTH_ENABLED:'true',WALINE_X_LOGIN_ENABLED:'false',WALINE_FACEBOOK_LOGIN_ENABLED:'false',WALINE_OAUTH_GATEWAY:gate,WALINE_OAUTH_IDENTITY_SECRET:'fixture-identity-secret-qq-0123456789',JWT_TOKEN:secret};
const rows=new Map();let updates=0,insertions=0,fixtureAvatar;
const pool={async getConnection(){return {
 async execute(sql,args){
  if(sql.startsWith('SELECT GET_LOCK'))return [[{acquired:1}]];
  if(sql.startsWith('SELECT id,type,email')){assert.ok(sql.includes('BINARY `qq`'));return [[...rows.values()].filter(x=>x.identity===args[0])];}
  if(sql.startsWith('INSERT INTO wl_Users')){const [display_name,email,password,type,identity,avatar]=args;assert.ok(sql.includes('`qq`'));assert.equal(type,'guest');assert.match(identity,/^v1:[a-f0-9]{64}$/);assert.match(email,/^oauth-qq-[a-f0-9]{64}@accounts\.invalid$/);rows.set(identity,{id:1,display_name,email,type,identity,avatar});insertions++;return [{insertId:1}]}
  if(sql.startsWith('UPDATE wl_Users SET avatar=')){assert.equal(args[1],'1');rows.values().next().value.avatar=args[0];updates++;return [{affectedRows:1}]}
  if(sql.startsWith('SELECT RELEASE_LOCK'))return [[{released:1}]];
  throw Error('unexpected SQL');
 },
 async query(sql){assert.ok(sql.includes("type='administrator'"));return [[{total:1}]];},async beginTransaction(){},async commit(){},async rollback(){},release(){}
}}};
const json=value=>new Response(JSON.stringify(value),{headers:{'content-type':'application/json'}});
async function network(url,options){
 assert.equal(options.redirect,'error');
 const u=new URL(url);assert.equal(u.origin,gate);
 if(u.pathname==='/')return json({services:[{name:'qq',origin:'graph.qq.com'}]});
 assert.equal(u.pathname,'/qq');assert.ok(u.searchParams.get('code').startsWith('fixture-'));assert.equal(options.headers['user-agent'],'@waline');
 return json({id:'fixture-qq-subject',name:'Synthetic QQ',email:'SECRET_USER@example.invalid',avatar:fixtureAvatar});
}
async function route(oauth,url,{method='GET',headers={},body}={}){
 const u=new URL(url,local),req=Readable.from(body?[Buffer.from(JSON.stringify(body))]:[]);req.url=u.pathname.replace(/^\/waline/,'')+u.search;req.method=method;req.headers=headers;
 let status,responseHeaders,result;const res={writeHead(s,h){status=s;responseHeaders=h;},end(d=''){result=d;}};
 assert.equal(await oauth.handle(req,res,req.url.split('?')[0]),true);return {status,headers:responseHeaders,body:result};
}
const cookie=(r,name)=>{const raw=r.headers['set-cookie'];assert.ok(raw?.startsWith(name+'='));return raw.split(';')[0];};
async function login(oauth,n,avatar){
 fixtureAvatar=avatar;const origin=new URL(local).origin;
 const start=await route(oauth,local+'/api/oauth/?type=qq',{headers:{origin}});
 assert.equal(start.status,303);const target=new URL(start.headers.location),state=target.searchParams.get('state'),stateCookie=cookie(start,STATE_COOKIE);
 const result=await route(oauth,local+'/api/oauth/?type=qq&code=fixture-'+n+'&state='+state,{headers:{cookie:stateCookie,origin}});
 assert.equal(result.status,303);const ticket=cookie(result,TICKET_COOKIE),id=/oauth-flow=([a-f0-9]{32})/.exec(result.headers.location)[1];
 const consumed=await route(oauth,local+'/api/oauth/consume/',{method:'POST',headers:{origin,cookie:stateCookie+'; '+ticket},body:{flowId:id}});
 assert.equal(consumed.status,200);assert.equal(jwt.verify(JSON.parse(consumed.body).data.token,secret),'1');
}
(async()=>{
 const oauth=createOAuth({env,pool,serverURL:local,fetchImpl:network});
 await oauth.refreshCatalog();
 await login(oauth,1,undefined);const row=rows.values().next().value;assert.equal(row.avatar,null);
 const raw='http://q.qlogo.cn/qqapp/123456/ABCDEF0123456789ABCDEF0123456789/100';
 await login(oauth,2,raw);assert.equal(row.avatar,raw.replace('http:','https:'));assert.equal(updates,1);
 row.avatar='https://custom.example.invalid/manual.png';
 const qzone='http://qzapp.qlogo.cn/qzapp/123456/ABCDEF0123456789ABCDEF0123456789/100';
 await login(oauth,3,qzone);assert.equal(row.avatar,'https://custom.example.invalid/manual.png');assert.equal(updates,1);
 row.avatar=null;
 await login(oauth,4,'https://q.qlogo.cn/g?b=qq&nk=1234567890&s=100');assert.equal(row.avatar,null);assert.equal(updates,1);
 await login(oauth,5,qzone);assert.equal(row.avatar,qzone.replace('http:','https:'));assert.equal(updates,2);assert.equal(insertions,1);
 row.avatar=null;
 const query='https://thirdqq.qlogo.cn/g?s=640&k=FixtureKeyA0123456789&b=sdk';
 await login(oauth,6,query);assert.equal(row.avatar,'https://thirdqq.qlogo.cn/g?b=sdk&k=FixtureKeyA0123456789&s=640');assert.equal(updates,3);assert.equal(insertions,1);
 row.avatar=null;await login(oauth,7,query+'&nk=1234567890');assert.equal(row.avatar,null);assert.equal(updates,3);
 const observedShape='http://thirdqq.qlogo.cn/FixtureRealm01/OpaqueAvatarKey0123456789/100';
 await login(oauth,8,observedShape);assert.equal(row.avatar,observedShape.replace('http:','https:'));assert.equal(updates,4);assert.equal(insertions,1);
 await login(oauth,9,observedShape+'?token=synthetic');assert.equal(row.avatar,observedShape.replace('http:','https:'));assert.equal(updates,4);
 const d=oauth.diagnostics().avatarDiagnostics;
 assert.ok(d.some(x=>x.pathClass==='g'&&x.queryShape==='known_keys'&&x.modeClass==='sdk'&&x.tClass==='missing'&&x.reason==='canonicalized_query'));
 assert.ok(d.some(x=>x.pathClass==='g'&&x.queryShape==='other_key'&&x.reason==='unrecognized_path'));
 assert.ok(d.some(x=>x.fieldPresence==='missing'&&x.reason==='missing_avatar'));
 assert.ok(d.some(x=>x.hostClass==='qq_avatar_cdn'&&x.reason==='upgraded_http'));
 assert.ok(d.some(x=>x.hostClass==='qq_space_cdn'&&x.reason==='upgraded_http'&&x.count===2));
 assert.ok(d.some(x=>x.reason==='unrecognized_path'));
 assert.doesNotMatch(JSON.stringify(d),/ABCDEF|FixtureKey|1234567890|qlogo\.cn|SECRET_USER|fixture-qq|http:\/\//);
 console.log('PASS QQ mock OAuth callback + consume; blank existing row updated; custom avatar retained; all diagnostics categorical only');
})().catch(e=>{console.error(e.message);process.exitCode=1});
