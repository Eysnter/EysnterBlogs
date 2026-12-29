import assert from "node:assert/strict";
import test from "node:test";
import {walineOAuthQuery,walineOAuthGateway,walineOAuthExternalRedirect,walineOAuthRequestCookie,walineOAuthResponseCookies,walineOAuthLocalRedirect,walineOAuthProvider} from "../src/utils/waline-oauth-proxy.ts";
const PUBLIC="http://127.0.0.1:13493";
const MOCK="http://127.0.0.1:18397";
const nonce="0123456789abcdef".repeat(4);
test("gateways opt-in, default official, local HTTP fixture-only",()=>{
 assert.equal(walineOAuthGateway({}),null);
 assert.equal(walineOAuthGateway({WALINE_OAUTH_ENABLED:"true"})?.href,"https://oauth.lithub.cc/");
 assert.equal(walineOAuthGateway({WALINE_OAUTH_ENABLED:"true",WALINE_OAUTH_GATEWAY:"https://auth.example.com"})?.href,"https://auth.example.com/");
 assert.equal(walineOAuthGateway({WALINE_OAUTH_ENABLED:"true",WALINE_OAUTH_GATEWAY:"https://auth.example.com/oauth"}),null);
 for(const url of ["http://evil.example","https://a:b@evil.example","https://evil.example/?q=1","https://evil.example/#hash"]){
  assert.equal(walineOAuthGateway({WALINE_OAUTH_ENABLED:"true",WALINE_OAUTH_GATEWAY:url}),null);
 }
 assert.equal(walineOAuthGateway({WALINE_OAUTH_ENABLED:"true",WALINE_OAUTH_GATEWAY:MOCK}),null);
 assert.equal(walineOAuthGateway({WALINE_OAUTH_ENABLED:"true",WALINE_OAUTH_GATEWAY:MOCK,WALINE_OAUTH_TEST_FIXTURE:"1"})?.origin,MOCK);
 for(const id of ["github","weibo","twitter","facebook","qq","google","oidc","huawei"])assert.ok(walineOAuthProvider(id));
 for(const id of ["evil","github/../qq","GitHub","javascript:"])assert.equal(walineOAuthProvider(id),false);
});
test("external redirect validates provider, callback, state and exact broker origin",()=>{
 const gateway=new URL(MOCK);
 const callback=PUBLIC+"/waline/api/oauth/?type=github";
 const start=new URL(PUBLIC+"/waline/api/oauth/?type=github");
 const location=MOCK+"/github?redirect="+encodeURIComponent(callback)+"&state="+nonce;
 assert.equal(walineOAuthExternalRedirect(location,gateway,PUBLIC,start),location);
 for(const target of [
  location.replace("/github?","/qq?"),
  location.replace(MOCK,"https://evil.example"),
  location.replace(encodeURIComponent(callback),encodeURIComponent("https://evil.example/callback")),
  location.replace("&state="+nonce,"&state=bad"),
  location+"&token=leak",
  location+"&redirect="+encodeURIComponent(callback),
  location+"#secret"
 ])assert.equal(walineOAuthExternalRedirect(target,gateway,PUBLIC,start),null);
 assert.equal(walineOAuthExternalRedirect(location,gateway,PUBLIC,new URL(PUBLIC+"/waline/api/oauth/?type=github&code=x")),null);
 assert.equal(walineOAuthExternalRedirect(location,gateway,PUBLIC,new URL(PUBLIC+"/waline/api/oauth/?type=github&state="+nonce)),null);
});
test("callback query allows only provider result/state; no arbitrary redirects or bearer",()=>{
 const q=s=>new URL(PUBLIC+"/waline/api/oauth/"+s);
 assert.equal(walineOAuthQuery(q("?type=github&redirect=%2Fwaline%2Fui%2Fprofile"),"/api/oauth",PUBLIC),"start");
 assert.equal(walineOAuthQuery(q("?type=twitter&code=abc&state="+nonce+"&session_state=x&iss=https%3A%2F%2Fissuer.example"),"/api/oauth",PUBLIC),"callback");
 for(const s of ["?type=github&redirect=https%3A%2F%2Fevil.example","?type=github&state=bad","?type=github&code=x&state=y&redirect=/waline/ui/profile","?type=github&type=qq&code=x&state=y","?type=github&code=x&state=y&token=z","?type=github&code=x","?type=github&error=denied&code=x&state=y"])assert.equal(walineOAuthQuery(q(s),"/api/oauth",PUBLIC),null);
 assert.equal(walineOAuthQuery(q(""),"/api/oauth/consume",PUBLIC),"consume");
});
test("only the exact state vs one-time ticket cookies cross proxy",()=>{
 const state="eysnter_waline_oauth_state",ticket="eysnter_waline_oauth_ticket";
 const raw="SESSION=private; "+state+"="+nonce+"; "+ticket+"="+nonce+"; native=secret";
 assert.equal(walineOAuthRequestCookie(raw,"/api/oauth"),state+"="+nonce);
 assert.equal(walineOAuthRequestCookie(raw,"/api/oauth/consume"),state+"="+nonce+"; "+ticket+"="+nonce);
 assert.equal(walineOAuthRequestCookie(raw,"/api/comment"),null);
 assert.equal(walineOAuthRequestCookie(raw+"; "+state+"="+nonce,"/api/oauth"),null);
 const outbound=walineOAuthResponseCookies([
  "SESSION=private; Path=/; HttpOnly",
  state+"="+nonce+"; Path=/waline/api/oauth/; Max-Age=600; HttpOnly; SameSite=Lax",
  ticket+"="+nonce+"; Path=/waline/api/oauth/consume/; Max-Age=90; HttpOnly; SameSite=Strict",
 ],"/api/oauth",true);
 assert.deepEqual(outbound,[
  state+"="+nonce+"; Path=/waline/api/oauth/; Max-Age=600; HttpOnly; SameSite=Lax; Secure",
  ticket+"="+nonce+"; Path=/waline/api/oauth/consume/; Max-Age=90; HttpOnly; SameSite=Strict; Secure"
 ]);
 assert.deepEqual(walineOAuthResponseCookies([state+"="+nonce+"; Domain=evil.example; Path=/"],"/api/oauth",false),[]);
 assert.deepEqual(walineOAuthResponseCookies([ticket+"=; Max-Age=0"],"/api/oauth/consume",false),[ticket+"=; Path=/waline/api/oauth/consume/; Max-Age=0; HttpOnly; SameSite=Strict"]);
});
test("only fixed profile callback without credentials/nested redirect accepted",()=>{
 const flow="#oauth-flow="+"0123456789abcdef".repeat(2);
 assert.equal(walineOAuthLocalRedirect("/waline/ui/profile/"+flow,new URL("http://127.0.0.1:18391"),PUBLIC),"/waline/ui/profile/"+flow);
 assert.equal(walineOAuthLocalRedirect(PUBLIC+"/waline/ui/profile/"+flow,new URL("http://127.0.0.1:18391"),PUBLIC),"/waline/ui/profile/"+flow);
 for(const path of ["/waline/ui/profile/","/ui/profile?token=secret","/waline/ui/profile/?redirect=https://evil.example","https://evil.example/waline/ui/profile/"+flow,"/waline/ui/admin/"+flow,"/waline/ui/profile/#token","/waline/ui/profile/#oauth-flow=bad"])assert.equal(walineOAuthLocalRedirect(path,new URL("http://127.0.0.1:18391"),PUBLIC),null);
});

