// Local-only Waline wrapper, MIT upstream @waline/vercel remains unmodified.
// The official server exports a Node HTTP handler; database, auth, comments and
// moderation remain upstream. Only local proxy safety and the optional AI bridge live here.
'use strict';
const fs = require('node:fs');
const path = require('node:path');
const http = require('node:http');
const crypto = require('node:crypto');

if (process.env.WALINE_CONFIG_FILE) {
  const config = JSON.parse(fs.readFileSync(process.env.WALINE_CONFIG_FILE, 'utf8').replace(/^\uFEFF/, ''));
  for (const [key, value] of Object.entries(config)) {
    if (/^(MYSQL_|JWT_TOKEN$|WALINE_)/.test(key) && typeof value === 'string' && !process.env[key]) process.env[key] = value;
  }
}
const env = process.env;
const port = Number(env.WALINE_PORT || 18390);
const localOrigin = 'http://127.0.0.1:' + port;
const cleanUrl = (value) => new URL(value).href.replace(/\/$/, '');
const serverURL = cleanUrl(env.WALINE_PUBLIC_URL || localOrigin);
const siteURL = cleanUrl(env.WALINE_SITE_URL || 'http://127.0.0.1:13471');
if (!Number.isInteger(port) || port < 1024 || port > 65535) throw Error('Invalid WALINE_PORT');
if (!env.JWT_TOKEN || env.JWT_TOKEN.length < 32 || !env.MYSQL_DB || !env.MYSQL_USER || !env.MYSQL_PASSWORD) throw Error('Missing required Waline database or signing secret');
if (!['http:', 'https:'].includes(new URL(serverURL).protocol)) throw Error('Invalid public URL');
const origins = new Set([localOrigin, 'http://localhost:' + port, new URL(siteURL).origin, new URL(serverURL).origin, ...(env.WALINE_ALLOWED_ORIGINS || '').split(',').map((s) => s.trim()).filter(Boolean)]);
if (new URL(siteURL).hostname === '127.0.0.1') {
  const alias = new URL(siteURL);
  alias.hostname = 'localhost';
  origins.add(alias.origin);
}
const secureDomains = [...new Set(Array.from(origins).map((origin) => new URL(origin).hostname))].join(',');
env.SERVER_URL = serverURL;
env.SITE_URL = siteURL;
env.SITE_NAME ||= 'Eysnter Blog';
env.SECURE_DOMAINS = secureDomains;
// Upstream fetches OAuth provider catalog on each request; use explicit empty local
// catalog until the owner configures an OAuth provider. This also prevents any external
// network dependency in development, and the catalog does not advertise fake providers.
env.OAUTH_URL = localOrigin + '/internal/oauth-disabled';
env.WALINE_ADMIN_MODULE_ASSET_URL = serverURL + '/assets/admin.js';
env.GRAVATAR_STR = serverURL + '/assets/avatar.svg';
env.AKISMET_KEY = 'false'; // do not send comment content externally by default
if (env.WALINE_ENABLE_SMTP !== 'true') for (const key of Object.keys(env)) if (key.startsWith('SMTP_')) delete env[key];
for (const key of ['WEBHOOK','SC_KEY','TG_BOT_TOKEN','QQ_ID','DISCORD_WEBHOOK','LARK_WEBHOOK','WX_APPID','WX_APPSECRET']) delete env[key];
env.DISABLE_REGION ||= 'true';
env.DISABLE_USERAGENT ||= 'true';
env.DISABLE_AUTHOR_NOTIFY ||= 'true';
env.MYSQL_PREFIX ||= 'wl_';
if (env.MYSQL_PREFIX !== 'wl_') throw Error('Unsupported table prefix');
env.MARKDOWN_TEX ||= 'false';
env.IPQPS ||= '5';
env.NODE_ENV = 'production';

