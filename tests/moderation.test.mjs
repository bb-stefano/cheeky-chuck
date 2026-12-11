import {test} from 'node:test';
import assert from 'node:assert/strict';
import {existsSync} from 'node:fs';
import {join} from 'node:path';
import {makeApp,post,register} from './helpers.mjs';
import {heldDir,reviewSig,reportLimit} from '../server/moderation.mjs';

const JPEG=Buffer.from([0xFF,0xD8,0xFF,0xE0,0,0x10,0x4A,0x46,0x49,0x46,0,1,1,0,0,1,0,1,0,0,0xFF,0xD9]).toString('base64');
const get=(app,path)=>app.handle(new Request('http://x'+path),'1.1.1.1');
const act=(app,path,action)=>app.handle(new Request('http://x'+path,{method:'POST',headers:{'Content-Type':'application/x-www-form-urlencoded'},body:`action=${action}`}),'1.1.1.1');
let ipN=0;
const nextIp=()=>`7.${ipN>>16&255}.${ipN>>8&255}.${ipN++&255}`;
async function photo(app,token,comment='hi'){
 return (await (await post(app,'/api/photo',{image:JPEG,comment,to:`f${ipN}@example.com`,lang:'en'},{token,ip:nextIp()})).json()).id;
}
const report=(app,body,ip=nextIp())=>post(app,'/api/report',body,{ip});
const review=id=>`/api/moderate?photo=${id}&sig=${reviewSig(id,'test')}`;

test('a report hides the photo, holds its file and mails the moderator once',async()=>{
 const {app,photosDir,sent}=makeApp(),token=await register(app),id=await photo(app,token,'look'),other=await photo(app,token);
 sent.length=0;
 const r=await report(app,{id,reason:'hate',note:'  rude <b>  '});
 assert.equal(r.status,200);assert.deepEqual(await r.json(),{ok:true});
 assert.deepEqual((await (await get(app,'/api/gallery')).json()).map(p=>p.id),[other]);
 assert.equal((await get(app,`/api/gallery?id=${id}`)).status,404);
 assert.ok(!existsSync(join(photosDir,`${id}.jpg`)));
 assert.ok(existsSync(join(heldDir(photosDir,{}),`${id}.jpg`)));
 assert.equal(sent.length,1);
 assert.equal(sent[0].to,'contact@jocogiant.com');
 assert.match(sent[0].subject,/photo \d+ reported \(Hate or harassment\)/);
 assert.ok(sent[0].text.includes(`https://cc.test${review(id)}`));
 assert.ok(sent[0].text.includes('"rude <b>"'));assert.ok(!sent[0].html.includes('<b>'));
 // a second report of a hidden photo is recorded and answered the same, without another mail
 assert.equal((await report(app,{id,reason:'spam'})).status,200);
 assert.equal(sent.length,1);
});

test('bad reports',async()=>{
 const {app}=makeApp(),token=await register(app),id=await photo(app,token);
 assert.equal((await report(app,{id:'1'})).status,400);
 assert.equal((await report(app,{})).status,400);
 assert.equal((await report(app,{id:999})).status,404);
 const r=await report(app,{id,reason:'nonsense'});   // unknown reasons count as "other"
 assert.equal(r.status,200);
 const ip='8.8.8.8';
 for(let i=0;i<reportLimit;i++)assert.equal((await report(app,{id},ip)).status,200);
 assert.equal((await report(app,{id},ip)).status,429);
});

test('the review page shows the photo and its reports; a GET changes nothing',async()=>{
 const {app,db}=makeApp(),token=await register(app),id=await photo(app,token,'<script>x</script>');
 await report(app,{id,reason:'personal',note:'my <i>address</i>'});
 const r=await get(app,review(id)),html=await r.text();
 assert.equal(r.headers.get('cache-control'),'no-store');
 assert.ok(html.includes('data:image/jpeg;base64,'));assert.ok(html.includes('Personal information'));
 assert.ok(html.includes('&lt;script&gt;'));assert.ok(!html.includes('<script>'));assert.ok(!html.includes('<i>'));
 assert.equal((await db.prepare('SELECT hidden FROM photos WHERE id=?').bind(id).first()).hidden,1);
 assert.match(await (await get(app,`/api/moderate?photo=${id}&sig=nope`)).text(),/not valid/);
 assert.match(await (await get(app,`/api/moderate?photo=${id+1}&sig=${reviewSig(id,'test')}`)).text(),/not valid/);
});

test('restore puts the photo back; delete removes it and its file',async()=>{
 const {app,db,photosDir}=makeApp(),token=await register(app),a=await photo(app,token),b=await photo(app,token);
 await report(app,{id:a});await report(app,{id:b});
 await act(app,review(a),'restore');
 assert.deepEqual((await (await get(app,'/api/gallery')).json()).map(p=>p.id),[a]);
 assert.ok(existsSync(join(photosDir,`${a}.jpg`)));
 assert.equal((await act(app,`/api/moderate?photo=${b}&sig=bad`,'delete')).status,200);   // a bad link does nothing
 assert.ok(await db.prepare('SELECT 1 AS x FROM photos WHERE id=?').bind(b).first());
 await act(app,review(b),'delete');
 assert.equal(await db.prepare('SELECT 1 AS x FROM photos WHERE id=?').bind(b).first(),null);
 assert.ok(!existsSync(join(heldDir(photosDir,{}),`${b}.jpg`)));
 assert.match(await (await get(app,review(b))).text(),/has been deleted/);
});

test('deleting an account also removes its held photos',async()=>{
 const {app,photosDir}=makeApp(),token=await register(app,'held@example.com'),id=await photo(app,token);
 await report(app,{id});
 const r=await post(app,'/api/account',{action:'delete',password:'eightchars'},{token,origin:'app://cheekychuck'});
 assert.equal((await r.json()).deleted,true);
 assert.ok(!existsSync(join(heldDir(photosDir,{}),`${id}.jpg`)));
});
