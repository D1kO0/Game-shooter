/* game.js — Top-Down shooter (split files)
   - WASD via e.code (KeyW/KeyA/KeyS/KeyD)
   - Mouse aiming, mobile joystick, shop, powerups, WebAudio sfx, save/load
*/
'use strict';

// Canvas setup
const canvas = document.getElementById('gameCanvas');
const ctx = canvas.getContext('2d');
function resizeCanvasToParent(){
  const parent = canvas.parentElement;
  canvas.style.width = parent.clientWidth + 'px';
  canvas.style.height = parent.clientHeight + 'px';
  const dpr = Math.max(1, window.devicePixelRatio || 1);
  canvas.width = Math.round(parent.clientWidth * dpr);
  canvas.height = Math.round(parent.clientHeight * dpr);
  ctx.setTransform(dpr,0,0,dpr,0,0);
}
window.addEventListener('resize', resizeCanvasToParent);
resizeCanvasToParent();

// UI refs
const hudHP = document.getElementById('hp');
const hudScore = document.getElementById('score');
const hudMoney = document.getElementById('money');
const statHP = document.getElementById('statHP');
const statScore = document.getElementById('statScore');
const statMoney = document.getElementById('statMoney');
const hpBar = document.getElementById('hpBar');
const center = document.getElementById('center');
const centerCard = document.getElementById('centerCard');
const startBtn = document.getElementById('startBtn');
const loadBtn = document.getElementById('loadBtn');
const openShopBtn = document.getElementById('openShop');
const shopPanel = document.getElementById('shopPanel');
const saveBtn = document.getElementById('saveBtn');
const resetBtn = document.getElementById('resetBtn');
const upgradeList = document.getElementById('upgradeList');
const joypad = document.getElementById('joypad');
const fireBtn = document.getElementById('fireBtn');

// Input (e.code for WASD reliability)
const input = { keys:{}, mouse:{x:0,y:0,down:false}, touch:false, joy:{x:0,y:0} };

window.addEventListener('keydown', (e) => {
  input.keys[e.code] = true;
  if(e.code === 'KeyP') toggleShop();
  if(e.code === 'KeyR') restart();
});
window.addEventListener('keyup', (e) => { input.keys[e.code] = false; });

canvas.addEventListener('mousemove', (e) => {
  const r = canvas.getBoundingClientRect();
  input.mouse.x = e.clientX - r.left;
  input.mouse.y = e.clientY - r.top;
});
canvas.addEventListener('mousedown', ()=>{ input.mouse.down = true; });
window.addEventListener('mouseup', ()=>{ input.mouse.down = false; });

canvas.addEventListener('touchstart', (e)=> {
  if(e.touches[0]){
    const r = canvas.getBoundingClientRect();
    input.mouse.x = e.touches[0].clientX - r.left;
    input.mouse.y = e.touches[0].clientY - r.top;
    input.mouse.down = true; input.touch = true;
  }
  e.preventDefault();
}, {passive:false});
canvas.addEventListener('touchmove', (e)=> {
  if(e.touches[0]){
    const r = canvas.getBoundingClientRect();
    input.mouse.x = e.touches[0].clientX - r.left;
    input.mouse.y = e.touches[0].clientY - r.top;
  }
  e.preventDefault();
}, {passive:false});
canvas.addEventListener('touchend', (e)=> { input.mouse.down = false; }, {passive:false});

// Mobile joystick (pointer events)
if(joypad){
  let active=false, baseX=0, baseY=0;
  joypad.addEventListener('pointerdown', e=>{
    joypad.setPointerCapture?.(e.pointerId);
    active=true; baseX=e.clientX; baseY=e.clientY;
  });
  joypad.addEventListener('pointermove', e=>{
    if(!active) return;
    const dx = e.clientX - baseX, dy = e.clientY - baseY;
    const max = 40;
    input.joy.x = Math.max(-1, Math.min(1, dx / max));
    input.joy.y = Math.max(-1, Math.min(1, dy / max));
  });
  joypad.addEventListener('pointerup', e=>{
    active=false; input.joy.x=0; input.joy.y=0;
    joypad.releasePointerCapture?.(e.pointerId);
  });
}
if(fireBtn){
  fireBtn.addEventListener('touchstart', e=>{ input.mouse.down = true; e.preventDefault(); }, {passive:false});
  fireBtn.addEventListener('touchend', e=>{ input.mouse.down = false; e.preventDefault(); }, {passive:false});
}

