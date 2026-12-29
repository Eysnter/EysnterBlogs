'use strict';
// This bridge is called only by the verified blog backend over a configured
// internal origin. A native Waline JWT never leaves this service.
const crypto=require('node:crypto');
const jwt=require('jsonwebtoken');
const validId=value=>typeof value==='number'&&Number.isSafeInteger(value)&&value>0&&value<=4294967295;
const uuid=/^[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}$/i;
const digest=/^[a-f0-9]{64}$/;
const animals=/^\/assets\/island-passport\/avatars\/(rabbit|cat|dog|hamster|hedgehog|bear|fox|raccoon|otter|penguin|frog|sparrow)\.svg$/;
const otherLocalAvatar=/^\/api\/chat\/guest\/avatars\/[1-9][0-9]{0,9}$/;
function validPath(p){return typeof p==='string'&&(['/guestbook/','/friends/'].includes(p)||/^\/posts\/[a-zA-Z0-9_-]{1,120}\/$/.test(p))}
function exactObject(v,allowed){return v&&typeof v==='object'&&!Array.isArray(v)&&Object.keys(v).every(k=>allowed.includes(k))}
function validPublicURL(v){
 if(v===null||v===undefined)return true;
 if(typeof v!=='string'||v.length>255||/[\s\\\x00-\x1f\x7f]/.test(v))return false;
 try{const u=new URL(v);return ['https:','http:'].includes(u.protocol)&&!u.username&&!u.password&&!!u.hostname}
 catch{return false}
}
function validateBody(body){
 if(!exactObject(body,['author','comment']))return null;
 const a=body.author,c=body.comment;
 if(!exactObject(a,['public_id','nickname','avatar_url','website_url','kind','subject_hash','sync_nickname','sync_avatar','sync_website'])||
    typeof a.public_id!=='string'||!uuid.test(a.public_id)||typeof a.nickname!=='string'||!a.nickname.trim()||[...a.nickname].length>40||/[\x00-\x1f\x7f<>]/.test(a.nickname)||
    !['verified_guest','waline','member'].includes(a.kind)||!validPublicURL(a.website_url)||
    (a.kind==='waline'?!digest.test(a.subject_hash||''):a.subject_hash!==undefined))return null;
 for(const field of ['sync_nickname','sync_avatar','sync_website'])if(a[field]!==undefined&&(a.kind!=='waline'||typeof a[field]!=='boolean'))return null;
 if(!exactObject(c,['path','comment','pid','rid','turnstile','recaptchaV3'])||!validPath(c.path)||typeof c.comment!=='string'||!c.comment.trim()||[...c.comment].length>1000||c.comment.includes('\x00'))return null;
 if((c.pid!==undefined||c.rid!==undefined)&&(!validId(c.pid)||!validId(c.rid)))return null;
 for(const field of ['turnstile','recaptchaV3'])if(c[field]!==undefined&&(typeof c[field]!=='string'||c[field].length>2048))return null;
 return {author:a,comment:c};
}
function createPassportBridge({env,pool,localOrigin,fetchImpl=fetch,providerAvatar=()=>null}){
 const secret=String(env.WALINE_PASSPORT_BRIDGE_SECRET||'');
 const enabled=env.WALINE_PASSPORT_BRIDGE_ENABLED==='true'&&Buffer.byteLength(secret)>=32;
 const strict=env.WALINE_PASSPORT_REQUIRED==='true';
 const secretMatch=value=>{const got=Buffer.from(String(value||'')),expected=Buffer.from(secret);return enabled&&got.length===expected.length&&crypto.timingSafeEqual(got,expected)};
 const authorAlias=id=>'passport-'+crypto.createHmac('sha256',secret).update('waline-passport-mail-v1\0'+id).digest('hex')+'@passport.invalid';
 const safeAvatar=value=>typeof value==='string'&&(animals.test(value)||otherLocalAvatar.test(value))?value:(providerAvatar(value)||null);
 let schema;
 // A distinct mapping prevents email-based account merging; no public signup can
 // claim membership by choosing a synthetic email. Every row is allocated only
 // after the trusted backend confirms the stable identity.
 async function ensure(){
  if(!schema)schema=pool.query('CREATE TABLE IF NOT EXISTS wl_PassportIdentity (public_id CHAR(36) CHARACTER SET ascii COLLATE ascii_bin PRIMARY KEY, user_id INT UNSIGNED NOT NULL UNIQUE) ENGINE=InnoDB').catch(e=>{schema=null;throw e});
  await schema;
 }
 async function sourceAccount(a){
  const avatar=safeAvatar(a.avatar_url);
  if(a.kind==='waline'){
   // Existing source mapping stores only a digest of the numeric subject.
   // Do not enumerate or read email, passwords, provider data or tokens.
   const [rows]=await pool.execute("SELECT id,type FROM wl_Users WHERE SHA2(CAST(id AS CHAR),256)=? LIMIT 2",[a.subject_hash]);
   if(rows.length!==1||rows[0].type!=='guest'||!validId(Number(rows[0].id)))return null;
   const id=Number(rows[0].id);
   // Changes made in the passport are authoritative only for those explicitly
   // edited fields; never overwrite unrelated legacy Waline profile details.
   const fields=[],values=[];
   if(a.sync_nickname){fields.push('display_name=?');values.push(a.nickname)}
   if(a.sync_avatar&&avatar){fields.push('avatar=?');values.push(avatar)}
   if(a.sync_website){fields.push('url=?');values.push(a.website_url||null)}
   if(fields.length)await pool.execute('UPDATE wl_Users SET '+fields.join(',')+' WHERE id=? AND type=?',[...values,id,'guest']);
   return id;
  }
  await ensure();
  const db=await pool.getConnection();let committed=false;
  try{
   await db.beginTransaction();
   const [existing]=await db.execute('SELECT p.user_id,u.type FROM wl_PassportIdentity p JOIN wl_Users u ON u.id=p.user_id WHERE p.public_id=? FOR UPDATE',[a.public_id]);
   let id;
   if(existing.length===1){
    if(existing[0].type!=='guest')return null;
    id=Number(existing[0].user_id);
    await db.execute('UPDATE wl_Users SET display_name=?,url=?,avatar=? WHERE id=? AND type=?',[a.nickname,a.website_url||null,avatar,id,'guest']);
   }else{
    const alias=authorAlias(a.public_id);
    const [insert]=await db.execute('INSERT INTO wl_Users (display_name,email,password,type,url,avatar) VALUES (?,?,?,?,?,?)',[a.nickname,alias,'passport-only$'+crypto.randomBytes(32).toString('hex'),'guest',a.website_url||null,avatar]);
    id=Number(insert.insertId);if(!validId(id))throw Error('invalid passport account');
    await db.execute('INSERT INTO wl_PassportIdentity (public_id,user_id) VALUES (?,?)',[a.public_id,id]);
   }
   if(!validId(id))return null;
   await db.commit();committed=true;return id;
  }finally{if(!committed)try{await db.rollback()}catch{}db.release()}
 }
 async function replyAllowed(c){
  if(c.pid===undefined)return true;
  const [rows]=await pool.execute('SELECT id,rid,pid FROM wl_Comment WHERE id IN (?,?) AND BINARY url=BINARY ? AND status=?',[c.pid,c.rid,c.path,'approved']);
  const parent=rows.find(r=>Number(r.id)===c.pid),root=rows.find(r=>Number(r.id)===c.rid);
  return !!parent&&!!root&&!root.rid&&!root.pid&&(parent===root||Number(parent.rid)===c.rid);
 }
 async function create(body){
  if(!enabled)return {code:503};
  const parsed=validateBody(body);if(!parsed)return {code:400};
  const a=parsed.author,c=parsed.comment;
  try{
   if(!await replyAllowed(c))return {code:400};
   const id=await sourceAccount(a);if(!id)return {code:403};
   const token=jwt.sign(String(id),env.JWT_TOKEN,{algorithm:'HS256'});
   const payload={url:c.path,comment:c.comment,nick:a.nickname,mail:authorAlias(a.public_id),link:a.website_url||'',...(c.pid?{pid:c.pid,rid:c.rid}:{}),...(c.turnstile?{turnstile:c.turnstile}:{}),...(c.recaptchaV3?{recaptchaV3:c.recaptchaV3}:{})};
   const response=await fetchImpl(localOrigin+'/api/comment',{method:'POST',headers:{authorization:'Bearer '+token,'content-type':'application/json',origin:localOrigin},body:JSON.stringify(payload),redirect:'error',signal:AbortSignal.timeout(7000)});
   if(!response.ok)return {code:[400,403,409,429].includes(response.status)?response.status:503};
   const reader=response.body?.getReader();if(!reader)return {code:503};
   let size=0;const chunks=[];
   try{while(true){const v=await reader.read();if(v.done)break;size+=v.value.length;if(size>65536){await reader.cancel();return {code:503}}chunks.push(Buffer.from(v.value))}}finally{reader.releaseLock()}
   const data=JSON.parse(Buffer.concat(chunks).toString('utf8'));
   if(data?.errno!==0)return {code:[400,403,409,429].includes(Number(data?.errno))?Number(data.errno):400};
   const saved=data.data?.comment||data.data;
   const comment_id=Number(saved?.objectId);
   return {code:200,body:{ok:true,comment_id:validId(comment_id)?comment_id:null,status:['approved','waiting','spam'].includes(saved?.status)?saved.status:null}};
  }catch{return {code:503}}
 }
 // Strict mode preserves official authenticated Waline users but blocks direct
 // anonymous writes (including invalid bearer tokens) from bypassing verification.
 async function allowsStockWrite(req){
  if(!strict)return true;
  const auth=String(req.headers.authorization||'');
  if(!auth.startsWith('Bearer ')||auth.length>4096)return false;
  try{
   const id=jwt.verify(auth.slice(7),env.JWT_TOKEN,{algorithms:['HS256']});
   if(typeof id!=='string'||!/^[1-9]\d{0,9}$/.test(id)||!validId(Number(id)))return false;
   const [rows]=await pool.execute('SELECT id,type FROM wl_Users WHERE id=? LIMIT 1',[id]);
   return rows.length===1&&['guest','administrator'].includes(rows[0].type);
  }catch{return false}
 }
 return {enabled,strict,secretMatch,create,allowsStockWrite};
}
module.exports={createPassportBridge,validateBody};
