'use strict';
const C = window.TIMS_CONFIG;
const $app = document.getElementById('app');
let session = load(), me = null, profile = null;

/* ---------- helpers ---------- */
function load(){ try{ return JSON.parse(localStorage.getItem('tims_session')) }catch{ return null } }
function save(s){ session=s; try{ s?localStorage.setItem('tims_session',JSON.stringify(s)):localStorage.removeItem('tims_session') }catch{} }
function h(tag, attrs, ...kids){
  const e=document.createElement(tag);
  for(const [k,v] of Object.entries(attrs||{})){
    if(v==null||v===false) continue;
    if(k.startsWith('on')) e.addEventListener(k.slice(2),v);
    else if(k==='class') e.className=v;
    else if(k==='value') e.dataset.v=v;
    else e.setAttribute(k,v===true?'':v);
  }
  e.append(...kids.flat(9).filter(x=>x!=null&&x!==false));
  if(attrs&&attrs.value!=null) e.value=attrs.value;
  return e;
}
let tt;
function toast(msg,err){ const t=document.getElementById('toast'); t.textContent=msg; t.className=err?'err':''; t.style.display='block'; clearTimeout(tt); tt=setTimeout(()=>t.style.display='none',err?7000:3000) }
const fail = e => { console.error(e); toast(e.message||String(e),true) };
const money = n => C.currency+' '+Number(n||0).toLocaleString('en-US',{maximumFractionDigits:2});
const today = () => { const d=new Date(); return new Date(d-d.getTimezoneOffset()*6e4).toISOString().slice(0,10) };
const nice = s => s.replace(/_id$/,'').replace(/_/g,' ').replace(/\bref\b/,'reference').replace(/\bno\b/,'number').replace(/^./,c=>c.toUpperCase());
const can = (mod,act='view') => !!(me && (me.super || me.perms?.[mod]?.[act]));

async function api(path,{method='GET',body,headers={},raw}={},retry=true){
  const res = await fetch(C.url+path,{method,headers:{apikey:C.key,...(session?{Authorization:'Bearer '+session.access_token}:{}),
    ...(body&&!(body instanceof Blob)?{'Content-Type':'application/json'}:{}),...headers},
    body: body instanceof Blob ? body : body?JSON.stringify(body):undefined});
  if(res.status===401 && retry && session?.refresh_token && !path.startsWith('/auth/v1/token')){
    if(await refresh()) return api(path,{method,body,headers,raw},false);
  }
  if(!res.ok){ let j={}; try{j=await res.json()}catch{}
    let m=j.message||j.msg||j.error_description||j.error||res.statusText;
    // Storage reports an expired session as 400, not 401: renew it and try once more.
    if(retry && session?.refresh_token && !path.startsWith('/auth/v1/token') && /"exp" claim|jwt expired/i.test(m)){
      if(await refresh()) return api(path,{method,body,headers,raw},false);
    }
    if(j.code==='23505') m='That record already exists.';
    if(j.code==='23503') m='This record is linked to other records, so it cannot be removed or the link is invalid.';
    if(j.code==='42501') m='You do not have permission for this action.';
    throw new Error(m) }
  if(raw) return res.blob();
  const t=await res.text(); return t?JSON.parse(t):null;
}
async function refresh(){
  try{ const s=await api('/auth/v1/token?grant_type=refresh_token',{method:'POST',body:{refresh_token:session.refresh_token}},false); save(s); return true }
  catch{ save(null); me=null; authScreen(); return false }
}
const rpc = (fn,body={}) => api('/rest/v1/rpc/'+fn,{method:'POST',body});
async function all(table,query=''){
  const out=[]; for(let from=0;;from+=1000){
    const page=await api(`/rest/v1/${table}?select=*${query?'&'+query:''}`,{headers:{Range:`${from}-${from+999}`,'Range-Unit':'items'}});
    out.push(...page); if(page.length<1000) return out }
}
const insert = (t,row) => api('/rest/v1/'+t,{method:'POST',body:row,headers:{Prefer:'return=representation'}});
async function update(t,q,row){ const r=await api(`/rest/v1/${t}?${q}`,{method:'PATCH',body:row,headers:{Prefer:'return=representation'}}); if(!r.length) throw new Error('You do not have permission to change this record.'); return r }
async function remove(t,q){ const r=await api(`/rest/v1/${t}?${q}`,{method:'DELETE',headers:{Prefer:'return=representation'}}); if(!r.length) throw new Error('You do not have permission to delete this record.') }

/* ---------- files ---------- */
async function upload(perm,file){
  if(file.size>10485760) throw new Error(file.name+' is larger than 10 MB');
  const path=`${perm}/${session.user.id}/${Date.now()}-${file.name.replace(/[^\w.\-]+/g,'_')}`;
  await api('/storage/v1/object/tims/'+path,{method:'POST',body:file,headers:{'Content-Type':file.type||'application/octet-stream'}});
  return path;
}
const PICTURES=['photo','photos'];
const cloudBase=()=>`https://res.cloudinary.com/${C.cloudinary?.cloud}/`;
async function uploadPicture(file){
  if(!file.type.startsWith('image/')) throw new Error(file.name+' is not a picture');
  if(file.size>10485760) throw new Error(file.name+' is larger than 10 MB');
  const body=new FormData(); body.append('file',file); body.append('upload_preset',C.cloudinary.preset);
  const res=await fetch(`https://api.cloudinary.com/v1_1/${C.cloudinary.cloud}/image/upload`,{method:'POST',body});
  const j=await res.json().catch(()=>({}));
  if(!res.ok) throw new Error('Picture upload failed: '+(j.error?.message||res.statusText));
  return j.secure_url;
}
async function openFile(path){
  try{ const b=await api('/storage/v1/object/authenticated/tims/'+path.split('/').map(encodeURIComponent).join('/'),{raw:true});
    const a=h('a',{href:URL.createObjectURL(b),download:path.split('/').pop().replace(/^\d+-/,'')}); document.body.append(a); a.click(); a.remove() }
  catch(e){ fail(e) }
}
const fileLinks = v => (v||'').split('\n').filter(Boolean).map(p=>p.startsWith(cloudBase())
  ? h('a',{href:p,target:'_blank',rel:'noopener'},h('img',{src:p.replace('/upload/','/upload/c_limit,w_160,h_160,q_auto,f_auto/'),alt:'Picture',style:'max-width:80px;max-height:80px;margin:4px;border-radius:8px'}))
  : h('div',{},h('button',{class:'link',type:'button',onclick:()=>openFile(p)},p.split('/').pop().replace(/^\d+-/,''))));

/* ---------- install as a phone app ---------- */
let installPrompt=null;
const installed=()=>matchMedia('(display-mode: standalone)').matches||navigator.standalone===true;
window.addEventListener('beforeinstallprompt',e=>{ e.preventDefault(); installPrompt=e });
window.addEventListener('appinstalled',()=>{ installPrompt=null; document.querySelectorAll('.install').forEach(b=>b.remove()); toast('App installed. Open it from your home screen.') });
if('serviceWorker' in navigator) navigator.serviceWorker.register('sw.js').catch(console.error);
async function install(){
  if(installPrompt){ const p=installPrompt; installPrompt=null; p.prompt(); await p.userChoice; return }
  const d=modal('Download the Terraviva app',h('div',{},
    h('h3',{},'Android (Chrome)'),h('p',{},'Tap the ⋮ menu, then "Install app" or "Add to Home screen".'),
    h('h3',{},'iPhone / iPad (Safari)'),h('p',{},'Tap the Share button, then "Add to Home Screen".'),
    h('h3',{},'Computer (Chrome or Edge)'),h('p',{},'Click the install icon at the right of the address bar.'),
    h('p',{},h('small',{},'If you opened this link inside WhatsApp or another app, first choose "Open in browser".')),
    h('div',{class:'actions'},h('button',{class:'primary',onclick:()=>d.close()},'Close'))));
}
const installButton=()=>installed()?null:h('button',{type:'button',class:'good install',onclick:install},'⬇ Download app');

/* a password box with an eye to show what is being typed */
const EYE='<svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" stroke-width="2" aria-hidden="true"><path d="M1 12s4-7 11-7 11 7 11 7-4 7-11 7S1 12 1 12z"/><circle cx="12" cy="12" r="3"/>';
function withEye(input){
  const b=h('button',{type:'button',class:'eye'});
  const paint=()=>{ const shown=input.type==='text'; b.innerHTML=EYE+(shown?'<path d="M3 3l18 18"/>':'')+'</svg>'; b.setAttribute('aria-label',shown?'Hide password':'Show password'); b.setAttribute('aria-pressed',shown) };
  b.onclick=()=>{ input.type=input.type==='password'?'text':'password'; paint(); input.focus() };
  paint(); return h('span',{class:'pw'},input,b);
}

function changePassword(){
  const a=h('input',{type:'password',minlength:8,required:true,autocomplete:'new-password'}), b=h('input',{type:'password',minlength:8,required:true,autocomplete:'new-password'});
  const f=h('form',{onsubmit:async e=>{ e.preventDefault();
      if(a.value!==b.value) return toast('The two passwords do not match',true);
      try{ await api('/auth/v1/user',{method:'PUT',body:{password:a.value}}); d.close(); toast('Password changed') }catch(err){ fail(err) } }},
    h('label',{},'New password (at least 8 characters)',withEye(a)), h('label',{},'Repeat new password',withEye(b)),
    h('div',{class:'actions'},h('button',{type:'button',onclick:()=>d.close()},'Cancel'),h('button',{class:'primary'},'Change password')));
  const d=modal('Change password',f);
}

/* ---------- financial year: 1 July to 30 June ---------- */
function financialYear(back=0){
  const n=new Date(), y=(n.getMonth()>=6?n.getFullYear():n.getFullYear()-1)-back;
  return {label:`Financial year ${y}/${y+1}`, from:`${y}-07-01`, to:`${y+1}-06-30`};
}