// Utils
function rand(a,b){ return Math.random()*(b-a)+a; }
function clamp(v,a,b){ return Math.max(a, Math.min(b, v)); }
function now(){ return performance.now(); }

// WebAudio SFX
const AudioCtx = window.AudioContext || window.webkitAudioContext;
let audioCtx = null;
function ensureAudio(){ if(!audioCtx){ try{ audioCtx = new AudioCtx(); }catch(e){ audioCtx = null; } } }
function sfxShot(){ ensureAudio(); if(!audioCtx) return; const o=audioCtx.createOscillator(), g=audioCtx.createGain(); o.type='square'; o.frequency.value=950; g.gain.value=0.06; o.connect(g); g.connect(audioCtx.destination); o.start(); o.frequency.exponentialRampToValueAtTime(600, audioCtx.currentTime+0.12); g.gain.exponentialRampToValueAtTime(0.001, audioCtx.currentTime+0.14); o.stop(audioCtx.currentTime+0.15); }
function sfxHit(){ ensureAudio(); if(!audioCtx) return; const o=audioCtx.createOscillator(), g=audioCtx.createGain(); o.type='triangle'; o.frequency.value=220; g.gain.value=0.06; o.connect(g); g.connect(audioCtx.destination); o.start(); o.frequency.exponentialRampToValueAtTime(120, audioCtx.currentTime+0.12); g.gain.exponentialRampToValueAtTime(0.001, audioCtx.currentTime+0.14); o.stop(audioCtx.currentTime+0.16); }
function sfxPickup(){ ensureAudio(); if(!audioCtx) return; const o=audioCtx.createOscillator(), g=audioCtx.createGain(); o.type='sine'; o.frequency.value=700; g.gain.value=0.06; o.connect(g); g.connect(audioCtx.destination); o.start(); o.frequency.exponentialRampToValueAtTime(1200, audioCtx.currentTime+0.18); g.gain.exponentialRampToValueAtTime(0.001, audioCtx.currentTime+0.22); o.stop(audioCtx.currentTime+0.24); }

