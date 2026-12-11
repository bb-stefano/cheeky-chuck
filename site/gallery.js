// The players' photo gallery. /gallery lists photos newest first, with a "More" button for older ones;
// /gallery?id=N shows one photo (the link in the mail). User text only ever goes in via textContent.
// Under each photo: Report, which hides it at once while it is reviewed (server/moderation.mjs), and "Hide this
// player", which hides every photo with that author key in this browser (localStorage), with a link to undo it.
const PAGE=24;
const list=document.getElementById('photos'),status=document.getElementById('status');
const more=document.getElementById('more'),back=document.getElementById('back');
const dialog=document.getElementById('report'),form=dialog.querySelector('form'),hiddenNote=document.getElementById('hidden-players');

const BLOCKED='cc-hidden-players';
const blocked=new Set((()=>{try{return JSON.parse(localStorage.getItem(BLOCKED))||[];}catch{return [];}})());
function saveBlocked(){try{localStorage.setItem(BLOCKED,JSON.stringify([...blocked]));}catch{}showHiddenNote();}
function showHiddenNote(){
 hiddenNote.hidden=!blocked.size;
 hiddenNote.querySelector('span').textContent=blocked.size===1?"You've hidden 1 player's photos.":`You've hidden ${blocked.size} players' photos.`;
}

function el(tag,text){const e=document.createElement(tag);if(text!=null)e.textContent=text;return e;}

function figure(p,lazy){
 const f=el('figure'),frame=el('div'),img=el('img'),cap=el('figcaption');
 f.className='photo';frame.className='frame';f.dataset.by=p.by;
 img.src=p.url;img.alt=p.comment?'Cheeky Chuck photo: '+p.comment:'A Cheeky Chuck photo';
 if(lazy)img.loading='lazy';
 frame.append(img);
 if(p.comment)cap.append(el('q',p.comment));
 const d=new Date(p.created),t=el('time',d.toLocaleDateString(undefined,{year:'numeric',month:'long',day:'numeric'}));
 t.dateTime=d.toISOString();cap.append(t);
 const acts=el('div'),rep=el('button','Report'),hide=el('button','Hide this player');
 acts.className='actions';rep.type=hide.type='button';rep.className=hide.className='link';
 rep.addEventListener('click',()=>openReport(p.id,f));
 hide.addEventListener('click',()=>{
  blocked.add(p.by);saveBlocked();
  for(const x of [...list.children])if(x.dataset.by===p.by)x.remove();
  status.textContent="This player's photos are hidden.";
 });
 acts.append(rep,hide);cap.append(acts);
 f.append(frame,cap);return f;
}

let reporting=null;
function openReport(id,fig){reporting={id,fig};form.reset();dialog.querySelector('.error').textContent='';dialog.showModal();}
form.addEventListener('submit',async e=>{
 if(e.submitter?.value==='cancel')return;   // method="dialog": the dialog closes by itself
 e.preventDefault();
 const send=form.querySelector('[value=send]'),err=dialog.querySelector('.error'),data=new FormData(form);
 send.disabled=true;err.textContent='';
 try{
  const r=await fetch('/api/report',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({id:reporting.id,reason:data.get('reason'),note:data.get('note')||''})});
  if(!r.ok&&r.status!==404){const j=await r.json().catch(()=>({}));throw new Error(j.error||'');}   // 404: already removed
  reporting.fig.remove();dialog.close();
  status.textContent='Thank you. The photo is hidden while we review it.';
 }catch(x){err.textContent=x.message||"Couldn't send the report. Please try again, or write to contact@jocogiant.com.";}
 send.disabled=false;
});

async function getJSON(url){const r=await fetch(url);if(r.status===404)return null;if(!r.ok)throw new Error('HTTP '+r.status);return r.json();}

async function showOne(id){
 back.hidden=false;list.classList.add('single');
 const p=/^\d+$/.test(id)?await getJSON('/api/gallery?id='+id):null;
 if(!p){status.textContent="Sorry, we can't find that photo. It may have been removed.";return;}
 if(blocked.has(p.by)){status.textContent="This photo is from a player you've hidden.";return;}
 status.textContent='';list.append(figure(p,false));
 if(p.comment)document.title='“'+p.comment+'” – Cheeky Chuck';
}

let last=null;
async function showPage(){
 more.disabled=true;
 const page=await getJSON('/api/gallery?limit='+PAGE+(last?'&before='+last:''));
 for(const p of page)if(!blocked.has(p.by))list.append(figure(p,true));
 if(page.length)last=page.at(-1).id;
 status.textContent=list.children.length?'':page.length?'':'No photos yet. Take one in the game and it will show up here!';
 more.hidden=page.length<PAGE;more.disabled=false;
}

more.addEventListener('click',()=>showPage().catch(fail));
function fail(){status.textContent="Couldn't load the photos. Please try again later.";more.disabled=false;}
hiddenNote.querySelector('button').addEventListener('click',()=>{blocked.clear();saveBlocked();location.reload();});
showHiddenNote();

const id=new URLSearchParams(location.search).get('id');
(id!==null?showOne(id):showPage()).catch(fail);