/* ---------- field metadata and references ---------- */
function fieldsOf(m){ return m.fields.map(([k,label,type='text'])=>({key:k.replace('*',''),req:k.endsWith('*'),label,type:Array.isArray(type)?'select':type.split(':')[0],opts:Array.isArray(type)?type:null,src:!Array.isArray(type)&&type.split(':')[1]})) }
const refLabel = {members:r=>`${r.full_name} (${r.member_no})`,employees:r=>r.full_name,departments:r=>r.name,projects:r=>r.name,
  charge_balances:r=>`${r.member_name} · ${r.category} ${r.period} · balance ${money(r.balance)}`};
async function refs(fields){
  const out={};
  await Promise.all(fields.filter(f=>f.type==='ref'||f.type==='lookup').map(async f=>{
    if(f.type==='lookup') out[f.key]=(await all('lookups',`kind=eq.${f.src}&order=name`)).map(r=>[r.name,r.name]);
    else if(f.src==='employees') out[f.key]=(await rpc('staff_directory')).map(r=>[r.id,r.full_name]);
    else out[f.key]=(await all(f.src,f.src==='charge_balances'?'order=member_name':'')).map(r=>[r.id,refLabel[f.src](r),r]);
  }));
  return out;
}

/* ---------- form dialog ---------- */
function modal(title, content){
  const d=h('dialog',{},h('div',{class:'in'},h('h2',{},title),content));
  d.addEventListener('close',()=>{d.remove();document.body.classList.remove('printing')});
  document.body.append(d); d.showModal(); return d;
}
async function form({title,fields,row={},perm,onSave,buttons}){
  const R=await refs(fields), inputs={};
  const grid=h('div',{class:'grid'},fields.map(f=>{
    let v=row[f.key] ?? (f.type==='date'&&f.req&&!row.id?today():f.key==='weight'?1:f.key==='quantity'?1:f.key==='year'&&!row.id?new Date().getFullYear():'');
    let el;
    if(f.type==='select'||f.type==='ref'||f.type==='lookup'){
      const opts=f.type==='select'?f.opts.map(o=>[o,o]):R[f.key];
      // never silently drop a saved value the current user cannot list
      if(row[f.key] && !opts.some(o=>o[0]===row[f.key])) opts.push([row[f.key], f.type==='ref'?'(current)':row[f.key]]);
      el=h('select',{required:f.req},h('option',{value:''},'— select —'),opts.map(([val,l])=>h('option',{value:val},l)));
      el.value = v || (f.type==='select'&&!row.id?f.opts[0]:'');
    } else if(f.type==='area'){ el=h('textarea',{required:f.req}); el.value=v }
    else if(f.type==='bool'){ el=h('input',{type:'checkbox'}); el.checked=!!(row[f.key] ?? f.key==='active') }
    else if(f.type==='file'){ el=h('input',{type:'file',multiple:f.key!=='photo',accept:C.cloudinary&&PICTURES.includes(f.key)?'image/*':null}) }
    else { el=h('input',{type:f.type==='money'||f.type==='number'?'number':f.type,step:f.type==='money'||f.type==='number'?'any':null,min:f.type==='money'?0:null,required:f.req}); el.value=f.type==='time'?String(v).slice(0,5):v }
    inputs[f.key]=el;
    return h('label',{class:f.type==='area'?'full':''},f.label+(f.req?' *':''),el,f.type==='file'&&row[f.key]?fileLinks(row[f.key]):null);
  }));
  let extra={};
  const f=h('form',{},grid,h('div',{class:'actions'},h('button',{type:'button',onclick:()=>d.close()},'Cancel'),
    buttons?buttons.map(([label,vals])=>h('button',{class:'primary',onclick:()=>extra=vals},label)):h('button',{class:'primary'},'Save')));
  const d=modal(title,f);
  f.addEventListener('submit',async ev=>{
    ev.preventDefault(); const btns=f.querySelectorAll('button'); btns.forEach(b=>b.disabled=true);
    try{
      const out={...extra};
      for(const fd of fields){ const el=inputs[fd.key];
        if(fd.type==='bool') out[fd.key]=el.checked;
        else if(fd.type==='file'){ if(el.files.length){ const paths=[]; for(const file of el.files) paths.push(C.cloudinary&&PICTURES.includes(fd.key)?await uploadPicture(file):await upload(perm,file));
            out[fd.key]=(fd.key==='photo'?paths:[...(row[fd.key]||'').split('\n').filter(Boolean),...paths]).join('\n') } }
        else if(el.value===''){ if(row.id) out[fd.key]=['period'].includes(fd.key)?'':null }
        else out[fd.key]=el.value;
      }
      await onSave(out); d.close(); toast('Saved');
    }catch(e){ fail(e) } finally{ btns.forEach(b=>b.disabled=false) }
  });
}