// Entities
class Player {
  constructor(x,y){
    this.x=x; this.y=y; this.r=16; this.color='#9bd1ff';
    this.speed=220; this.hp=120; this.maxHp=120;
    this.fireRate=220; this._lastShot=0; this.shot='single';
    this.money=0; this.score=0; this.shieldTime=0;
  }
  update(dt){
    let vx=0,vy=0;
    if(input.keys['KeyW']) vy -= 1; if(input.keys['KeyS']) vy += 1;
    if(input.keys['KeyA']) vx -= 1; if(input.keys['KeyD']) vx += 1;
    if(Math.abs(input.joy.x) > 0.02 || Math.abs(input.joy.y) > 0.02){ vx = input.joy.x; vy = input.joy.y; }
    const len = Math.hypot(vx,vy) || 1;
    this.x += (vx/len) * this.speed * dt;
    this.y += (vy/len) * this.speed * dt;
    const cw = canvas.clientWidth, ch = canvas.clientHeight;
    this.x = clamp(this.x, this.r, cw - this.r);
    this.y = clamp(this.y, this.r, ch - this.r);

    // shooting
    if(input.mouse.down){
      const t = now();
      if(t - this._lastShot >= this.fireRate){
        this.shoot();
        this._lastShot = t;
      }
    }
    if(this.shieldTime > 0) this.shieldTime = Math.max(0, this.shieldTime - dt);
  }
  shoot(){
    const tx = input.mouse.x, ty = input.mouse.y;
    const ang = Math.atan2(ty - this.y, tx - this.x);
    if(this.shot === 'single'){
      const sp = 780;
      bullets.push(new Bullet(this.x + Math.cos(ang)*(this.r+6), this.y + Math.sin(ang)*(this.r+6), Math.cos(ang)*sp, Math.sin(ang)*sp, 'player', 14));
      sfxShot();
    } else {
      const pellets = 6;
      for(let i=0;i<pellets;i++){ const a = ang + rand(-0.36,0.36); const sp=620; bullets.push(new Bullet(this.x + Math.cos(a)*(this.r+6), this.y + Math.sin(a)*(this.r+6), Math.cos(a)*sp, Math.sin(a)*sp, 'player', 10)); }
      sfxShot();
    }
  }
  draw(ctx){
    ctx.save();
    ctx.beginPath(); ctx.ellipse(this.x,this.y+8,this.r+6,7,0,0,Math.PI*2); ctx.fillStyle='rgba(0,0,0,0.22)'; ctx.fill();
    ctx.beginPath(); ctx.arc(this.x,this.y,this.r,0,Math.PI*2); ctx.fillStyle=this.color; ctx.fill();
    const ang = Math.atan2(input.mouse.y - this.y, input.mouse.x - this.x);
    ctx.translate(this.x,this.y); ctx.rotate(ang); ctx.fillStyle='#072033'; ctx.fillRect(10,-5,18,10); ctx.restore();
    if(this.shieldTime > 0){ ctx.beginPath(); ctx.arc(this.x,this.y,this.r+8,0,Math.PI*2); ctx.strokeStyle='rgba(120,200,255,0.5)'; ctx.lineWidth=3; ctx.stroke(); }
  }
}
class Bullet {
  constructor(x,y,vx,vy,owner,dmg){ this.x=x; this.y=y; this.vx=vx; this.vy=vy; this.owner=owner; this.dmg=dmg||10; this.r=4; this.life=2; }
  update(dt){ this.x += this.vx*dt; this.y += this.vy*dt; this.life -= dt; }
  draw(ctx){ ctx.beginPath(); ctx.arc(this.x,this.y,this.r,0,Math.PI*2); ctx.fillStyle = (this.owner==='player') ? '#ffeb8a' : '#ff8a8a'; ctx.fill(); }
}
class Enemy {
  constructor(x,y,type){
    this.x=x; this.y=y; this.type=type;
    const defs = { grunt:{r:14,spd:60,hp:24,color:'#ff7b7b',reward:12}, runner:{r:10,spd:160,hp:10,color:'#ffd27b',reward:9}, tank:{r:18,spd:36,hp:70,color:'#b28cff',reward:40,armor:8}, shooter:{r:14,spd:50,hp:26,color:'#ffd9a3',reward:14,shoot:true}, boss:{r:42,spd:28,hp:500,color:'#ff6b9a',reward:260} };
    const d = defs[type] || defs.grunt;
    this.r = d.r; this.spd = d.spd; this.hp = d.hp; this.color = d.color; this.reward = d.reward; this.armor = d.armor || 0;
    this.shootFlag = !!d.shoot; this.timer = 0; this.shootInterval = 1.6;
  }
  update(dt){
    const ang = Math.atan2(player.y - this.y, player.x - this.x);
    this.x += Math.cos(ang) * this.spd * dt; this.y += Math.sin(ang) * this.spd * dt;
    if(this.shootFlag){ this.timer += dt; if(this.timer >= this.shootInterval){ this.timer = 0; const a = Math.atan2(player.y - this.y, player.x - this.x); bullets.push(new Bullet(this.x + Math.cos(a)*(this.r+6), this.y + Math.sin(a)*(this.r+6), Math.cos(a)*300, Math.sin(a)*300, 'enemy', 10)); } }
  }
  draw(ctx){ ctx.beginPath(); ctx.arc(this.x,this.y,this.r,0,Math.PI*2); ctx.fillStyle=this.color; ctx.fill(); }
}
class PowerUp {
  constructor(x,y,kind){ this.x=x; this.y=y; this.kind=kind; this.r=10; this.timer=10; }
  update(dt){ this.timer -= dt; }
  draw(ctx){ ctx.beginPath(); ctx.arc(this.x,this.y,this.r,0,Math.PI*2); if(this.kind==='health') ctx.fillStyle='#7bff9b'; else if(this.kind==='rapid') ctx.fillStyle='#ffd27b'; else ctx.fillStyle='#9bd1ff'; ctx.fill(); }
}

// state
let player = new Player(canvas.clientWidth/2, canvas.clientHeight/2);
let bullets = [], enemies = [], particles = [], powerups = [];
let gameState = { running:false, lastTime:0, spawnTimer:0, spawnInterval:1200, wave:0, inShop:false };

