// studio/zmap-editor.js -- Studio "Map creator": a top-down editor for Zombie Apocalypse maps.
// Adds a "Map creator" button to the Studio ribbon. Maps are saved in localStorage 'ubx_zmaps'.
// Playtest writes 'za_custom_map' and opens ../zombie-apocalypse.html?map=custom (zombie-apocalypse/maps/custom.js plays it).
(function(){
'use strict';
const W=100,H=100,LS='ubx_zmaps',CUR='ubx_zmap_cur';
const FLOORS=[[1,'Concrete','#7d7f7a'],[2,'Wood','#8a6a44'],[3,'Grass','#4c6e3a'],[4,'Tile','#a8a89c'],[5,'Road','#4a4c50']];
const WALLS=[[10,'Brick','#a0604a'],[11,'Wood fence','#9a7a52'],[12,'Chain fence','#b8bcc0'],[13,'Concrete','#c8c4b8']];
const GUNS=[['machpist','Machine Pistol',500],['revolver','Heavy Revolver',700],['grease','Grease Gun',1050],['pump','Pump Shotgun',1100],['smg','Trench SMG',1250],
 ['scout','Bolt Rifle',1700],['auto12','Auto Shotgun',2000],['carbine','Field Carbine',2050],['ak','Mk.2 Assault Rifle',2700],['m4','Storm Rifle',3100],['awp','Elephant Gun',4750],['lmg','Lewis LMG',5200]];
const PERKS=[['','Any (game picks)',0,'+'],['gut','Iron Gut',2500,'G'],['quick','Quickhands',2000,'Q'],['wind','Second Wind',1500,'W'],['double','Double Shot',3000,'D'],['fleet','Fleetfoot',2000,'F']];// zombie-apocalypse/economy.js PERKS
const TOOLS=[
 ['select','Select','#ddd'],['floor','Floor','#7d7f7a'],['wall','Wall','#a0604a'],['door','Door + price','#d0902c'],['pdoor','Power door','#3a8ad0'],
 ['bar','Barricade','#c05050'],['zs','Zombie spawner','#7a2a8a'],['spawn','Player spawn','#40d070'],['box','Mystery Box','#9a5ad0'],['perk','Perk machine','#e05aa8'],
 ['gun','Wall-buy gun','#d8b070'],['power','Power switch','#f0d040'],['forge','Weapon forge','#e07030'],['lamp','Lamp post','#fff2a0'],['bench','Workbench','#7fd0ff'],['exit','Ending block','#40ff70'],['paint','Paint','#e94e9a'],['erase','Eraser','#666']];
const HINT={bench:'Crafting Workbench (2 blocks). Without one the map has no Workbench.',exit:'Optional. Reaching it wins the game. Pick the wave it opens on after placing it.',paint:'Drag over walls or floors to paint them. Pick a color or add a photo: photos are shrunk to a small texture so maps stay light.',bar:'Click a wall. Zombies tear the boards off and climb in; players repair them for points.',zs:'Zombies rise out of the ground here once its area is open.',spawn:'Where players start. Only one.',box:'Add a few: the box moves between them.',perk:'Each one gets a different perk. Missing ones go in the start room.',power:'Turns on power doors. Place it next to a wall.',forge:'Upgrade station for guns. Only one.',lamp:'A street lamp. Blocks its square.',select:'Click a door or gun to change its price.',erase:'Drag over anything to remove it.'};
const ONE={spawn:1,power:1,forge:1,bench:1};
const OBJCOL={door:'#d0902c',bar:'#c05050',zs:'#7a2a8a',spawn:'#40d070',box:'#9a5ad0',perk:'#e05aa8',gun:'#d8b070',power:'#f0d040',forge:'#e07030',lamp:'#fff2a0',exit:'#40ff70',bench:'#7fd0ff'};
const OBJNAME={door:'Door',bar:'Barricade',zs:'Zombie spawner',spawn:'Player spawn',box:'Mystery Box',perk:'Perk machine',gun:'Wall-buy gun',power:'Power switch',forge:'Weapon forge',lamp:'Lamp post',exit:'Ending block',bench:'Workbench'};
let p=new Uint8Array(W*H),pal=[],brush=0,brushCol='#c03030',g=new Uint8Array(W*H),o=[],name='My map',tool='floor',floorT=1,wallT=10,wallBox=true,doorCost=1000,gunId='machpist',perkId='',sel=null;
let undo=[],redo=[],root,cv,cx,view={cs:8,px:0,py:0},drag=null,hover=null,dirty=true,panel,checkEl,open=false;
const esc=s=>String(s).replace(/[&<>"']/g,c=>'&#'+c.charCodeAt(0)+';');
const at=(i,j)=>i<0||j<0||i>=W||j>=H?0:g[j*W+i];
const isWall=c=>c>=10,isFloor=c=>c>=1&&c<10;
// map feel: lighting preset + optional roof (read by zombie-apocalypse/maps/custom.js and fx.js)
const MOODS=[['night','Night'],['dusk','Dusk'],['day','Daytime'],['fog','Thick fog'],['boss','Blood moon'],['dark','Pitch dark'],['custom','Custom (your own)']];const LIGHT0={sky:'#0a0d14',fog:'#1a2028',far:105,amb:.45,ambC:'#8090d0',sun:.5,sunC:'#a0b8f0'};let light=Object.assign({},LIGHT0),mood='night',roof=false,rules={},endText='';
function enc(){let s='';for(let k=0;k<g.length;k++)s+=String.fromCharCode(48+g[k]);let ps='';if(pal.length)for(let k=0;k<p.length;k++)ps+=String.fromCharCode(48+p[k]);return{v:1,name,w:W,h:H,g:s,o:JSON.parse(JSON.stringify(o)),p:ps||undefined,pal:pal.length?pal.slice():undefined,mood,light:mood==='custom'?Object.assign({},light):undefined,roof:roof||undefined,rules:Object.keys(rules).length?JSON.parse(JSON.stringify(rules)):undefined,endText:endText||undefined}}
function dec(m){g=new Uint8Array(W*H);p=new Uint8Array(W*H);pal=m&&Array.isArray(m.pal)?m.pal.slice(0,200):[];if(m&&m.p)for(let k=0;k<p.length;k++){const v=(m.p.charCodeAt(k)||48)-48;p[k]=v>0&&v<=pal.length?v:0}brush=0;IMG={};if(m&&m.g)for(let k=0;k<g.length;k++)g[k]=Math.max(0,(m.g.charCodeAt(k)||48)-48);o=m&&m.o?JSON.parse(JSON.stringify(m.o)):[];name=m&&m.name||'My map';mood=m&&MOODS.some(q=>q[0]===m.mood)?m.mood:'night';roof=!!(m&&m.roof);light=Object.assign({},LIGHT0,m&&m.light&&typeof m.light==='object'?m.light:{});rules=m&&m.rules&&typeof m.rules==='object'?JSON.parse(JSON.stringify(m.rules)):{};endText=m&&m.endText||'';sel=null}
function snap(){undo.push(JSON.stringify(enc()));if(undo.length>60)undo.shift();redo.length=0}
function doUndo(){if(!undo.length)return;redo.push(JSON.stringify(enc()));dec(JSON.parse(undo.pop()));sync()}
function doRedo(){if(!redo.length)return;undo.push(JSON.stringify(enc()));dec(JSON.parse(redo.pop()));sync()}
function store(){try{return JSON.parse(localStorage.getItem(LS)||'{}')||{}}catch(e){return{}}}
function autosave(){try{localStorage.setItem(CUR,JSON.stringify(enc()))}catch(e){}}
function starter(){g=new Uint8Array(W*H);p=new Uint8Array(W*H);pal=[];brush=0;o=[];name='My map';
 const rect=(x0,z0,x1,z1,c)=>{for(let j=z0;j<=z1;j++)for(let i=x0;i<=x1;i++)g[j*W+i]=c};
 rect(44,44,56,56,13);rect(45,45,55,55,1);
 o.push({t:'spawn',x:50,z:50},{t:'bar',x0:49,z0:44,x1:50,z1:44},{t:'bar',x0:56,z0:50,x1:56,z1:51},{t:'gun',x:45,z:48,g:'machpist',cost:500},{t:'box',x:54,z:55})}
// ---------- object helpers ----------
// big objects (forge, Mystery Box, wall-buy chalk) take 2 cells along their wall: ax = 'x' or 'z'
const BIG={forge:1,box:1,gun:1,bench:1};
function place2(t,i,j){if(!BIG[t])return{x:i,z:j,cells:[[i,j]]};const ax=isWall(at(i,j-1))||isWall(at(i,j+1))?'x':isWall(at(i-1,j))||isWall(at(i+1,j))?'z':'x';
 const ok=(a,b)=>a>=0&&b>=0&&a<W&&b<H&&!isWall(at(a,b));let x=i,z=j;if(ax==='x'){if(!ok(i+1,j)&&ok(i-1,j))x=i-1}else{if(!ok(i,j+1)&&ok(i,j-1))z=j-1}
 return{x,z,ax,cells:ax==='x'?[[x,z],[x+1,z]]:[[x,z],[x,z+1]]}}
const objCells=b=>{if(b.x0==null)return b.ax?(b.ax==='x'?[[b.x,b.z],[b.x+1,b.z]]:[[b.x,b.z],[b.x,b.z+1]]):[[b.x,b.z]];const r=[];for(let i=Math.min(b.x0,b.x1);i<=Math.max(b.x0,b.x1);i++)for(let j=Math.min(b.z0,b.z1);j<=Math.max(b.z0,b.z1);j++)r.push([i,j]);return r};
const objAt=(i,j)=>{for(let n=o.length-1;n>=0;n--)if(objCells(o[n]).some(c=>c[0]===i&&c[1]===j))return o[n];return null};
function clearCells(cells){o=o.filter(b=>!objCells(b).some(c=>cells.some(d=>d[0]===c[0]&&d[1]===c[1])))}
function lineFrom(a,b,max){let x1=b[0],z1=b[1];if(Math.abs(x1-a[0])>=Math.abs(z1-a[1]))z1=a[1];else x1=a[0];
 if(max){const dx=Math.sign(x1-a[0]),dz=Math.sign(z1-a[1]);while(Math.abs(x1-a[0])+Math.abs(z1-a[1])+1>max){x1-=dx;z1-=dz}}return[a[0],a[1],x1,z1]}
function barCells(i,j){// 2 cells along the wall line
 // the barricade lies across the gap between floor and outside: floor above/below -> runs left-right, floor left/right -> runs up-down
 const fV=isFloor(at(i,j-1))||isFloor(at(i,j+1)),fH=isFloor(at(i-1,j))||isFloor(at(i+1,j));
 const horiz=fV!==fH?fV:isWall(at(i-1,j))||isWall(at(i+1,j))||!(isWall(at(i,j-1))||isWall(at(i,j+1)));
 return horiz?(isWall(at(i+1,j))||!isWall(at(i-1,j))?[i,j,i+1,j]:[i-1,j,i,j]):(isWall(at(i,j+1))||!isWall(at(i,j-1))?[i,j,i,j+1]:[i,j-1,i,j])}
// ---------- applying tools ----------
function apply(a,b){const x0=Math.min(a[0],b[0]),x1=Math.max(a[0],b[0]),z0=Math.min(a[1],b[1]),z1=Math.max(a[1],b[1]);
 if(tool==='floor'){snap();for(let j=z0;j<=z1;j++)for(let i=x0;i<=x1;i++){g[j*W+i]=floorT;p[j*W+i]=0}}
 else if(tool==='paint'){snap();for(let j=z0;j<=z1;j++)for(let i=x0;i<=x1;i++)if(g[j*W+i])p[j*W+i]=brush}
 else if(tool==='wall'){snap();if(wallBox&&x0!==x1&&z0!==z1){for(let i=x0;i<=x1;i++){g[z0*W+i]=wallT;g[z1*W+i]=wallT}for(let j=z0;j<=z1;j++){g[j*W+x0]=wallT;g[j*W+x1]=wallT}}
  else{const L=lineFrom(a,b);for(const c of objCells({x0:L[0],z0:L[1],x1:L[2],z1:L[3]}))g[c[1]*W+c[0]]=wallT}}
 else if(tool==='erase'){snap();const cells=[];for(let j=z0;j<=z1;j++)for(let i=x0;i<=x1;i++){g[j*W+i]=0;p[j*W+i]=0;cells.push([i,j])}clearCells(cells)}
 else if(tool==='door'||tool==='pdoor'){snap();const L=lineFrom(a,b,8),d={t:'door',x0:L[0],z0:L[1],x1:L[2],z1:L[3],cost:doorCost,power:tool==='pdoor'};
  clearCells(objCells(d));for(const c of objCells(d))if(!g[c[1]*W+c[0]])g[c[1]*W+c[0]]=13;o.push(d);sel=d}
 else if(tool==='bar'){snap();const L=barCells(b[0],b[1]),d={t:'bar',x0:L[0],z0:L[1],x1:L[2],z1:L[3]};clearCells(objCells(d));o.push(d);sel=d}
 else if(OBJNAME[tool]){snap();if(ONE[tool])o=o.filter(q=>q.t!==tool);const P2c=place2(tool,b[0],b[1]);clearCells(P2c.cells);const d={t:tool,x:P2c.x,z:P2c.z};if(P2c.ax)d.ax=P2c.ax;
  if(tool==='perk'&&perkId)d.p=perkId;
  if(tool==='gun'){d.g=gunId;d.cost=(GUNS.find(q=>q[0]===gunId)||GUNS[0])[2]}o.push(d);sel=d}
 else if(tool==='select'){sel=objAt(b[0],b[1])}
 sync()}
// ---------- checks (same zone logic as zombie-apocalypse/maps/custom.js) ----------
function check(){const out=[],add=(ok,t)=>out.push([ok,t]);const ob=t=>o.filter(q=>q.t===t);
 const sp=ob('spawn')[0];add(!!sp,'Player spawn');if(sp&&!isFloor(at(sp.x,sp.z)))add(false,'Spawn should be on a floor');
 add(ob('bar').length+ob('zs').length>0,'Zombies can get in (barricade or spawner)');
 add(ob('box').length>0,'Mystery Box');
 const pd=ob('door').filter(d=>d.power).length;if(pd)add(!!ob('power')[0],'Power switch for '+pd+' power door'+(pd>1?'s':''));
 else if(ob('power')[0])add(true,'Power switch (no power doors yet)');
 add(ob('gun').length>0,'At least one wall-buy gun');
 // start room doors
 if(sp&&isFloor(at(sp.x,sp.z))){const blk=new Uint8Array(W*H);for(const b of o)if(b.t==='door'||b.t==='bar')for(const c of objCells(b))blk[c[1]*W+c[0]]=1;
  const seen=new Uint8Array(W*H),st=[sp.z*W+sp.x];seen[st[0]]=1;let n=0;while(st.length){const k=st.pop(),i=k%W,j=(k/W)|0;n++;for(const[di,dj]of[[1,0],[-1,0],[0,1],[0,-1]]){const ni=i+di,nj=j+dj;if(ni<0||nj<0||ni>=W||nj>=H)continue;const nk=nj*W+ni;if(!seen[nk]&&isFloor(g[nk])&&!blk[nk]){seen[nk]=1;st.push(nk)}}}
  let leak=false;for(let k=0;k<g.length&&!leak;k++)if(seen[k]){const i=k%W,j=(k/W)|0;for(const[di,dj]of[[1,0],[-1,0],[0,1],[0,-1]])if(at(i+di,j+dj)===0&&!blk[(j+dj)*W+i+di])leak=true}
  add(!leak,leak?'Start room has a gap to the outside (wall it in)':'Start room is walled in');
  const sd=ob('door').filter(d=>objCells(d).some(c=>[[1,0],[-1,0],[0,1],[0,-1]].some(q=>{const ni=c[0]+q[0],nj=c[1]+q[1];return ni>=0&&nj>=0&&ni<W&&nj<H&&seen[nj*W+ni]})));
  add(sd.length>=1&&sd.length<=2,'Start room has '+sd.length+' door'+(sd.length===1?'':'s')+(sd.length>2?' (1 or 2 feels best)':''))}
 return out}
// ---------- UI ----------
function css(){const s=document.createElement('style');s.textContent=`
#zme{position:fixed;inset:0;z-index:9000;background:#1e1f22;color:#dde;font:13px Segoe UI,Arial,sans-serif;display:none;flex-direction:column}
#zme.on{display:flex}#zme button{font:inherit;color:#eee;background:#3a3d44;border:1px solid #4a4e57;border-radius:4px;padding:5px 10px;cursor:pointer}
#zme button:hover{background:#4a4e57}#zme .top{display:flex;gap:6px;align-items:center;padding:6px 10px;background:#2b2d31;border-bottom:1px solid #111;flex-wrap:wrap}
#zme .tag{background:#b03a2e;color:#fff;padding:4px 10px;border-radius:4px;font-weight:600}#zme input,#zme select{font:inherit;background:#15161a;color:#eee;border:1px solid #444;border-radius:4px;padding:4px 6px}
#zme .go{background:#2e7d32;border-color:#3a9a40}#zme .go:hover{background:#3a9a40}#zme .body{flex:1;display:flex;min-height:0}
#zme .pal{width:170px;background:#26282c;padding:6px;overflow:auto;display:flex;flex-direction:column;gap:3px}
#zme .pal button{display:flex;align-items:center;gap:7px;text-align:left;background:#2f3136;border-color:transparent}#zme .pal button.on{background:#4a5a7a;border-color:#7ab}
#zme .sw{width:12px;height:12px;border-radius:2px;flex:none}#zme .cv{flex:1;position:relative;min-width:0}#zme canvas{position:absolute;inset:0;width:100%;height:100%;cursor:crosshair}
#zme .side{width:300px;background:#26282c;padding:10px;overflow:auto}#zme .side h4{margin:4px 0 8px;font-size:14px}#zme .side label{display:block;margin:8px 0 3px;color:#aab}
#zme .ck div{margin:3px 0}#zme .ok{color:#7c7}#zme .bad{color:#e99}#zme .hint{color:#99a;font-size:12px;margin-top:10px;line-height:1.4}#zme hr{border:0;border-top:1px solid #3a3d44;margin:10px 0}#zme .gg{display:grid;grid-template-columns:1fr 1fr;gap:5px}#zme .gg button{display:block;text-align:left;padding:8px 9px;font-size:14px;line-height:1.25;min-height:48px;border-radius:5px}#zme .gg button b{display:block;font-weight:600}#zme .gg button i{font-style:normal;font-size:12px;color:#d8b070}#zme .gg button.on{outline:2px solid #d8b070;background:#3d3a30}`;document.head.appendChild(s)}
function build(){css();root=document.createElement('div');root.id='zme';root.innerHTML=`
<div class="top"><span class="tag">Map creator: Zombie Apocalypse</span>
<input id="zme-name" maxlength="24" style="width:140px" title="Map name"><select id="zme-maps" title="Open a saved map"></select><select id="zme-mood" title="Lighting and feel">${MOODS.map(q=>`<option value="${q[0]}">Lighting: ${q[1]}</option>`).join('')}</select><button data-a="light" title="Make your own lighting">&#9998; Lighting</button><label style="display:inline-flex;gap:4px;align-items:center" title="Put a ceiling over every floor"><input id="zme-roof" type="checkbox">Roof</label>
<button data-a="new">New</button><button data-a="save">Save</button><button data-a="del">Delete</button><button data-a="undo" title="Ctrl+Z">Undo</button><button data-a="redo" title="Ctrl+Y">Redo</button>
<button data-a="v3" title="See and build the map in 3D. Right-drag turns, Shift+right-drag or middle-drag moves, scroll zooms.">3D view</button><button data-a="move" title="Move mode: drag things to move them. In 3D, WASD moves the camera, Q/E zoom, drag empty space to turn.">Move</button><button data-a="render" title="See the map exactly like in playtest (walls, barricades, machines, lighting), no zombies. Fly around with WASD.">Render</button><button data-a="rules">Waves &amp; enemies</button><span style="flex:1"></span><button class="go" data-a="play">Playtest</button><button data-a="close" title="Back to Studio">Back</button></div>
<div class="body"><div class="pal">${TOOLS.map(t=>`<button data-t="${t[0]}"><span class="sw" style="background:${t[2]}"></span>${t[1]}</button>`).join('')}</div>
<div class="cv"><canvas></canvas></div><div class="side"><div id="zme-opts"></div><hr><h4>Map check</h4><div class="ck" id="zme-ck"></div>
<div class="hint">Drag to draw. Scroll to zoom, right-drag to pan. Doors and barricades go in walls. Zombies come in through barricades and rise from spawners.</div><hr><h4>Bux</h4><div class="hint" id="zme-bux" style="margin-top:0">Player-made maps only give Bux once an admin endorses them (Admin endorsed maps). Changing the map after that makes it a new map.</div><div style="margin-top:6px"><button id="zme-bsend">Send to admins for endorsement</button></div></div></div>`;
 document.body.appendChild(root);cv=root.querySelector('canvas');cx=cv.getContext('2d');panel=root.querySelector('#zme-opts');checkEl=root.querySelector('#zme-ck');
 root.querySelectorAll('[data-t]').forEach(b=>b.onclick=()=>{tool=b.dataset.t;sel=null;if(rframe)setRender(false);sync()});
 root.querySelector('#zme-mood').onchange=e=>{mood=e.target.value;autosave();dirty=true;if(mood==='custom')lightDlg()};root.querySelector('#zme-roof').onchange=e=>{roof=e.target.checked;autosave()};
 root.querySelector('#zme-name').oninput=e=>{name=e.target.value||'My map';autosave()};
 root.querySelector('#zme-maps').onchange=e=>{const m=store()[e.target.value];if(m){snap();dec(m);fit();sync()}e.target.value=''};
 root.querySelectorAll('[data-a]').forEach(b=>b.onclick=()=>act(b.dataset.a));
 root.querySelector('#zme-bsend').onclick=sendEndorse;
 cv.addEventListener('contextmenu',e=>e.preventDefault());
 cv.addEventListener('pointerdown',down);window.addEventListener('pointermove',e=>{if(drag||e.target===cv||R3&&e.target===R3.c)move(e)});window.addEventListener('pointerup',up);
 cv.addEventListener('wheel',e=>{e.preventDefault();const r=cv.getBoundingClientRect(),mx=e.clientX-r.left,my=e.clientY-r.top,old=view.cs,cs=Math.max(3,Math.min(40,old*(e.deltaY<0?1.15:1/1.15)));
  view.px=mx-(mx-view.px)*cs/old;view.py=my-(my-view.py)*cs/old;view.cs=cs;dirty=true},{passive:false});
 window.addEventListener('keydown',e=>{if(!open||/INPUT|SELECT/.test(e.target.tagName))return;if((e.ctrlKey||e.metaKey)&&e.key.toLowerCase()==='z'){e.preventDefault();doUndo()}
  else if((e.ctrlKey||e.metaKey)&&e.key.toLowerCase()==='y'){e.preventDefault();doRedo()}else if((e.key==='Delete'||e.key==='Backspace')&&sel){snap();o=o.filter(q=>q!==sel);sel=null;sync()}
  e.stopPropagation()},true);
 window.addEventListener('resize',()=>dirty=true);loop()}
function cellOf(e){if(v3)return cell3(e);const r=cv.getBoundingClientRect();return[Math.floor((e.clientX-r.left-view.px)/view.cs),Math.floor((e.clientY-r.top-view.py)/view.cs)]}
const clampC=c=>[Math.max(0,Math.min(W-1,c[0])),Math.max(0,Math.min(H-1,c[1]))];
function down(e){if(e.button===2||e.button===1){drag={pan:1,x:e.clientX,y:e.clientY,px:view.px,py:view.py,yaw:cam3.yaw,pitch:cam3.pitch,tx:cam3.tx,tz:cam3.tz,mid:e.button===1};return}const c=clampC(cellOf(e));
 if(moveMode&&e.button===0){const ob=[...o].reverse().find(q=>objCells(q).some(d=>d[0]===c[0]&&d[1]===c[1]));if(ob){snap();drag={mv:ob,a:c,b:c,orig:JSON.parse(JSON.stringify(ob))};sel=ob;dirty=true;return}
  drag={pan:1,x:e.clientX,y:e.clientY,px:view.px,py:view.py,yaw:cam3.yaw,pitch:cam3.pitch,tx:cam3.tx,tz:cam3.tz,mid:false};return}
 drag={a:c,b:c};dirty=true}
function move(e){hover=clampC(cellOf(e));if(drag&&drag.mv){const O=drag.orig,dx=hover[0]-drag.a[0],dz=hover[1]-drag.a[1],b=drag.mv;if(O.x0!=null){b.x0=O.x0+dx;b.x1=O.x1+dx;b.z0=O.z0+dz;b.z1=O.z1+dz}else{b.x=Math.max(0,Math.min(W-1,O.x+dx));b.z=Math.max(0,Math.min(H-1,O.z+dz));if(BIG[b.t]){const P=place2(b.t,b.x,b.z);b.x=P.x;b.z=P.z;b.ax=P.ax}}dirty=true;return}if(drag&&drag.pan){const dx=e.clientX-drag.x,dy=e.clientY-drag.y;if(v3){if(drag.mid||e.shiftKey){const k=cam3.dist*.0025,sy=Math.sin(cam3.yaw),cy=Math.cos(cam3.yaw);cam3.tx=drag.tx-(dx*cy-dy*sy)*k;cam3.tz=drag.tz-(-dx*sy-dy*cy)*k}else{cam3.yaw=drag.yaw-dx*.008;cam3.pitch=Math.max(.15,Math.min(1.5,drag.pitch+dy*.006))}}else{view.px=drag.px+dx;view.py=drag.py+dy}}else if(drag)drag.b=hover;dirty=true}
function up(){if(drag&&drag.mv){const b=drag.mv,cs=objCells(b);if(cs.some(c=>c[0]<0||c[1]<0||c[0]>=W||c[1]>=H)){Object.assign(b,drag.orig);if(drag.orig.ax==null)delete b.ax}else o=o.filter(q=>q===b||!objCells(q).some(c=>cs.some(d=>d[0]===c[0]&&d[1]===c[1])));drag=null;sync();return}if(drag&&!drag.pan)apply(drag.a,drag.b);drag=null;dirty=true}
function act(a){const st=store();
 if(a==='undo')doUndo();else if(a==='redo')doRedo();else if(a==='close')show(false);
 else if(a==='new'){snap();starter();fit();sync()}
 else if(a==='save'){st[name]=enc();try{localStorage.setItem(LS,JSON.stringify(st));toast('Saved "'+name+'"')}catch(e){toast('Could not save (storage full?)')}refreshMaps()}
 else if(a==='del'){if(st[name]&&confirm('Delete the saved map "'+name+'"?')){delete st[name];localStorage.setItem(LS,JSON.stringify(st));refreshMaps();toast('Deleted')}}
 else if(a==='rules')rulesDlg();
 else if(a==='v3')set3(!v3);
 else if(a==='move'){moveMode=!moveMode;root.querySelector('[data-a=move]').classList.toggle('go',moveMode);toast(moveMode?(v3?'Move: drag things to move them. WASD moves the camera, Q/E zoom.':'Move: drag things to move them.'):'Move off')}
 else if(a==='render')setRender(!rframe);
 else if(a==='light'){mood='custom';root.querySelector('#zme-mood').value=mood;autosave();lightDlg()}
 else if(a==='play'){const bad=check().filter(c=>!c[0]&&/spawn|Zombies can/.test(c[1]));if(bad.length){toast('Fix first: '+bad.map(c=>c[1]).join(', '));return}
  try{localStorage.setItem('za_custom_map',JSON.stringify(enc()))}catch(e){}act('save');playtest()}}
// ---------- Waves & enemies dialog (rules read by zombie-apocalypse/custom-rules.js) ----------
const RF=[['Waves',[['start','Zombies in wave 1',6,1],['add','Extra zombies each wave',2.2,.1],['max','Most zombies in one wave',70,1],['alive','Most zombies alive at once',24,1],['gap','Seconds between spawns',1.4,.1],['rest','Break between waves (s)',10,1],['boss','Boss wave every N waves (0 = off)',5,1],['hound','Hound wave every N waves (0 = off)',6,1]]],
 ['Zombie stats',[['hp','Health on wave 1',80,5],['hpAdd','Extra health each wave',20,1],['spd','Speed on wave 1',2.5,.1],['spdAdd','Extra speed each wave',.1,.05],['spdMax','Top speed',4.3,.1],['dmg','Damage per hit',17,1],['dmgAdd','Extra damage each wave',1.2,.1]]],
 ['Players & ending',[['cash','Starting points',500,50],['last','Win after surviving wave (0 = endless)',0,1]]]];
const ZTYP=[['walker','Zombie'],['runner','Runner'],['crawler','Crawler'],['exploder','Bloater'],['spitter','Spitter'],['brute','Brute'],['hound','Hellhound']];
// custom lighting: colours + sliders, saved as map.light (read by zombie-apocalypse/fx.js)
const LF=[['sky','Sky color','c'],['fog','Fog / horizon color','c'],['far','How far you can see','r',10,300,1],['amb','Overall brightness','r',0,2,.05],['ambC','Overall light color','c'],['sun','Sun / moon brightness','r',0,2,.05],['sunC','Sun / moon color','c']];
function lightDlg(){let d=root.querySelector('.zme-dlg');if(d)d.remove();d=document.createElement('div');d.className='zme-dlg';d.style.cssText='position:absolute;right:12px;bottom:12px;z-index:6;background:#26282c;border:1px solid #4a4e57;border-radius:8px;padding:12px 16px;width:300px';
 let h='<div style="display:flex;align-items:center;margin-bottom:6px"><b style="font-size:15px">Your lighting</b><span style="flex:1"></span><button class="go" data-d="ok">Done</button></div>';
 for(const[k,l,t,a,b,st]of LF)h+=`<div style="display:flex;justify-content:space-between;align-items:center;gap:8px;margin:7px 0"><span>${l}</span>`+(t==='c'?`<input type="color" data-l="${k}" value="${light[k]}" style="width:54px;height:28px;padding:0">`:`<input type="range" data-l="${k}" min="${a}" max="${b}" step="${st}" value="${light[k]}" style="width:130px">`)+'</div>';
 h+='<div style="margin-top:6px">Start from: '+MOODS.filter(q=>q[0]!=='custom').map(q=>`<button data-pre="${q[0]}" style="margin:2px;padding:3px 7px">${q[1]}</button>`).join('')+'</div><div class="hint">Playtest to see it in the game. 3D view shows a rough preview.</div>';
 d.innerHTML=h;root.appendChild(d);d.querySelectorAll('[data-l]').forEach(el=>el.oninput=()=>{light[el.dataset.l]=el.type==='range'?+el.value:el.value;autosave();dirty=true});
 d.querySelectorAll('[data-pre]').forEach(b=>b.onclick=()=>{const P=LPRE[b.dataset.pre];if(P){Object.assign(light,P);autosave();dirty=true;lightDlg()}});d.querySelector('[data-d=ok]').onclick=()=>d.remove()}
const LPRE={night:LIGHT0,dusk:{sky:'#2a1830',fog:'#6a3a22',far:140,amb:.62,ambC:'#ffc099',sun:.8,sunC:'#ff9e66'},day:{sky:'#5a8ad0',fog:'#a8b0bc',far:200,amb:1,ambC:'#e6ebff',sun:1.1,sunC:'#fff2d8'},fog:{sky:'#202428',fog:'#2a2e32',far:36,amb:.45,ambC:'#99a3b8',sun:.3,sunC:'#99a6bf'},boss:{sky:'#120004',fog:'#3a0806',far:72,amb:.46,ambC:'#f27366',sun:.42,sunC:'#ff806b'},dark:{sky:'#000000',fog:'#020203',far:30,amb:.16,ambC:'#808cb3',sun:.06,sunC:'#808cb3'}};
function rulesDlg(){let d=root.querySelector('.zme-dlg');if(d)d.remove();d=document.createElement('div');d.className='zme-dlg';
 d.style.cssText='position:absolute;inset:0;z-index:6;background:#000a;display:flex;align-items:center;justify-content:center';
 const R=rules,ty=R.types||{},num=(k,def,st)=>`<input type="number" data-r="${k}" step="${st}" min="0" value="${R[k]!=null?R[k]:def}" style="width:80px">`;
 let h='<div style="background:#26282c;border:1px solid #4a4e57;border-radius:8px;padding:14px 18px;max-width:760px;width:94%;max-height:88vh;overflow:auto"><div style="display:flex;align-items:center;margin-bottom:6px"><b style="font-size:16px">Waves &amp; enemies</b><span style="flex:1"></span><button data-d="reset">Reset to normal</button> <button class="go" data-d="ok" style="margin-left:6px">Done</button></div>';
 h+='<div style="display:grid;grid-template-columns:repeat(auto-fit,minmax(230px,1fr));gap:4px 18px">';
 for(const[t,L]of RF){h+=`<div><h4 style="margin:10px 0 6px">${t}</h4>`;for(const[k,l,def,st]of L)h+=`<div style="display:flex;justify-content:space-between;gap:8px;margin:4px 0;align-items:center"><span>${l}</span>${num(k,def,st)}</div>`;h+='</div>'}
 h+=`</div><div style="margin:6px 0"><span>Win message</span> <input data-e="1" maxlength="120" style="width:60%" value="${esc(endText)}" placeholder="You made it out alive."></div><div class="hint" style="margin-top:2px">Place an Ending block on the map to let players escape and win.</div>`;
 h+='<h4 style="margin:14px 0 6px">Enemy types</h4><table style="border-collapse:collapse;width:100%"><tr style="color:#aab;text-align:left"><th>Type</th><th>On</th><th>Chance</th><th>From wave</th><th>Health &times;</th><th>Speed &times;</th><th>Damage &times;</th></tr>';
 for(const[k,n]of ZTYP){const c=ty[k]||{on:k==='walker'?1:0};const f=(q,def,st)=>`<input type="number" data-t2="${k}" data-q="${q}" step="${st}" min="0" value="${c[q]!=null?c[q]:def}" style="width:62px">`;
  h+=`<tr><td>${n}</td><td><input type="checkbox" data-t2="${k}" data-q="on" ${c.on?'checked':''}></td><td>${f('w',1,1)}</td><td>${f('from',1,1)}</td><td>${f('hp',1,.1)}</td><td>${f('spd',1,.1)}</td><td>${f('dmg',1,.1)}</td></tr>`}
 h+='</table><div class="hint">Turned-on types mix into normal waves by their chance. Hound waves (set above) happen either way.</div>';
 h+='<h4 style="margin:14px 0 6px">Wave by wave</h4><div id="zme-wv"></div><button data-d="addw" style="margin-top:6px">+ Add a wave rule</button><div class="hint">Set the exact zombie count, a single enemy type, or force a boss for any wave.</div></div>';
 d.innerHTML=h;root.appendChild(d);
 const wvEl=d.querySelector('#zme-wv'),WV=()=>R.waves||(R.waves={});
 const drawW=()=>{const keys=Object.keys(R.waves||{}).sort((a,b)=>a-b);wvEl.innerHTML=keys.map(w=>{const q=R.waves[w];return`<div style="display:flex;flex-wrap:wrap;gap:6px;align-items:center;margin:4px 0">Wave <input type="number" min="1" data-w="${w}" data-f="w" value="${w}" style="width:56px"> zombies <input type="number" min="0" data-w="${w}" data-f="n" value="${q.n!=null?q.n:''}" placeholder="auto" style="width:64px"> type <select data-w="${w}" data-f="only"><option value="">mixed</option>${ZTYP.map(t=>`<option value="${t[0]}" ${q.only===t[0]?'selected':''}>${t[1]} only</option>`).join('')}</select> boss <select data-w="${w}" data-f="boss"><option value="">auto</option><option value="1" ${q.boss===1?'selected':''}>yes</option><option value="0" ${q.boss===0?'selected':''}>no</option></select> <button data-w="${w}" data-f="x">&#10005;</button></div>`}).join('')||'<div class="hint" style="margin:0">No wave rules yet.</div>';
  wvEl.querySelectorAll('[data-f]').forEach(el=>{const w=el.dataset.w,f=el.dataset.f;
   if(f==='x'){el.onclick=()=>{delete R.waves[w];if(!Object.keys(R.waves).length)delete R.waves;drawW();autosave()};return}
   el.onchange=()=>{const q=WV()[w];
    if(f==='w'){const nw=Math.max(1,+el.value|0);if(nw!=w&&!R.waves[nw]){R.waves[nw]=q;delete R.waves[w]}drawW()}
    else if(f==='n'){if(el.value==='')delete q.n;else q.n=Math.max(0,+el.value|0)}else if(f==='only'){if(el.value)q.only=el.value;else delete q.only}else if(f==='boss'){if(el.value==='')delete q.boss;else q.boss=+el.value}autosave()}})};
 drawW();
 d.querySelectorAll('[data-r]').forEach(el=>el.onchange=()=>{const v=parseFloat(el.value);if(isFinite(v))rules[el.dataset.r]=Math.max(0,v);else delete rules[el.dataset.r];autosave()});
 d.querySelector('[data-e]').oninput=e=>{endText=e.target.value.slice(0,120);autosave()};
 d.querySelectorAll('[data-t2]').forEach(el=>el.onchange=()=>{if(!R.types){R.types={};for(const[k]of ZTYP)R.types[k]={on:k==='walker'?1:0}}const c=R.types[el.dataset.t2]||(R.types[el.dataset.t2]={});
  if(el.dataset.q==='on')c.on=el.checked?1:0;else{const v=parseFloat(el.value);if(isFinite(v))c[el.dataset.q]=Math.max(0,v)}autosave()});
 d.querySelector('[data-d=addw]').onclick=()=>{const w=WV();let n=1;while(w[n])n++;w[n]={};drawW();autosave()};
 d.querySelector('[data-d=reset]').onclick=()=>{if(!confirm('Put all wave and enemy settings back to normal?'))return;rules={};endText='';rulesDlg();autosave()};
 d.querySelector('[data-d=ok]').onclick=()=>d.remove();d.onclick=e=>{if(e.target===d)d.remove()}}
// ---------- Admin endorsed maps: send this map to duke / sub-admins (endorsed-maps.sql) ----------
const SB='https://zznsfdcpondfnacherxv.supabase.co',SBK='sb_publishable_P6Xw_9hNrt-1_sKE7SsN7w_nN7eum3I';
const stable=v=>Array.isArray(v)?'['+v.map(stable).join(',')+']':v&&typeof v==='object'?'{'+Object.keys(v).filter(k=>v[k]!==undefined).sort().map(k=>JSON.stringify(k)+':'+stable(v[k])).join(',')+'}':JSON.stringify(v===undefined?null:v);
// same as zombie-apocalypse/endorsed-maps.js canon()
const canon=m=>stable({w:m.w,h:m.h,g:m.g,o:m.o,p:m.p||'',pal:m.pal||[],rules:m.rules||{},mood:m.mood||'night',light:m.mood==='custom'?m.light||null:null,roof:!!m.roof,endText:m.endText||''});
async function sendEndorse(){const el=root.querySelector('#zme-bux'),btn=root.querySelector('#zme-bsend');const bad=check().filter(c=>!c[0]&&/spawn|Zombies can/.test(c[1]));if(bad.length){el.textContent='Fix the map first: '+bad.map(c=>c[1]).join(', ');return}
 btn.disabled=true;el.textContent='Sending...';try{const m=enc(),b=await crypto.subtle.digest('SHA-256',new TextEncoder().encode(canon(m))),h=Array.from(new Uint8Array(b)).map(x=>x.toString(16).padStart(2,'0')).join('');
  let author='';try{const a=JSON.parse(localStorage.getItem('unbloxed_av')||'null');author=a&&(a.name||a.user||a.username)||''}catch(e){}
  const r=await fetch(SB+'/rest/v1/rpc/zmap_submit',{method:'POST',headers:{apikey:SBK,Authorization:'Bearer '+SBK,'Content-Type':'application/json'},body:JSON.stringify({p_hash:h,p_name:name,p_author:String(author).slice(0,24),p_map:m})});const t=await r.text();if(!r.ok)throw new Error(/does not exist|function/i.test(t)?'Endorsements are not set up yet (run endorsed-maps.sql).':/too big/.test(t)?'This map is too big to send (remove some photo paints).':/too many/.test(t)?'Too many maps are waiting. Try again later.':'Could not send ('+r.status+')');
  const st=JSON.parse(t);el.textContent=st==='endorsed'?'Endorsed! Players earn Bux on this map and it is listed under Admin endorsed maps.':st==='rejected'?'An admin turned this map down. Change it and send it again.':'Sent. Waiting for an admin to endorse it. Until then it gives no Bux.'}catch(e){el.textContent=e.message}btn.disabled=false}
// Render: the map exactly as the game draws it, shown right here in the editor's view area (game page in ?render=1 mode)
let rframe=null;
function setRender(on){const btn=root.querySelector('[data-a=render]');if(rframe){rframe.src='about:blank';rframe.remove();rframe=null}btn.classList.toggle('go',!!on);if(!on)return;
 try{localStorage.setItem('za_custom_map',JSON.stringify(enc()))}catch(e){}
 rframe=document.createElement('iframe');rframe.style.cssText='position:absolute;inset:0;width:100%;height:100%;border:0;z-index:3;background:#000';rframe.src='../zombie-apocalypse.html?map=custom&test=1&render=1';cv.parentNode.appendChild(rframe);toast('Render: drag to look, WASD to fly. Press Render again to keep building.')}
// playtest inside Studio: the game runs in a frame over the editor and starts straight into the map (?test=1 skips the menu)
function playtest(render){let w=root.querySelector('.zme-pt');if(w)w.remove();w=document.createElement('div');w.className='zme-pt';w.style.cssText='position:absolute;inset:0;z-index:5;background:#000;display:flex;flex-direction:column';
 w.innerHTML='<div style="display:flex;gap:8px;align-items:center;padding:6px 10px;background:#1b1c20;color:#ddd;font-size:13px"><b>'+(render?'Render':'Playtest')+'</b><span style="color:#99a">'+(render?'Click to look. WASD fly, Space/E up, Q/C down, Shift slow. Esc frees the mouse':'Esc frees the mouse')+'</span><span style="flex:1"></span><button data-pt="r">Restart</button><button class="go" data-pt="x">'+(render?'Back to editing':'Stop test')+'</button></div><iframe allow="fullscreen; autoplay" style="flex:1;border:0;width:100%"></iframe>';
 const f=w.querySelector('iframe'),src='../zombie-apocalypse.html?map=custom&test=1'+(render?'&render=1':'');f.src=src;
 w.querySelector('[data-pt=x]').onclick=()=>{f.src='about:blank';w.remove()};w.querySelector('[data-pt=r]').onclick=()=>{try{localStorage.setItem('za_custom_map',JSON.stringify(enc()))}catch(e){}f.src=src};
 root.appendChild(w);setTimeout(()=>{try{f.focus()}catch(e){}},300)}
function toast(t){let el=root.querySelector('.zme-toast');if(!el){el=document.createElement('div');el.className='zme-toast';el.style.cssText='position:absolute;left:50%;bottom:24px;transform:translateX(-50%);background:#000c;color:#fff;padding:8px 14px;border-radius:6px;pointer-events:none';root.appendChild(el)}
 el.textContent=t;el.style.opacity=1;clearTimeout(el._t);el._t=setTimeout(()=>el.style.opacity=0,2200)}
function refreshMaps(){const s=root.querySelector('#zme-maps'),names=Object.keys(store());s.innerHTML='<option value="">Open map...</option>'+names.map(n=>`<option value="${esc(n)}">${esc(n)}</option>`).join('')}
function perkGrid(cur){return `<div class="gg">${PERKS.map(q=>`<button data-perk="${q[0]}" class="${q[0]===(cur||'')?'on':''}"><b>${q[1]}</b><i>${q[2]?q[2]+' pts':'random'}</i></button>`).join('')}</div>`}
function gunGrid(cur){return `<div class="gg">${GUNS.map(q=>`<button data-gun="${q[0]}" class="${q[0]===cur?'on':''}"><b>${q[1]}</b><i>${q[2]} pts</i></button>`).join('')}</div>`}
function options(){let h='';
 if(sel){const n=OBJNAME[sel.t]+(sel.t==='door'&&sel.power?' (power)':'');h+=`<h4>Selected: ${n}</h4>`;
  if(sel.t==='door')h+=`<label>Price</label><input id="zo-cost" type="number" min="0" step="250" value="${sel.cost}" ${sel.power?'disabled':''}><label><input id="zo-pow" type="checkbox" ${sel.power?'checked':''}> Opens when the power is on</label>`;
  if(sel.t==='gun')h+=`<label>Gun</label>${gunGrid(sel.g)}<label>Price</label><input id="zo-gcost" type="number" min="0" step="50" value="${sel.cost}">`;
  if(sel.t==='perk')h+=`<label>Perk</label>${perkGrid(sel.p)}`;
  if(sel.t==='exit')h+=`<label>Opens on wave</label><input id="zo-ew" type="number" min="0" max="999" value="${sel.wave|0}"><div class="hint">0 = open from the start. Reaching it wins the game.</div>`;
  h+=`<div style="margin-top:10px"><button id="zo-del">Delete</button></div>`}
 else if(tool==='paint'){h+=`<h4>Paint</h4><label>Color</label><div style="display:flex;gap:6px"><input id="zo-col" type="color" value="${brushCol}" style="width:48px;height:30px;padding:0"><button id="zo-addc">Add color</button></div>`+
  `<label>Photo</label><button id="zo-photo">Add photo...</button><input id="zo-file" type="file" accept="image/*" style="display:none">`+
  `<label>Pick a paint</label><div id="zo-pal" style="display:flex;flex-wrap:wrap;gap:4px"><button data-b="0" title="No paint (back to normal)" style="width:34px;height:34px;padding:0;${brush===0?'outline:2px solid #fff':''}">&#10005;</button>`+
  pal.map((q,n)=>`<button data-b="${n+1}" title="${q.img?'Photo':q.c}" style="width:34px;height:34px;padding:0;background:${q.img?`url(${q.img}) center/cover`:q.c};${brush===n+1?'outline:2px solid #fff':''}"></button>`).join('')+`</div>`+
  `<div class="hint">${pal.length}/40 paints. Each photo is about 5 KB.</div>`+(brush?`<div style="margin-top:6px"><button id="zo-palx">Remove this paint</button></div>`:'')}
 else if(tool==='floor')h+=`<h4>Floor</h4><label>Type</label><select id="zo-ft">${FLOORS.map(f=>`<option value="${f[0]}" ${f[0]===floorT?'selected':''}>${f[1]}</option>`).join('')}</select>`;
 else if(tool==='wall')h+=`<h4>Wall</h4><label>Style</label><select id="zo-wt">${WALLS.map(f=>`<option value="${f[0]}" ${f[0]===wallT?'selected':''}>${f[1]}</option>`).join('')}</select><label><input id="zo-box" type="checkbox" ${wallBox?'checked':''}> Drag a box (off = straight line)</label>`;
 else if(tool==='door'||tool==='pdoor')h+=`<h4>${tool==='door'?'Door':'Power door'}</h4>`+(tool==='door'?`<label>Price for new doors</label><input id="zo-dc" type="number" min="0" step="250" value="${doorCost}">`:'<div class="hint">Opens for free when someone turns on the power switch.</div>')+'<div class="hint">Drag along a wall, up to 8 long.</div>';
 else if(tool==='perk')h+=`<h4>Perk machine</h4><label>Perk</label>${perkGrid(perkId)}<div class="hint">Each machine sells the perk you pick.</div>`;
 else if(tool==='gun')h+=`<h4>Wall-buy gun</h4><label>Gun</label>${gunGrid(gunId)}<div class="hint">Place it next to a wall.</div>`;
 else{const t=TOOLS.find(q=>q[0]===tool);h+=`<h4>${t?t[1]:''}</h4>`+(HINT[tool]?`<div class="hint">${HINT[tool]}</div>`:'')}
 panel.innerHTML=h;const $=id=>panel.querySelector(id);
 if($('#zo-cost'))$('#zo-cost').onchange=e=>{snap();sel.cost=Math.max(0,+e.target.value|0);doorCost=sel.cost;autosave();dirty=true};
 if($('#zo-pow'))$('#zo-pow').onchange=e=>{snap();sel.power=e.target.checked;sync()};
 panel.querySelectorAll('[data-perk]').forEach(b=>b.onclick=()=>{const v=b.dataset.perk;if(sel&&sel.t==='perk'){snap();if(v)sel.p=v;else delete sel.p;sync()}else{perkId=v;options()}});
 panel.querySelectorAll('[data-gun]').forEach(b=>b.onclick=()=>{const v=b.dataset.gun;if(sel&&sel.t==='gun'){snap();sel.g=v;sel.cost=(GUNS.find(q=>q[0]===v)||GUNS[0])[2];sync()}else{gunId=v;options()}});
 if($('#zo-gcost'))$('#zo-gcost').onchange=e=>{snap();sel.cost=Math.max(0,+e.target.value|0);autosave();dirty=true};
 if($('#zo-ew'))$('#zo-ew').onchange=e=>{snap();sel.wave=Math.max(0,Math.min(999,+e.target.value|0));autosave();dirty=true};
 if($('#zo-del'))$('#zo-del').onclick=()=>{snap();o=o.filter(q=>q!==sel);sel=null;sync()};
 if($('#zo-ft'))$('#zo-ft').onchange=e=>floorT=+e.target.value;if($('#zo-wt'))$('#zo-wt').onchange=e=>wallT=+e.target.value;
 if($('#zo-box'))$('#zo-box').onchange=e=>wallBox=e.target.checked;if($('#zo-dc'))$('#zo-dc').onchange=e=>doorCost=Math.max(0,+e.target.value|0);
 if($('#zo-col'))$('#zo-col').oninput=e=>brushCol=e.target.value;
 if($('#zo-addc'))$('#zo-addc').onclick=()=>addPaint({c:brushCol});
 if($('#zo-photo'))$('#zo-photo').onclick=()=>$('#zo-file').click();
 if($('#zo-file'))$('#zo-file').onchange=e=>{const f=e.target.files&&e.target.files[0];if(f)photo(f)};
 panel.querySelectorAll('[data-b]').forEach(b=>b.onclick=()=>{brush=+b.dataset.b;options()});
 if($('#zo-palx'))$('#zo-palx').onclick=()=>{snap();const n=brush;pal.splice(n-1,1);for(let k=0;k<p.length;k++){if(p[k]===n)p[k]=0;else if(p[k]>n)p[k]--}brush=0;sync()}}
function addPaint(q){if(pal.length>=40){toast('40 paints max: remove one first');return}const same=pal.findIndex(x=>x.c&&x.c===q.c);if(same>=0){brush=same+1;options();return}snap();pal.push(q);brush=pal.length;sync()}
// photo -> small square texture (64px JPEG, ~5 KB) so maps never ship big texture files
function photo(f){if(!/^image\//.test(f.type)){toast('That is not a picture');return}const url=URL.createObjectURL(f),im=new Image();
 im.onload=()=>{const S=64,c=document.createElement('canvas');c.width=c.height=S;const x=c.getContext('2d'),m=Math.min(im.width,im.height);x.drawImage(im,(im.width-m)/2,(im.height-m)/2,m,m,0,0,S,S);URL.revokeObjectURL(url);
  let d=c.toDataURL('image/jpeg',.8);if(d.length>12000)d=c.toDataURL('image/jpeg',.6);addPaint({img:d})};
 im.onerror=()=>{URL.revokeObjectURL(url);toast('Could not read that picture')};im.src=url}
function sync(){root.querySelectorAll('[data-t]').forEach(b=>b.classList.toggle('on',b.dataset.t===tool));root.querySelector('#zme-name').value=name;root.querySelector('#zme-mood').value=mood;root.querySelector('#zme-roof').checked=roof;options();
 checkEl.innerHTML=check().map(c=>`<div class="${c[0]?'ok':'bad'}">${c[0]?'&#10004;':'&#10006;'} ${esc(c[1])}</div>`).join('');autosave();dirty=true}
function fit(){const r=cv.getBoundingClientRect();let x0=W,z0=H,x1=0,z1=0;for(let j=0;j<H;j++)for(let i=0;i<W;i++)if(g[j*W+i]){x0=Math.min(x0,i);x1=Math.max(x1,i);z0=Math.min(z0,j);z1=Math.max(z1,j)}
 if(x0>x1){x0=30;x1=70;z0=30;z1=70}x0-=8;z0-=8;x1+=9;z1+=9;view.cs=Math.max(3,Math.min(30,Math.min(r.width/(x1-x0),r.height/(z1-z0))));view.px=r.width/2-(x0+x1)/2*view.cs;view.py=r.height/2-(z0+z1)/2*view.cs;dirty=true}
// ---------- drawing ----------
let IMG={};function imgOf(u){if(!IMG[u]){const im=new Image();im.onload=()=>dirty=true;im.src=u;IMG[u]=im}return IMG[u]}
const COL={};for(const f of FLOORS)COL[f[0]]=f[2];for(const f of WALLS)COL[f[0]]=f[2];
function draw(){const r=cv.getBoundingClientRect(),dpr=Math.min(2,window.devicePixelRatio||1);if(cv.width!==Math.round(r.width*dpr)||cv.height!==Math.round(r.height*dpr)){cv.width=Math.round(r.width*dpr);cv.height=Math.round(r.height*dpr)}
 const c=cx,cs=view.cs;c.setTransform(dpr,0,0,dpr,0,0);c.fillStyle='#16171a';c.fillRect(0,0,r.width,r.height);c.save();c.translate(view.px,view.py);
 c.fillStyle='#202a1e';c.fillRect(0,0,W*cs,H*cs);// outside ground
 for(let j=0;j<H;j++)for(let i=0;i<W;i++){const v=g[j*W+i];if(!v)continue;const pv=p[j*W+i],q=pv&&pal[pv-1];
  if(q&&q.img){const im=imgOf(q.img);if(im.complete&&im.naturalWidth){c.drawImage(im,i*cs,j*cs,cs+.5,cs+.5)}else{c.fillStyle='#888';c.fillRect(i*cs,j*cs,cs+.5,cs+.5)}}
  else{c.fillStyle=q?q.c:COL[v]||'#888';c.fillRect(i*cs,j*cs,cs+.5,cs+.5)}
  if(isWall(v)&&q&&cs>=6){c.strokeStyle='rgba(0,0,0,.45)';c.lineWidth=1;c.strokeRect(i*cs+.5,j*cs+.5,cs-1,cs-1)}}
 if(cs>=6){c.strokeStyle='rgba(255,255,255,.05)';c.lineWidth=1;c.beginPath();for(let i=0;i<=W;i++){c.moveTo(i*cs,0);c.lineTo(i*cs,H*cs)}for(let j=0;j<=H;j++){c.moveTo(0,j*cs);c.lineTo(W*cs,j*cs)}c.stroke()}
 c.strokeStyle='#555';c.strokeRect(0,0,W*cs,H*cs);
 for(const b of o){const col=b.t==='door'&&b.power?'#3a8ad0':OBJCOL[b.t];c.fillStyle=col;
  if(b.x0!=null){const x=Math.min(b.x0,b.x1),z=Math.min(b.z0,b.z1),w=Math.abs(b.x1-b.x0)+1,h=Math.abs(b.z1-b.z0)+1;c.fillRect(x*cs,z*cs,w*cs,h*cs);
   if(b.t==='bar'){c.strokeStyle='#3a1a10';c.lineWidth=Math.max(1,cs/8);c.beginPath();for(let k=1;k<4;k++){if(w>h){c.moveTo(x*cs,(z+k/4)*cs);c.lineTo((x+w)*cs,(z+k/4)*cs)}else{c.moveTo((x+k/4)*cs,z*cs);c.lineTo((x+k/4)*cs,(z+h)*cs)}}c.stroke()}
   if(b.t==='door'&&cs>=5){c.fillStyle='#fff';c.font=`bold ${Math.max(10,Math.min(14,cs*.9))}px Arial`;c.fillText(b.power?'power':String(b.cost),x*cs,z*cs-3)}}
  else{const ex=b.ax==='x'?.5:0,ez=b.ax==='z'?.5:0;if(b.ax){const pd=cs*.1;c.fillRect(b.x*cs+pd,b.z*cs+pd,(b.ax==='x'?2:1)*cs-2*pd,(b.ax==='z'?2:1)*cs-2*pd)}else{c.beginPath();c.arc((b.x+.5)*cs,(b.z+.5)*cs,Math.max(2.5,cs*.45),0,7);c.fill()}if(cs>=9){c.fillStyle='#111';c.font=`bold ${cs*.6|0}px Arial`;c.textAlign='center';c.fillText(b.t==='perk'?(PERKS.find(q=>q[0]===(b.p||''))||PERKS[0])[3]:{spawn:'P',box:'?',gun:'G',power:'!',forge:'F',lamp:'L',exit:'E',zs:'Z',bench:'W'}[b.t]||'',(b.x+.5+ex)*cs,(b.z+.72+ez)*cs);c.textAlign='left'}
   if(b.t==='gun'&&cs>=6){c.fillStyle='#fff';c.font=`${Math.max(10,cs*.7|0)}px Arial`;c.fillText((GUNS.find(q=>q[0]===b.g)||[0,b.g])[1]+' '+b.cost,(b.x+(b.ax==='x'?2.1:1.1))*cs,(b.z+.75)*cs)}}
  if(b===sel){c.strokeStyle='#fff';c.lineWidth=2;c.setLineDash([4,3]);const cl=objCells(b),xs=cl.map(q=>q[0]),zs=cl.map(q=>q[1]);c.strokeRect(Math.min(...xs)*cs-2,Math.min(...zs)*cs-2,(Math.max(...xs)-Math.min(...xs)+1)*cs+4,(Math.max(...zs)-Math.min(...zs)+1)*cs+4);c.setLineDash([])}}
 // preview
 const pv=drag&&!drag.pan?drag:hover?{a:hover,b:hover}:null;
 if(pv&&tool!=='select'){c.fillStyle='rgba(255,255,255,.25)';c.strokeStyle='#fff';c.lineWidth=1;let cells;
  if(tool==='door'||tool==='pdoor'){const L=lineFrom(pv.a,pv.b,8);cells=objCells({x0:L[0],z0:L[1],x1:L[2],z1:L[3]})}
  else if(tool==='bar'){const L=barCells(pv.b[0],pv.b[1]);cells=objCells({x0:L[0],z0:L[1],x1:L[2],z1:L[3]})}
  else if(tool==='wall'&&!(wallBox&&pv.a[0]!==pv.b[0]&&pv.a[1]!==pv.b[1])){const L=lineFrom(pv.a,pv.b);cells=objCells({x0:L[0],z0:L[1],x1:L[2],z1:L[3]})}
  else if(tool==='floor'||tool==='wall'||tool==='erase'||tool==='paint'){const x0=Math.min(pv.a[0],pv.b[0]),z0=Math.min(pv.a[1],pv.b[1]),w=Math.abs(pv.a[0]-pv.b[0])+1,h=Math.abs(pv.a[1]-pv.b[1])+1;
   c.fillRect(x0*cs,z0*cs,w*cs,h*cs);c.strokeRect(x0*cs,z0*cs,w*cs,h*cs);if(w>1||h>1){c.fillStyle='#fff';c.font='12px Arial';c.fillText(w+' x '+h,x0*cs,z0*cs-4)}}
  else cells=place2(tool,pv.b[0],pv.b[1]).cells;
  if(cells)for(const q of cells){c.fillRect(q[0]*cs,q[1]*cs,cs,cs);c.strokeRect(q[0]*cs,q[1]*cs,cs,cs)}}
 c.restore()}
// ---------- 3D mode: the same map in 3D (orbit camera), and you can keep drawing in it ----------
let v3=false,R3=null,moveMode=false;const K3={};addEventListener('keydown',e=>{if(/INPUT|SELECT|TEXTAREA/.test((e.target||{}).tagName||''))return;K3[e.code]=1},true);addEventListener('keyup',e=>{K3[e.code]=0},true);addEventListener('blur',()=>{for(const k in K3)K3[k]=0});const cam3={yaw:.6,pitch:1.05,dist:45,tx:50,tz:50};
const MOOD3={night:['#0b0f16',.55,.5],dusk:['#3a2418',.7,.8],day:['#8fb0d0',1,1.1],fog:['#5a5e64',.6,.4],boss:['#2a0606',.6,.5],dark:['#030304',.3,.2]};
const OBJH={bench:[.8,1.1],zs:[.9,.15],spawn:[.9,.12],box:[1,.8],perk:[.9,2.2],gun:[.9,1],power:[.7,1.6],forge:[1,1],lamp:[.25,4.5],exit:[1.6,.12]};
function init3(){if(R3||typeof THREE==='undefined')return R3;const c=document.createElement('canvas');c.style.cssText='position:absolute;inset:0;width:100%;height:100%;display:none;cursor:crosshair';cv.parentNode.appendChild(c);
 const rd=new THREE.WebGLRenderer({canvas:c,antialias:false});rd.setPixelRatio(Math.min(1.5,window.devicePixelRatio||1));
 const sc=new THREE.Scene(),cm=new THREE.PerspectiveCamera(55,1,.1,600),hemi=new THREE.HemisphereLight(0xdde4ff,0x332a22,.7),sun=new THREE.DirectionalLight(0xfff0dd,.8);sun.position.set(30,60,20);sc.add(hemi,sun);
 const grid=new THREE.GridHelper(W,W,0x3a4a3a,0x26302a);grid.position.set(W/2,0,H/2);sc.add(grid);
 const hov=new THREE.Mesh(new THREE.BoxGeometry(1,.2,1),new THREE.MeshBasicMaterial({color:0xffffff,transparent:true,opacity:.35,depthWrite:false}));sc.add(hov);
 c.addEventListener('contextmenu',e=>e.preventDefault());c.addEventListener('pointerdown',down);
 c.addEventListener('wheel',e=>{e.preventDefault();cam3.dist=Math.max(6,Math.min(160,cam3.dist*(e.deltaY<0?1/1.12:1.12)));dirty=true},{passive:false});
 R3={c,rd,sc,cm,hemi,sun,hov,grp:null,key:'',box:new THREE.BoxGeometry(1,1,1),cyl:new THREE.CylinderGeometry(.5,.5,1,10)};return R3}
function set3(on){if(on&&!init3()){toast('3D needs the Studio page');return}v3=on;R3.c.style.display=on?'block':'none';cv.style.display=on?'none':'';root.querySelector('[data-a=v3]').classList.toggle('go',on);
 if(on){let x0=W,z0=H,x1=0,z1=0;for(let j=0;j<H;j++)for(let i=0;i<W;i++)if(g[j*W+i]){x0=Math.min(x0,i);x1=Math.max(x1,i);z0=Math.min(z0,j);z1=Math.max(z1,j)}
  if(x0<=x1){cam3.tx=(x0+x1+1)/2;cam3.tz=(z0+z1+1)/2;cam3.dist=Math.max(14,Math.min(120,Math.max(x1-x0,z1-z0)*1.3))}}R3.key='';dirty=true;if(on)draw3()}
function cell3(e){const r=R3.c.getBoundingClientRect(),v=new THREE.Vector2((e.clientX-r.left)/r.width*2-1,-(e.clientY-r.top)/r.height*2+1),rc=new THREE.Raycaster();R3.cm.updateMatrixWorld();rc.setFromCamera(v,R3.cm);
 const d=rc.ray.direction,o0=rc.ray.origin;if(Math.abs(d.y)<1e-4)return[-1,-1];const t=-o0.y/d.y;if(t<0)return[-1,-1];return[Math.floor(o0.x+d.x*t),Math.floor(o0.z+d.z*t)]}
function build3(){const S=R3;if(S.grp){S.sc.remove(S.grp);S.grp.traverse(m=>{if(m.isInstancedMesh||m.isMesh)m.material.dispose()})}const grp=new THREE.Group();S.grp=grp;S.sc.add(grp);
 const fl=[],wl=[];for(let k=0;k<g.length;k++){const v=g[k];if(!v)continue;const q=p[k]&&pal[p[k]-1],col=q&&q.c?q.c:q&&q.img?'#b0a090':COL[v]||'#888';(isWall(v)?wl:fl).push([k%W,(k/W)|0,col])}
 const m4=new THREE.Matrix4(),C3=new THREE.Color();
 const inst=(L,h,y)=>{if(!L.length)return;const im=new THREE.InstancedMesh(S.box,new THREE.MeshLambertMaterial({color:0xffffff}),L.length);L.forEach((c,n)=>{m4.makeScale(1,h,1).setPosition(c[0]+.5,y,c[1]+.5);im.setMatrixAt(n,m4);im.setColorAt(n,C3.set(c[2]))});grp.add(im)};
 inst(fl,.1,.05);inst(wl,3.6,1.8);
 for(const b of o){const col=b.t==='door'&&b.power?'#3a8ad0':OBJCOL[b.t]||'#fff',mat=new THREE.MeshLambertMaterial({color:col});
  if(b.x0!=null){const x=Math.min(b.x0,b.x1),z=Math.min(b.z0,b.z1),w=Math.abs(b.x1-b.x0)+1,d=Math.abs(b.z1-b.z0)+1,h=3.7,m=new THREE.Mesh(S.box,mat);m.scale.set(w*1.02,h,d*1.02);m.position.set(x+w/2,h/2,z+d/2);grp.add(m)}
  else{const hs=OBJH[b.t]||[.8,1],m=new THREE.Mesh(b.t==='lamp'||b.t==='zs'||b.t==='spawn'?S.cyl:S.box,mat);m.scale.set(hs[0]*(b.ax==='x'?2:1),hs[1],hs[0]*(b.ax==='z'?2:1));m.position.set(b.x+.5+(b.ax==='x'?.5:0),hs[1]/2+.1,b.z+.5+(b.ax==='z'?.5:0));grp.add(m);
   if(b.t==='exit'){const bm=new THREE.Mesh(S.cyl,new THREE.MeshBasicMaterial({color:0x60ff90,transparent:true,opacity:.25,depthWrite:false}));bm.scale.set(1.3,5,1.3);bm.position.set(b.x+.5,2.6,b.z+.5);grp.add(bm)}
   if(b===sel){const s=new THREE.Mesh(S.box,new THREE.MeshBasicMaterial({color:0xffffff,wireframe:true}));s.scale.set(1.1,hs[1]+.3,1.1);s.position.copy(m.position);grp.add(s)}}}}
function draw3(){const S=R3,r=S.c.getBoundingClientRect();if(!r.width)return;const w=Math.round(r.width),h=Math.round(r.height);if(S.w!==w||S.h!==h){S.w=w;S.h=h;S.rd.setSize(w,h,false);S.cm.aspect=w/h;S.cm.updateProjectionMatrix()}
 let ck=g.length+o.length*7+(sel?1:0);for(let k=0;k<g.length;k+=1)ck=(ck*31+g[k]*7+p[k])|0;const key=ck+'|'+JSON.stringify(o).length+'|'+pal.length+'|'+(sel?o.indexOf(sel):-1);if(key!==S.key){S.key=key;build3()}
 const M=mood==='custom'?[light.fog,light.amb,light.sun]:MOOD3[mood]||MOOD3.night;S.sc.background=new THREE.Color(M[0]);S.hemi.intensity=M[1];S.sun.intensity=M[2];
 const cp=Math.cos(cam3.pitch);S.cm.position.set(cam3.tx+Math.sin(cam3.yaw)*cp*cam3.dist,Math.sin(cam3.pitch)*cam3.dist,cam3.tz+Math.cos(cam3.yaw)*cp*cam3.dist);S.cm.lookAt(cam3.tx,0,cam3.tz);
 const pv=drag&&!drag.pan?drag:hover?{a:hover,b:hover}:null;S.hov.visible=!!pv&&tool!=='select';
 if(pv){const x0=Math.min(pv.a[0],pv.b[0]),x1=Math.max(pv.a[0],pv.b[0]),z0=Math.min(pv.a[1],pv.b[1]),z1=Math.max(pv.a[1],pv.b[1]);S.hov.scale.set(x1-x0+1,1,z1-z0+1);S.hov.position.set((x0+x1+1)/2,.12,(z0+z1+1)/2)}
 S.rd.render(S.sc,S.cm)}
function loop(){if(open&&v3&&!root.querySelector('.zme-pt')&&!/INPUT|SELECT|TEXTAREA/.test((document.activeElement||{}).tagName||'')){const sp=cam3.dist*.012,sy=Math.sin(cam3.yaw),cy=Math.cos(cam3.yaw);let mv=0;
  if(K3.KeyW){cam3.tx-=sy*sp;cam3.tz-=cy*sp;mv=1}if(K3.KeyS){cam3.tx+=sy*sp;cam3.tz+=cy*sp;mv=1}if(K3.KeyD){cam3.tx+=cy*sp;cam3.tz-=sy*sp;mv=1}if(K3.KeyA){cam3.tx-=cy*sp;cam3.tz+=sy*sp;mv=1}
  if(K3.KeyQ){cam3.dist=Math.min(160,cam3.dist*1.02);mv=1}if(K3.KeyE){cam3.dist=Math.max(6,cam3.dist/1.02);mv=1}if(mv){cam3.tx=Math.max(0,Math.min(W,cam3.tx));cam3.tz=Math.max(0,Math.min(H,cam3.tz));dirty=true}}
 if(open&&dirty){dirty=false;if(v3)draw3();else draw()}requestAnimationFrame(loop)}
function show(on){if(!root)build();open=on;root.classList.toggle('on',on);if(on){refreshMaps();sync();requestAnimationFrame(fit)}}
// ---------- start ----------
function init(){try{const cur=JSON.parse(localStorage.getItem(CUR)||'null');if(cur&&cur.v===1)dec(cur);else starter()}catch(e){starter()}
 const tb=document.getElementById('toolboxbtn'),b=document.createElement('button');b.className='rb';b.id='zmapbtn';b.title='Map creator: build a Zombie Apocalypse map and playtest it';
 b.innerHTML='<i style="font-style:normal;font-size:20px;line-height:24px;text-align:center">&#129503;</i>Map creator';b.onclick=()=>show(true);
 if(tb&&tb.parentNode)tb.parentNode.insertBefore(b,tb.nextSibling);else{b.style.cssText='position:fixed;right:10px;bottom:10px;z-index:50';document.body.appendChild(b)}
 if(/[?&]zmap=1/.test(location.search))show(true)}
window.UBXZMap={show,view:()=>view};
if(document.readyState==='loading')document.addEventListener('DOMContentLoaded',init);else init();
})();