const mysql = require('mysql2/promise');
// mysql2 3.27 requires a trusted RSA key for cold caching_sha2_password auth.
// Local MySQL's generated public key is already trusted via its own data dir.
// Remote/production operators must configure a pinned key or verified TLS.
const localMysqlKey=path.resolve(__dirname,'../../.local/data/public_key.pem');
const trustedMysqlKeyFile=env.WALINE_MYSQL_PUBLIC_KEY_FILE||((env.MYSQL_HOST||'127.0.0.1')==='127.0.0.1'&&String(env.MYSQL_PORT)==='15316'&&fs.existsSync(localMysqlKey)?localMysqlKey:'');
const trustedMysqlKey=trustedMysqlKeyFile?fs.readFileSync(trustedMysqlKeyFile,'utf8'):undefined;
if(trustedMysqlKey)crypto.createPublicKey(trustedMysqlKey);
const pool = mysql.createPool({
  host: env.MYSQL_HOST || '127.0.0.1',
  port: Number(env.MYSQL_PORT || 3306),
  database: env.MYSQL_DB, user: env.MYSQL_USER, password: env.MYSQL_PASSWORD,
  charset: 'utf8mb4', connectionLimit: 3, waitForConnections: true, queueLimit: 12, ...(trustedMysqlKey?{serverPublicKey:trustedMysqlKey}:{})
});

const oauth = require('./oauth.cjs').createOAuth({env,pool,serverURL});
const passportBridge=require('./passport-bridge.cjs').createPassportBridge({env,pool,localOrigin,providerAvatar:(value)=>{const v=require('./oauth.cjs').publicProviderAvatar;return v('github',value,typeof value==='string'?value.split('/').pop().split('?')[0]:'')||v('google',value)||v('qq',value)||null}});

const aiSecret = env.WALINE_AI_HOOK_SECRET || '';
const bootstrapProof = crypto.createHmac('sha256',env.JWT_TOKEN).update('eysnter-waline-owner-bootstrap-v1').digest('hex');
const aiOrigin = env.WALINE_AI_BACKEND_ORIGIN || '';
const aiEnabled = aiSecret.length >= 32 && /^http:\/\/127\.0\.0\.1:\d{1,5}$/.test(aiOrigin);
const parseId = (value) => /^(?:[1-9]\d{0,9})$/.test(String(value)) && Number(value) <= 4294967295 ? String(value) : null;
function safePath(value) { return typeof value === 'string' && value.startsWith('/') && !value.startsWith('//') && value.length <= 255 && !/[\x00-\x1f\x7f\\]/.test(value); }
function allowedHook(req) {
  const supplied = Buffer.from(String(req.headers['x-eysnter-waline-hook'] || ''));
  const expected = Buffer.from(aiSecret);
  return aiSecret.length >= 32 && supplied.length === expected.length && crypto.timingSafeEqual(supplied, expected);
}
function json(res, status, payload) {
  res.writeHead(status, { 'content-type': 'application/json; charset=UTF-8', 'cache-control': 'no-store' });
  res.end(JSON.stringify(payload));
}
async function readJson(req) {
  const chunks = []; let length = 0;
  for await (const chunk of req) {
    length += chunk.length;
    if (length > 16384) throw Error('Oversized request');
    chunks.push(chunk);
  }
  return JSON.parse(Buffer.concat(chunks).toString('utf8'));
}
// Confirm visibility from committed database state, not client-provided status.
// Replies are visible only when both root and direct parent are approved on same path.
async function visible(ids, url) {
  const unique = [...new Set(ids.map(parseId).filter(Boolean))];
  if (!unique.length || unique.length > 100) return [];
  const sql = `SELECT c.id,c.url,c.comment FROM wl_Comment c
    WHERE c.status='approved' AND c.id IN (${unique.map(() => '?').join(',')})
    ${url !== undefined ? 'AND BINARY c.url = BINARY ?' : ''}
    AND (c.rid IS NULL OR EXISTS(SELECT 1 FROM wl_Comment r WHERE r.id=c.rid AND r.status='approved' AND BINARY r.url=BINARY c.url))
    AND (c.pid IS NULL OR EXISTS(SELECT 1 FROM wl_Comment p WHERE p.id=c.pid AND p.status='approved' AND BINARY p.url=BINARY c.url))`;
  const [rows] = await pool.execute(sql, url === undefined ? unique : [...unique, url]);
  return rows.filter(row => safePath(row.url) && typeof row.comment === 'string').map(row => ({id:String(row.id), path:row.url, content:row.comment}));
}
async function deliver(route, payload) {
  if (!aiEnabled) return;
  try {
    await fetch(aiOrigin + '/internal/waline-ai/' + route, {
      method:'POST', headers:{'content-type':'application/json','x-eysnter-waline-hook':aiSecret},
      body:JSON.stringify(payload), signal:AbortSignal.timeout(1000), redirect:'error'
    });
  } catch { /* comments remain functional if optional AI service is unavailable */ }
}
async function syncAI(value) {
  const id = parseId(value);
  if (!aiEnabled || !id) return;
  try {
    const [row] = await visible([id]);
    if (row) await deliver('enqueue', row);
    else await deliver('remove', {id});
  } catch {}
}