// spawn helpers
function spawnEnemyAtEdge(type){
  const cw = canvas.clientWidth, ch = canvas.clientHeight;
  const side = Math.floor(rand(0,4)); let x,y;
  if(side===0){ x = rand(-60,-10); y = rand(0,ch); } else if(side===1){ x = rand(cw+10,cw+60); y = rand(0,ch); } else if(side===2){ x = rand(0,cw); y = rand(-60,-10); } else { x = rand(0,cw); y = rand(ch+10,ch+60); }
  enemies.push(new Enemy(x,y,type));
}
function spawnWave(){
  gameState.wave++;
  const base = 3 + Math.floor(gameState.wave * 0.6);
  for(let i=0;i<base;i++){ const r=Math.random(); if(r<0.5) spawnEnemyAtEdge('grunt'); else if(r<0.75) spawnEnemyAtEdge('runner'); else if(r<0.9) spawnEnemyAtEdge('tank'); else spawnEnemyAtEdge('shooter'); }
  if(gameState.wave % 5 === 0) spawnEnemyAtEdge('boss');
}
function spawnPowerUp(x,y){ const r=Math.random(); const kind = (r<0.45)?'health':(r<0.75?'rapid':'shield'); powerups.push(new PowerUp(x,y,kind)); }
function spawnParticles(x,y,n=8){ for(let i=0;i<n;i++){ particles.push({x,y,vx:rand(-140,140),vy:rand(-140,140),life:rand(0.4,0.9)}); } }

function updateHUD(){
  hudHP.textContent = Math.max(0, Math.floor(player.hp));
  hudScore.textContent = player.score;
  hudMoney.textContent = player.money;
  statHP.textContent = Math.max(0, Math.floor(player.hp));
  statScore.textContent = player.score;
  statMoney.textContent = player.money;
  hpBar.style.width = (player.hp / player.maxHp * 100) + '%';
  const ups = [];
  if(player.shot==='shotgun') ups.push('Shotgun');
  if(player.fireRate < 220) ups.push('Rapid');
  if(player.speed > 220) ups.push('Speed');
  if(player.maxHp && player.maxHp > 120) ups.push('MaxHP');
  upgradeList.textContent = ups.length ? ups.join(', ') : '— нет —';
}

// loop
let raf=0;
function loop(ts){
  if(!gameState.running) return;
  if(!gameState.lastTime) gameState.lastTime = ts;
  const dt = Math.min(0.05, (ts - gameState.lastTime) / 1000);
  gameState.lastTime = ts;

  player.update(dt);
  bullets.forEach(b => b.update(dt));
  enemies.forEach(e => e.update(dt));
  particles.forEach(p => { p.x += p.vx*dt; p.y += p.vy*dt; p.life -= dt; });
  powerups.forEach(p => p.update(dt));

  // bullets collide
  for(let i=bullets.length-1;i>=0;i--){
    const b = bullets[i];
    if(b.life <= 0){ bullets.splice(i,1); continue; }
    if(b.owner === 'player'){
      for(let j=enemies.length-1;j>=0;j--){
        const e = enemies[j];
        if(Math.hypot(b.x-e.x, b.y-e.y) < b.r + e.r){
          let dmg = b.dmg; if(e.armor) dmg = Math.max(1, dmg - e.armor);
          e.hp -= dmg; spawnParticles(b.x,b.y,6); sfxHit(); bullets.splice(i,1);
          if(e.hp <= 0){ player.money += e.reward; player.score += e.reward; if(Math.random() < 0.25) spawnPowerUp(e.x,e.y); spawnParticles(e.x,e.y,12); enemies.splice(j,1); sfxPickup(); }
          break;
        }
      }
    } else {
      if(Math.hypot(b.x-player.x, b.y-player.y) < b.r + player.r){
        if(player.shieldTime <= 0) player.hp -= b.dmg;
        bullets.splice(i,1); sfxHit();
      }
    }
  }

  particles = particles.filter(p => p.life > 0);
  bullets = bullets.filter(b => b.life > 0);
  powerups = powerups.filter(p => p.timer > 0);

  // pickup powerups
  for(let i=powerups.length-1;i>=0;i--){
    const p = powerups[i];
    if(Math.hypot(p.x-player.x, p.y-player.y) < p.r + player.r){
      if(p.kind === 'health') player.hp = Math.min(player.maxHp, player.hp + 45);
      else if(p.kind === 'rapid'){ player.fireRate = Math.max(80, player.fireRate - 120); setTimeout(()=>{ player.fireRate = Math.min(player.fireRate + 120, 250); }, 9000); }
      else player.shieldTime = 6;
      powerups.splice(i,1); sfxPickup();
    }
  }

  // spawn
  if(!gameState.inShop){
    gameState.spawnTimer += dt * 1000;
    if(gameState.spawnTimer >= gameState.spawnInterval){
      gameState.spawnTimer = 0;
      spawnWave();
      if(Math.random() < 0.35) spawnWave();
    }
  }

  // when no enemies, enter shop sometimes
  if(enemies.length === 0 && !gameState.inShop){
    if(gameState.wave > 0 && gameState.wave % 3 === 0){
      enterShop();
    } else if(gameState.wave === 0){
      spawnWave();
    }
  }

  if(player.hp <= 0){
    gameState.running = false; stopMusic();
    showCenter('Вы проиграли<br>Score: '+player.score+'<br><button class="btn" id="retry">Играть снова</button>');
    setTimeout(()=>{ const r = document.getElementById('retry'); if(r) r.addEventListener('click', ()=>{ restart(); }); }, 20);
  }

  updateHUD(); render();
  raf = requestAnimationFrame(loop);
}

