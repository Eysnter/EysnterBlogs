'use strict';
// Synthetic Waline-compatible OAuth gateway for isolated local tests only.
const http=require('node:http');
const crypto=require('node:crypto');
const qs=require('node:querystring');
if(process.env.WALINE_OAUTH_TEST_FIXTURE!=='1')throw Error('Explicit fixture flag required');
const origin='http://127.0.0.1:18397';
const all={github:'github.com',weibo:'api.weibo.com',twitter:'x.com',facebook:'www.facebook.com',qq:'graph.qq.com',google:'accounts.google.com',oidc:'oidc.example.invalid',huawei:'oauth-login.cloud.huawei.com'};
const ids={github:123456,weibo:'weibo-subject',twitter:'twitter-subject',facebook:'facebook-subject',qq:'qq-subject',google:'google-subject',oidc:'issuer|subject',huawei:'huawei-subject'};
const codes=new Map(),inFlight=new Set();
function json(res,status,data){res.writeHead(status,{'content-type':'application/json','cache-control':'no-store'});res.end(JSON.stringify(data));}
http.createServer(async(req,res)=>{
  const u=new URL(req.url,origin);
  if(u.pathname==='/fixture/status')return json(res,200,{exchanging:inFlight.has(u.searchParams.get('code'))});
  if(u.pathname==='/')return json(res,200,{services:Object.entries(all).map(([name,origin])=>({name,origin}))});
  const provider=u.pathname.slice(1),state=u.searchParams.get('state'),code=u.searchParams.get('code'),redirect=u.searchParams.get('redirect');
  if(!Object.hasOwn(all,provider))return json(res,404,{error:'unsupported'});
  if(!code){
    if(!/^[a-f0-9]{64}$/.test(state)||!['http://127.0.0.1:13493/waline/api/oauth/?type='+provider,'http://127.0.0.1:18391/api/oauth/?type='+provider].includes(redirect))return json(res,400,{error:'fixture callback invalid'});
    const key=crypto.randomBytes(20).toString('hex');
    const returnedState=provider==='twitter'?Buffer.from(JSON.stringify({verifier:crypto.randomBytes(32).toString('base64url'),redirect,state,callbackUrl:origin+'/twitter'})).toString('base64url'):state;
    codes.set(key,{state,returnedState,redirect,provider});
    const target=new URL(redirect);target.searchParams.set('code',key);target.searchParams.set('state',returnedState);
    res.writeHead(303,{location:target.href,'cache-control':'no-store'});return res.end();
  }
  const item=codes.get(code);
  if(!item||item.provider!==provider||req.headers['user-agent']!=='@waline')return json(res,400,{error:'invalid code'});
  const expected=provider==='facebook'?qs.stringify({redirect:item.redirect,state:item.state}):item.returnedState;
  if(state!==expected || (['qq','oidc','huawei'].includes(provider)&&redirect!==item.redirect))return json(res,400,{error:'state mismatch'});
  codes.delete(code);
  if(provider==='qq'){inFlight.add(code);await new Promise(resolve=>setTimeout(resolve,1200));inFlight.delete(code);}
  return json(res,200,{id:ids[provider],name:'Synthetic '+provider,email:'same-unverified@example.invalid',avatar:'https://untrusted.example.invalid/avatar.png',url:'https://untrusted.example.invalid'});
}).listen(18397,'127.0.0.1',()=>console.log('Mock OAuth gateway ready on 18397 (8 synthetic providers).'));
