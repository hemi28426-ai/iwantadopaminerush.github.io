// zombie-apocalypse/endorsed-maps.js -- "Admin endorsed maps": player-made maps (Studio Map creator) only pay out Bux
// once duke or a sub-admin endorses them on admin.html. Also lists the endorsed maps in the menu so anyone can play them.
// Server side: endorsed-maps.sql (zmap_status / zmap_endorsed). Map identity = sha-256 of the map content (name not included).
(function(){
'use strict';
const ZA=window.ZA;if(!ZA)return;
const SB='https://zznsfdcpondfnacherxv.supabase.co',SBK='sb_publishable_P6Xw_9hNrt-1_sKE7SsN7w_nN7eum3I';
const rpc=async(fn,args)=>{const r=await fetch(SB+'/rest/v1/rpc/'+fn,{method:'POST',headers:{apikey:SBK,Authorization:'Bearer '+SBK,'Content-Type':'application/json'},body:JSON.stringify(args||{})});if(!r.ok)throw new Error('HTTP '+r.status);return r.json()};
// same canonical form as unbloxed/studio/zmap-editor.js (keys sorted, so it survives the database reordering keys)
const stable=v=>Array.isArray(v)?'['+v.map(stable).join(',')+']':v&&typeof v==='object'?'{'+Object.keys(v).filter(k=>v[k]!==undefined).sort().map(k=>JSON.stringify(k)+':'+stable(v[k])).join(',')+'}':JSON.stringify(v===undefined?null:v);
const canon=m=>stable({w:m.w,h:m.h,g:m.g,o:m.o,p:m.p||'',pal:m.pal||[],rules:m.rules||{},mood:m.mood||'night',light:m.mood==='custom'?m.light||null:null,roof:!!m.roof,endText:m.endText||''});
async function sha(s){const b=await crypto.subtle.digest('SHA-256',new TextEncoder().encode(s));return Array.from(new Uint8Array(b)).map(x=>x.toString(16).padStart(2,'0')).join('')}
ZA.zmapHash=m=>sha(canon(m));
const M=window.ZAMAP;
// ---- Bux lock on player-made maps ----
if(M&&M.id==='custom'){let ok=false,told=false;ZA.noBux=()=>!ok;
 const tell=t=>{try{feed(t,ok?'#9be06a':'#e0b04a')}catch(e){}};
 const src=M.src;(async()=>{try{const h=await ZA.zmapHash(src);const st=await rpc('zmap_status',{p_hash:h});ok=st==='endorsed'}catch(e){ok=false}
  ZA.on('waveStart',(r,fresh)=>{if(fresh&&!told){told=true;setTimeout(()=>tell(ok?'Admin endorsed map: you earn Bux here':'No Bux on this map: it is not admin endorsed yet'),2500)}})})()}
// ---- menu: Admin endorsed maps ----
function addMenu(){const card=document.querySelector('.za-mapc');if(!card||card.querySelector('.za-endb'))return;
 const b=document.createElement('button');b.type='button';b.className='za-endb';b.textContent='Admin endorsed maps';b.style.cssText='margin-top:8px;width:100%;padding:8px;border-radius:6px;border:1px solid #6a8a4a;background:#2a3424;color:#cfe8b0;font-weight:700;cursor:pointer';
 const list=document.createElement('div');list.style.cssText='margin-top:6px;max-height:220px;overflow:auto';card.append(b,list);
 b.onclick=async()=>{list.textContent='Loading...';let L=[];try{L=await rpc('zmap_endorsed')||[]}catch(e){list.textContent='Could not load the list.';return}
  if(!L.length){list.textContent='No endorsed maps yet.';return}list.innerHTML='';
  for(const m of L){const r=document.createElement('button');r.type='button';r.style.cssText='display:block;width:100%;text-align:left;margin:3px 0;padding:7px 9px;border-radius:5px;border:1px solid #444;background:#1c1f1a;color:#e8eadf;cursor:pointer';
   r.textContent=(m.name||'Map')+(m.author?'  by '+m.author:'');r.onclick=()=>{try{const d=Object.assign({},m.map,{name:m.name});localStorage.setItem('za_custom_map',JSON.stringify(d));localStorage.setItem('za_map','custom')}catch(e){}const u=new URL(location.href);u.searchParams.set('map','custom');location.replace(u.toString())};list.appendChild(r)}}}
addMenu();setInterval(addMenu,1500);
})();