function render(){
  const cw = canvas.clientWidth, ch = canvas.clientHeight;
  ctx.clearRect(0,0,cw,ch);
  ctx.save(); ctx.globalAlpha = 0.05; ctx.strokeStyle = '#ffffff';
  for(let x=0;x<cw;x+=48){ ctx.beginPath(); ctx.moveTo(x,0); ctx.lineTo(x,ch); ctx.stroke(); }
  for(let y=0;y<ch;y+=48){ ctx.beginPath(); ctx.moveTo(0,y); ctx.lineTo(cw,y); ctx.stroke(); }
  ctx.restore();

  powerups.forEach(p => p.draw(ctx));
  particles.forEach(p => { ctx.globalAlpha = Math.max(0, p.life); ctx.beginPath(); ctx.arc(p.x,p.y,3,0,Math.PI*2); ctx.fillStyle = '#ffd8a8'; ctx.fill(); ctx.globalAlpha = 1; });
  enemies.forEach(e => e.draw(ctx));
  bullets.forEach(b => b.draw(ctx));
  if(player) player.draw(ctx);
}

// Shop UI
const catalog = [
  {id:'shotgun',name:'Shotgun',desc:'6 дробных',cost:140,apply:()=>{ player.shot='shotgun'; }},
  {id:'rapid',name:'Rapid',desc:'-100ms',cost:120,apply:()=>{ player.fireRate = Math.max(80, player.fireRate - 100); }},
  {id:'speed',name:'Speed',desc:'+40',cost:100,apply:()=>{ player.speed += 40; }},
  {id:'hpmax',name:'MaxHP',desc:'+40 HP',cost:120,apply:()=>{ player.maxHp = (player.maxHp||120) + 40; player.hp += 40; }},
  {id:'shield',name:'Shield',desc:'8s shield',cost:160,apply:()=>{ player.shieldTime = 8; }},
  {id:'heal',name:'Heal',desc:'+60 HP',cost:80,apply:()=>{ player.hp = Math.min(player.maxHp||120, player.hp + 60); }}
];

function openShopUI(){
  gameState.inShop = true; shopPanel.style.display = 'block'; shopPanel.innerHTML = '';
  catalog.forEach(it => {
    const el = document.createElement('div'); el.className = 'shop-item';
    el.innerHTML = `<div><b>${it.name}</b><div style="font-size:13px;color:#9aa4b2">${it.desc}</div></div><div style="text-align:right"><div style="font-weight:800">$${it.cost}</div></div>`;
    const btn = document.createElement('button'); btn.className = 'btn'; btn.textContent = 'Buy';
    btn.addEventListener('click', ()=>{ if(player.money < it.cost){ alert('Not enough money'); return; } player.money -= it.cost; it.apply(); updateHUD(); });
    el.appendChild(btn); shopPanel.appendChild(el);
  });
}
function closeShopUI(){ gameState.inShop = false; shopPanel.style.display = 'none'; }
function toggleShop(){ if(gameState.inShop) closeShopUI(); else openShopUI(); }