// Disable weak portable phpass hashes for new accounts; no existing account data is
// changed. Legacy hash verification is retained for migrations.
const { PasswordHash: LegacyHash } = require('phpass');
class PasswordHash {
  hashPassword(value) {
    if (String(value).length < 10 || String(value).length > 128) throw Error('Password length must be 10–128 characters');
    const salt = crypto.randomBytes(16).toString('hex');
    const hash = crypto.scryptSync(String(value), salt, 32).toString('hex');
    return 'scrypt$'+salt+'$'+hash;
  }
  checkPassword(value, stored) {
    try {
      if (typeof stored !== 'string' || stored.startsWith('oauth-only$') || String(value).length > 128) return false;
      if (!stored.startsWith('scrypt$')) return new LegacyHash().checkPassword(value, stored);
      const [, salt, hash] = stored.split('$');
      if (!/^[a-f0-9]{32}$/.test(salt) || !/^[a-f0-9]{64}$/.test(hash)) return false;
      return crypto.timingSafeEqual(crypto.scryptSync(String(value),salt,32), Buffer.from(hash,'hex'));
    } catch { return false; }
  }
}

// The official user model must never write managed OAuth provider subjects or reserve
// our synthetic identity email namespace. Managed OAuth writes only through its
// separately authenticated transaction in oauth.cjs.
const {WalineError}=require(path.join(path.dirname(require.resolve('@waline/vercel')),'node_modules/@waline/core'));
const managedProviderFields=new Set(['github','weibo','twitter','facebook','qq','google','oidc','huawei']);
function guardManagedFields(data){
  if(!data||typeof data!=='object')return data;
  if(typeof data.email==='string'&&/@(?:accounts|passport)\.invalid$/i.test(data.email.trim()))throw new WalineError('INVALID_EMAIL',400,'Invalid email address');
  if(Object.keys(data).some(key=>managedProviderFields.has(key)))throw new WalineError('OAUTH_BINDING_FORBIDDEN',403);
  return data;
}
function customModel(modelName, controller){
  if(modelName!=='Users')return null;
  const model=controller.service('storage/mysql',modelName);
  if(model.__eysnterOAuthGuard)return model; Object.defineProperty(model,'__eysnterOAuthGuard',{value:true});
  for(const name of ['add','createAccount','update']){
    if(typeof model[name]!=='function')continue;
    const original=model[name].bind(model);
    model[name]=function(data,...args){
      return original(typeof data==='function'?(current)=>guardManagedFields(data(current)):guardManagedFields(data),...args);
    };
  }
  return model;
}

