'use strict';
// Managed OAuth transactions for the pinned Waline server. Never pass a Waline
// JWT as OAuth state, callback query or provider-link instruction.
const crypto = require('node:crypto');
const qs = require('node:querystring');
const jwt = require('jsonwebtoken');

function canonicalQQG(value){
  const match=/^https:\/\/(thirdqq|q)\.qlogo\.cn\/g\?([A-Za-z0-9_&=-]+)$/.exec(value);
  if(!match)return null;
  const fields=Object.create(null);
  for(const pair of match[2].split('&')){
    const part=/^(b|k|s|t)=([A-Za-z0-9_-]+)$/.exec(pair);
    if(!part||Object.hasOwn(fields,part[1]))return null;
    fields[part[1]]=part[2];
  }
  const {b,k,s,t}=fields;
  if(b!=='oidb'&&!(b==='sdk'&&match[1]==='thirdqq'))return null;
  if(!k||!(b==='sdk'?/^(?=[A-Za-z0-9_-]{0,127}[A-Za-z])[A-Za-z0-9_-]{16,128}$/:/^(?=[A-Za-z0-9_-]{0,127}[A-Za-z])[A-Za-z0-9_-]{8,128}$/).test(k))return null;
  if(!(b==='sdk'?/^(?:40|100|140|640)$/:/^(?:40|100|140)$/).test(s||''))return null;
  if(t!==undefined&&!/^[0-9]{1,13}$/.test(t))return null;
  return 'https://'+match[1]+'.qlogo.cn/g?b='+b+'&k='+k+'&s='+s+(t===undefined?'':'&t='+t);
}

function publicProviderAvatar(provider,value,subject){
  if(typeof value!=='string'||value.length>300||/\s/.test(value))return null;
  if(provider==='github'&&/^https:\/\/avatars\.githubusercontent\.com\/u\/[1-9][0-9]{0,15}(?:\?v=4)?$/.test(value)&&value.split('/').pop().split('?')[0]===subject)return value;
  if(provider==='google'&&/^https:\/\/lh3\.googleusercontent\.com\/(?:a|a-)\/[A-Za-z0-9_-]{1,240}(?:=s[0-9]{1,4}(?:-c)?)?$/.test(value))return value;
  if(provider==='qq'){
    // QQ Connect still documents public figureurl_* as HTTP. Upgrade ONLY
    // after the exact canonical hostname/path format matches; never fetch or redirect.
    const canonical=value.startsWith('http://')?'https://'+value.slice(7):value;
    if(/^https:\/\/(?:thirdqq|q)\.qlogo\.cn\/qqapp\/[0-9]{1,20}\/(?=[A-Za-z0-9_-]{0,127}[A-Za-z])[A-Za-z0-9_-]{8,128}\/(?:40|100|140)$/.test(canonical)
       ||/^https:\/\/qzapp\.qlogo\.cn\/qzapp\/[0-9]{1,20}\/(?=[A-Fa-f0-9]{0,31}[A-Fa-f])[A-Fa-f0-9]{32}\/(?:30|50|100)$/.test(canonical))return canonical;
    // QQ also returns opaque three-segment CDN paths without a query; reject numeric account identifiers.
    if(/^https:\/\/(?:thirdqq|q)\.qlogo\.cn\/(?=[A-Za-z0-9_-]{0,127}[A-Za-z])[A-Za-z0-9_-]{1,128}\/(?=[A-Za-z0-9_-]{0,127}[A-Za-z])[A-Za-z0-9_-]{1,128}\/(?:0|30|40|50|100|140|160|640)$/.test(canonical))return canonical;
    return canonicalQQG(canonical);
  }
  return null;
}
// Only finite categorical properties: never return/log the URL, host or profile.
function classifyQQAvatar(value){
  if(value===undefined||value===null)return {fieldPresence:'missing',hostClass:'none',reason:'missing_avatar'};
  if(typeof value!=='string')return {fieldPresence:'non_string',hostClass:'none',reason:'invalid_type'};
  if(!value)return {fieldPresence:'empty',hostClass:'none',reason:'empty_avatar'};
  if(value.length>300||/\s/.test(value))return {fieldPresence:'present',hostClass:'unparseable',reason:'invalid_shape'};
  let url;try{url=new URL(value);}catch{return {fieldPresence:'present',hostClass:'unparseable',reason:'invalid_url'};}
  const hostClass=['q.qlogo.cn','thirdqq.qlogo.cn'].includes(url.hostname)?'qq_avatar_cdn':url.hostname==='qzapp.qlogo.cn'?'qq_space_cdn':'other';
  const pathClass=url.pathname==='/g'?'g':url.pathname.startsWith('/qqapp/')?'qqapp':url.pathname.startsWith('/qzapp/')?'qzapp':'other';
  const scheme=url.protocol==='http:'?'http':url.protocol==='https:'?'https':'other';
  const pairs=[...url.searchParams],keys=pairs.map(([key])=>key);
  const queryShape=!keys.length?'none':new Set(keys).size!==keys.length?'duplicate':keys.some(key=>!['b','k','s','t'].includes(key))?'other_key':!['b','k','s'].every(key=>keys.includes(key))?'missing_required':'known_keys';
  const b=url.searchParams.get('b'),k=url.searchParams.get('k'),s=url.searchParams.get('s'),t=url.searchParams.get('t');
  const modeClass=b===null?'missing':b==='sdk'?'sdk':b==='oidb'?'oidb':'other';
  const keyClass=k===null?'missing':/^[0-9]+$/.test(k)?'numeric':/^(?=[A-Za-z0-9_-]{0,127}[A-Za-z])[A-Za-z0-9_-]{8,128}$/.test(k)?'allowed_shape':'other';
  const sClass=s===null?'missing':/^(?:40|100|140|640)$/.test(s)?'known_size':'other';
  const tClass=t===null?'missing':/^[0-9]{1,13}$/.test(t)?'digits':'other';
  const shape={pathClass,queryShape,modeClass,keyClass,sClass,tClass,scheme};
  if(pathClass==='other'&&hostClass==='qq_avatar_cdn'){
    const pathParts=url.pathname.slice(1).split('/');
    shape.pathShape=url.pathname==='/'?'root':pathParts.length>8?'long':pathParts.map((part,index)=>{
      if(!part)return index===pathParts.length-1?'trailing':'empty';
      if(index===0&&['qq','qqapp','qzapp','headimg','headimg_dl','qzone','avatar','g','gh','img'].includes(part))return part;
      if(/^(?:0|30|40|50|100|140|160|640)$/.test(part))return 'size';
      if(/^\d+$/.test(part))return 'digits';
      if(/^[a-zA-Z0-9_-]+$/.test(part))return 'opaque';
      return 'other';
    }).join('/');
  }

  const normalized=publicProviderAvatar('qq',value,'');
  return {fieldPresence:'present',hostClass,...shape,reason:normalized?(normalized===value?'accepted_https':value.startsWith('http://')?'upgraded_http':'canonicalized_query'):
    !['http:','https:'].includes(url.protocol)||url.username||url.password||url.port||url.hash?'unsafe_url':hostClass==='other'?'unrecognized_host':'unrecognized_path'};
}
// Waline's managed OAuth rows predate avatar provenance. Do not infer ownership
// of an opaque Google/QQ avatar path solely from a CDN hostname. GitHub's
// numeric public path is the exception: it can be matched to the verified ID.
function mayRefreshProviderAvatar(provider,current,next,subject){
  if(!next||current===next)return false;
  if(current==null||(typeof current==='string'&&!current.trim()))return true;
  return provider==='github'&&!!publicProviderAvatar(provider,current,subject);
}
function missingProviderName(provider,current){
  return current==null||(typeof current==='string'&&(!current.trim()||current.trim()===provider+' 用户'));
}
const PROVIDERS = new Set(['github','weibo','twitter','facebook','qq','google','oidc','huawei']);
const SHARED_GATEWAY = 'https://oauth.lithub.cc';
const X_AUTHORIZE='https://x.com/i/oauth2/authorize';
const X_API='https://api.x.com';
// X documents both scopes for GET /2/users/me. Never fetch posts, email, or request refresh/write permissions.
const X_SCOPE='tweet.read users.read';
const X_SERVICE={name:'twitter',origin:'x.com'};
const GOOGLE_ISSUER='https://accounts.google.com';
const GOOGLE_AUTHORIZE=GOOGLE_ISSUER+'/o/oauth2/v2/auth';
const GOOGLE_TOKEN='https://oauth2.googleapis.com/token';
const GOOGLE_USERINFO='https://openidconnect.googleapis.com/v1/userinfo';
const GOOGLE_JWKS='https://www.googleapis.com/oauth2/v3/certs';
const GOOGLE_SERVICE={name:'google',origin:'accounts.google.com'};
const SHARED_ORIGINS = {github:'github.com',weibo:'api.weibo.com',twitter:'x.com',facebook:'www.facebook.com',qq:'graph.qq.com'};
const STATE_COOKIE = 'eysnter_waline_oauth_state';
const TICKET_COOKIE = 'eysnter_waline_oauth_ticket';
const STATE_TTL = 600_000;
const TICKET_TTL = 90_000;
const flowOK=value=>typeof value==='string'&&/^[a-f0-9]{32}$/.test(value);
const PROFILE_TTL = 300_000;
const MAX_TRANSACTIONS = 512;
const random = () => crypto.randomBytes(32).toString('hex');
const sha = (value) => crypto.createHash('sha256').update(value).digest('hex');
const nonceOK = (value) => typeof value === 'string' && /^[a-f0-9]{64}$/.test(value);
const queryToken = (value) => typeof value === 'string' && value.length > 0 && value.length <= 4096 && !/[\x00-\x1f\x7f\s]/.test(value);

