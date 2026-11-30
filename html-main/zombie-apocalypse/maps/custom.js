// zombie-apocalypse/maps/custom.js -- plays a map made in Unbloxed Studio's Map creator (unbloxed/studio/zmap-editor.js).
// The editor saves the map to localStorage 'za_custom_map'. Play it with zombie-apocalypse.html?map=custom.
// Map format (v1): {v:1,name,w,h,g:string (one char per cell, code=charCode-48), o:[objects]}
//  cell codes: 0 empty ground, 1 concrete, 2 wood, 3 grass, 4 tile, 5 road, 10 brick wall, 11 wood fence, 12 chain fence, 13 concrete wall
//  optional paint: p (one char per cell, palette index+1), pal:[{c:'#rrggbb'}|{img:'data:image/jpeg...' (64px photo)}]
//  objects: exit{x,z,wave} (ending block: reach it to win, from wave N)  door{x0,z0,x1,z1,cost,power} bar{x0,z0,x1,z1} zs{x,z} spawn{x,z} box{x,z} perk{x,z} gun{x,z,g,cost} power{x,z} forge{x,z} lamp{x,z}
// Zones are worked out here: floor cells joined together (walls, doors and barricades split them). The zone with the player spawn is the start.
(function(){
'use strict';
if(!window.ZAMAP||!ZAMAP.register)return;
let src=null;try{src=JSON.parse(localStorage.getItem('za_custom_map')||'null')}catch(e){}
if(!src||src.v!==1||!src.g||!src.o)return;
const P2=Math.PI/2,PI=Math.PI,Wd=src.w,Hd=src.h,OX=-(Wd>>1),OZ=-(Hd>>1);
const g=new Uint8Array(Wd*Hd);for(let k=0;k<g.length;k++)g[k]=Math.max(0,(src.g.charCodeAt(k)||48)-48);
const at=(i,j)=>i<0||j<0||i>=Wd||j>=Hd?0:g[j*Wd+i];
const isWall=c=>c>=10,isFloor=c=>c>=1&&c<10;
const O=src.o,objs=t=>O.filter(o=>o.t===t);
// cells blocked by doors/barricades
const lineCells=o=>{const r=[];for(let i=Math.min(o.x0,o.x1);i<=Math.max(o.x0,o.x1);i++)for(let j=Math.min(o.z0,o.z1);j<=Math.max(o.z0,o.z1);j++)r.push([i,j]);return r};
const blockK=new Uint8Array(Wd*Hd);for(const o of O)if(o.t==='door'||o.t==='bar')for(const[i,j]of lineCells(o))if(i>=0&&j>=0&&i<Wd&&j<Hd)blockK[j*Wd+i]=1;
// flood fill floor regions
const reg=new Int32Array(Wd*Hd).fill(-1);let nreg=0;
for(let k=0;k<g.length;k++){if(reg[k]>=0||!isFloor(g[k])||blockK[k])continue;const st=[k];reg[k]=nreg;
 while(st.length){const c=st.pop(),i=c%Wd,j=(c/Wd)|0;for(const[di,dj]of[[1,0],[-1,0],[0,1],[0,-1]]){const ni=i+di,nj=j+dj;if(ni<0||nj<0||ni>=Wd||nj>=Hd)continue;const nk=nj*Wd+ni;if(reg[nk]<0&&isFloor(g[nk])&&!blockK[nk]){reg[nk]=nreg;st.push(nk)}}}nreg++}
const regAt=(i,j)=>i<0||j<0||i>=Wd||j>=Hd?-1:reg[j*Wd+i];
// renumber: spawn region first
const sp=objs('spawn')[0]||{x:Wd>>1,z:Hd>>1};const map=new Int32Array(Math.max(1,nreg)).fill(-1);let nz=0;
const r0=regAt(sp.x,sp.z);if(r0>=0)map[r0]=nz++;for(let r=0;r<nreg;r++)if(map[r]<0)map[r]=nz++;
const zid=r=>r<0?-1:map[r];
const zones=[];for(let z=0;z<Math.max(1,nz);z++)zones.push({id:z,name:z===0?'Start':'Area '+(z+1),rects:[]});
for(let j=0;j<Hd;j++){let i=0;while(i<Wd){const r=reg[j*Wd+i];if(r<0){i++;continue}let e=i;while(e+1<Wd&&reg[j*Wd+e+1]===r)e++;zones[zid(r)].rects.push([i+OX,j+OZ,e+OX,j+OZ]);i=e+1}}
if(r0<0)zones[0].rects.push([sp.x+OX-1,sp.z+OZ-1,sp.x+OX+1,sp.z+OZ+1]);// spawn on bare ground: tiny start zone
// regions on each side of a door/barricade line
function sides(o){const horiz=o.z0===o.z1&&o.x0!==o.x1,mi=Math.round((o.x0+o.x1)/2),mj=Math.round((o.z0+o.z1)/2);
 return horiz?[[zid(regAt(mi,mj-1)),[0,-1]],[zid(regAt(mi,mj+1)),[0,1]]]:[[zid(regAt(mi-1,mj)),[-1,0]],[zid(regAt(mi+1,mj)),[1,0]]]}
const doors=objs('door').map((o,n)=>{const s=sides(o);let a=s[0][0],b=s[1][0];if(a<0)a=b;if(b<0)b=a;if(a<0)a=b=0;
 return{name:(o.power?'Power door ':'Door ')+(n+1),cells:[Math.min(o.x0,o.x1)+OX,Math.min(o.z0,o.z1)+OZ,Math.max(o.x0,o.x1)+OX,Math.max(o.z0,o.z1)+OZ],zones:[a,b],cost:o.power?0:Math.max(0,o.cost|0),power:!!o.power,style:o.power?'iron':'planks'}});
const windows=[];for(const o of objs('bar')){const s=sides(o);let pick=s[1][0]>=0&&s[0][0]<0?s[1]:s[0][0]>=0?s[0]:s[1];if(pick[0]<0)continue;
 // n points INTO the zone, i.e. from the barricade toward the floor side
 windows.push({cells:[Math.min(o.x0,o.x1)+OX,Math.min(o.z0,o.z1)+OZ,Math.max(o.x0,o.x1)+OX,Math.max(o.z0,o.z1)+OZ],zone:pick[0],n:pick[1]})}
// wall-face placement: [x,z,yaw] for something standing in cell (i,j) against a neighbouring wall
function face(i,j,off){const x=i+OX,z=j+OZ;
 if(isWall(at(i-1,j)))return[x+off,z+.5,P2];if(isWall(at(i+1,j)))return[x+1-off,z+.5,-P2];
 if(isWall(at(i,j-1)))return[x+.5,z+off,0];if(isWall(at(i,j+1)))return[x+.5,z+1-off,PI];return[x+.5,z+.5,0]}
// 2-cell objects (o.ax from the editor): centre of both cells, facing away from the wall
function face2(o,off){const f=face(o.x,o.z,off);if(!o.ax)return f;const f2=face(o.x+(o.ax==='x'?1:0),o.z+(o.ax==='z'?1:0),off);return[(f[0]+f2[0])/2,(f[1]+f2[1])/2,f[2]]}
const boxSpots=objs('box').map(o=>face2(o,.6));
const perkSpots=objs('perk').map(o=>{const f=face(o.x,o.z,.6);if(o.p)f[3]=String(o.p);return f});// o.p = perk picked in the editor
const perkPlaced=perkSpots.length>0;
const wallbuys=objs('gun').map(o=>{const f=face2(o,.03);return{g:o.g||'machpist',cost:Math.max(0,o.cost|0),x:f[0],y:1.55,z:f[1],yaw:f[2]}});
const pw=objs('power')[0],power=pw?face(pw.x,pw.z,.03):null;
const fg=objs('forge')[0],forgeSpot=fg?face2(fg,.75):[sp.x+OX+.5,sp.z+OZ+2.5,0];
const bn=objs('bench')[0];ZAMAP.benchSpot=bn?face2(bn,.6):null;// Workbench (modes.js)
const spawn=[sp.x+OX+.5,sp.z+OZ+.5],spawn2=[sp.x+OX+1.5,sp.z+OZ+.5];
const lamps=objs('lamp').map(o=>[o.x+OX+.5,o.z+OZ+.5,1]);
const spawners=objs('zs').map(o=>[o.x+OX+.5,o.z+OZ+.5]);
// extra perk machines go in the start zone, against a wall if possible
if(!perkPlaced&&perkSpots.length<8){const cand=[];for(let j=0;j<Hd;j++)for(let i=0;i<Wd;i++)if(zid(reg[j*Wd+i])===0&&O.every(o=>Math.abs((o.x??o.x0)-i)+Math.abs((o.z??o.z0)-j)>2)){const f=face(i,j,.6);if(f[2]!==0||isWall(at(i,j-1)))cand.push(f)}
 for(let n=0;perkSpots.length<8&&cand.length&&n<40;n++){const c=cand.splice((n*7919)%cand.length,1)[0];if(perkSpots.every(p=>Math.hypot(p[0]-c[0],p[1]-c[1])>3))perkSpots.push(c)}}
// bounding box keeps trees out of the map
let bx0=1e9,bz0=1e9,bx1=-1e9,bz1=-1e9;for(let j=0;j<Hd;j++)for(let i=0;i<Wd;i++)if(g[j*Wd+i]){bx0=Math.min(bx0,i);bx1=Math.max(bx1,i);bz0=Math.min(bz0,j);bz1=Math.max(bz1,j)}
const town=bx0<1e9?[[bx0+OX-4,bz0+OZ-4,bx1+OX+5,bz1+OZ+5]]:[[-10,-10,10,10]];
const FT={1:'SLAB',2:'WOOD',3:'GRASS',4:'TILE',5:'ROAD'},WS={10:['brick',3.6,0x9a6a58],11:['fence',2.6,0x7a6a52],12:['chain',2.8,0xb0b0b0],13:['stucco',3.6,0x8a8a80]};
function layout(h){const F=h.F;
 for(let j=0;j<Hd;j++){let i=0;while(i<Wd){const c=g[j*Wd+i];if(!c){i++;continue}let e=i;while(e+1<Wd&&g[j*Wd+e+1]===c)e++;
  if(isFloor(c))h.floorT(i+OX,j+OZ,e+OX,j+OZ,F[FT[c]]);else{const w=WS[c]||WS[13];h.wall(i+OX,j+OZ,e+OX,j+OZ,w[0],w[1],w[2])}i=e+1}}
 // floor under doors/barricades so they don't look like holes
 for(const o of O)if(o.t==='door'||o.t==='bar')for(const[i,j]of lineCells(o))h.floorT(i+OX,j+OZ,i+OX,j+OZ,F.SLAB);
 // the void: empty cells are solid (invisible) except a yard behind each barricade where zombies climb in
 const bars=objs('bar').map(o=>[(o.x0+o.x1)/2,(o.z0+o.z1)/2]),HH=h.H(),CC=h.C();
 for(let j=-2;j<Hd+2;j++)for(let i=-2;i<Wd+2;i++){if(at(i,j)||blockK[j*Wd+i]&&i>=0&&j>=0&&i<Wd&&j<Hd)continue;if(bars.some(b=>Math.abs(b[0]-i)<6&&Math.abs(b[1]-j)<6))continue;const k=h.cell(i+OX+.5,j+OZ+.5);if(k>=0&&k<HH.length&&!HH[k]){HH[k]=8;CC[k]=0}}
}
// paint layer from the editor: colored or photo-textured walls/floors, drawn as instanced overlays (one draw call per paint)
const pal=Array.isArray(src.pal)?src.pal.slice(0,200):[],pp=new Uint8Array(Wd*Hd);
if(pal.length&&src.p)for(let k=0;k<pp.length;k++){const v=(src.p.charCodeAt(k)||48)-48;pp[k]=v>0&&v<=pal.length&&g[k]?v:0}
ZAMAP.src=src;ZAMAP.mood=String(src.mood||'night');ZAMAP.light=src.light&&typeof src.light==='object'?src.light:null;
// wave/enemy rules + ending blocks (used by zombie-apocalypse/custom-rules.js)
ZAMAP.rules=src.rules&&typeof src.rules==='object'?src.rules:{};ZAMAP.endText=src.endText||'';
ZAMAP.exits=objs('exit').map(o=>({x:o.x+OX+.5,z:o.z+OZ+.5,wave:Math.max(0,o.wave|0)}));
function decorate(d){if(typeof THREE==='undefined')return;
 // roof: a ceiling over every floor cell at wall height
 if(src.roof){const fl=[];for(let k=0;k<g.length;k++)if(isFloor(g[k])||blockK[k])fl.push(k);if(fl.length){const rg=new THREE.PlaneGeometry(1.02,1.02);rg.rotateX(Math.PI/2);const im=new THREE.InstancedMesh(rg,new THREE.MeshLambertMaterial({color:0x4a4640,side:THREE.DoubleSide}),fl.length),m=new THREE.Matrix4();
  fl.forEach((k,x)=>{m.makeTranslation(k%Wd+OX+.5,3.6,((k/Wd)|0)+OZ+.5);im.setMatrixAt(x,m)});im.receiveShadow=true;d.root.add(im)}}
 // ending blocks: glowing green pad + light beam
 for(const e of ZAMAP.exits){const pad=new THREE.Mesh(new THREE.BoxGeometry(2,.12,2),new THREE.MeshBasicMaterial({color:0x40ff70}));pad.position.set(e.x,.06,e.z);d.root.add(pad);
  const beam=new THREE.Mesh(new THREE.CylinderGeometry(.7,.9,6,12,1,true),new THREE.MeshBasicMaterial({color:0x60ff90,transparent:true,opacity:.22,depthWrite:false,side:THREE.DoubleSide,blending:THREE.AdditiveBlending}));beam.position.set(e.x,3,e.z);d.root.add(beam)}
 if(!pal.length)return;
 const cnt=pal.map(()=>({f:[],w:[]}));for(let k=0;k<pp.length;k++)if(pp[k]){const c=g[k],i=k%Wd,j=(k/Wd)|0;(isWall(c)?cnt[pp[k]-1].w:cnt[pp[k]-1].f).push([i,j,c])}
 const fg=new THREE.PlaneGeometry(1,1);fg.rotateX(-Math.PI/2);const bg=new THREE.BoxGeometry(1.04,1,1.04);bg.translate(0,.5,0);const m4=new THREE.Matrix4();
 pal.forEach((q,n)=>{const L=cnt[n];if(!L.f.length&&!L.w.length)return;let mat;
  if(q.img&&/^data:image\/(jpeg|png|webp);base64,/.test(q.img)){const t=new THREE.TextureLoader().load(q.img);t.wrapS=t.wrapT=THREE.RepeatWrapping;mat=new THREE.MeshLambertMaterial({map:t})}
  else mat=new THREE.MeshLambertMaterial({color:new THREE.Color(/^#[0-9a-f]{6}$/i.test(q.c||'')?q.c:'#888888')});
  if(L.f.length){const im=new THREE.InstancedMesh(fg,mat,L.f.length);L.f.forEach((c,x)=>{m4.makeTranslation(c[0]+OX+.5,.025,c[1]+OZ+.5);im.setMatrixAt(x,m4)});im.receiveShadow=true;d.root.add(im)}
  if(L.w.length){const im=new THREE.InstancedMesh(bg,mat,L.w.length);L.w.forEach((c,x)=>{const h=(WS[c[2]]||WS[13])[1];m4.makeScale(1,h,1).setPosition(c[0]+OX+.5,0,c[1]+OZ+.5);im.setMatrixAt(x,m4)});im.castShadow=im.receiveShadow=true;d.root.add(im)}})}
ZAMAP.spawners=spawners;
ZAMAP.register('custom',{name:'My map: '+String(src.name||'Custom').slice(0,24),data:{zones,doors,windows,wallbuys,traps:[],boxSpots,perkSpots,forgeSpot,power,spawn,spawn2,lamps,town,lampTop:src.roof?3.45:null},layout,decorate});
})();