function enterShop(){
  gameState.inShop = true; openShopUI();
  showCenter('<h3>Shop</h3><div class="muted">Buy upgrades between waves</div><div style="margin-top:10px"><button class="btn" id="cont">Continue</button></div>');
  setTimeout(()=>{ const cont = document.getElementById('cont'); if(cont) cont.addEventListener('click', ()=>{ hideCenter(); closeShopUI(); spawnWave(); }); }, 20);
  player.money += Math.floor(gameState.wave * 8 + 20);
}

// Save / load
const SAVE_KEY = 'td_shooter_v1';
function save(){ const data = { money: player.money, score: player.score, upgrades: { shot: player.shot, fireRate: player.fireRate, speed: player.speed, maxHp: player.maxHp }, wave: gameState.wave }; localStorage.setItem(SAVE_KEY, JSON.stringify(data)); alert('Saved'); }
function load(){ const raw = localStorage.getItem(SAVE_KEY); if(!raw){ alert('No save'); return; } try{ const d = JSON.parse(raw); player.money = d.money || player.money; player.score = d.score || player.score; if(d.upgrades){ player.shot = d.upgrades.shot || player.shot; player.fireRate = d.upgrades.fireRate || player.fireRate; player.speed = d.upgrades.speed || player.speed; player.maxHp = d.upgrades.maxHp || player.maxHp; } gameState.wave = d.wave || gameState.wave; updateHUD(); alert('Loaded'); }catch(e){ alert('Load failed'); } }
function resetSave(){ if(confirm('Reset progress?')){ localStorage.removeItem(SAVE_KEY); location.reload(); } }

// Center UI
function showCenter(html){ center.style.display = 'flex'; centerCard.innerHTML = html; }
function hideCenter(){ center.style.display = 'none'; centerCard.innerHTML = ''; }

// Music simple
let musicNodes = null;
function startMusic(){ ensureAudio(); if(!audioCtx || musicNodes) return; const o1 = audioCtx.createOscillator(), o2 = audioCtx.createOscillator(), g = audioCtx.createGain(); o1.type='sine'; o2.type='sine'; o1.frequency.value = 90; o2.frequency.value = 150; g.gain.value = 0.007; o1.connect(g); o2.connect(g); g.connect(audioCtx.destination); o1.start(); o2.start(); musicNodes = {o1,o2,g}; }
function stopMusic(){ if(!musicNodes) return; try{ musicNodes.o1.stop(); musicNodes.o2.stop(); }catch(e){} musicNodes = null; }

// Start / restart
function start(){
  const cw = canvas.clientWidth, ch = canvas.clientHeight;
  player = new Player(cw/2, ch/2);
  bullets = []; enemies = []; particles = []; powerups = [];
  gameState.running = true; gameState.lastTime = 0; gameState.spawnTimer = 0; gameState.wave = 0; gameState.inShop = false;
  hideCenter(); spawnWave(); startMusic(); if(raf) cancelAnimationFrame(raf); raf = requestAnimationFrame(loop);
}
function restart(){ stopMusic(); start(); }

// UI wiring
startBtn.addEventListener('click', ()=>{ start(); });
loadBtn.addEventListener('click', ()=>{ load(); });
openShopBtn.addEventListener('click', ()=>{ toggleShop(); });
saveBtn.addEventListener('click', ()=>{ save(); });
resetBtn.addEventListener('click', ()=>{ resetSave(); });

// initial preview
updateHUD();
showCenter('<h2>Top-Down Shooter</h2><div class="muted">WASD / Mouse — play</div><div style="margin-top:10px"><button class="btn" id="startA">Start</button></div>');
setTimeout(()=>{ const s = document.getElementById('startA'); if(s) s.addEventListener('click', ()=>{ start(); }); }, 50);

// expose for debug
window.td = { start, restart, save, load };