const upstream = require('@waline/vercel')({
  model: customModel,
  encryptPassword: PasswordHash,
  postSave(saved) { return syncAI(saved?.objectId); },
  postUpdate(data) {
    if (data && ['comment','status','url','pid','rid'].some(key => Object.hasOwn(data,key))) return syncAI(this.id);
  },
  postDelete(id) { return deliver('remove',{id:String(id)}); },
});
// Reuse Waline's official MySQL model adapter API, with the official ThinkJS mysql2
// adapter in place of mysql@2 (which cannot use caching_sha2_password on MySQL 8.4).
const modelConfig = global.think.config('model');
modelConfig.mysql.handle = require('think-model-mysql2');
modelConfig.logSql = false; modelConfig.mysql.logSql = false;
modelConfig.logConnect = false; modelConfig.mysql.logConnect = false;
modelConfig.mysql.connectionLimit = 4;
if(trustedMysqlKey)modelConfig.mysql.serverPublicKey=trustedMysqlKey;
global.think.config('model',modelConfig);
const vendorAdmin = fs.readFileSync(require.resolve('@waline/admin'),'utf8');
// Pinned upstream admin's fetch helper emits extensionless API URLs. Astro's
// trailingSlash=always redirects those with 301 and would downgrade POST to GET.
// Match the exact released code and adapt only proxied public URLs, leaving direct
// /api/ service URLs unchanged. Also prevent the dashboard's unsolicited registry check.
const adminRequestNeedle = 'a = n.url.includes("?") ? "&" : "?", o = await fetch(`${i}${n.url}${a}lang=${es.language}`, n)';
const adminRequestReplacement = 'uPath = new URL(i, location.origin).pathname !== "/api/" ? n.url.replace(/^([^?]+)(?=\\?|$)/u, p => p.endsWith("/") ? p : p + "/") : n.url, a = uPath.includes("?") ? "&" : "?", o = await fetch(`${i}${uPath}${a}lang=${es.language}`, n)';
const adminVersionNeedle = 'n?.objectId && n?.__version && fetch("https://registry.npmjs.org/@waline/vercel/latest")';
const adminOpenerNeedles = [
  ['window.opener.postMessage(e, "*")', 'window.opener.postMessage(e, window.location.origin)'],
  ['cl(t) && window.opener.postMessage(e, t)', 't === window.location.origin && window.opener.postMessage(e, t)'],
  ['if (!cl(t.origin) || t.source !== window.opener) return;', 'if (t.origin !== window.location.origin || t.source !== window.opener) return;'],
];
if (!vendorAdmin.includes(adminRequestNeedle) || !vendorAdmin.includes(adminVersionNeedle) || adminOpenerNeedles.some(([needle])=>!vendorAdmin.includes(needle))) throw Error('Pinned Waline admin bundle no longer matches integration patch');
let patchedAdmin = vendorAdmin.replace(adminRequestNeedle,adminRequestReplacement).replace(adminVersionNeedle,'false && Promise.resolve({json:async()=>({version:n?.__version})})');
for (const [needle,replacement] of adminOpenerNeedles) patchedAdmin=patchedAdmin.replaceAll(needle,replacement);
patchedAdmin=patchedAdmin.replaceAll('https://waline.js.org/logo.png',serverURL+'/assets/avatar.svg');
// OAuth login popups return from the code exchange without a JWT in any URL.
// Exact targetOrigin protects the opener even if the external provider removed
// document.referrer. Incoming TOKEN messages remain source+origin checked.
const openerPattern=/\}, ll = \(e\) => \{[\s\S]*?\n\}, ul = nl\(/u;
if(!openerPattern.test(patchedAdmin))throw Error('Pinned Waline opener sender not found');
patchedAdmin=patchedAdmin.replace(openerPattern,'}, ll = (e) => { if(window.opener) window.opener.postMessage(e, window.location.origin); }, ul = nl(');
const bootNeedle='await Promise.race([\n\t\tnew Promise((e) => {\n\t\t\tsetTimeout(e, 50);';
const bootReplacement='const chooseAccount=/\\/ui\\/login\\/?$/.test(location.pathname)&&new URLSearchParams(location.search).get("eysnter_choose")==="1"; window.EYSNTER_ACCOUNT_CHOICE=chooseAccount; if(chooseAccount){window.TOKEN=undefined; sessionStorage.removeItem("TOKEN");} let oauthTicket = null; const oauthFlow=/^#oauth-flow=([a-f0-9]{32})$/.exec(location.hash); if(window.EYSNTER_OAUTH_ENABLED && /\\/ui\\/profile\\/?$/.test(location.pathname)&&oauthFlow) { history.replaceState(history.state,"",location.pathname+location.search); try { const r = await fetch(window.serverURL+"oauth/consume/",{method:"POST",credentials:"same-origin",cache:"no-store",headers:{"content-type":"application/json"},body:JSON.stringify({flowId:oauthFlow[1]})}); const j=await r.json(); if(r.ok&&j.errno===0&&typeof j.data?.token==="string")oauthTicket=j.data.token; } catch {} } if(oauthTicket) { localStorage.removeItem("TOKEN"); window.TOKEN=oauthTicket; sessionStorage.setItem("TOKEN",oauthTicket); } else if(!chooseAccount) await Promise.race([\n\t\tnew Promise((e) => {\n\t\t\tsetTimeout(e, 50);';
const bootEnd='}), await ul.dispatch({ type: "user/loadUserInfo" })';
const oldQuery='let t = new URLSearchParams(location.search).get("token");';
const loginURL='oauth?type=${encodeURIComponent(e)}&redirect=${encodeURIComponent(t)}';
const loginHref='href: _(e),';
const oldProfileHref='href: a[e] ? e === "oidc" ? "" : `https://${e}.com/${a[e]}` : `${u}oauth?type=${e}&state=${f}`,';
const noticeTail='className: "more-link",';
if(!patchedAdmin.includes(bootNeedle)||!patchedAdmin.includes(bootEnd)||!patchedAdmin.includes(oldQuery)||!patchedAdmin.includes(loginURL)||!patchedAdmin.includes(loginHref)||!patchedAdmin.includes(oldProfileHref))throw Error('Pinned Waline OAuth admin patch not found');
patchedAdmin=patchedAdmin.replace(bootNeedle,bootReplacement).replace(bootEnd,'}); if(!chooseAccount) await ul.dispatch({ type: "user/loadUserInfo" })')
  .replaceAll(oldQuery,'let t = null;')
  .replaceAll(' ?? d.get("token")','')
  .replace(loginURL,'oauth/?type=${encodeURIComponent(e)}&redirect=${encodeURIComponent(t)}')
  .replace(loginHref,'href: _(e), "aria-label": ({github:"GitHub",weibo:"微博",twitter:"X / Twitter",facebook:"Facebook",qq:"QQ",google:"Google",oidc:"OIDC",huawei:"华为账号"}[e]||e), title: ({weibo:"微博",twitter:"X / Twitter",qq:"QQ",huawei:"华为账号"}[e]||e), rel:"noreferrer",')
  .replace(oldProfileHref,'href: undefined, "aria-disabled": "true", title:"第三方账号绑定暂未开放",');
const socialStart=patchedAdmin.indexOf('className: "social-accounts"');
const iconFallbackStart=patchedAdmin.indexOf('className: "social-accounts"');
const fallbackIndex=patchedAdmin.indexOf('}) : null',iconFallbackStart);
if(iconFallbackStart>=0&&fallbackIndex>iconFallbackStart&&fallbackIndex-iconFallbackStart<2000){
  patchedAdmin=patchedAdmin.slice(0,fallbackIndex)+patchedAdmin.slice(fallbackIndex).replace('}) : null','}) : ({github:"GitHub",weibo:"微博",twitter:"X",facebook:"Facebook",qq:"QQ",google:"Google",oidc:"OIDC",huawei:"华为"}[e]||e)');
}
const noticeIndex=patchedAdmin.indexOf('/* @__PURE__ */ (0, z.jsxs)("p", {\n\t\t\t\t\t\tclassName: "more-link",',socialStart);
if(socialStart<0||noticeIndex<0)throw Error('Pinned Waline OAuth notice position missing');
patchedAdmin=patchedAdmin.slice(0,noticeIndex)+'(window.oauthServices?.length ? (0, z.jsx)("p",{className:"oauth-privacy-notice",style:{fontSize:"12px",lineHeight:1.6,textAlign:"center",opacity:.8},children:'+JSON.stringify(oauth.notice)+'}) : null),\n'+patchedAdmin.slice(noticeIndex);

patchedAdmin=patchedAdmin.replaceAll('token: e ?? window.TOKEN ?? sessionStorage.getItem("TOKEN"),','token: window.TOKEN ?? sessionStorage.getItem("TOKEN") ?? e,')
  .replaceAll('t && e.searchParams.set("token", t), location.href = e.href;','location.href = window.serverURL.replace(/api\\/$/u,"ui/profile/");');
const rememberedTokenNeedle='r ??= localStorage.getItem("TOKEN")';
const passwordLoginNeedle='return s && (window.TOKEN = s, sessionStorage.setItem("TOKEN", s),';
if(!patchedAdmin.includes(rememberedTokenNeedle)||!patchedAdmin.includes(passwordLoginNeedle))throw Error('Pinned Waline account chooser patch not found');
patchedAdmin=patchedAdmin.replace(rememberedTokenNeedle,'r ??= window.EYSNTER_ACCOUNT_CHOICE ? null : localStorage.getItem("TOKEN")').replace(passwordLoginNeedle,'return s && (window.EYSNTER_ACCOUNT_CHOICE && localStorage.removeItem("TOKEN"), window.EYSNTER_ACCOUNT_CHOICE = false, window.TOKEN = s, sessionStorage.setItem("TOKEN", s),');
const adminAsset = Buffer.from(patchedAdmin);
const attempts = new Map();
function rateLimit(req, pathname) {
  if (req.method !== 'POST' || !['/api/user','/api/token','/api/user/password','/user','/token','/user/password'].includes(pathname)) return true;
  const key = pathname.replace(/^\/api/, '');
  const now = Date.now(); let state = attempts.get(key);
  if (!state || now - state.since >= 60000) { state={since:now,count:0}; attempts.set(key,state); }
  state.count++;
  return state.count <= (key === '/token' ? 40 : 12);
}

function safeScript(value){return JSON.stringify(value).replaceAll('<','\\u003c').replaceAll('\u2028','\\u2028').replaceAll('\u2029','\\u2029');}
async function serveDashboard(req,res) {
  // Official account UI, with the catalog injected here instead of making
  // provider fields writable via upstream's generic user API.
  const catalog=await oauth.refreshCatalog();
  const domains=secureDomains.split(',').filter(Boolean);
  const asset=serverURL+'/assets/admin.js?v=account-choice-1';
  const html='<!doctype html><html><head><meta charset="utf-8"><title>Waline Management System</title><meta name="viewport" content="width=device-width,initial-scale=1"><style>.waline-root .waline-brand-copy strong{color:#314b68!important}.waline-root .waline-brand-copy small{color:#536b83!important}.waline-root .oauth-privacy-notice{color:var(--wa-text-soft,#536b83);margin-top:12px} @media(prefers-color-scheme:dark){.waline-root .waline-brand-copy strong{color:#dce8f7!important}.waline-root .waline-brand-copy small{color:#b1c8df!important}} @media(max-width:560px){.waline-root .social-accounts{display:grid!important;grid-template-columns:repeat(4,minmax(0,1fr));gap:10px!important;justify-items:center;max-width:260px;margin-inline:auto!important}.waline-root .social-accounts a{width:44px!important;height:44px!important;min-width:0;border-radius:12px!important}body[data-oauth-count="5"] .waline-root .social-accounts{grid-template-columns:repeat(5,minmax(0,1fr));gap:8px!important;max-width:260px}body[data-oauth-count="4"] .waline-root .social-accounts{grid-template-columns:repeat(4,minmax(0,1fr))}body[data-oauth-count="3"] .waline-root .social-accounts{grid-template-columns:repeat(3,minmax(0,1fr));max-width:190px}body[data-oauth-count="2"] .waline-root .social-accounts{grid-template-columns:repeat(2,minmax(0,1fr));max-width:128px}body[data-oauth-count="1"] .waline-root .social-accounts{grid-template-columns:1fr;max-width:64px}}</style></head><body data-oauth-count="'+catalog.length+'"><script>'+
    'window.SECURE_DOMAINS = '+safeScript(domains)+';window.SITE_URL = '+safeScript(siteURL)+';window.SITE_NAME = '+safeScript(env.SITE_NAME)+';window.recaptchaV3Key = '+safeScript(env.RECAPTCHA_V3_KEY||'')+';window.turnstileKey = '+safeScript(env.TURNSTILE_KEY||'')+';window.oauthServices = '+safeScript(catalog)+';window.EYSNTER_OAUTH_ENABLED = '+safeScript(oauth.enabled)+';window.serverURL = '+safeScript(serverURL+'/api/')+';</script><script src="'+asset.replaceAll('&','&amp;').replaceAll('"','&quot;')+'"></script></body></html>';
  res.writeHead(200,{'content-type':'text/html; charset=UTF-8','cache-control':'no-store','referrer-policy':'no-referrer','x-content-type-options':'nosniff','x-frame-options':'DENY'});
  res.end(req.method==='HEAD'?undefined:html);
}

const server = http.createServer(async (req,res) => {
  const pathname = String(req.url||'').split('?')[0];
  if (pathname === '/healthz') {
    try { await pool.query('SELECT 1'); return json(res,200,{ok:true,version:require('@waline/vercel/package.json').version}); }
    catch { return json(res,503,{ok:false}); }
  }
  if (pathname === '/internal/oauth-disabled' && req.method === 'GET') return json(res,200,{services:[]});
  if (pathname === '/internal/oauth-diagnostics' && req.method === 'GET') { if(!allowedHook(req))return json(res,403,{error:'Forbidden'}); return json(res,200,oauth.diagnostics()); }
  if (pathname === '/internal/ai-check' && req.method === 'POST') {
    if (!allowedHook(req)) return json(res,403,{error:'Forbidden'});
    try {
      const body = await readJson(req);
      if (!safePath(body.path) || !Array.isArray(body.ids) || !body.ids.length || body.ids.length>100 || body.ids.some(id=>!parseId(id))) return json(res,400,{error:'Invalid payload'});
      const items = (await visible(body.ids,body.path)).map(({id,content})=>({id,content}));
      return json(res,200,{items});
    } catch { return json(res,503,{error:'Unavailable'}); }
  }
  if (pathname === '/internal/passport-comment' && req.method === 'POST') {
    if(!passportBridge.secretMatch(req.headers['x-eysnter-passport-bridge']))return json(res,403,{error:'Forbidden'});
    try {
      const result=await passportBridge.create(await readJson(req));
      return json(res,result.code,result.body||{ok:false});
    }catch{return json(res,400,{ok:false});}
  }
  if (pathname.startsWith('/internal/')) return json(res,404,{error:'Not found'});
  if(await oauth.handle(req,res,pathname)) return;
  // Stock Waline's BaseLogic interprets query state as a bearer for all APIs.
  // Only our OAuth callback may ever receive a state value; no query-bearer escape.
  try { if(new URL(req.url,localOrigin).searchParams.has('state')) return json(res,400,{errno:400,errmsg:'Query authentication is not permitted'}); }
  catch {return json(res,400,{errno:400,errmsg:'Invalid request'});}
  const origin = req.headers.origin;
  if (origin && !origins.has(origin)) return json(res,403,{error:'Forbidden origin'});
  if (req.headers.referer) {
    try { if (!origins.has(new URL(req.headers.referer).origin)) return json(res,403,{error:'Forbidden referrer'}); }
    catch { return json(res,403,{error:'Invalid referrer'}); }
  }
  if(/^\/ui(?:\/|$)/.test(pathname) && ['GET','HEAD'].includes(req.method)) return serveDashboard(req,res);
  if(await oauth.protectUserMutation(req,res,pathname)) return;
  if (pathname === '/assets/avatar.svg' && ['GET','HEAD'].includes(req.method)) {
    const avatar = fs.readFileSync(path.join(__dirname,'avatar.svg'));
    res.writeHead(200,{'content-type':'image/svg+xml','content-length':avatar.length,'cache-control':'public,max-age=3600','x-content-type-options':'nosniff'});
    return res.end(req.method==='GET' ? avatar : undefined);
  }
  if (pathname === '/assets/admin.js' && ['GET','HEAD'].includes(req.method)) {
    res.writeHead(200,{'content-type':'application/javascript; charset=UTF-8','content-length':adminAsset.length,'cache-control':'public,max-age=3600','x-content-type-options':'nosniff'});
    return res.end(req.method==='GET' ? adminAsset : undefined);
  }
  if (!rateLimit(req,pathname.replace(/\/$/,''))) return json(res,429,{errno:429,errmsg:'Too many requests'});
  if(req.method==='POST'&&/^(?:\/api)?\/comment(?:\/|$)/.test(pathname)&&!await passportBridge.allowsStockWrite(req))return json(res,403,{errno:403,errmsg:'请登录岛民通行证或现有 Waline 正式账号'});
  // First-ever registration is administrator upstream. Never let an unauthenticated
  // visitor claim it if the database is empty; the local bootstrap utility alone
  // knows the derived proof. A direct DB count is cheap and remains fail-closed.
  if(passportBridge.strict&&req.method==='POST'&&['/api/register','/register'].includes(pathname.replace(/\/$/,'')))return json(res,403,{errno:403,errmsg:'请通过岛民通行证或第三方账号注册'});
  if (req.method==='POST' && ['/api/user','/user'].includes(pathname.replace(/\/$/,''))) {
    try {
      const [[row]]=await pool.query('SELECT COUNT(*) AS total FROM wl_Users');
      if(passportBridge.strict&&Number(row.total)>0)return json(res,403,{errno:403,errmsg:'请通过岛民通行证或第三方账号注册'});
      if(Number(row.total)===0){
        const proof=Buffer.from(String(req.headers['x-eysnter-waline-bootstrap']||''));
        const expected=Buffer.from(bootstrapProof);
        if(proof.length!==expected.length || !crypto.timingSafeEqual(proof,expected)) return json(res,403,{errno:403,errmsg:'Local owner must initialize first'});
      }
    }catch{return json(res,503,{errno:503,errmsg:'Waline unavailable'});}
  }
  // Server-to-server token verification has no browser origin; mark local origin for
  // the official secureDomains check. Browser requests remain explicitly validated.
  if (!req.headers.origin && !req.headers.referer) req.headers.origin=new URL(serverURL).origin;
  try { await upstream(req,res); }
  catch { if (!res.headersSent) json(res,503,{errno:503,errmsg:'Waline unavailable'}); else if (!res.writableEnded) res.end(); }
});
server.requestTimeout=10000;
server.headersTimeout=5000;
server.listen(port,'127.0.0.1',()=>console.log('Waline local service ready: '+localOrigin));
process.on('SIGTERM',()=>server.close(()=>pool.end()));