/* ---------- tables and export ---------- */
const tag = v => h('span',{class:'tag'+(/Overdue|Rejected|Cancelled|Suspended|Terminated|Absent/.test(v)?' b':/Pending|Under|Draft|Submitted|Requested|Changes|Partially/.test(v)?' w':'')},v==='HR Reviewed'?'Human Resource Reviewed':v);
function csv(name,heads,rows){
  const q=v=>{ let s=String(v??''); if(/^[=+\-@\t\r]/.test(s)&&isNaN(s)) s="'"+s; return '"'+s.replace(/"/g,'""')+'"' };
  const a=h('a',{href:URL.createObjectURL(new Blob(['\ufeff'+[heads,...rows].map(r=>r.map(q).join(',')).join('\n')],{type:'text/csv'})),download:name+'.csv'});
  document.body.append(a); a.click(); a.remove();
}
function parseCSV(text){
  const rows=[[]]; let cur='',q=false;
  for(let i=0;i<text.length;i++){ const c=text[i];
    if(q){ if(c==='"'){ if(text[i+1]==='"'){cur+='"';i++} else q=false } else cur+=c }
    else if(c==='"') q=true; else if(c===','){rows.at(-1).push(cur);cur=''}
    else if(c==='\n'){rows.at(-1).push(cur);cur='';rows.push([])} else if(c!=='\r') cur+=c }
  rows.at(-1).push(cur); return rows.filter(r=>r.some(x=>x.trim()));
}
const table = (heads,rows) => h('div',{class:'scroll'},h('table',{},h('thead',{},h('tr',{},heads.map(x=>h('th',{},x)))),
  h('tbody',{},rows.length?rows.map(r=>h('tr',{},r.map(c=>h('td',{},c??'')))):h('tr',{},h('td',{colspan:heads.length},'No records yet.')))));
const topbar = (title,...btns) => h('div',{class:'top'},h('div',{class:'row'},h('button',{class:'menu',onclick:()=>document.querySelector('.shell').classList.toggle('open')},'☰'),h('h1',{},title)),h('div',{class:'row'},btns));

/* ---------- profile pictures ---------- */
function avatar(url,name,size=36){
  const box=`width:${size}px;height:${size}px`;
  if(url&&/^https:/.test(url)) return h('img',{class:'avatar',style:box,src:url.replace('/image/upload/',`/image/upload/c_fill,g_face,w_${size*2},h_${size*2},f_auto,q_auto/`),alt:name||''});
  return h('span',{class:'avatar',style:box},(name||'?').split(/\s+/).slice(0,2).map(w=>w[0]).join('').toUpperCase());
}
function photoButton(){
  const input=h('input',{type:'file',accept:'image/*',style:'display:none',onchange:async ev=>{
    const file=ev.target.files[0]; if(!file) return;
    try{ toast('Uploading…'); const url=await uploadPicture(file); await rpc('set_my_photo',{url}); profile.photo=url; toast('Profile picture saved'); await route() }catch(e){ fail(e) } }});
  return [h('button',{onclick:()=>input.click()},profile?.photo?'Change my picture':'Add my picture'),input];
}

/* ---------- signatures ---------- */
const DOC_TYPES={meetings:'meeting',records:'record',correspondence:'correspondence',reports:'report'};
const sigImg=(src,cls='sig')=>h('img',{class:cls,src,alt:'Signature'});
function shrink(source,w,h_){
  const k=Math.min(1,600/w,240/h_), c=h('canvas',{width:Math.round(w*k),height:Math.round(h_*k)});
  c.getContext('2d').drawImage(source,0,0,c.width,c.height); return c.toDataURL('image/png');
}
const fileToSignature=file=>new Promise((ok,no)=>{ const i=new Image();
  i.onload=()=>{ ok(shrink(i,i.width,i.height)); URL.revokeObjectURL(i.src) }; i.onerror=()=>no(new Error(file.name+' is not a picture')); i.src=URL.createObjectURL(file) });
function drawPad(title,save){
  const c=h('canvas',{width:600,height:220,class:'pad'}), x=c.getContext('2d'); let down=false, used=false;
  x.lineWidth=3; x.lineCap='round'; x.lineJoin='round'; x.strokeStyle='#10207a';
  const at=e=>{ const r=c.getBoundingClientRect(); return [(e.clientX-r.left)*c.width/r.width,(e.clientY-r.top)*c.height/r.height] };
  c.addEventListener('pointerdown',e=>{ down=true; c.setPointerCapture(e.pointerId); x.beginPath(); x.moveTo(...at(e)) });
  c.addEventListener('pointermove',e=>{ if(!down) return; x.lineTo(...at(e)); x.stroke(); used=true });
  c.addEventListener('pointerup',()=>down=false);
  const d=modal(title,h('div',{},h('p',{},'Sign inside the box with your finger or mouse.'),c,h('div',{class:'actions'},
    h('button',{onclick:()=>d.close()},'Cancel'),h('button',{onclick:()=>{x.clearRect(0,0,600,220);used=false}},'Clear'),
    h('button',{class:'primary',onclick:async()=>{ if(!used) return toast('Please sign first',true); try{ await save(c.toDataURL('image/png')); d.close() }catch(e){ fail(e) } }},'Save signature'))));
}
// view and change the stored signature of one employee
async function signatureBox(emp,name,after){
  const [row]=await all('signatures','employee_id=eq.'+emp), own=emp===me.employee_id;
  const done=async()=>{ toast('Signature saved'); await after() };
  const save=async img=>{ await rpc('set_signature',{emp,img}); await done() };
  const file=h('input',{type:'file',accept:'image/*',style:'display:none',onchange:async e=>{ try{ if(e.target.files[0]) await save(await fileToSignature(e.target.files[0])) }catch(err){ fail(err) } }});
  return h('div',{},row?h('div',{},sigImg(row.image,'sig big'),h('p',{},tag(row.confirmed?'Confirmed by owner':'Waiting for owner to confirm'))):h('p',{},'No signature stored yet.'),
    h('div',{class:'row noprint'},
      own&&row&&!row.confirmed?h('button',{class:'primary',onclick:async()=>{ if(!confirm('Is this your signature? Once confirmed it will be used on certificates, receipts and documents you sign.')) return; try{ await rpc('confirm_signature'); await done() }catch(e){ fail(e) } }},'Yes, this is my signature'):null,
      h('button',{onclick:()=>drawPad('Signature · '+name,save)},row?'Draw again':'Draw signature'),
      h('button',{onclick:()=>file.click()},'Upload picture'),file,
      row?h('button',{class:'bad',onclick:async()=>{ if(!confirm('Delete this stored signature?')) return; try{ await rpc('delete_signature',{emp}); await after() }catch(e){ fail(e) } }},'Delete'):null));
}
async function employeeSignature(r){
  const box=h('div'), draw=async()=>box.replaceChildren(await signatureBox(r.id,r.full_name,draw));
  await draw(); modal('Signature · '+r.full_name,box);
}
function bulkSignatures(reload){
  const input=h('input',{type:'file',accept:'image/png,image/jpeg',multiple:true,style:'display:none',onchange:async e=>{
    try{ const emps=await all('employees'), done=[], skipped=[];
      for(const f of e.target.files){ const code=f.name.replace(/\.[^.]+$/,'').trim().toUpperCase(), emp=emps.find(x=>x.employee_no===code);
        if(!emp){ skipped.push(f.name); continue } await rpc('set_signature',{emp:emp.id,img:await fileToSignature(f)}); done.push(code) }
      toast(`Saved ${done.length} signature(s)`+(skipped.length?'. No matching staff code: '+skipped.join(', '):''),!!skipped.length); reload() }catch(err){ fail(err) } }});
  return [h('button',{onclick:()=>input.click()},'Upload signatures'),input];
}
// signature sheet of one meeting, record, letter or report
async function signatureSheet(key,doc){
  const type=DOC_TYPES[key], perm=type==='report'?'reports':'secretary', manage=can(perm,'create')||can(perm,'edit');
  const title=doc.title||doc.subject||doc.reference_no||'Monthly report';
  const box=h('div');
  const draw=async()=>{
    const [rows,staff]=await Promise.all([all('doc_signatures',`doc_type=eq.${type}&doc_id=eq.${doc.id}&order=created_at`), manage?rpc('staff_directory'):[]]);
    const act=fn=>async()=>{ try{ await fn(); await draw() }catch(e){ fail(e) } };
    const add=args=>rpc('request_signature',{t:type,d:doc.id,...args});
    const pick=h('select',{onchange:e=>e.target.value&&act(()=>add({emp:e.target.value}))()},h('option',{value:''},'+ add a person'),
      staff.filter(p=>!rows.some(r=>r.employee_id===p.id)).map(p=>h('option',{value:p.id},p.full_name)));
    box.replaceChildren(
      table(['No.','Names','Title','Signature'],rows.map((r,i)=>[i+1,r.signer_name,r.signer_title||'',h('div',{},
        r.image?[sigImg(r.image),h('small',{},`${r.method} · ${new Date(r.signed_at).toLocaleDateString('en-GB')}`)]:h('small',{},'Not signed yet'),
        h('div',{class:'row noprint'},
          !r.image&&r.employee_id&&r.employee_id===me.employee_id?h('button',{class:'small good',onclick:act(async()=>{ if(confirm('Sign "'+title+'" with your stored signature?')) await rpc('sign_mine',{row_id:r.id}) })},'Sign'):null,
          !r.image&&manage?h('button',{class:'small',onclick:()=>drawPad(r.signer_name+' signs here',async img=>{ await rpc('sign_on_screen',{row_id:r.id,img}); await draw() })},'Sign on this screen'):null,
          me.super||(!r.image&&manage)?h('button',{class:'small bad',onclick:act(async()=>{ if(confirm('Remove '+r.signer_name+' from this sheet?')) await rpc('remove_signer',{row_id:r.id}) })},'Remove'):null))])),
      manage?h('div',{class:'row noprint',style:'margin-top:10px'},pick,
        h('button',{onclick:act(async()=>{ for(const p of staff) if(!rows.some(r=>r.employee_id===p.id)) await add({emp:p.id}) })},'Add all staff'),
        h('button',{onclick:act(async()=>{ const name=prompt('Name of the person (not in staff list):'); if(!name?.trim()) return; const ttl=prompt('Title:')||''; await add({name,title:ttl}) })},'Add a guest')):null);
  };
  await draw();
  const d=paper((key==='meetings'?'ATTENDANCE · ':'SIGNATURES · ')+title,h('div',{},doc.meeting_date||doc.record_date?h('p',{},longDate(doc.meeting_date||doc.record_date)):null,box));
  const sheetDoc=d.querySelector('.doc'), body=[...sheetDoc.childNodes];
  d.classList.add('statement'); sheetDoc.append(...sheet(...body,h('div',{class:'print-only'},orgFoot())));
}

/* ---------- generic register ---------- */
// opt: {title, filter, mine, allowNew, allowEdit(row), defaults, hide[], actions(row,reload)}
async function register(el,key,opt={}){
  const m=M[key], fields=fieldsOf(m);
  const shown=fields.concat(Object.entries(m.show||{}).map(([k,[label,type]])=>({key:k,label,type:type.split(':')[0],src:type.split(':')[1]})));
  const cols=m.cols.filter(c=>!(opt.hide||[]).includes(c));
  const reload=()=>register(el,key,opt).catch(fail);
  const [rows,R]=await Promise.all([all(m.view||m.table,[opt.filter,'order='+m.order].filter(Boolean).join('&')), refs(shown.filter(f=>cols.includes(f.key)&&f.type==='ref'))]);
  const label=c=>shown.find(f=>f.key===c)?.label||nice(c);
  const text=(r,c)=>{ const f=shown.find(x=>x.key===c), v=r[c];
    if(v==null||v==='') return '';
    if(f?.type==='ref') return R[c]?.find(o=>o[0]===v)?.[1]||'—';
    if(f?.type==='money'||['amount_paid','balance','actual','remaining'].includes(c)) return money(v);
    if(c==='utilization') return v+'%';
    if(c==='month') return String(v).slice(0,7);
    if(c==='submitted_at') return new Date(v).toLocaleDateString();
    if(typeof v==='boolean') return v?'Yes':'No';
    return String(v) };
  const cell=(r,c)=>c==='full_name'&&(key==='members'||key==='employees')?h('div',{class:'who'},avatar(r.photo,r.full_name),h('span',{},r.full_name)):c==='attachments'?fileLinks(r[c]):/status$/.test(c)&&r[c]?tag(r[c]):text(r,c);
  const mayNew=opt.allowNew ?? (!opt.mine&&can(m.perm,'create'));
  const mayEdit=r=>opt.allowEdit?opt.allowEdit(r):!opt.mine&&can(m.perm,'edit');
  const formFields=opt.formFields?fields.filter(f=>opt.formFields.includes(f.key)):fields.filter(f=>!(opt.hide||[]).includes(f.key));
  const edit=row=>{
    const isReport=key==='reports';
    form({title:(row?.id?'Edit · ':'New · ')+m.title,perm:m.perm,row:row||{},fields:formFields,
      buttons:isReport&&(opt.mine)?[['Save draft',{status:'Draft'}],['Submit report',{status:'Submitted'}]]:null,
      onSave:async v=>{ row?.id?await update(m.table,'id=eq.'+row.id,v):await insert(m.table,{...v,...opt.defaults}); reload() }}).catch(fail) };
  const search=h('input',{type:'search',placeholder:'Search…'});
  const statusCol=cols.find(c=>/status$/.test(c));
  const sf=statusCol?h('select',{},h('option',{value:''},'All statuses'),[...new Set(rows.map(r=>r[statusCol]).filter(Boolean))].map(s=>h('option',{value:s},s==='HR Reviewed'?'Human Resource Reviewed':s))):null;
  const body=h('div',{class:'card'});
  let visible=rows;
  const totals=()=>{
    const counted=visible.filter(r=>!/Cancelled|Rejected/.test(r.status||r.payment_status||''));
    const sums=cols.filter(c=>shown.find(f=>f.key===c)?.type==='money'||['amount_paid','balance','actual','remaining'].includes(c))
      .map(c=>h('span',{class:'tag'},`${label(c)}: ${money(counted.reduce((s,r)=>s+Number(r[c]||0),0))}`));
    return sums.length&&visible.length?h('div',{class:'row',style:'margin-top:8px'},h('strong',{},'Totals'),sums):null };
  const draw=()=>{
    const q=search.value.toLowerCase();
    visible=rows.filter(r=>(!sf?.value||r[statusCol]===sf.value)&&(!q||Object.values(r).join(' ').toLowerCase().includes(q)||cols.some(c=>text(r,c).toLowerCase().includes(q))));
    body.replaceChildren(table([...cols.map(label),''],visible.map(r=>[...cols.map(c=>cell(r,c)),h('div',{class:'row noprint'},
      actions(key,r,reload,opt),
      h('button',{class:'small',onclick:()=>details(m,r,shown,text,refs)},'View'),
      mayEdit(r)?h('button',{class:'small',onclick:()=>edit(r)},'Edit'):null,
      !opt.mine&&can(m.perm,'delete')?h('button',{class:'small bad',onclick:async()=>{ if(confirm('Delete this record permanently?')) try{await remove(m.table,'id=eq.'+r.id);reload()}catch(e){fail(e)} }},'Delete'):null)])),
      ...[h('small',{},`${visible.length} record(s)`), totals()].filter(Boolean));
  };
  search.oninput=draw; if(sf) sf.onchange=draw;
  const importer=m.import&&can(m.perm,'create')&&!opt.mine?h('input',{type:'file',accept:'.csv',style:'display:none',onchange:async ev=>{
    try{ const data=parseCSV((await ev.target.files[0].text()).replace(/^\ufeff/,''));
      const head=data.shift().map(x=>x.trim().toLowerCase());
      const map=head.map(x=>fields.find(f=>f.type!=='file'&&(f.key===x||f.label.toLowerCase()===x))?.key);
      if(!map.some(Boolean)) throw new Error('No column names matched. Use Export to get the correct headings.');
      const recs=data.map(r=>Object.fromEntries(map.map((k,i)=>[k,r[i]?.trim()]).filter(([k,v])=>k&&v)));
      const keys=[...new Set(recs.flatMap(Object.keys))];
      if(!confirm(`Import ${recs.length} record(s)?`)) return;
      await api(`/rest/v1/${m.table}?columns=${keys.join(',')}`,{method:'POST',body:recs,headers:{Prefer:'missing=default'}}); toast('Imported'); reload();
    }catch(e){ fail(e) } finally{ ev.target.value='' } }}):null;
  el.replaceChildren(...sheet(topbar(opt.title||m.title,search,sf,
    mayNew?h('button',{class:'primary',onclick:()=>edit()},'+ New'):null,
    key==='charges'&&!opt.mine&&can('contributions','create')?h('button',{class:'good',onclick:()=>bulk(reload)},'Charge all active members'):null,
    importer?[h('button',{onclick:()=>importer.click()},'Import spreadsheet'),importer]:null,
    key==='employees'&&me.super&&!opt.mine?bulkSignatures(reload):null,
    h('button',{onclick:()=>csv(key,cols.map(label),visible.map(r=>cols.map(c=>['money'].includes(shown.find(f=>f.key===c)?.type)||['amount_paid','balance','actual','remaining'].includes(c)?r[c]:text(r,c))))},'Export spreadsheet'),
    h('button',{onclick:()=>print()},'Print')),body));
  draw();
}
async function details(m,r,shown){
  const R=await refs(shown.filter(f=>f.type==='ref'));
  const rows=Object.entries(r).filter(([k,v])=>v!=null&&v!==''&&!['id','user_id','cancelled'].includes(k)&&!/_by$/.test(k)).map(([k,v])=>{
    const f=shown.find(x=>x.key===k);
    return [f?.label||nice(k), f?.type==='file'?fileLinks(v):f?.type==='ref'?R[k]?.find(o=>o[0]===v)?.[1]||'—':f?.type==='money'?money(v):h('div',{style:'white-space:pre-wrap'},String(v))] });
  const d=modal(m.title,h('div',{},table(['Field','Value'],rows),h('div',{class:'actions noprint'},
    h('button',{onclick:()=>{document.body.classList.add('printing');print()}},'Print / Save as PDF'),h('button',{class:'primary',onclick:()=>d.close()},'Close'))));
  pageSheet(d);
}

/* ---------- workflow buttons ---------- */
function actions(key,r,reload,opt){
  const b=(label,fn,cls='')=>h('button',{class:'small '+cls,onclick:async()=>{try{await fn()}catch(e){fail(e)}}},label);
  const set=(t,v,msg)=>async()=>{ if(msg&&!confirm(msg)) return; await update(t,'id=eq.'+r.id,v); toast('Updated'); reload() };
  const note=(t,status)=>async()=>{ const n=prompt('Notes for the employee:'); if(n===null) return; await update(t,'id=eq.'+r.id,{status,review_notes:n}); reload() };
  const out=[];
  if(DOC_TYPES[key]) out.push(b('Signatures',()=>signatureSheet(key,r)));
  if(key==='employees'&&me.super&&!opt.mine) out.push(b('Signature',()=>employeeSignature(r)));
  if(key==='charges'){
    if(!opt.mine&&can('contributions','create')&&Number(r.balance)>0) out.push(b('Record payment',()=>form({title:'Record payment · '+r.member_name,perm:'contributions',
      row:{charge_id:r.id,amount:r.balance,payment_date:today()},fields:fieldsOf(M.payments),onSave:async v=>{await insert('contribution_payments',v);reload()}}),'good'));
  }
  if(key==='charges'&&opt.mine&&Number(r.balance)>0&&!r.cancelled){
    out.push(r.payment_status==='Under Verification'?tag('Waiting for Treasurer'):b('Pay',()=>pay(r,reload),'good'));
  }
  if(key==='payments'){
    if(!opt.mine&&can('contributions','approve')&&r.status==='Under Verification') out.push(b('Verify',set('contribution_payments',{status:'Verified'},'Verify this payment and issue a receipt?'),'good'),b('Reject',set('contribution_payments',{status:'Rejected'},'Reject this payment?'),'bad'));
    if(!opt.mine&&can('contributions','approve')&&r.status==='Verified') out.push(b('Cancel',set('contribution_payments',{status:'Cancelled'},'Cancel this verified payment? This cannot be undone.'),'bad'));
    if(r.status==='Verified') out.push(b('Receipt',()=>receipt(r),'primary'));
  }
  if((key==='income'||key==='expenses')&&can('finance','approve')){
    const t=M[key].table;
    if(r.status==='Pending') out.push(b('Approve',set(t,{status:'Approved'}),'good'),b('Reject',set(t,{status:'Rejected'}),'bad'));
    if(key==='expenses'&&r.status==='Approved') out.push(b('Mark paid',set(t,{status:'Paid'})));
  }
  if(key==='visitors'&&can('visitors','edit')){
    const now=new Date().toTimeString().slice(0,5);
    if(r.status==='Pre-registered') out.push(b('Check in',set('visitors',{status:'Checked In',arrival_time:now,visit_date:today()}),'good'));
    if(r.status==='Checked In') out.push(b('Check out',set('visitors',{status:'Checked Out',departure_time:now})));
  }
  if(key==='members'&&can('contributions')) out.push(b('Statement',()=>statement(r)));
  if(key==='members'&&!opt.mine&&r.status==='Active') out.push(b('Certificate',()=>certificate(r)));
  if(key==='leave'&&!opt.mine&&['Submitted','Supervisor Reviewed','HR Reviewed'].includes(r.status)){
    if(opt.team&&r.status==='Submitted') out.push(b('Reviewed',note('leave_requests','Supervisor Reviewed'),'good'));
    if(!opt.team&&can('hr','edit')&&r.status!=='HR Reviewed') out.push(b('Human Resource reviewed',note('leave_requests','HR Reviewed')));
    if(!opt.team&&can('hr','approve')) out.push(b('Approve',note('leave_requests','Approved'),'good'));
    if(opt.team||can('hr','approve')) out.push(b('Reject',note('leave_requests','Rejected'),'bad'));
  }
  if(key==='reports'&&!opt.mine&&(opt.team||can('reports','edit'))&&['Submitted','Under Review'].includes(r.status))
    out.push(b('Approve',note('monthly_reports','Approved'),'good'),b('Ask changes',note('monthly_reports','Changes Requested')),b('Reject',note('monthly_reports','Rejected'),'bad'));
  return out;
}
function bulk(reload){
  form({title:'Charge all active members',perm:'contributions',fields:fieldsOf({fields:[
    ['p_category*','Contribution category','lookup:contribution_category'],['p_period*','Period (e.g. 2027-01)'],['p_amount*','Amount per member','money'],
    ['p_due*','Due date','date'],['p_member_category','Only this member category (optional)','lookup:member_category']]}),
    onSave:async v=>{ const n=await rpc('generate_charges',v); setTimeout(()=>toast(n+' member(s) charged'),50); reload() }}).catch(fail);
}

/* ---------- where to send money ---------- */
async function howToPay(){
  const list=await all('payment_accounts','active=is.true&order=type,provider');
  if(!list.length) return h('p',{},'Payment numbers have not been added yet. Please contact the Treasurer.');
  return h('div',{},list.map(a=>h('div',{class:'payto'},
    h('div',{},h('small',{},`${a.type} · ${a.provider}`),h('b',{},a.account_number),h('div',{},'Name: '+a.account_name),
      a.instructions?h('div',{style:'white-space:pre-wrap'},a.instructions):null),
    h('button',{type:'button',class:'small',onclick:async()=>{ try{ await navigator.clipboard.writeText(a.account_number); toast('Number copied') }catch{ toast('Copy the number by hand',true) } }},'Copy'))));
}
async function pay(charge,reload){
  const info=await howToPay();
  const d=modal(`Pay · ${charge.category} ${charge.period}`,h('div',{},
    h('p',{},'Balance: ',h('strong',{},money(charge.balance))),h('h3',{},'1. Send the money to one of these'),info,
    h('h3',{},'2. Then tell the Treasurer you have paid'),
    h('div',{class:'actions'},h('button',{onclick:()=>d.close()},'Close'),h('button',{class:'good',onclick:()=>{ d.close();
      form({title:'I have paid',perm:'contributions',row:{amount:charge.balance,payment_date:today()},
        fields:fieldsOf(M.payments).filter(f=>f.key!=='charge_id').map(f=>f.key==='reference'?{...f,req:true,label:'Transaction code from the payment message'}:f),
        onSave:async v=>{ await insert('contribution_payments',{...v,charge_id:charge.id}); reload() }}).catch(fail) }},'I have paid'))));
}

/* ---------- printable documents ---------- */
function pageSheet(d){
  const box=d.querySelector('.in'), kids=[...box.childNodes];
  d.classList.add('statement');
  box.append(...sheet(h('img',{class:'print-only sheet-logo',src:'img/logo.png',alt:'Terraviva'}),...kids,h('div',{class:'print-only'},orgFoot())));
}
const longDate=v=>new Date(String(v).length===10?v+'T00:00:00':v).toLocaleDateString('en-GB',{day:'numeric',month:'long',year:'numeric'});
const orgFoot=()=>h('div',{class:'cert-foot'},h('div',{},h('strong',{},'Terraviva'),' · Registration No. 14NGO/R/9080'),
  h('div',{},'Mwanza, Tanzania · terraviva.org.est2024@gmail.com · +255 744 211 545'));
// Page margins are zero so the browser adds no date, title, address or page number of its own.
// The empty table header and footer repeat on every page and give each one its margin.
const sheet=(...content)=>[h('style',{},'@page{size:A4 portrait;margin:0}'),
  h('table',{class:'sheet'},h('thead',{},h('tr',{},h('td',{}))),h('tbody',{},h('tr',{},h('td',{},...content))),h('tfoot',{},h('tr',{},h('td',{}))))];
function paper(title,content){
  const d=modal('',h('div',{},h('div',{class:'doc'},h('img',{src:'img/logo.png',alt:'Terraviva'}),h('h2',{},title),content),
    h('div',{class:'actions noprint'},h('button',{onclick:()=>d.close()},'Close'),h('button',{class:'primary',onclick:()=>{document.body.classList.add('printing');print()}},'Download PDF / Print'))));
  return d;
}
function amountWords(value){
  const ones=['','one','two','three','four','five','six','seven','eight','nine','ten','eleven','twelve','thirteen','fourteen','fifteen','sixteen','seventeen','eighteen','nineteen'];
  const tens=['','','twenty','thirty','forty','fifty','sixty','seventy','eighty','ninety'];
  const small=n=>n<20?ones[n]:n<100?tens[n/10|0]+(n%10?'-'+ones[n%10]:''):ones[n/100|0]+' hundred'+(n%100?' and '+small(n%100):'');
  const words=n=>{ for(const [size,name] of [[1e9,'billion'],[1e6,'million'],[1e3,'thousand']]) if(n>=size) return words(Math.floor(n/size))+' '+name+(n%size?' '+words(n%size):''); return small(n) };
  const total=Math.round(Number(value)*100), shillings=Math.floor(total/100), cents=total%100;
  const t='Tanzanian shillings '+(words(shillings)||'zero')+(cents?' and '+words(cents)+' cents':'')+' only';
  return t;
}
async function receipt(p){
  const [[m],[c]]=await Promise.all([all('members','id=eq.'+p.member_id),all('contribution_charges','id=eq.'+p.charge_id)]);
  const by=await rpc('receipt_signature',{payment:p.id}).catch(()=>null);
  const day=v=>v?new Date(String(v).length===10?v+'T00:00:00':v).toLocaleDateString('en-GB',{day:'numeric',month:'long',year:'numeric'}):'';
  const purpose=String(p.remarks||'').replace(/\s*\[[^\]]*\]/g,'').trim();
  const rows=[['Receipt number',p.receipt_no],['Member name',m.full_name],['Member number',m.member_no],
    ['Contribution',`${c.category==='Other'?'Other contribution':c.category} ${c.period}`],purpose&&['Description',purpose],
    ['Amount paid',money(p.amount)],['Amount in words',amountWords(p.amount)],['Payment date',day(p.payment_date)],
    p.method&&p.method!=='Other'&&['Payment method',p.method],p.reference&&['Transaction reference',p.reference],
    ['Verification status',`Verified on ${day(p.verified_at)}`]].filter(Boolean);
  const d=paper('OFFICIAL RECEIPT',h('div',{},table(['Item','Detail'],rows),
    by?h('div',{class:'signers one'},h('div',{class:'signer'},h('span',{class:'by'},'Verified by:'),h('div',{class:'sigspace'},by.image?sigImg(by.image):null),h('div',{class:'sigline'}),h('strong',{},by.name),by.title?h('span',{},by.title):null)):null,
    h('div',{class:'cert-foot'},h('div',{},h('strong',{},'Terraviva'),' · Registration No. 14NGO/R/9080'),
      h('div',{},'Mwanza, Tanzania · terraviva.org.est2024@gmail.com · +255 744 211 545'))));
  d.classList.add('receipt');
  // zero page margin stops the browser printing its own date, title, address and page number
  d.append(h('style',{},'@page{size:A4 portrait;margin:0}'));
}
async function statement(m){
  const c=await all('charge_balances','member_id=eq.'+m.id+'&cancelled=is.false&order=created_at');
  const sum=k=>money(c.reduce((s,r)=>s+Number(r[k]),0));
  const d=paper('CONTRIBUTION STATEMENT',h('div',{},h('p',{},`${m.full_name} · ${m.member_no} · ${longDate(today())}`),
    table(['Category','Period','Expected','Paid','Balance'],[...c.map(r=>[r.category,r.period,money(r.expected_amount),money(r.amount_paid),money(r.balance)]),
      [h('strong',{},'TOTAL'),'',sum('expected_amount'),sum('amount_paid'),sum('balance')]])));
  const doc=d.querySelector('.doc'), body=[...doc.childNodes];
  d.classList.add('statement'); doc.append(...sheet(...body,orgFoot()));
  return d;
}
async function certificate(m){
  // the signing officers come from the accounts holding those roles; their signature appears once they have confirmed it
  const sigs=await rpc('certificate_signatures').catch(()=>null)||{};
  const signer=(who,title)=>h('div',{class:'signer'},h('div',{class:'sigspace'},who?.image?sigImg(who.image):null),h('div',{class:'sigline'}),h('strong',{},who?.name||'\u00a0'),h('span',{},title));
  const issued=new Date(), ref=`TV/CERT/${m.member_no}/${issued.getFullYear()}`;
  const d=paper('CERTIFICATE OF MEMBERSHIP',h('div',{class:'cert-body'},
    h('p',{},'This is to certify that'),h('h1',{},m.full_name),
    h('p',{},'is a registered ',h('strong',{},m.category||'Member'),' of Terraviva, member number ',h('strong',{},m.member_no),'.'),
    h('p',{class:'about'},'Terraviva is a non-governmental, non-profit organisation registered in Tanzania, working on climate resilience, sustainable agriculture, environmental conservation and youth and women empowerment.'),
    h('p',{class:'about'},'This certificate may be presented as a reference of membership. It can be verified with Terraviva by quoting the certificate number below.'),
    h('div',{class:'signers'},signer(sigs.secretary,'Executive Secretary'),
      h('div',{class:'issued'},h('span',{},'Date of issue'),h('strong',{},issued.toLocaleDateString('en-GB',{day:'numeric',month:'long',year:'numeric'}))),
      signer(sigs.ceo,'Founder & Chief Executive Officer (CEO)')),
    h('div',{class:'cert-foot'},h('div',{},h('strong',{},'Certificate No. '+ref),' · Registration No. 14NGO/R/9080'),
      h('div',{},'Mwanza, Tanzania · terraviva.org.est2024@gmail.com · +255 744 211 545'))));
  d.classList.add('certificate');
  // zero page margin stops the browser printing its own date, title, address and page number
  d.append(h('style',{},'@page{size:A4 landscape;margin:0}'));
}

/* ---------- pages ---------- */
const bars=(title,data,fmt=v=>v)=>{ const max=Math.max(1,...data.map(d=>+d[1]));
  return h('div',{class:'card'},h('h3',{},title),data.length?data.map(([k,v])=>h('div',{class:'bar'},h('span',{},k),h('div',{},h('i',{style:`width:${100*v/max}%`})),h('em',{},fmt(v)))):h('small',{},'No data for this period.')) };
async function dashboard(el){
  const y=new Date().getFullYear();
  const from=h('input',{type:'date',value:y+'-01-01','aria-label':'From'}), to=h('input',{type:'date',value:y+'-12-31','aria-label':'To'});
  const period=h('select',{},['This year','This month','This quarter','Last year',financialYear().label,financialYear(1).label,'Custom'].map(x=>h('option',{value:x},x)));
  const R=await refs(fieldsOf({fields:[['d','',"ref:departments"],['p','','ref:projects'],['c','','lookup:member_category']]}));
  const pick=(label,opts)=>h('select',{},h('option',{value:''},label),opts.map(([v,l])=>h('option',{value:v},l)));
  const dept=pick('All departments',R.d), proj=pick('All projects',R.p), mcat=pick('All member categories',R.c);
  const out=h('div');
  period.onchange=()=>{ const n=new Date(), iso=d=>new Date(d-d.getTimezoneOffset()*6e4).toISOString().slice(0,10), mo=n.getMonth(), qs=mo-mo%3;
    const r={'This year':[new Date(y,0,1),new Date(y,11,31)],'This month':[new Date(y,mo,1),new Date(y,mo+1,0)],'This quarter':[new Date(y,qs,1),new Date(y,qs+3,0)],'Last year':[new Date(y-1,0,1),new Date(y-1,11,31)]}[period.value];
    const fy=[financialYear(),financialYear(1)].find(x=>x.label===period.value);
    if(r){from.value=iso(r[0]);to.value=iso(r[1]);go()} else if(fy){from.value=fy.from;to.value=fy.to;go()} };
  async function go(){
    try{ const d=await rpc('dashboard',{d_from:from.value,d_to:to.value,dept:dept.value||null,proj:proj.value||null,mcat:mcat.value||null});
      const S=(mod,label,v)=>can(mod)?h('div',{class:'stat'},h('b',{},v),h('span',{},label)):null;
      const chart=(mod,...a)=>can(mod)?bars(...a):null;
      out.replaceChildren(h('div',{class:'stats'},
        S('members','Registered members',d.members),S('members','Active members',d.members_active),S('members','Inactive members',d.members_inactive),
        S('hr','Employees',d.employees),S('departments','Departments',d.departments),S('visitors','Visitors',d.visitors),
        S('projects','Active projects',d.projects_active),S('projects','Completed projects',d.projects_completed),S('projects','Beneficiaries',d.beneficiaries),
        S('contributions','Contributions received',money(d.contributions)),S('contributions','Outstanding contributions',money(d.outstanding)),
        S('finance','Total income',money(d.income)),S('finance','Total expenditure',money(d.expenditure)),S('finance','Available balance (all time)',money(d.balance)),
        S('finance','Pending approvals',d.pending_approvals),S('reports','Reports missing for last month',d.pending_reports),
        S('secretary','Overdue tasks',d.overdue_tasks),S('secretary','Upcoming meetings & events',d.upcoming_meetings)),
      h('div',{class:'charts'},chart('contributions','Monthly contributions',d.monthly_contributions,money),chart('finance','Income by month',d.monthly_income,money),
        chart('finance','Expenditure by month',d.monthly_expenditure,money),chart('members','New members by month',d.member_growth),
        chart('projects','Projects by status',d.project_status),chart('secretary','Department task progress (%)',d.department_performance),
        chart('reports','Staff report submissions',d.report_status),chart('visitors','Visitors by month',d.visitor_stats)));
    }catch(e){ fail(e) }
  }
  [from,to,dept,proj,mcat].forEach(x=>x.onchange=()=>{if(x===from||x===to)period.value='Custom';go()});
  el.replaceChildren(...sheet(topbar('Dashboard',period,from,to,dept,proj,mcat,h('button',{onclick:()=>print()},'Print')),out));
  await go();
}
async function orgreports(el){
  const y=new Date().getFullYear(), from=h('input',{type:'date',value:y+'-01-01'}), to=h('input',{type:'date',value:today()});
  const kinds=[...(can('finance')?['Income statement','Expenditure report','Cash flow','Project financial report']:[]),...(can('contributions')?['Contribution report']:[]),
    ...(can('members')?['Membership report']:[]),...(can('reports')?['Consolidated staff report']:[]),...(can('visitors')?['Visitor report']:[]),...(can('projects')?['Project & beneficiary report']:[])];
  const kind=h('select',{},kinds.map(k=>h('option',{value:k},k))), out=h('div',{class:'card'});
  const sum=(rows,key,val)=>Object.entries(rows.reduce((a,r)=>(a[key(r)||'—']=(a[key(r)||'—']||0)+Number(val(r)),a),{})).sort();
  async function go(){
    try{
      const k=kind.value, a=from.value, b=to.value, rng=c=>`${c}=gte.${a}&${c}=lte.${b}`;
      let heads=[],rows=[];
      const income=async()=>[...(await all('income','status=eq.Approved&'+rng('date_received'))).map(r=>({d:r.date_received,c:r.category,a:+r.amount,p:r.project_id})),
        ...(can('contributions')?(await all('contribution_payments','status=eq.Verified&'+rng('payment_date'))).map(r=>({d:r.payment_date,c:'Member contributions',a:+r.amount})):[])];
      const spend=()=>all('expenses','status=in.(Approved,Paid)&'+rng('date'));
      if(k==='Income statement'){ const i=await income(), e=await spend(), ti=i.reduce((s,r)=>s+r.a,0), te=e.reduce((s,r)=>s+ +r.amount,0);
        heads=['Item','Amount']; rows=[...sum(i,r=>r.c,r=>r.a).map(([c,v])=>['Income: '+c,money(v)]),['TOTAL INCOME',money(ti)],
          ...sum(e,r=>r.category,r=>r.amount).map(([c,v])=>['Expense: '+c,money(v)]),['TOTAL EXPENDITURE',money(te)],['SURPLUS / (DEFICIT)',money(ti-te)]] }
      if(k==='Expenditure report'){ heads=['Ref','Date','Category','Description','Amount','Status']; const e=await spend();
        rows=[...e.map(r=>[r.expense_no,r.date,r.category,r.description,money(r.amount),r.status]),['TOTAL','','','',money(e.reduce((s,r)=>s+ +r.amount,0)),'']] }
      if(k==='Cash flow'){ const i=await income(), e=await spend(); const inm=Object.fromEntries(sum(i,r=>r.d.slice(0,7),r=>r.a)), out_=Object.fromEntries(sum(e,r=>r.date.slice(0,7),r=>r.amount));
        let run=0; heads=['Month','Money in','Money out','Net','Cumulative']; rows=[...new Set([...Object.keys(inm),...Object.keys(out_)])].sort().map(mo=>{const n=(inm[mo]||0)-(out_[mo]||0);run+=n;return[mo,money(inm[mo]),money(out_[mo]),money(n),money(run)]}) }
      if(k==='Project financial report'){ const [p,i,e]=[await all('projects','order=name'),await income(),await spend()];
        heads=['Project','Budget','Funding received','Spent','Budget remaining']; rows=p.map(x=>{const s=e.filter(r=>r.project_id===x.id).reduce((t,r)=>t+ +r.amount,0);return[x.name,money(x.budget),money(i.filter(r=>r.p===x.id).reduce((t,r)=>t+r.a,0)),money(s),money(x.budget-s)]}) }
      if(k==='Contribution report'){ const c=(await all('charge_balances','cancelled=is.false&order=member_name')).filter(r=>!r.due_date||(r.due_date>=a&&r.due_date<=b));
        const te=c.reduce((s,r)=>s+ +r.expected_amount,0), tp=c.reduce((s,r)=>s+ +r.amount_paid,0);
        heads=['Member','Member number','Expected','Paid','Outstanding','Completion'];
        const g={}; c.forEach(r=>{const x=g[r.member_id]||=[r.member_name,r.member_no,0,0,0];x[2]+=+r.expected_amount;x[3]+=+r.amount_paid;x[4]+=+r.balance});
        rows=[...Object.values(g).map(x=>[x[0],x[1],money(x[2]),money(x[3]),money(x[4]),x[2]?Math.round(100*Math.min(x[3],x[2])/x[2])+'%':'—']),['TOTAL','',money(te),money(tp),money(c.reduce((s,r)=>s+ +r.balance,0)),te?Math.round(100*Math.min(tp,te)/te)+'%':'—']] }
      if(k==='Membership report'){ const m=await all('members',rng('registration_date')); heads=['Group','Members'];
        rows=[...sum(m,r=>'Category: '+(r.category||'—'),()=>1),...sum(m,r=>'Status: '+r.status,()=>1),...sum(m,r=>'Gender: '+(r.gender||'—'),()=>1),...sum(m,r=>'District: '+(r.district||'—'),()=>1),['TOTAL registered in period',m.length]] }
      if(k==='Consolidated staff report'){ const [r,e,d]=await Promise.all([all('monthly_reports','status=eq.Approved&order=month&'+rng('month')),all('employees'),all('departments')]);
        heads=['Month','Department','Employee','Implemented','Achievements','Challenges','Beneficiaries'];
        rows=r.map(x=>[x.month.slice(0,7),d.find(y=>y.id===x.department_id)?.name,e.find(y=>y.id===x.employee_id)?.full_name,x.activities_implemented,x.achievements,x.challenges,x.beneficiaries]) }
      if(k==='Visitor report'){ const v=await all('visitors',rng('visit_date')); heads=['Group','Visitors'];
        rows=[...sum(v,r=>'Month: '+r.visit_date.slice(0,7),()=>1),...sum(v,r=>'Category: '+(r.category||'—'),()=>1),['TOTAL',v.length]] }
      if(k==='Project & beneficiary report'){ const p=await all('projects','order=name'); heads=['Project','Status','Progress','Target beneficiaries','Reached','Achievements','Challenges'];
        rows=p.map(x=>[x.name,x.status,x.progress+'%',x.target_beneficiaries,x.beneficiaries_reached,x.achievements,x.challenges]) }
      const officers=await rpc('report_officers').catch(()=>null)||{};
      const money_report=['Income statement','Expenditure report','Cash flow','Project financial report','Contribution report'].includes(k);
      const show=v=>/^\d{4}-\d{2}-\d{2}$/.test(v)?longDate(v):/^\d{4}-\d{2}$/.test(v)?new Date(v+'-01T00:00:00').toLocaleDateString('en-GB',{month:'long',year:'numeric'}):v;
      const signer=(label,name,title)=>h('div',{class:'signer'},h('span',{class:'by'},label),h('div',{class:'sigspace'}),h('div',{class:'sigline'}),h('strong',{},name||'Name: ……………………'),h('span',{},title),h('span',{},'Date: ……………………'));
      out.replaceChildren(...sheet(
        h('div',{class:'report-head'},h('img',{class:'print-only',src:'img/logo.png',alt:'Terraviva'}),h('h2',{},k),h('p',{},`${longDate(a)} to ${longDate(b)}`)),
        table(heads,rows.map(r=>r.map(show))),
        h('div',{class:'print-only'},h('div',{class:'signers'},
          signer('Prepared by:',money_report?officers.treasurer:profile?.full_name,money_report?'Treasurer':''),
          signer('Approved by:',officers.ceo,'Founder & Chief Executive Officer (CEO)')),
          h('p',{class:'printed'},'Date of issue: '+longDate(today())),orgFoot())),
        h('div',{class:'actions noprint'},h('button',{onclick:()=>csv(k,heads,rows)},'Export spreadsheet'),h('button',{class:'primary',onclick:()=>print()},'Print / Save as PDF')));
    }catch(e){ fail(e) }
  }
  [from,to,kind].forEach(x=>x.onchange=go);
  const year=h('select',{'aria-label':'Financial year',onchange:()=>{ const fy=[financialYear(),financialYear(1)].find(x=>x.label===year.value); if(fy){from.value=fy.from;to.value=fy.to;go()} }},
    h('option',{value:''},'Choose dates'),[financialYear(),financialYear(1)].map(x=>h('option',{value:x.label},x.label)));
  el.replaceChildren(topbar('Organization reports',kind,year,from,to),out);
  if(kinds.length) await go(); else out.textContent='No reports are available for your role.';
}
async function users(el){
  const [P,roles,ur,perms,mem,emp]=await Promise.all([all('profiles','order=full_name'),all('roles','order=created_at'),all('user_roles'),all('role_permissions'),
    can('members')?all('members','order=full_name'):[],can('hr')?all('employees','order=full_name'):[]]);
  const reload=()=>users(el).catch(fail);
  const run=fn=>async()=>{try{await fn()}catch(e){fail(e)} reload()};
  const link=(table_,list,uid,mod)=>{ if(!can(mod,'edit')) return list.find(x=>x.user_id===uid)?.full_name||'';
    const cur=list.find(x=>x.user_id===uid)?.id||'';
    return h('select',{value:cur,onchange:ev=>run(async()=>{ if(cur) await update(table_,'id=eq.'+cur,{user_id:null}); if(ev.target.value) await update(table_,'id=eq.'+ev.target.value,{user_id:uid}) })()},
      h('option',{value:''},'— not linked —'),list.filter(x=>!x.user_id||x.user_id===uid).map(x=>h('option',{value:x.id,selected:x.id===cur},x.full_name))) };
  const access=u=>{ const mine=u.id===session.user.id, set=ok=>run(()=>rpc('set_approval',{uid:u.id,ok}));
    return h('div',{},tag(u.approved?'Approved':'Pending'), me.super&&!mine?h('div',{},u.approved
      ? h('button',{class:'bad',onclick:()=>{if(confirm('Block '+u.email+' from using the system?'))set(false)()}},'Block')
      : h('button',{class:'primary',onclick:()=>{if(confirm('Allow '+u.email+' (staff code '+(u.staff_code||'none')+') to use the system?'))set(true)()}},'Approve')):null) };
  const staffCode=u=>h('div',{},h('b',{},u.staff_code||'—'),
    u.staff_code&&P.some(x=>x.id!==u.id&&x.staff_code===u.staff_code)?h('div',{},h('span',{class:'tag b'},'Duplicate code')):null,
    me.super?h('div',{},h('button',{class:'link',onclick:()=>{const c=prompt('Staff code for '+u.email+':',u.staff_code||''); if(c!==null) run(()=>rpc('set_staff_code',{uid:u.id,code:c}))()}},'Edit')):null);
  const userRows=[...P].sort((a,b)=>!!a.approved-!!b.approved).map(u=>[h('div',{class:'who'},avatar(u.photo,u.full_name),h('div',{},u.full_name,h('br'),h('small',{},u.email))), staffCode(u), access(u),
    h('div',{},ur.filter(x=>x.user_id===u.id).map(x=>h('div',{},tag(roles.find(r=>r.id===x.role_id)?.name||'?'),can('users','delete')?h('button',{class:'link bad',title:'Remove role',onclick:()=>{if(confirm('Remove this role?'))run(()=>remove('user_roles',`user_id=eq.${u.id}&role_id=eq.${x.role_id}`))()}},'✕'):null)),
      can('users','create')?h('select',{onchange:ev=>ev.target.value&&run(()=>insert('user_roles',{user_id:u.id,role_id:ev.target.value}))()},h('option',{value:''},'+ add role'),
        roles.filter(r=>(me.super||!r.is_super)&&!ur.some(x=>x.user_id===u.id&&x.role_id===r.id)).map(r=>h('option',{value:r.id},r.name))):null),
    link('members',mem,u.id,'members'),link('employees',emp,u.id,'hr')]);
  const mods=['members','contributions','finance','secretary','visitors','hr','reports','departments','projects','partners','assets','announcements','users','audit','settings'];
  const sel=h('select',{},roles.filter(r=>!r.is_super).map(r=>h('option',{value:r.id},r.name))), matrix=h('div');
  const drawMatrix=()=>matrix.replaceChildren(table(['Module','View','Create','Edit','Delete','Approve'],mods.map(mod=>{
    const p=perms.find(x=>x.role_id===sel.value&&x.module===mod)||{};
    return [nice(mod),...['view','create','edit','delete','approve'].map(a=>{ const c=h('input',{type:'checkbox',disabled:!me.super,'aria-label':mod+' '+a,onchange:async()=>{
      try{ const row={role_id:sel.value,module:mod,can_view:!!p.can_view,can_create:!!p.can_create,can_edit:!!p.can_edit,can_delete:!!p.can_delete,can_approve:!!p.can_approve,['can_'+a]:c.checked};
        await api('/rest/v1/role_permissions?on_conflict=role_id,module',{method:'POST',body:row,headers:{Prefer:'resolution=merge-duplicates'}}); Object.assign(p,row); if(!perms.includes(p)) perms.push(p); toast('Permission saved') }catch(e){c.checked=!c.checked;fail(e)} }}); c.checked=!!p['can_'+a]; return c })] })));
  sel.onchange=drawMatrix;
  el.replaceChildren(topbar('Users & roles'),
    h('div',{class:'card'},h('h3',{},'Accounts'),h('p',{},'People create their own account on the sign-in page. They cannot use the system until the Super Administrator presses Approve. Then give them a role here and link them to their member or employee record to open their portal.'),table(['User','Staff code','Access','Roles','Member record','Employee record'],userRows)),
    h('div',{class:'card'},h('h3',{},'Role permissions'),h('div',{class:'row'},sel,
      can('users','create')?h('button',{onclick:run(async()=>{const n=prompt('Name of the new role:');if(n?.trim()) await insert('roles',{name:n.trim()})})},'+ New role'):null,
      can('users','delete')?h('button',{class:'bad',onclick:()=>{if(confirm('Delete this role?'))run(()=>remove('roles','id=eq.'+sel.value))()}},'Delete role'):null),matrix));
  drawMatrix();
}
async function audit(el){
  const [rows,P]=await Promise.all([api('/rest/v1/audit_log?select=*&order=id.desc&limit=500'),all('profiles')]);
  el.replaceChildren(topbar('Audit log (latest 500)'),h('div',{class:'card'},table(['When','Who','Action','Table','Details'],rows.map(r=>[new Date(r.at).toLocaleString(),
    P.find(p=>p.id===r.user_id)?.full_name||'System',r.action,r.table_name,h('details',{},h('summary',{},'show'),h('pre',{style:'white-space:pre-wrap;max-width:420px'},JSON.stringify({before:r.old_data,after:r.new_data},null,1)))]))));
}
async function portal(el){
  const ann=await all('announcements','order=publish_date.desc&limit=10');
  const cards=[];
  if(me.member_id){
    const [[m],c]=await Promise.all([all('members','id=eq.'+me.member_id),all('charge_balances','member_id=eq.'+me.member_id)]);
    cards.push(h('div',{class:'stats'},[['Member number',m.member_no],['Membership status',m.status],
      ['Total paid',money(c.reduce((s,r)=>s+ +r.amount_paid,0))],['Outstanding balance',money(c.reduce((s,r)=>s+ +r.balance,0))],
      ['Overdue items',c.filter(r=>r.payment_status==='Overdue').length],['Next deadline',c.filter(r=>+r.balance>0&&r.due_date>=today()).map(r=>r.due_date).sort()[0]||'—']]
      .map(([l,v])=>h('div',{class:'stat'},h('b',{},v),h('span',{},l)))));
  }
  if(me.member_id) cards.push(h('div',{class:'card'},h('h2',{},'How to pay your contribution'),await howToPay(),h('p',{},h('a',{href:'#/mycharges'},'Open My contributions to pay'))));
  const recs=await all('records','visible_to_members=is.true&order=record_date.desc');
  if(me.employee_id){
    const again=()=>route();
    const asked=await rpc('my_signature_requests')||[];
    if(asked.length) cards.push(h('div',{class:'card'},h('h2',{},'Waiting for your signature: '+asked.length),asked.map(q=>h('details',{},h('summary',{},nice(q.type)+' · '+String(q.body||'').split('\n')[0].slice(0,90)),
      h('p',{style:'white-space:pre-wrap'},q.body),h('button',{class:'good',onclick:async()=>{ if(!confirm('Sign this '+q.type+' with your stored signature?')) return; try{ await rpc('sign_mine',{row_id:q.id}); toast('Signed'); again() }catch(e){ fail(e) } }},'Sign')))));
    cards.push(h('div',{class:'card'},h('h2',{},'My signature'),await signatureBox(me.employee_id,profile?.full_name||'',again)));
  }
  const waiting=me.super?await all('profiles','approved=is.false'):[];
  if(waiting.length) cards.unshift(h('div',{class:'card'},h('h2',{},'Accounts waiting for your approval: '+waiting.length),h('a',{href:'#/users'},'Open Users & roles')));
  el.replaceChildren(...[topbar('Welcome, '+(profile?.full_name||session.user.email)+(profile?.staff_code?' · '+profile.staff_code:'')),
    h('div',{class:'card who'},avatar(profile?.photo,profile?.full_name,96),h('div',{},h('h2',{},profile?.full_name||''),h('p',{},[profile?.staff_code,me.roles.join(', ')].filter(Boolean).join(' · ')),photoButton())),
    ...cards,
    !me.member_id&&!me.employee_id&&!me.roles.length?h('div',{class:'card'},'Your account has been created. An administrator now needs to give you a role or link you to your member or staff record.'):null,
    h('div',{class:'card'},h('h2',{},'Announcements'),ann.length?ann.map(a=>h('div',{},h('h3',{},a.title+' · '+a.publish_date),h('p',{style:'white-space:pre-wrap'},a.body))):'No announcements.'),
    recs.length?h('div',{class:'card'},h('h2',{},'Approved documents'),recs.map(r=>h('div',{},h('strong',{},r.title),' · '+r.type,fileLinks(r.attachments)))):null].flat().filter(Boolean));
}

/* pages for a person's own records */
const SELF = {
  home:{title:'Home',show:()=>true,draw:portal},
  myprofile:{title:'My membership',show:()=>me.member_id,draw:el=>register(el,'members',{title:'My membership',mine:true,filter:'id=eq.'+me.member_id,
    allowEdit:()=>true,formFields:[...(can('members','edit')?['member_no']:[]),'phone','email','address','occupation','education','skills','emergency_contact','region','district','country']})},
  mycharges:{title:'My contributions',show:()=>me.member_id,draw:el=>register(el,'charges',{title:'My contributions',mine:true,filter:'member_id=eq.'+me.member_id,hide:['member_name']})},
  mypayments:{title:'My payments & receipts',show:()=>me.member_id,draw:el=>register(el,'payments',{title:'My payments & receipts',mine:true,filter:'member_id=eq.'+me.member_id,hide:['member_id','charge_id']})},
  mystaff:{title:'My staff profile',show:()=>me.employee_id,draw:el=>register(el,'employees',{title:'My staff profile',mine:true,filter:'id=eq.'+me.employee_id})},
  mytasks:{title:'My tasks',show:()=>me.employee_id,draw:el=>register(el,'tasks',{title:'My tasks',mine:true,filter:'assignee_id=eq.'+me.employee_id,allowEdit:()=>true,formFields:['progress','status','update_notes']})},
  myreports:{title:'My monthly reports',show:()=>me.employee_id,draw:el=>register(el,'reports',{title:'My monthly reports',mine:true,filter:'employee_id=eq.'+me.employee_id,
    allowNew:true,allowEdit:r=>['Draft','Changes Requested'].includes(r.status),defaults:{employee_id:me.employee_id},hide:['employee_id']})},
  myleave:{title:'My leave',show:()=>me.employee_id,draw:el=>register(el,'leave',{title:'My leave',mine:true,filter:'employee_id=eq.'+me.employee_id,allowNew:true,defaults:{employee_id:me.employee_id},hide:['employee_id']})},
  teamreports:{title:'Team reports',show:()=>me.heads,draw:async el=>{ const d=(await all('departments','head_id=eq.'+me.employee_id)).map(x=>x.id);
    await register(el,'reports',{title:'Department reports',team:true,mine:true,filter:`department_id=in.(${d})&employee_id=neq.${me.employee_id}&status=neq.Draft`})}},
  teamtasks:{title:'Team tasks',show:()=>me.heads,draw:async el=>{ const d=(await all('departments','head_id=eq.'+me.employee_id)).map(x=>x.id);
    await register(el,'tasks',{title:'Department tasks',mine:true,filter:`department_id=in.(${d})`,allowNew:true,allowEdit:()=>true,defaults:d.length===1?{department_id:d[0]}:{}})}},
  teamleave:{title:'Team leave',show:()=>me.heads||me.supervises,draw:el=>register(el,'leave',{title:'Leave awaiting my review',team:true,mine:true,filter:`employee_id=neq.${me.employee_id}`})}
};
const PAGES={dashboard:{title:'Dashboard',show:()=>me.roles.length&&['members','finance','projects','visitors','hr','contributions','secretary'].some(m=>can(m)),draw:dashboard},
  orgreports:{title:'Reports',show:()=>['finance','contributions','members','reports','visitors','projects'].some(m=>can(m)),draw:orgreports},
  users:{title:'Users & roles',show:()=>can('users'),draw:users},audit:{title:'Audit log',show:()=>can('audit'),draw:audit}};
for(const [k,m] of Object.entries(M)) PAGES[k]={title:m.title,show:()=>can(m.perm),draw:el=>register(el,k)};

/* ---------- maintenance mode ---------- */
let maint={on:false};
const loadMaintenance=async()=>{ maint=await rpc('maintenance_status').catch(()=>null)||{on:false} };
function maintenanceScreen(){
  document.querySelectorAll('dialog').forEach(d=>d.close());
  $app.replaceChildren(h('div',{class:'auth'},h('div',{class:'box'},h('div',{style:'padding:28px'},h('img',{src:'img/logo.png',alt:'Terraviva',style:'max-width:220px'}),
    h('h2',{},'System under maintenance'),h('p',{style:'white-space:pre-wrap'},maint.message||'The system is temporarily closed for maintenance. Please try again later.'),
    h('div',{class:'row'},h('button',{class:'primary',onclick:async()=>{await start(); if(maint.on&&me&&!me.super) toast('Maintenance is still in progress')}},'Try again'),h('button',{onclick:signOut},'Sign out'))))));
}
async function toggleMaintenance(){
  const on=!maint.on; let note=null;
  if(on){ note=prompt('Turn ON maintenance mode? Everyone except the administrator will be locked out.\nMessage to show them (you can leave it empty):',''); if(note===null) return }
  else if(!confirm('Turn OFF maintenance mode and let everyone use the system again?')) return;
  try{ await rpc('set_maintenance',{turn_on:on,note}); await loadMaintenance(); await route(); toast(on?'Maintenance mode is ON':'Maintenance mode is OFF') }catch(e){ fail(e) }
}

async function route(){
  if(!me) return;
  await loadMaintenance();
  if(maint.on&&!me.super) return maintenanceScreen();
  if(me.approved===false) return waitingScreen();
  const all_={...SELF,...PAGES};
  let key=location.hash.slice(2); if(!all_[key]?.show()) key='home';
  const link=k=>h('a',{href:'#/'+k,class:k===key?'on':''},all_[k].title);
  const group=(name,keys)=>{const v=keys.filter(k=>all_[k].show()); return v.length?[h('div',{class:'group'},name),v.map(link)]:null};
  const main=h('main',{},h('p',{},'Loading…'));
  const nav=h('nav',{},h('img',{src:'img/logo.png',alt:'Terraviva'}),h('a',{href:'#/home',class:'who'},avatar(profile?.photo,profile?.full_name,44),h('span',{},profile?.full_name||session.user.email)),group('My portal',Object.keys(SELF)),NAV.map(([n,k])=>group(n,k)),
    h('div',{class:'group'},me.roles.join(', ')||'No role'),h('a',{href:'#',onclick:e=>{e.preventDefault();changePassword()}},'Change password'),
    me.super?h('button',{class:maint.on?'good':'bad',onclick:toggleMaintenance},maint.on?'Turn maintenance OFF':'Turn maintenance ON'):null,h('a',{href:'#',onclick:e=>{e.preventDefault();signOut()}},'Sign out'),installButton());
  document.querySelectorAll('dialog').forEach(d=>d.close());
  const banner=maint.on?h('div',{class:'card noprint',style:'border:2px solid #b3261e'},h('strong',{},'Maintenance mode is ON. '),'Other users cannot use the system.'):null;
  $app.replaceChildren(h('div',{class:'shell'},nav,main));
  try{ await all_[key].draw(main); if(banner) main.prepend(banner) }catch(e){ main.replaceChildren(topbar(all_[key].title),h('div',{class:'card'},e.message)); fail(e) }
}

/* ---------- sign in ---------- */
function authScreen(mode='signin'){
  const name=h('input',{autocomplete:'name',required:true}), email=h('input',{type:'email',autocomplete:'email',required:true}),
    pass=h('input',{type:'password',minlength:8,required:true,autocomplete:mode==='signin'?'current-password':'new-password'});
  const code=h('input',{required:true,maxlength:30,placeholder:'e.g. TV-ABC-001',autocapitalize:'characters'});
  const titles={signin:'Sign in',signup:'Create account',forgot:'Reset password',newpass:'Choose a new password'};
  const f=h('form',{onsubmit:async e=>{ e.preventDefault();
    try{
      const back=encodeURIComponent(location.origin+location.pathname);
      if(mode==='signin'){ save(await api('/auth/v1/token?grant_type=password',{method:'POST',body:{email:email.value,password:pass.value}})); await start() }
      else if(mode==='signup'){ const r=await api('/auth/v1/signup?redirect_to='+back,{method:'POST',body:{email:email.value,password:pass.value,data:{full_name:name.value,staff_code:code.value.trim().toUpperCase()}}});
        if(r.access_token){save(r);await start()} else {authScreen(); toast('Check your email and click the confirmation link, then sign in.')} }
      else if(mode==='forgot'){ await api('/auth/v1/recover?redirect_to='+back,{method:'POST',body:{email:email.value}}); authScreen(); toast('If that email has an account, a reset link has been sent.') }
      else { await api('/auth/v1/user',{method:'PUT',body:{password:pass.value}}); toast('Password changed'); await start() }
    }catch(err){ fail(err) } }},
    h('img',{src:'img/logo.png',alt:'Terraviva'}),h('h2',{},titles[mode]),
    mode==='signup'?h('label',{},'Full name',name):null,
    mode==='signup'?h('label',{},'Staff code (ID)',code):null,
    mode!=='newpass'?h('label',{},'Email',email):null,
    mode!=='forgot'?h('label',{},'Password (at least 8 characters)',withEye(pass)):null,
    h('button',{class:'primary'},titles[mode]),
    mode==='signin'?[h('button',{type:'button',class:'link',onclick:()=>authScreen('signup')},'Create an account'),h('button',{type:'button',class:'link',onclick:()=>authScreen('forgot')},'Forgot password?')]
      :h('button',{type:'button',class:'link',onclick:()=>authScreen()},'Back to sign in'),
    installButton());
  $app.replaceChildren(h('div',{class:'auth'},h('div',{class:'art'},h('img',{src:'img/emblem.png',alt:'Terraviva focus areas'}),h('p',{},'Digitalizing Management, Strengthening Accountability, Inspiring Sustainable Impact.')),h('div',{class:'box'},f)));
}
function setupScreen(){
  const code=h('input',{required:true,placeholder:'TIMS-XXXXXX-XXXXXX-XXXXXX'});
  $app.replaceChildren(h('div',{class:'auth'},h('div',{class:'box'},h('form',{onsubmit:async e=>{e.preventDefault();try{await rpc('claim_super_admin',{code:code.value});await start()}catch(err){fail(err)}}},
    h('img',{src:'img/logo.png',alt:'Terraviva'}),h('h2',{},'First-time setup'),h('p',{},'No administrator exists yet. If you are the Founder & Chief Executive Officer, enter the one-time setup code.'),
    h('label',{},'Setup code',code),h('button',{class:'primary'},'Become Super Administrator'),h('button',{type:'button',class:'link',onclick:signOut},'Sign out')))));
}
async function signOut(){ try{await api('/auth/v1/logout',{method:'POST'},false)}catch{} save(null); me=null; location.hash=''; authScreen() }
async function start(){
  if(!session) return authScreen();
  try{
    if(!session.user) session.user=await api('/auth/v1/user');
    save(session);
    me=await rpc('my_access');
    profile=(await all('profiles','id=eq.'+session.user.id))[0];
    await loadMaintenance();
    if(maint.on&&!me.super) return maintenanceScreen();
    if(me.needs_setup) return setupScreen();
    if(me.approved===false) return waitingScreen();
    await route();
  }catch(e){ if(!session) return; fail(e); $app.replaceChildren(h('div',{class:'card'},h('p',{},'Could not load: '+e.message),h('button',{onclick:start},'Try again'),h('button',{onclick:signOut},'Sign out'))) }
}
function waitingScreen(){
  document.querySelectorAll('dialog').forEach(d=>d.close());
  $app.replaceChildren(h('div',{class:'auth'},h('div',{class:'box'},h('div',{style:'padding:28px'},h('img',{src:'img/logo.png',alt:'Terraviva',style:'max-width:220px'}),
    h('h2',{},'Waiting for approval'),h('p',{},'Your account ('+(profile?.email||session.user.email)+(profile?.staff_code?', '+profile.staff_code:'')+') has been created. You can use the system after the administrator approves it.'),
    h('div',{class:'row'},h('button',{class:'primary',onclick:async()=>{await start(); if(me&&me.approved===false) toast('Not approved yet')}},'Check again'),h('button',{onclick:signOut},'Sign out'))))));
}
window.addEventListener('hashchange',()=>{ if(!location.hash.includes('access_token')) route() });
(function boot(){
  const p=new URLSearchParams(location.hash.slice(1));
  if(p.get('access_token')){ save({access_token:p.get('access_token'),refresh_token:p.get('refresh_token')}); const rec=p.get('type')==='recovery'; history.replaceState(null,'',location.pathname); if(rec) return authScreen('newpass') }
  start();
})();
