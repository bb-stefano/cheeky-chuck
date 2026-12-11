// Reports and moderation of the public gallery (App Store guideline 1.2: user content needs a way to report it and
// a quick response). Anyone viewing the gallery can report a photo: it is hidden at once, its file leaves the public
// photos directory for the held one, and the moderator gets an email with a signed link to a review page, where the
// photo can be restored or deleted. Blocking a player is done in the viewer's browser (site/gallery.js), by the
// opaque author key the gallery gives each photo.
import {createHash,createHmac,timingSafeEqual} from 'node:crypto';
import {existsSync,mkdirSync,readFileSync,renameSync,rmSync} from 'node:fs';
import {join,resolve} from 'node:path';

export const REASONS={sexual:'Sexual content',violence:'Violence',hate:'Hate or harassment',personal:'Personal information',spam:'Spam',other:'Something else'};
export const reportLimit=20;   // reports per IP per day
const DAY=86400e3;
const json=(body,status=200)=>Response.json(body,{status,headers:{'Cache-Control':'no-store'}});
const esc=s=>String(s).replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const sha=s=>createHash('sha256').update(String(s)).digest('hex');

// Held photos live beside the public directory, never under it, so Caddy cannot serve them.
export const heldDir=(photosDir,env)=>env.CC_HELD||`${resolve(photosDir)}-held`;
// A photo's author as the gallery shows it: stable per account, and says nothing about who it is.
export const authorKey=(account,secret)=>createHmac('sha256',secret).update(`author:${account}`).digest('base64url').slice(0,16);
export const reviewSig=(id,secret)=>createHmac('sha256',secret).update(`moderate:${id}`).digest('base64url');
const sigOk=(id,sig,secret)=>{const want=Buffer.from(reviewSig(id,secret)),got=Buffer.from(String(sig??''));return want.length===got.length&&timingSafeEqual(want,got);};
export const reviewUrl=(id,env)=>`${env.CC_PUBLIC_URL}/api/moderate?photo=${id}&sig=${reviewSig(id,env.CC_SECRET)}`;

// ponytail: reports per IP held in memory (one server process), like the photo limit in photos.mjs.
const byIp=new Map();
function ipBlocked(ip,now){
 const a=byIp.get(ip);
 if(!a||now-a.since>=DAY){if(byIp.size>50000)byIp.clear();byIp.set(ip,{since:now,n:1});return false;}
 return ++a.n>reportLimit;
}

// Moves a photo's file between the public and the held directory; a missing file is logged, not fatal.
function move(id,from,to){
 try{mkdirSync(to,{recursive:true});renameSync(join(from,`${id}.jpg`),join(to,`${id}.jpg`));}
 catch(e){if(e?.code!=='ENOENT')console.error('photo move failed',e?.code);}
}

// POST /api/report {id, reason, note}: always answers ok for a photo that exists, hidden or not, so a report
// says nothing about other reports. The moderator is mailed once per hiding.
export async function report({db,body,ip,now,photosDir,mailer,env}){
 const id=Number.isSafeInteger(body?.id)&&body.id>0?body.id:null;
 if(id===null)return json({error:'Invalid request.'},400);
 const reason=Object.hasOwn(REASONS,body?.reason)?body.reason:'other',note=typeof body?.note==='string'?body.note.trim().slice(0,300):'';
 if(ipBlocked(ip,now))return json({error:'You have sent enough reports for today. Please write to contact@jocogiant.com.'},429);
 const p=await db.prepare('SELECT id, comment, hidden FROM photos WHERE id=?').bind(id).first();
 if(!p)return json({error:'Not found'},404);
 await db.prepare('INSERT INTO reports(photo,reason,note,ip_hash,created) VALUES(?,?,?,?,?)').bind(id,reason,note,sha(`${env.CC_SECRET}:${ip}`),now).run();
 if(!p.hidden){
  await db.prepare('UPDATE photos SET hidden=1 WHERE id=?').bind(id).run();
  move(id,photosDir,heldDir(photosDir,env));
  const url=reviewUrl(id,env),to=env.CC_MODERATOR||'contact@jocogiant.com';
  const text=`A player reported photo ${id} in the Cheeky Chuck gallery. It is hidden until you restore it.\n\nReason: ${REASONS[reason]}\n${note?`Note: "${note}"\n`:''}Comment on the photo: ${p.comment?`"${p.comment}"`:'(none)'}\n\nReview it (restore or delete): ${url}\n`;
  try{await mailer.send({to,subject:`Cheeky Chuck: photo ${id} reported (${REASONS[reason]})`,text,html:`<pre style="font:15px/1.4 sans-serif;white-space:pre-wrap">${esc(text)}</pre><p><a href="${esc(url)}">Review the photo</a></p>`,url});}
  catch(e){console.error('report mail failed',e?.code,e?.responseCode);}
 }
 return json({ok:true});
}

