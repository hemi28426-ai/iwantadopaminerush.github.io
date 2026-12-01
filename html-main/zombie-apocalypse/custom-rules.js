// zombie-apocalypse/custom-rules.js -- wave rules, enemy settings and the ending for maps made in the Studio Map creator.
// Only runs on ?map=custom. Rules come from the map (zombie-apocalypse/maps/custom.js puts them on ZAMAP.rules / ZAMAP.exits).
// rules: {start,add,max,hp,hpAdd,spd,spdAdd,dmg,dmgAdd,gap,alive,rest,boss,hound,cash,last,waves:{"3":{n,only,boss}},types:{walker:{on,w,hp,spd,dmg,from}}}
(function(){
'use strict';
const ZA=window.ZA,M=window.ZAMAP;if(!ZA||!M||M.id!=='custom')return;
const R=M.rules||{},num=(v,d,lo,hi)=>{v=+v;if(!isFinite(v))v=d;return Math.max(lo,Math.min(hi,v))};
const WV=R.waves&&typeof R.waves==='object'?R.waves:{},wv=w=>WV[w]||WV[String(w)]||null;
// ---- waves ----
const start=num(R.start,6,0,500),add=num(R.add,2.2,0,100),max=num(R.max,70,1,500);
const bossEvery=num(R.boss,5,0,100)|0,houndEvery=num(R.hound,6,0,100)|0;
ZA.isBossWave=w=>{const o=wv(w);if(o&&o.boss!=null)return!!o.boss;return bossEvery>0&&w>0&&w%bossEvery===0};
ZA.houndWave=w=>{const o=wv(w);if(o&&o.only)return o.only==='hound';return houndEvery>0&&w>=houndEvery+1&&(w-houndEvery-1)%houndEvery===0&&!ZA.isBossWave(w)};
ZA.waveCount=w=>{const o=wv(w);if(o&&o.n!=null)return num(o.n,1,0,500)|0;let n=Math.min(max,Math.round(start+(w-1)*add));if(ZA.isBossWave(w))n=Math.round(n*.4);else if(ZA.houndWave(w))n=Math.round(n*.6);return n};
const hp=num(R.hp,80,1,100000),hpAdd=num(R.hpAdd,20,0,10000),spd=num(R.spd,2.5,.3,12),spdAdd=num(R.spdAdd,.1,0,2),spdMax=num(R.spdMax,4.3,.3,12),dmg=num(R.dmg,17,0,1000),dmgAdd=num(R.dmgAdd,1.2,0,100);
ZA.zHP=w=>hp+hpAdd*(w-1);ZA.zSpd=w=>Math.min(spdMax,spd+spdAdd*(w-1));ZA.zDmg=w=>dmg+dmgAdd*(w-1);
ZA.cap=num(R.alive,24,1,60)|0;
const gap=num(R.gap,1.4,.1,30);ZA.spawnGap=w=>Math.max(.1,gap-(R.gapFaster===false?0:(w-1)*.08));
ZA.restT=num(R.rest,10,2,120);
// ---- enemies ----
const TY=R.types&&typeof R.types==='object'?R.types:null,TT=ZA.ZTYPES||{};
if(TY){for(const k in TY){const t=TT[k],c=TY[k];if(!t||!c)continue;const b={hp:t.hp,spd:t.spd,dmg:t.dmg,max:t.max};if(c.hp!=null)t.hp=b.hp*num(c.hp,1,.05,50);if(c.spd!=null){t.spd=b.spd*num(c.spd,1,.1,5);if(b.max)t.max=b.max*num(c.spd,1,.1,5)}if(c.dmg!=null)t.dmg=b.dmg*num(c.dmg,1,0,20)}
 ZA.pickZ=w=>{const o=wv(w);if(o&&o.only&&TT[o.only]&&o.only!=='boss')return o.only;
  const L=[];let s=0;for(const k in TY){const c=TY[k];if(!c||!c.on||k==='boss'||!TT[k])continue;if(w<num(c.from,1,1,999))continue;const wt=num(c.w,1,0,100);if(wt<=0)continue;s+=wt;L.push([k,wt])}
  if(!L.length)return'walker';let r=Math.random()*s;for(const[k,wt]of L){if((r-=wt)<=0)return k}return L[0][0]}}
// ---- starting points ----
if(R.cash!=null)ZA.on('waveStart',(r,fresh)=>{if(fresh)setTimeout(()=>{try{me.money=num(R.cash,500,0,1e6)|0}catch(e){}},0)});
// ---- ending: survive the last wave, or reach an ending block ----
const last=num(R.last,0,0,999)|0,exits=Array.isArray(M.exits)?M.exits:[];let won=false;
function win(why){if(won)return;won=true;try{running=false;document.exitPointerLock()}catch(e){}
 const w=(typeof RS!=='undefined'&&RS.rnd)||0,d=document.createElement('div');d.style.cssText='position:fixed;inset:0;z-index:9999;display:flex;align-items:center;justify-content:center;background:rgba(0,0,0,.78);color:#fff;font-family:inherit;text-align:center';
 const msg=String(M.endText||'You made it out alive.').slice(0,120).replace(/[<>&"]/g,'');
 d.innerHTML=`<div><div style="font-size:44px;font-weight:800;color:#9be06a;letter-spacing:3px">${why==='exit'?'ESCAPED':'YOU SURVIVED'}</div><div style="margin:10px 0 4px;font-size:18px">${msg}</div><div style="color:#bbb;margin-bottom:18px">Wave ${w}</div><button style="font-size:18px;padding:10px 22px;cursor:pointer">Play again</button></div>`;
 d.querySelector('button').onclick=()=>location.reload();document.body.appendChild(d);try{ZA.emit('customWin',why)}catch(e){}}
if(last>0)ZA.on('waveDone',w=>{if(w>=last)win('waves')});
if(exits.length){let t=0;(function loop(){requestAnimationFrame(loop);if(won||typeof RS==='undefined'||RS.ph==='wait'||RS.ph==='over')return;if(++t%6)return;
 let p;try{p=me.alive!==false&&me.pos}catch(e){return}if(!p)return;
 for(const e of exits){if((RS.rnd||1)<(e.wave|0))continue;if(Math.abs(p.x-e.x)<1.4&&Math.abs(p.z-e.z)<1.4){win('exit');break}}})();
 ZA.on('waveStart',r=>{for(const e of exits)if((e.wave|0)>1&&r===(e.wave|0))setTimeout(()=>{try{feed('The way out is open!','#9be06a')}catch(_){}},1500)})}
})();

// ---- ?render=1 (Map creator "Render"): the map exactly as in playtest, no zombies, no HUD, fly around ----
(function(){
if(!/[?&]render=1/.test(location.search)||!window.ZA||!window.ZAMAP||ZAMAP.id!=='custom')return;
const ZA=window.ZA;ZA.cap=0;ZA.noBux=()=>true;
const css=document.createElement('style');css.textContent='#hud,#feed,#center,#zaBux,#killfeed,.za-hint,#pause,#menu{display:none!important}body{cursor:grab}';document.head.appendChild(css);
const K={};addEventListener('keydown',e=>{K[e.code]=1},true);addEventListener('keyup',e=>{K[e.code]=0},true);addEventListener('blur',()=>{for(const k in K)K[k]=0});
let P=null,last=performance.now();
// shown inside Studio: drag the mouse to look (no pointer lock, no pause screen), wheel moves up/down
try{R.domElement.requestPointerLock=()=>{}}catch(e){}
let dragL=null;addEventListener('pointerdown',e=>{dragL={x:e.clientX,y:e.clientY};document.body.style.cursor='grabbing'},true);addEventListener('pointerup',()=>{dragL=null;document.body.style.cursor='grab'},true);
addEventListener('pointermove',e=>{if(!dragL)return;try{me.yaw-=(e.clientX-dragL.x)*.005;me.pitch=Math.max(-1.5,Math.min(1.5,me.pitch-(e.clientY-dragL.y)*.005))}catch(_){}dragL={x:e.clientX,y:e.clientY}},true);
addEventListener('wheel',e=>{if(P)P.y=Math.max(0,P.y-e.deltaY*.01)},{passive:true});
(function fly(){requestAnimationFrame(fly);const now=performance.now(),dt=Math.min(.05,(now-last)/1000);last=now;let m;try{m=me}catch(e){return}if(!m||!m.pos)return;let go=false;try{go=running&&RS.ph==='live'&&RS.since>.5}catch(e){}if(!go)return;
 if(!P)P={x:m.pos.x,y:m.pos.y+1.5,z:m.pos.z};const y=m.yaw||0,s=(K.ShiftLeft||K.ShiftRight?3:9)*dt,fx=-Math.sin(y),fz=-Math.cos(y);
 if(K.KeyW){P.x+=fx*s;P.z+=fz*s}if(K.KeyS){P.x-=fx*s;P.z-=fz*s}if(K.KeyD){P.x-=fz*s;P.z+=fx*s}if(K.KeyA){P.x+=fz*s;P.z-=fx*s}
 if(K.Space)P.y+=s;if(K.KeyC||K.ControlLeft||K.KeyQ)P.y=Math.max(0,P.y-s);if(K.KeyE)P.y+=s;
 m.pos.set(P.x,P.y,P.z);m.vy=0;m.hp=Math.max(m.hp,100);})();
// hide the held gun and arms: switch the view model off right before every frame is drawn
try{const _r=R.render.bind(R);R.render=function(sc,c){try{vm.visible=false;for(const ch of cam.children)if(!ch.isLight)ch.visible=false}catch(e){}return _r(sc,c)}}catch(e){}
setTimeout(()=>{try{const t=document.createElement('div');t.textContent='Drag to look around. WASD fly, Space / E or wheel up, Q / C down, Shift slow.';t.style.cssText='position:fixed;left:50%;bottom:16px;transform:translateX(-50%);background:#000a;color:#fff;padding:6px 12px;border-radius:6px;font:600 13px system-ui;z-index:50;pointer-events:none';document.body.appendChild(t);setTimeout(()=>t.remove(),7000)}catch(e){}},1500)})();