test("first-party X authorize redirects accept only exact OAuth PKCE start and own callback",()=>{
 const gateway=new URL("https://oauth.lithub.cc");
 const challenge="A".repeat(43);
 const authorize=(origin=PUBLIC)=>{
  const url=new URL("https://x.com/i/oauth2/authorize");
  url.search=new URLSearchParams({response_type:"code",client_id:"synthetic-X-client",redirect_uri:origin+"/waline/api/oauth/?type=twitter",scope:"tweet.read users.read",state:nonce,code_challenge:challenge,code_challenge_method:"S256"}).toString();
  return url;
 };
 const begin=(origin=PUBLIC,provider="twitter",extra="")=>new URL(origin+"/waline/api/oauth/?type="+provider+extra);
 const url=authorize();
 const run=(target,start=begin(),origin=PUBLIC)=>walineOAuthExternalRedirect(target.href,gateway,origin,start);
 assert.equal(run(url),url.href);
 assert.equal(run(authorize("https://blog.eysnter.cn"),begin("https://blog.eysnter.cn"),"https://blog.eysnter.cn"),authorize("https://blog.eysnter.cn").href);
 const changes=[
  ["response_type","token"],["client_id","bad:client"],["client_id",""],["client_id","a".repeat(513)],
  ["redirect_uri","https://evil.example/waline/api/oauth/?type=twitter"],
  ["redirect_uri",PUBLIC+"/waline/api/oauth/?type=github"],
  ["redirect_uri",PUBLIC+"/waline/api/oauth/?type=twitter&type=twitter"],
  ["redirect_uri",PUBLIC+"/waline/api/oauth/?type=twitter&redirect=https://evil.example"],
  ["redirect_uri",PUBLIC+"/waline/api/oauth/?type=twitter#evil"],
  ["scope","users.read"],["scope","tweet.read users.read offline.access"],["scope","tweet.read users.read email"],
  ["state","not-a-nonce"],["code_challenge","a".repeat(42)],["code_challenge","A".repeat(42)+"="],["code_challenge_method","plain"],
 ];
 for(const [key,value] of changes){const target=authorize();target.searchParams.set(key,value);assert.equal(run(target),null,key);}
 for(const key of url.searchParams.keys()){
  const missing=authorize();missing.searchParams.delete(key);assert.equal(run(missing),null,"missing "+key);
  const duplicate=authorize();duplicate.searchParams.append(key,url.searchParams.get(key));assert.equal(run(duplicate),null,"duplicate "+key);
 }
 for(const key of ["client_secret","code_verifier","token","access_token","foo"]){const extra=authorize();extra.searchParams.set(key,"PRIVATE");assert.equal(run(extra),null,key);}
 for(const edit of [
  u=>u.protocol="http:",u=>u.hostname="example.x.com",u=>u.hostname="x.com.evil.example",u=>u.port="444",u=>u.pathname="/i/oauth2/authorize/",u=>u.pathname="/oauth2/authorize",u=>u.hash="token",u=>u.username="malicious",u=>u.password="secret"
 ]){const target=authorize();edit(target);assert.equal(run(target),null);}
 for(const start of [begin(PUBLIC,"github"),begin(PUBLIC,"twitter","&type=twitter"),begin(PUBLIC,"twitter","&code=x&state="+nonce),begin(PUBLIC,"twitter","&error=access_denied&state="+nonce),begin(PUBLIC,"twitter","&state="+nonce),begin(PUBLIC,"twitter","&redirect=https://evil.example"),begin(PUBLIC,"twitter","&token=x")])assert.equal(run(url,start),null);
 assert.equal(run(url,begin(PUBLIC,"twitter","&redirect=%2Fwaline%2Fui%2Fprofile%2F")),url.href);
});
test("all eight previously accepted relay redirects retain exact same validation",()=>{
 const gateway=new URL("https://oauth.lithub.cc");
 for(const provider of ["github","weibo","twitter","facebook","qq","google","oidc","huawei"]){
  const begin=new URL(PUBLIC+"/waline/api/oauth/?type="+provider);
  const relay=new URL(gateway.origin+"/"+provider);
  relay.search=new URLSearchParams({redirect:PUBLIC+"/waline/api/oauth/?type="+provider,state:nonce}).toString();
  assert.equal(walineOAuthExternalRedirect(relay.href,gateway,PUBLIC,begin),relay.href);
  relay.searchParams.append("token","SECRET");
  assert.equal(walineOAuthExternalRedirect(relay.href,gateway,PUBLIC,begin),null);
 }
});
test("first-party Google authorize requires exact OIDC S256 and site callback",()=>{
 const gateway=new URL("https://oauth.lithub.cc"),challenge="B".repeat(43),nonceGoogle="fedcba9876543210".repeat(4),clientId="123456789-fixture.apps.googleusercontent.com";
 const authorize=(origin=PUBLIC)=>{
  const url=new URL("https://accounts.google.com/o/oauth2/v2/auth");
  url.search=new URLSearchParams({response_type:"code",client_id:clientId,redirect_uri:origin+"/waline/api/oauth/?type=google",scope:"openid profile",state:nonce,nonce:nonceGoogle,code_challenge:challenge,code_challenge_method:"S256",prompt:"select_account"}).toString();return url;
 };
 const begin=(origin=PUBLIC,provider="google",extra="")=>new URL(origin+"/waline/api/oauth/?type="+provider+extra);
 const verify=(target,start=begin(),origin=PUBLIC)=>walineOAuthExternalRedirect(target.href,gateway,origin,start);
 const url=authorize();
 assert.equal(verify(url),url.href);
 const prod="https://blog.eysnter.cn";
 assert.equal(verify(authorize(prod),begin(prod),prod),authorize(prod).href);
 for(const key of url.searchParams.keys()){
  const missing=authorize();missing.searchParams.delete(key);assert.equal(verify(missing),null,"missing "+key);
  const duplicate=authorize();duplicate.searchParams.append(key,url.searchParams.get(key));assert.equal(verify(duplicate),null,"duplicate "+key);
 }
 for(const [key,value] of [
  ["response_type","id_token"],["client_id","not-google-client"],["client_id","invalid@googleusercontent.com"],["redirect_uri",PUBLIC+"/waline/api/oauth/?type=twitter"],["redirect_uri","https://evil.example/waline/api/oauth/?type=google"],["redirect_uri",PUBLIC+"/waline/api/oauth/?type=google&redirect=https://evil.example"],
  ["scope","openid profile email"],["scope","openid profile https://www.googleapis.com/auth/drive"],["state","invalid"],["nonce","invalid"],["nonce",nonce],["prompt","none"],["code_challenge_method","plain"],["code_challenge","x".repeat(42)]
 ]){const bad=authorize();bad.searchParams.set(key,value);assert.equal(verify(bad),null,key);}
 for(const key of ["client_secret","access_type","code_verifier","token","id_token","access_token","prompt","login_hint","include_granted_scopes"]){const bad=authorize();bad.searchParams.set(key,"PRIVATE");assert.equal(verify(bad),null,key);}
 for(const edit of [u=>u.protocol="http:",u=>u.hostname="accounts.google.com.evil.example",u=>u.port="444",u=>u.pathname="/o/oauth2/v2/auth/",u=>u.pathname="/o/oauth2/auth",u=>u.username="evil",u=>u.hash="token"]){const bad=authorize();edit(bad);assert.equal(verify(bad),null);}
 for(const start of [begin(PUBLIC,"twitter"),begin(PUBLIC,"google","&code=x&state="+nonce),begin(PUBLIC,"google","&error=denied&state="+nonce),begin(PUBLIC,"google","&type=google"),begin(PUBLIC,"google","&redirect=https://evil.example")])assert.equal(verify(url,start),null);
});