function page(title,body){
 return new Response(`<!doctype html><html lang="en"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><meta name="robots" content="noindex"><title>${esc(title)}</title>
<style>body{font:16px/1.45 system-ui,sans-serif;max-width:560px;margin:24px auto;padding:0 16px;background:#0b1030;color:#eef}img{max-width:100%;border-radius:8px}button{font:inherit;padding:10px 22px;margin:6px 8px 6px 0;border-radius:99px;border:0;cursor:pointer}.restore{background:#8f8}.delete{background:#f88}li{margin:4px 0}</style>
<h1>${esc(title)}</h1>${body}</html>`,{headers:{'Content-Type':'text/html; charset=utf-8','Cache-Control':'no-store','X-Robots-Tag':'noindex'}});
}

// GET /api/moderate?photo=&sig=: the review page (a GET never changes anything: mail scanners open links).
// POST, same URL, form field action=restore|delete: does it.
export async function moderate({req,db,photosDir,env}){
 const url=new URL(req.url),id=/^\d+$/.test(url.searchParams.get('photo')??'')?Number(url.searchParams.get('photo')):null;
 if(id===null||!sigOk(id,url.searchParams.get('sig'),env.CC_SECRET))return page('Link not valid','<p>This review link is not valid.</p>');
 const p=await db.prepare('SELECT id, comment, created, hidden FROM photos WHERE id=?').bind(id).first();
 if(!p)return page(`Photo ${id}`,'<p>This photo has been deleted.</p>');
 const held=heldDir(photosDir,env);
 if(req.method==='POST'){
  const action=new URLSearchParams(await req.text()).get('action');
  if(action==='restore'){
   await db.prepare('UPDATE photos SET hidden=0 WHERE id=?').bind(id).run();
   move(id,held,photosDir);
   return page(`Photo ${id} restored`,`<p>It is back in the <a href="${esc(env.CC_PUBLIC_URL)}/gallery?id=${id}" style="color:#9cf">gallery</a>.</p>`);
  }
  if(action==='delete'){
   await db.prepare('DELETE FROM photos WHERE id=?').bind(id).run();
   for(const dir of [held,photosDir])try{rmSync(join(dir,`${id}.jpg`),{force:true});}catch(e){console.error('photo file removal failed',e?.code);}
   return page(`Photo ${id} deleted`,'<p>The photo and its file are gone. Its reports are kept.</p>');
  }
  return page('Nothing done','<p>Unknown action.</p>');
 }
 const file=[join(held,`${id}.jpg`),join(photosDir,`${id}.jpg`)].find(f=>existsSync(f));
 const img=file?`<p><img alt="Photo ${id}" src="data:image/jpeg;base64,${readFileSync(file).toString('base64')}"></p>`:'<p>(The file is missing.)</p>';
 const {results}=await db.prepare('SELECT reason, note, created FROM reports WHERE photo=? ORDER BY id').bind(id).all();
 const reports=results.map(r=>`<li>${esc(new Date(r.created).toISOString().slice(0,16).replace('T',' '))} UTC: ${esc(REASONS[r.reason]??r.reason)}${r.note?` — “${esc(r.note)}”`:''}</li>`).join('');
 return page(`Photo ${id}: ${p.hidden?'hidden':'in the gallery'}`,`${img}<p>Comment: ${p.comment?`“${esc(p.comment)}”`:'(none)'}</p><h2>Reports</h2><ul>${reports||'<li>None</li>'}</ul>
<form method="post"><button class="restore" name="action" value="restore">Restore to the gallery</button><button class="delete" name="action" value="delete">Delete for good</button></form>`);
}