function normalizeGateway(raw, testFixture) {
  const target=new URL(raw || SHARED_GATEWAY);
  if(target.username || target.password || target.search || target.hash || target.pathname !== '/') throw Error('OAuth gateway must be an explicit origin');
  if(target.protocol==='https:' && !['localhost','127.0.0.1','[::1]'].includes(target.hostname)) return target.origin;
  if(testFixture && target.protocol==='http:' && target.hostname==='127.0.0.1' && target.port) return target.origin;
  throw Error('OAuth gateway requires HTTPS; HTTP is reserved for the explicit loopback fixture');
}
function cookieValue(req, name) {
  const values=String(req.headers.cookie||'').split(';').map(s=>s.trim()).filter(s=>s.startsWith(name+'=')).map(s=>s.slice(name.length+1));
  return values.length===1&&nonceOK(values[0])?values[0]:null;
}
function exactUnsignedState(provider, raw, gateway, callbackBase) {
  if(provider!=='twitter') return nonceOK(raw)?raw:null;
  if(typeof raw!=='string'||raw.length>4096||! /^[A-Za-z0-9_-]+$/.test(raw)) return null;
  try{
    const data=JSON.parse(Buffer.from(raw,'base64url').toString('utf8'));
    if(!data || !nonceOK(data.state) || data.redirect!==callbackBase || data.callbackUrl!==gateway+'/twitter' ||
       typeof data.verifier!=='string' || !/^[A-Za-z0-9_-]{43,128}$/.test(data.verifier)) return null;
    return data.state;
  }catch{return null;}
}
async function readFlow(req) {
  const chunks=[];let total=0;
  for await(const chunk of req){total+=chunk.length;if(total>512)throw Error('Invalid flow');chunks.push(chunk);}
  const input=JSON.parse(Buffer.concat(chunks).toString('utf8'));
  return input&&Object.keys(input).length===1&&flowOK(input.flowId)?input.flowId:null;
}
async function parseLimitedJson(response,max=65536,allowErrorStatus=false) {
  if((!response.ok&&!allowErrorStatus)||!response.body) throw Error('Gateway unavailable');
  const reader=response.body.getReader(), chunks=[];let total=0;
  try{
    for(;;){
      const {done,value}=await reader.read();if(done)break;
      total+=value.length;if(total>max)throw Error('Gateway response too large');
      chunks.push(Buffer.from(value));
    }
  }finally{try{await reader.cancel();}catch{}}
  return JSON.parse(Buffer.concat(chunks).toString('utf8'));
}
// The official broker catches request-promise failures and returns {errno,message}.
// A message may contain provider bodies or private details. Never return or log it.
// Retain only bounded numeric status, fixed shape and exact standard OAuth error.
const oauthErrors=new Set(['invalid_request','invalid_client','invalid_grant','unauthorized_client','unsupported_grant_type','invalid_scope','access_denied','server_error','temporarily_unavailable','invalid_token','insufficient_scope']);
function parseErrorCode(value){return typeof value==='string'&&oauthErrors.has(value)?value:'unknown';}
function httpStatus(value){return Number.isInteger(value)&&value>=200&&value<=599?value:0;}
async function classifyExchangeFailure(response, parsed){
  const status=httpStatus(response.status);
  let data=parsed;
  if(arguments.length<2){try{data=await parseLimitedJson(response,16384,true);}catch{return {status,shape:'non_json',oauthError:'unknown',upstreamStatus:0};}}
  if(!data||typeof data!=='object'||Array.isArray(data))return {status,shape:'other_json',oauthError:'unknown',upstreamStatus:0};
  const shape=Object.hasOwn(data,'errno')?'broker_error':Object.hasOwn(data,'error')?'oauth_error':'other_json';
  let oauthError=parseErrorCode(data.error),upstreamStatus=0;
  // request-promise formats provider rejection as `400 - {"error":...}`.
  // Parse that exact numeric prefix only; never retain arbitrary message text.
  if(shape==='broker_error'&&typeof data.message==='string'&&data.message.length<=16384){
    const match=/^([45]\d\d) - ([\s\S]*)$/.exec(data.message);
    if(match){upstreamStatus=Number(match[1]);if(oauthError==='unknown')try{const nested=JSON.parse(match[2]);oauthError=parseErrorCode(nested?.error);}catch{}}
  }
  return {status,shape,oauthError,upstreamStatus};
}
const providerHostname = (value) => typeof value==='string'&&value.length<=253&&/^[a-z0-9][a-z0-9.-]*[a-z0-9]$/i.test(value)&&!value.includes('..');
function validCatalog(data,gateway) {
  if(!Array.isArray(data?.services)) return [];
  const out=new Map();
  for(const item of data.services.slice(0,30)){
    if(!PROVIDERS.has(item?.name)||!providerHostname(item?.origin))continue;
    const origin=item.origin.toLowerCase();
    if(gateway===SHARED_GATEWAY&&SHARED_ORIGINS[item.name]!==origin)continue;
    if(!out.has(item.name))out.set(item.name,{name:item.name,origin});
  }
  return [...out.values()];
}
function safeName(value,provider) {
  if(typeof value!=='string')return provider+' 用户';
  const clean=value.replace(/[\x00-\x1f\x7f\u202a-\u202e\u2066-\u2069]/g,'').trim();
  return [...clean].slice(0,60).join('')||provider+' 用户';
}
function validSubject(value) {
  if(typeof value==='number')return Number.isSafeInteger(value)&&value>0?String(value):null;
  return typeof value==='string'&&value.length>0&&value.length<=255&&value.trim()===value&&!/[\x00-\x1f\x7f]/.test(value)?value:null;
}
class OAuthFault extends Error {
  constructor(reason){super(reason);this.reason=reason;}
}
const faults={
  invalid_profile:'第三方授权服务返回的账号信息无效，请重新授权或改用其他登录方式。',
  missing_subject:'第三方授权服务未返回稳定的账号标识，本站无法安全确认身份。',
  github_stable_id_missing:'GitHub 授权已返回，但未提供可安全确认的固定账号标识。请重新授权。',
  github_stable_id_required:'该自建 GitHub 授权服务必须提供固定数字账号 ID，而不是可变用户名。',
  github_lookup_unavailable:'GitHub 账号标识校验暂时不可用，未创建账号。请稍后重试。',
  github_identity_mismatch:'GitHub 账号标识核验不一致，为保护账号安全，本次登录未完成。',
  gateway_network:'无法连接第三方授权服务，请检查网络或稍后重试。',
  gateway_timeout:'第三方授权服务响应超时，请返回登录页重新尝试。',
  google_identity_invalid:'Google 授权身份验证失败，请重新登录或选择其他方式。',
  x_payment_required:'X API 余额不足或需要充值，请使用其他登录方式或联系站主。',
  x_permissions_denied:'X API 拒绝了请求，请站主检查应用权限、资格和账户状态。',
  x_rate_limited:'X API 请求次数已达上限，请稍后再试，或选择其他登录方式。',
  gateway_rejected:'第三方授权服务拒绝了授权码或未返回账号资料。请重新授权，或改用其他登录方式。',
  gateway_invalid_response:'第三方授权服务返回了无法识别的账号资料，请稍后重试。',
  account_unavailable:'本站暂时无法安全创建或读取该授权身份，请稍后重试。',
  invalid_state:'可能已经重新发起授权，或当前窗口与原登录窗口不一致。请关闭旧窗口，返回登录页面。',
  provider_cancelled:'授权未完成或已被第三方平台取消。你可以返回登录页重新选择登录方式。',
  rate_limited:'请等待一分钟后重新登录。',
  provider_unavailable:'授权服务当前未提供此登录方式，请稍后重试或选择其他方式。',
};
async function stableSubject(provider,profile,fetchImpl,gateway=SHARED_GATEWAY,onDiagnostic=()=>{}) {
  if(!profile || typeof profile!=='object'||Array.isArray(profile))throw new OAuthFault('invalid_profile');
  if(provider!=='github'){
    const subject=validSubject(profile.id);if(!subject)throw new OAuthFault('missing_subject');return subject;
  }
  // Current shared gateway's GitHub adapter returns mutable login names. Numeric
  // IDs from a trusted gateway are immutable. For a handle response, require the
  // same immutable numeric ID embedded by GitHub in the authenticated avatar URL,
  // and crosscheck the exact current login/ID against GitHub's official API.
  if(typeof profile.id==='number'&&Number.isSafeInteger(profile.id)&&profile.id>0)return String(profile.id);
  if(gateway!==SHARED_GATEWAY)throw new OAuthFault('github_stable_id_required');
  const handle=profile.id;
  if(typeof handle!=='string'||! /^[A-Za-z\d](?:[A-Za-z\d-]{0,37}[A-Za-z\d])?$/.test(handle))throw new OAuthFault('github_stable_id_missing');
  let avatarId;
  try{
    const avatar=new URL(profile.avatar);
    if(avatar.origin!=='https://avatars.githubusercontent.com'||avatar.username||avatar.password)throw Error('Invalid avatar');
    avatarId=/^\/u\/([1-9]\d{0,15})\/?$/.exec(avatar.pathname)?.[1];
    if(avatarId&&!Number.isSafeInteger(Number(avatarId)))avatarId=undefined;
  }catch{}
  if(!avatarId)throw new OAuthFault('github_stable_id_missing');
  let lookup;
  try{
    lookup=await fetchImpl('https://api.github.com/users/'+encodeURIComponent(handle),{
      headers:{'user-agent':'EysnterBlog OAuth identity verification','accept':'application/vnd.github+json'},
      redirect:'error',signal:AbortSignal.timeout(5000)
    });
  }catch{throw new OAuthFault('github_lookup_unavailable');}
  // The official shared relay obtains avatar_url directly from authenticated
  // GitHub /user API. Its exact official avatar host and canonical numeric ID
  // therefore identify the immutable account, even if the public unauthenticated
  // cross-check is rate-limited. Never apply this fallback to unknown gateways,
  // generic errors, inaccessible/mismatched responses or mutable username alone.
  if(lookup.status===429||(lookup.status===403&&lookup.headers.get('x-ratelimit-remaining')==='0')){
    try{await lookup.body?.cancel();}catch{}
    onDiagnostic('github_rate_limit_avatar_id');
    return avatarId;
  }
  if(!lookup.ok)throw new OAuthFault('github_lookup_unavailable');
  let record;try{record=await parseLimitedJson(lookup);}catch{throw new OAuthFault('github_lookup_unavailable');}
  if(typeof record.login!=='string'||record.login.toLowerCase()!==handle.toLowerCase()||
     !Number.isSafeInteger(record.id)||String(record.id)!==avatarId)throw new OAuthFault('github_identity_mismatch');
  return avatarId;
}

function createOAuth({env,pool,serverURL,fetchImpl=fetch,now=Date.now}) {
  const enabled=env.WALINE_OAUTH_ENABLED==='true';
  const testFixture=env.WALINE_OAUTH_TEST_FIXTURE==='1'&&env.MYSQL_DB==='eysnter_waline_fixture';
  const gateway=enabled?normalizeGateway(env.WALINE_OAUTH_GATEWAY,testFixture):null;
  const clientId=env.WALINE_X_CLIENT_ID||'',clientSecret=env.WALINE_X_CLIENT_SECRET||'';
  const xLoginEnabled=env.WALINE_X_LOGIN_ENABLED!=='false';
  const facebookLoginEnabled=env.WALINE_FACEBOOK_LOGIN_ENABLED!=='false';
  const providerLoginEnabled=(provider)=>provider==='twitter'?xLoginEnabled:provider==='facebook'?facebookLoginEnabled:true;
  const configuredX=enabled&&xLoginEnabled&&Boolean(clientId||clientSecret);
  if(configuredX&&(!/^[A-Za-z0-9_-]{6,512}$/.test(clientId)||! /^[A-Za-z0-9_-]{6,512}$/.test(clientSecret)))throw Error('X OAuth requires both valid client ID and secret');
  const directX=configuredX?{clientId,clientSecret}:null;
  const googleClientId=env.WALINE_GOOGLE_CLIENT_ID||'',googleClientSecret=env.WALINE_GOOGLE_CLIENT_SECRET||'';
  const configuredGoogle=enabled&&Boolean(googleClientId||googleClientSecret);
  if(configuredGoogle&&(!/^[A-Za-z0-9_-]{6,256}\.apps\.googleusercontent\.com$/.test(googleClientId)||! /^[A-Za-z0-9_-]{8,512}$/.test(googleClientSecret)))throw Error('Google OAuth requires both valid client ID and secret');
  const directGoogle=configuredGoogle?{clientId:googleClientId,clientSecret:googleClientSecret}:null;
  const identitySecret=env.WALINE_OAUTH_IDENTITY_SECRET||'';
  if(enabled&&identitySecret.length<32)throw Error('OAuth identity namespace secret is required');
  const namespace=gateway===SHARED_GATEWAY?'waline-shared-v1':env.WALINE_OAUTH_ISSUER_NAMESPACE;
  if(enabled&&(!namespace||typeof namespace!=='string'||! /^[a-zA-Z0-9_.-]{1,64}$/.test(namespace)))throw Error('OAuth issuer namespace required for a custom gateway');
  const publicUrl=new URL(serverURL);
  const publicOrigin=publicUrl.origin;
  const prefix=publicUrl.pathname.replace(/\/$/,'');
  const basePath=prefix+'/api/oauth/';
  const callback=(provider)=>serverURL+'/api/oauth/?type='+encodeURIComponent(provider);
  const profilePath=prefix+'/ui/profile/';
  const secure=publicUrl.protocol==='https:';
  if(enabled&&!secure&&publicUrl.hostname!=='127.0.0.1'&&publicUrl.hostname!=='localhost')throw Error('OAuth public callback requires HTTPS outside local loopback');

  const transactions=new Map(),tickets=new Map(),active=new Map(),browserStarts=new Map();
  let catalogCache=[], catalogUntil=0, catalogFlight=null,startWindow=0,startCount=0;
  // Bounded categorical counters only; never include URLs, codes, state, token,
  // account/profile, IP, or arbitrary provider response/error text.
  const diagnosticCounters=new Map(),exchangeFailureCounters=new Map(),avatarDiagnosticCounters=new Map();
  const diagnosticStages=new Set(['start','callback','exchange','identity','consume']);
  const diagnosticReasons=new Set([...Object.keys(faults),'success','github_rate_limit_avatar_id']);
  function note(provider,stage,reason){
    provider=PROVIDERS.has(provider)?provider:'unknown';
    if(!diagnosticStages.has(stage)||!diagnosticReasons.has(reason))return;
    const key=provider+'|'+stage+'|'+reason;
    const count=(diagnosticCounters.get(key)||0)+1;diagnosticCounters.set(key,count);
    if(reason!=='success'&&(count===1||count%10===0))console.warn('[waline-oauth] provider='+provider+' stage='+stage+' reason='+reason+' count='+count);
  }
  function noteExchangeFailure(provider,detail){
    if(!PROVIDERS.has(provider))return;
    const key=JSON.stringify({provider,...detail});
    const existing=exchangeFailureCounters.get(key);
    if(existing===undefined&&exchangeFailureCounters.size>=128)return;
    const count=(existing||0)+1;exchangeFailureCounters.set(key,count);
    if(count===1||count%10===0)console.warn('[waline-oauth-exchange] provider='+provider+' status='+detail.status+' upstream_status='+detail.upstreamStatus+' shape='+detail.shape+(detail.phase?' phase='+detail.phase:'')+' oauth_error='+detail.oauthError+' count='+count);
  }
  function noteQQAvatar(raw){
    const classification=classifyQQAvatar(raw),key=JSON.stringify(classification);
    const previous=avatarDiagnosticCounters.get(key);if(previous===undefined&&avatarDiagnosticCounters.size>=32)return;
    const count=(previous||0)+1;avatarDiagnosticCounters.set(key,count);
    if(count===1||count%10===0)console.warn('[waline-oauth-avatar] provider=qq presence='+classification.fieldPresence+' host_class='+classification.hostClass+' reason='+classification.reason+' path_class='+(classification.pathClass||'none')+' query_shape='+(classification.queryShape||'none')+' mode_class='+(classification.modeClass||'none')+' key_class='+(classification.keyClass||'none')+' s_class='+(classification.sClass||'none')+' t_class='+(classification.tClass||'none')+' scheme='+(classification.scheme||'none')+' path_shape='+(classification.pathShape||'none')+' count='+count);
  }
  function diagnostics(){
    return {events:[...diagnosticCounters].map(([key,count])=>{const [provider,stage,reason]=key.split('|');return {provider,stage,reason,count};}),exchangeFailures:[...exchangeFailureCounters].map(([key,count])=>({...JSON.parse(key),count})),avatarDiagnostics:[...avatarDiagnosticCounters].map(([key,count])=>({provider:"qq",...JSON.parse(key),count}))};
  }

  const cleanMap=(map)=>{for(const [key,value] of map){if(value.expires<=now())map.delete(key);}};
  const cleanActive=()=>{for(const [binding,record] of active){if(record.expires<=now()){record.controller.abort();active.delete(binding);}}};
  const isCurrent=(record)=>Boolean(record)&&active.get(record.binding)===record&&!record.controller.signal.aborted&&record.expires>now();
  function supersede(binding){
    const previous=active.get(binding);if(previous)previous.controller.abort();
    for(const [nonce,record] of transactions)if(record.binding===binding)transactions.delete(nonce);
    for(const [ticket,item] of tickets)if(item.binding===binding)tickets.delete(ticket);
    active.delete(binding);
  }
  function allowBrowserStart(binding){
    let record=browserStarts.get(binding);
    if(!record||record.expires<=now()){
      if(browserStarts.size>=MAX_TRANSACTIONS)return false;
      record={count:0,expires:now()+60000};browserStarts.set(binding,record);
    }
    return ++record.count<=8;
  }
  // Direct X is a fixed first-party issuer, even if the shared broker is down.
  const mergeCatalog=(services)=>{
    let filtered=services.filter(s=>providerLoginEnabled(s.name));
    for(const [config,service] of [[directX,X_SERVICE],[directGoogle,GOOGLE_SERVICE]]){
      if(config)filtered=filtered.some(s=>s.name===service.name)?filtered.map(s=>s.name===service.name?service:s):[...filtered,service];
    }
    return filtered;
  };
  const getCatalog=()=>enabled?mergeCatalog(catalogUntil>now()?catalogCache:[]):[];
  async function refreshCatalog(){
    if(!enabled)return [];
    if(catalogUntil>now())return getCatalog();
    if(catalogFlight)return catalogFlight;
    catalogFlight=(async()=>{
      try{
        const response=await fetchImpl(gateway+'/',{headers:{'user-agent':'@waline','accept':'application/json'},redirect:'error',signal:AbortSignal.timeout(4000)});
        catalogCache=validCatalog(await parseLimitedJson(response),gateway);catalogUntil=now()+PROFILE_TTL;
      }catch{catalogCache=[];catalogUntil=now()+30_000;}
      return getCatalog();
    })();
    try{return await catalogFlight;}finally{catalogFlight=null;}
  }
  function cookie(name,value,maxAge,path=basePath){
    return name+'='+value+'; Path='+path+'; Max-Age='+maxAge+'; HttpOnly; SameSite='+(name===TICKET_COOKIE?'Strict':'Lax')+(secure?'; Secure':'');
  }
  function response(res,status,payload,headers={}){
    res.writeHead(status,{'content-type':'application/json; charset=UTF-8','cache-control':'no-store','referrer-policy':'no-referrer','x-content-type-options':'nosniff',...headers});
    res.end(JSON.stringify(payload));
  }
  function failure(res,status=400,req=null,reason=null,provider=null,stage=null){
    if(reason&&stage)note(provider,stage,reason);
    const navigation=req?.method==='GET'&&(req.headers['sec-fetch-mode']==='navigate'||/(?:^|,)\s*text\/html(?:\s*[;,]|$)/i.test(String(req.headers.accept||'')));
    if(!navigation)return response(res,status,{errno:status,errmsg:faults[reason]||'OAuth 授权未完成，请返回登录页重试。',...(Object.hasOwn(faults,reason)?{reason}:{})});
    const title=status===429?'操作太频繁，请稍后再试':status===403?'这次授权已失效':status>=500?'授权服务暂不可用':'授权未完成';
    const detail=faults[reason]||(status===429?'请等待一分钟后重新登录。':status===403?'可能已经重新发起授权，或当前窗口与原登录窗口不一致。请关闭旧窗口，返回登录页面。':status>=500?'请检查网络或稍后重新选择登录方式。':'你可以返回登录页，重新选择 QQ 或其他登录方式。');
    // Fixed content and same-origin path only; no upstream descriptions, query,
    // state, credentials, or provider response appear in navigation errors.
    const loginPath=(prefix+'/ui/login/').replaceAll('&','&amp;').replaceAll('"','&quot;');
    const html='<!doctype html><html lang="zh-CN"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><meta http-equiv="Content-Security-Policy" content="default-src \'none\'; style-src \'unsafe-inline\'; base-uri \'none\'; form-action \'none\'"><title>登录提示</title><style>*{box-sizing:border-box}body{margin:0;min-height:100svh;display:grid;place-items:center;padding:24px;background:#f4f7f8;color:#29414d;font:15px/1.7 system-ui,-apple-system,sans-serif}.card{width:min(100%,420px);padding:32px;border:1px solid #dfe9e7;border-radius:18px;background:#fff;box-shadow:0 12px 36px #233e4310}.tag{font-size:12px;color:#55786f;letter-spacing:.08em}h1{font-size:24px;margin:9px 0 10px;line-height:1.35}p{margin:0 0 23px;color:#526a73}a{display:inline-block;padding:10px 20px;background:#347d70;color:#fff;text-decoration:none;border-radius:10px;font-weight:650}a:focus-visible{outline:3px solid #9ac6b9;outline-offset:3px}@media(prefers-color-scheme:dark){body{background:#17232a;color:#e2efec}.card{background:#23333a;border-color:#38504f}.tag,p{color:#b6cbc9}a{background:#3c897a}}</style></head><body><main class="card"><div class="tag">Eysnter Blog · 登录提示</div><h1>'+title+'</h1><p>'+detail+'</p><a href="'+loginPath+'">返回登录</a></main></body></html>';
    res.writeHead(status,{'content-type':'text/html; charset=UTF-8','cache-control':'no-store','referrer-policy':'no-referrer','x-content-type-options':'nosniff','content-security-policy':"default-src 'none'; style-src 'unsafe-inline'; base-uri 'none'; form-action 'none'; frame-ancestors 'none'"});
    res.end(html);
  }
  function redirect(res,url,setCookie){
    res.writeHead(303,{location:url,'cache-control':'no-store','referrer-policy':'no-referrer','x-content-type-options':'nosniff','content-security-policy':"default-src 'none'",...(setCookie?{'set-cookie':setCookie}:{})});res.end();
  }
  function isAllowedProfileRedirect(value){
    if(!value)return true;
    if(typeof value!=='string'||value.length>300||/[\\\s]/.test(value))return false;
    try{
      if(value.startsWith('//'))return false;
      const url=new URL(value,publicOrigin);
      return url.origin===publicOrigin&&[profilePath,profilePath.slice(0,-1)].includes(url.pathname)&&!url.search&&!url.hash&&!url.username&&!url.password;
    }catch{return false;}
  }
  function goodStart(req){
    if(req.headers.authorization)return false;
    if(req.headers.origin&&req.headers.origin!==publicOrigin)return false;
    if(req.headers.referer){try{if(new URL(req.headers.referer).origin!==publicOrigin)return false;}catch{return false;}}
    return !['cross-site','same-site'].includes(req.headers['sec-fetch-site']);
  }
  function allowNewStart(){
    const t=now();if(t-startWindow>=60000){startWindow=t;startCount=0;}return ++startCount<=60;
  }
  async function accountFor(provider,profile,origin,record){
    if(!isCurrent(record))throw Error('OAuth flow superseded');
    const subject=await stableSubject(provider,profile,fetchImpl,gateway,(reason)=>note(provider,'identity',reason));
    if(!isCurrent(record))throw Error('OAuth flow superseded');
    // Scope to configured gateway + declared provider issuer/authority. Switching
    // OAuth client or issuer cannot silently link an existing user's identity.
    const scoped='v1:'+sha(record.directX?('x-direct-v1\0'+directX.clientId+'\0'+X_API+'\0'+origin+'\0'+provider+'\0'+subject):record.directGoogle?('google-direct-v1\0'+directGoogle.clientId+'\0'+GOOGLE_ISSUER+'\0'+origin+'\0'+provider+'\0'+subject):(namespace+'\0'+gateway+'\0'+origin+'\0'+provider+'\0'+subject));
    const avatar=publicProviderAvatar(provider,profile.avatar,subject);
    if(provider==='qq')noteQQAvatar(profile.avatar);
    const mail='oauth-'+provider+'-'+crypto.createHmac('sha256',identitySecret).update(scoped).digest('hex')+'@accounts.invalid';
    const db=await pool.getConnection();
    let locked=false, committed=false;
    const lockName='oauth:'+sha(scoped).slice(0,56);
    try{
      const [[lock]]=await db.execute('SELECT GET_LOCK(?,3) AS acquired',[lockName]);
      if(Number(lock.acquired)!==1)throw Error('OAuth identity busy');locked=true;
      if(!isCurrent(record))throw Error('OAuth flow superseded');
      await db.beginTransaction();
      const [[owner]]=await db.query("SELECT COUNT(*) AS total FROM wl_Users WHERE type='administrator'");
      if(Number(owner.total)<1)throw Error('Local owner setup required');
      // provider is selected from fixed allowlist above; only this wrapper owns
      // its scoped identity field. SQL uses exact binary comparison.
      const column='`'+provider+'`';
      const [found]=await db.execute('SELECT id,type,email,display_name,avatar FROM wl_Users WHERE BINARY '+column+' = BINARY ? FOR UPDATE',[scoped]);
      let id;
      if(found.length===1){
        const user=found[0];
        if(user.type!=='guest'||user.email!==mail)throw Error('OAuth identity disabled');
        id=String(user.id);
        if(mayRefreshProviderAvatar(provider,user.avatar,avatar,subject))await db.execute('UPDATE wl_Users SET avatar=? WHERE id=?',[avatar,id]);
        if(['google','qq','github'].includes(provider)&&missingProviderName(provider,user.display_name)&&typeof profile.name==='string'&&safeName(profile.name,provider)!==provider+' 用户')await db.execute('UPDATE wl_Users SET display_name=? WHERE id=?',[safeName(profile.name,provider),id]);
      }else if(found.length===0){
        const [insert]=await db.execute('INSERT INTO wl_Users (display_name,email,password,type,'+column+',avatar) VALUES (?,?,?,?,?,?)',[safeName(profile.name,provider),mail,'oauth-only$'+random(),'guest',scoped,avatar]);
        id=String(insert.insertId);
      }else throw Error('Duplicate OAuth identity');
      if(!/^[1-9]\d{0,9}$/.test(id))throw Error('Invalid account id');
      if(!isCurrent(record))throw Error('OAuth flow superseded');
      await db.commit();committed=true;
      return jwt.sign(id,env.JWT_TOKEN);
    }finally{
      if(!committed){try{await db.rollback();}catch{}}
      if(locked){try{await db.execute('SELECT RELEASE_LOCK(?)',[lockName]);}catch{}}
      db.release();
    }
  }
  // Authenticate only against the fixed X token endpoint; never allow redirects
  // or send the client secret/access token to a relay, URL, log, or browser.
  function directRequest(provider,record,statusFaults={}){
    const signal=AbortSignal.any([AbortSignal.timeout(12000),record.controller.signal]);
    return async(target,options,phase)=>{
      let result;
      try{result=await fetchImpl(target,{...options,redirect:'error',signal});}
      catch(error){throw new OAuthFault(error?.name==='TimeoutError'?'gateway_timeout':'gateway_network');}
      const reject=async(parsed)=>{
        const classification=parsed===undefined?await classifyExchangeFailure(result):await classifyExchangeFailure(result,parsed);
        noteExchangeFailure(provider,{...classification,phase});
        throw new OAuthFault(statusFaults[result.status]||'gateway_rejected');
      };
      if(!result.ok)await reject();
      let data;try{data=await parseLimitedJson(result);}catch{throw new OAuthFault('gateway_invalid_response');}
      if(data?.error||data?.errno)await reject(data);
      return data;
    };
  }
  async function directXProfile(code,record){
    const request=directRequest('twitter',record,{402:'x_payment_required',403:'x_permissions_denied',429:'x_rate_limited'});
    const body=new URLSearchParams({code,grant_type:'authorization_code',redirect_uri:record.callback,code_verifier:record.verifier});
    const token=await request(X_API+'/2/oauth2/token',{method:'POST',headers:{authorization:'Basic '+Buffer.from(directX.clientId+':'+directX.clientSecret).toString('base64'),'content-type':'application/x-www-form-urlencoded',accept:'application/json'},body},'token');
    if(typeof token?.token_type!=='string'||token.token_type.toLowerCase()!=='bearer'||!queryToken(token.access_token))throw new OAuthFault('gateway_invalid_response');
    if(!isCurrent(record))throw Error('OAuth flow superseded');
    const profile=await request(X_API+'/2/users/me?user.fields=id%2Cname',{method:'GET',headers:{authorization:'Bearer '+token.access_token,accept:'application/json'}},'profile');
    if(!profile?.data||typeof profile.data!=='object'||Array.isArray(profile.data)||profile.errors?.length)throw new OAuthFault('invalid_profile');
    // X IDs are immutable decimal strings, not JS numbers or mutable usernames.
    if(typeof profile.data.id!=='string'||! /^[1-9]\d{0,19}$/.test(profile.data.id))throw new OAuthFault('missing_subject');
    return {id:profile.data.id,name:profile.data.name};
  }
  function validGoogleSubject(value){return typeof value==='string'&&/^[\x21-\x7e]{1,255}$/.test(value);}
  // Only use public signing keys from the fixed official Google JWKS endpoint.
  // Honor bounded max-age (zero/no-store disables caching) and refresh on
  // key rotation; never use a JWT-supplied jku/x5u/JWK or forward credentials.
  let googleKeys=new Map(),googleKeysUntil=0;
  async function googleSigningKey(kid,record){
    if(googleKeysUntil>now()&&googleKeys.has(kid))return googleKeys.get(kid);
    let response;
    try{response=await fetchImpl(GOOGLE_JWKS,{method:'GET',headers:{accept:'application/json'},redirect:'error',signal:AbortSignal.any([AbortSignal.timeout(4000),record.controller.signal])});}
    catch(error){throw new OAuthFault(error?.name==='TimeoutError'?'gateway_timeout':'gateway_network');}
    if(!response.ok){noteExchangeFailure('google',{...await classifyExchangeFailure(response),phase:'jwks'});throw new OAuthFault('gateway_rejected');}
    let data;try{data=await parseLimitedJson(response);}catch{throw new OAuthFault('gateway_invalid_response');}
    if(!Array.isArray(data?.keys)||!data.keys.length||data.keys.length>20)throw new OAuthFault('gateway_invalid_response');
    const next=new Map(),seen=new Set();
    for(const jwk of data.keys){
      if(!jwk||typeof jwk!=='object'||jwk.kty!=='RSA'||jwk.alg!=='RS256'||jwk.use!=='sig'||
         typeof jwk.kid!=='string'||!/^[A-Za-z0-9_-]{1,128}$/.test(jwk.kid)||
         typeof jwk.n!=='string'||!/^[A-Za-z0-9_-]{256,1024}$/.test(jwk.n)||
         typeof jwk.e!=='string'||!/^[A-Za-z0-9_-]{1,16}$/.test(jwk.e))continue;
      if(seen.has(jwk.kid))throw new OAuthFault('gateway_invalid_response');seen.add(jwk.kid);
      try{
        const key=crypto.createPublicKey({key:{kty:'RSA',n:jwk.n,e:jwk.e},format:'jwk'});
        if(key.asymmetricKeyType==='rsa'&&key.asymmetricKeyDetails?.modulusLength>=2048)next.set(jwk.kid,key);
      }catch{}
    }
    const cache=String(response.headers.get('cache-control')||''),match=/(?:^|,)\s*max-age=(\d+)\s*(?:,|$)/i.exec(cache);
    const ttl=/\bno-(?:store|cache)\b/i.test(cache)?0:Math.min(3600,match?Number(match[1]):60);
    googleKeys=next;googleKeysUntil=now()+ttl*1000;
    if(!next.has(kid))throw new OAuthFault('google_identity_invalid');
    return next.get(kid);
  }
  async function directGoogleProfile(code,record){
    const request=directRequest('google',record);
    // Google Web confidential client credentials are sent only in the form
    // POST to its fixed HTTPS token endpoint. No tokens reach the browser.
    const body=new URLSearchParams({code,client_id:directGoogle.clientId,client_secret:directGoogle.clientSecret,grant_type:'authorization_code',redirect_uri:record.callback,code_verifier:record.verifier});
    const token=await request(GOOGLE_TOKEN,{method:'POST',headers:{'content-type':'application/x-www-form-urlencoded',accept:'application/json'},body},'token');
    if(typeof token?.token_type!=='string'||token.token_type.toLowerCase()!=='bearer'||!queryToken(token.access_token)||!queryToken(token.id_token))throw new OAuthFault('gateway_invalid_response');
    if(!isCurrent(record))throw Error('OAuth flow superseded');
    // Parse only the untrusted JWT header to find a kid, then cryptographically
    // verify the signature with Google's fixed JWKS and pinned RS256 algorithm.
    // No identity claims are trusted until this verification succeeds.
    let kid;
    try{
      const match=/^([A-Za-z0-9_-]{1,1024})\.[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+$/.exec(token.id_token);
      if(!match)throw Error('Invalid token');
      const header=JSON.parse(Buffer.from(match[1],'base64url').toString('utf8'));
      if(header?.alg!=='RS256'||typeof header.kid!=='string'||!/^[A-Za-z0-9_-]{1,128}$/.test(header.kid))throw Error('Invalid token');
      kid=header.kid;
    }catch{throw new OAuthFault('google_identity_invalid');}
    const key=await googleSigningKey(kid,record);
    if(!isCurrent(record))throw Error('OAuth flow superseded');
    const seconds=Math.floor(now()/1000);
    let claims;
    try{claims=jwt.verify(token.id_token,key,{algorithms:['RS256'],issuer:[GOOGLE_ISSUER,'accounts.google.com'],audience:directGoogle.clientId,clockTimestamp:seconds});}
    catch{throw new OAuthFault('google_identity_invalid');}
    const atHash=crypto.createHash('sha256').update(token.access_token).digest().subarray(0,16).toString('base64url');
    if(!claims||typeof claims!=='object'||Array.isArray(claims)||claims.aud!==directGoogle.clientId||
      (claims.azp!==undefined&&claims.azp!==directGoogle.clientId)||claims.nonce!==record.oidcNonce||
      !validGoogleSubject(claims.sub)||!Number.isSafeInteger(claims.exp)||claims.exp<=seconds||!Number.isSafeInteger(claims.iat)||
      claims.iat<=0||claims.iat>seconds+60||claims.exp<=claims.iat||claims.at_hash!==atHash)throw new OAuthFault('google_identity_invalid');
    const profile=await request(GOOGLE_USERINFO,{method:'GET',headers:{authorization:'Bearer '+token.access_token,accept:'application/json'}},'profile');
    if(!profile||typeof profile!=='object'||Array.isArray(profile)||!validGoogleSubject(profile.sub)||profile.sub!==claims.sub)throw new OAuthFault('google_identity_invalid');
    return {id:profile.sub,name:profile.name,avatar:profile.picture};
  }
  async function exchange(provider,code,rawState,record){
    if(record.directX||record.directGoogle){
      const profile=record.directX?await directXProfile(code,record):await directGoogleProfile(code,record);
      if(!isCurrent(record))throw Error('OAuth flow superseded');
      note(provider,'exchange','success');
      try{return await accountFor(provider,profile,record.origin,record);}
      catch(error){if(error instanceof OAuthFault)throw error;throw new OAuthFault('account_unavailable');}
    }
    let state=rawState;
    if(provider==='facebook')state=qs.stringify({redirect:record.callback,state:record.nonce});
    const target=new URL(gateway+'/'+provider);
    target.searchParams.set('code',code);target.searchParams.set('state',state);
    if(provider==='oidc' || (gateway!==SHARED_GATEWAY&&['qq','huawei'].includes(provider)))target.searchParams.set('redirect',record.callback);
    // No redirects followed during token exchange; gateway response is profile
    // only. A custom gateway must honor server-side @waline calls.
    let result;
    try{result=await fetchImpl(target.href,{headers:{'user-agent':'@waline','accept':'application/json'},redirect:'error',signal:AbortSignal.any([AbortSignal.timeout(12000),record.controller.signal])});}
    catch(error){throw new OAuthFault(error?.name==='TimeoutError'?'gateway_timeout':'gateway_network');}
    if(!result.ok){noteExchangeFailure(provider,await classifyExchangeFailure(result));throw new OAuthFault('gateway_rejected');}
    let profile;try{profile=await parseLimitedJson(result);}catch{throw new OAuthFault('gateway_invalid_response');}
    if(profile?.errno||profile?.error){noteExchangeFailure(provider,await classifyExchangeFailure(result,profile));throw new OAuthFault('gateway_rejected');}
    if(!isCurrent(record))throw Error('OAuth flow superseded');
    note(provider,'exchange','success');
    try{return await accountFor(provider,profile,record.origin,record);}
    catch(error){if(error instanceof OAuthFault)throw error;throw new OAuthFault('account_unavailable');}

  }
  async function handle(req,res,pathname){
    const canonical=pathname.replace(/\/$/,'');
    if(['/oauth','/api/oauth'].includes(canonical)&&canonical!=='/api/oauth'){failure(res,404);return true;}
    if(!['/api/oauth','/api/oauth/consume'].includes(canonical))return false;
    if(!enabled){failure(res,404,canonical==='/api/oauth'?req:null);return true;}
    cleanMap(transactions);cleanMap(tickets);cleanMap(browserStarts);cleanActive();
    if(canonical==='/api/oauth/consume'){
      if(req.method!=='POST'||req.headers.origin!==publicOrigin||req.headers.authorization){failure(res,403);return true;}
      const browser=cookieValue(req,STATE_COOKIE), ticket=cookieValue(req,TICKET_COOKIE), item=tickets.get(ticket);
      let flowId;try{flowId=await readFlow(req);}catch{failure(res,400);return true;}
      if(!browser||!item||!providerLoginEnabled(item.provider)||item.binding!==sha(browser)||flowId!==item.flowId||item.expires<=now()||tickets.get(ticket)!==item||active.get(item.binding)?.nonce!==item.nonce||!isCurrent(active.get(item.binding))){failure(res,401);return true;}
      tickets.delete(ticket);active.delete(item.binding);note(item.provider,'consume','success');
      response(res,200,{errno:0,data:{token:item.token}},{'set-cookie':cookie(TICKET_COOKIE,'',0,basePath+'consume/')});return true;
    }
    if(req.method!=='GET'||req.headers.authorization){failure(res,403,req);return true;}
    let params;
    try{params=new URL(req.url,'http://127.0.0.1').searchParams;}catch{failure(res,400,req);return true;}
    const provider=params.get('type');
    if(!PROVIDERS.has(provider)||[...params].some(([key,value])=>params.getAll(key).length!==1||value.length>4096)||params.has('token')){
      failure(res,400,req);return true;
    }
    const code=params.get('code'),rawState=params.get('state'),providerError=params.has('error');
    if(!providerLoginEnabled(provider)){failure(res,404,req,'provider_unavailable',provider,code||rawState||providerError?'callback':'start');return true;}
    if(!code&&!rawState&&!providerError){
      if(!goodStart(req)||!isAllowedProfileRedirect(params.get('redirect'))||[...params.keys()].some(k=>!['type','redirect'].includes(k))){failure(res,403,req);return true;}
      const browser=cookieValue(req,STATE_COOKIE)||random();
      const binding=sha(browser);
      if(!allowNewStart()||!allowBrowserStart(binding)){failure(res,429,req,'rate_limited',provider,'start');return true;}
      const useDirectX=provider==='twitter'&&Boolean(directX),useDirectGoogle=provider==='google'&&Boolean(directGoogle);
      const service=useDirectX?X_SERVICE:useDirectGoogle?GOOGLE_SERVICE:(await refreshCatalog()).find(x=>x.name===provider);
      if(!service||(active.size>=MAX_TRANSACTIONS&&!active.has(binding))){failure(res,503,req,'provider_unavailable',provider,'start');return true;}
      // A deliberate same-browser start replaces a closed/cancelled popup.
      // In-flight callbacks retain their old generation and are aborted/denied.
      supersede(binding);
      const nonce=random(), returnUrl=callback(provider);
      const record={provider,origin:service.origin,callback:returnUrl,nonce,binding,expires:now()+STATE_TTL,controller:new AbortController(),directX:useDirectX,directGoogle:useDirectGoogle};
      if(useDirectX||useDirectGoogle)record.verifier=crypto.randomBytes(32).toString('base64url');
      if(useDirectGoogle)record.oidcNonce=random();
      active.set(binding,record);transactions.set(nonce,record);
      const url=new URL(useDirectX?X_AUTHORIZE:useDirectGoogle?GOOGLE_AUTHORIZE:gateway+'/'+provider);
      if(useDirectX||useDirectGoogle){
        url.search=new URLSearchParams({response_type:'code',client_id:useDirectX?directX.clientId:directGoogle.clientId,redirect_uri:returnUrl,scope:useDirectX?X_SCOPE:'openid profile',state:nonce,code_challenge:crypto.createHash('sha256').update(record.verifier).digest('base64url'),code_challenge_method:'S256',...(useDirectGoogle?{nonce:record.oidcNonce,prompt:'select_account'}:{})}).toString();
      }else{url.searchParams.set('redirect',returnUrl);url.searchParams.set('state',nonce);}
      note(provider,'start','success');redirect(res,url.href,cookie(STATE_COOKIE,browser,600));return true;
    }
    // Callbacks need the exact nonce and original initiating browser cookie,
    // even when providers deliver through cross-site top-level navigation.
    if([...params.keys()].some(k=>!['type','code','state','error','error_description','session_state','iss','scope','authuser','prompt'].includes(k))){failure(res,400,req);return true;}
    const normalized=directX&&provider==='twitter'?(nonceOK(rawState)?rawState:null):exactUnsignedState(provider,rawState,gateway,callback(provider));
    const browser=cookieValue(req,STATE_COOKIE),record=transactions.get(normalized);
    if(!browser||!record||record.provider!==provider||record.binding!==sha(browser)||record.callback!==callback(provider)||!isCurrent(record)){
      failure(res,403,req,"invalid_state",provider,"callback");return true;
    }
    if(record.directGoogle&&params.has('iss')&&params.get('iss')!==GOOGLE_ISSUER){failure(res,403,req,'invalid_state',provider,'callback');return true;}
    transactions.delete(normalized); // one-time, before any network exchange
    if(providerError||!queryToken(code)){if(isCurrent(record))active.delete(record.binding);failure(res,400,req,'provider_cancelled',provider,'callback');return true;}
    if(tickets.size>=MAX_TRANSACTIONS){if(isCurrent(record))active.delete(record.binding);failure(res,503,req);return true;}
    try{
      const token=await exchange(provider,code,rawState,record);
      if(!isCurrent(record)){failure(res,403,req,'invalid_state',provider,'callback');return true;}
      const ticket=random(),flowId=crypto.randomBytes(16).toString('hex');
      record.expires=now()+TICKET_TTL;
      tickets.set(ticket,{token,binding:record.binding,provider,nonce:record.nonce,flowId,expires:record.expires});
      note(provider,'identity','success');
      redirect(res,profilePath+'#oauth-flow='+flowId,cookie(TICKET_COOKIE,ticket,90,basePath+'consume/'));
    }catch(error){const current=isCurrent(record);if(current)active.delete(record.binding);const reason=current&&error instanceof OAuthFault&&Object.hasOwn(faults,error.reason)?error.reason:current?'account_unavailable':'invalid_state';const stage=!current?'callback':reason.startsWith('github_')||['missing_subject','invalid_profile','account_unavailable','google_identity_invalid'].includes(reason)?'identity':'exchange';failure(res,current?502:403,req,reason,provider,stage);}
    return true;
  }
  // OAuth credentials are not email/password accounts. Prevent stock profile
  // update/reset from allowing unverified email association or later delivery to
  // placeholder mailboxes; ordinary native credential accounts remain intact.
  async function protectUserMutation(req,res,pathname){
    // Existing OAuth accounts remain protected even after login is switched off.
    const p=pathname.replace(/\/$/,'');
    if(p==='/api/user/password'||p==='/user/password'){
      if(req.method==='PUT'&&(env.SMTP_HOST||env.SMTP_SERVICE)){
        response(res,403,{errno:403,errmsg:'第三方账号邮箱验证尚未配置，密码找回暂不可用。'});return true;
      }
      return false;
    }
    if(req.method!=='PUT'||!/^\/(?:api\/)?user(?:\/[1-9]\d{0,9})?$/.test(p))return false;
    let id;
    try{id=jwt.verify(String(req.headers.authorization||'').replace(/^Bearer /,''),env.JWT_TOKEN);}catch{return false;}
    if(typeof id!=='string'||!/^[1-9]\d{0,9}$/.test(id))return false;
    try{
      const [rows]=await pool.execute('SELECT id,email,type FROM wl_Users WHERE id=?',[id]);
      const actor=rows[0];if(!actor)return false;
      const args=new URL(req.url,'http://127.0.0.1').searchParams;
      if(args.getAll('id').length>1){failure(res,400);return true;}
      const targetId=args.get('id')||p.split('/').pop();
      if(args.has('id')&&!/^[1-9]\d{0,9}$/.test(targetId)){failure(res,400);return true;}
      let target=actor;
      if(actor.type==='administrator'&&/^[1-9]\d{0,9}$/.test(targetId)&&targetId!==id){
        const [targets]=await pool.execute('SELECT id,email,type FROM wl_Users WHERE id=?',[targetId]);target=targets[0];
      }
      if([actor,target].some(row=>row&&typeof row.email==='string'&&/^oauth-[a-z]+-[a-f0-9]{64}@accounts\.invalid$/.test(row.email))){
        response(res,403,{errno:403,errmsg:'第三方账号资料和邮箱绑定需单独验证。'});return true;
      }
    }catch{failure(res,503);return true;}
    return false;
  }
  return {enabled,gateway,getCatalog,refreshCatalog,handle,protectUserMutation,diagnostics,profilePath,basePath,publicOrigin,
    notice:directGoogle?'Google 使用本站自有应用登录，仅查询基本身份；其他平台通过配置的授权服务登录。':directX?'X 使用本站自有应用登录，仅查询当前登录用户的基本身份；其他平台使用配置的授权网关。':gateway===SHARED_GATEWAY?'第三方登录通过 Waline 官方授权服务完成，仅在你选择时联系相应平台。':'第三方登录由站点配置的授权服务处理。'};
}
module.exports={publicProviderAvatar,classifyQQAvatar,mayRefreshProviderAvatar,missingProviderName,createOAuth,validCatalog,exactUnsignedState,stableSubject,normalizeGateway,STATE_COOKIE,TICKET_COOKIE,classifyExchangeFailure};
