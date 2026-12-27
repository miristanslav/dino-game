(() => {
'use strict';
const canvas=document.getElementById('gameCanvas');
const $=id=>document.getElementById(id);

function installEmergencyRenderer(){
  if(window.Dino3D&&window.Dino3D.ready)return;
  let ctx=null,w=innerWidth,h=innerHeight,dpr=1;
  try{ctx=canvas.getContext('2d')}catch(error){console.error('Emergency canvas renderer:',error)}
  if(!ctx){window.Dino3D={ready:false,error:new Error('Не удалось создать графический контекст')};return}
  function resize(){
    w=Math.max(1,innerWidth);h=Math.max(1,innerHeight);dpr=Math.min(1.5,window.devicePixelRatio||1);
    canvas.width=Math.round(w*dpr);canvas.height=Math.round(h*dpr);
    canvas.style.visibility='visible';ctx.setTransform(dpr,0,0,dpr,0,0);
  }
  function drawDino(x,y,color,angle,scale,hp,maxHp){
    ctx.save();ctx.translate(x,y);ctx.rotate(angle||0);ctx.scale(scale,scale);
    ctx.fillStyle='rgba(0,0,0,.24)';ctx.beginPath();ctx.ellipse(0,8,19,10,0,0,Math.PI*2);ctx.fill();
    ctx.fillStyle=color;ctx.beginPath();ctx.ellipse(-2,0,19,11,0,0,Math.PI*2);ctx.fill();
    ctx.beginPath();ctx.moveTo(-15,-2);ctx.lineTo(-31,-8);ctx.lineTo(-24,5);ctx.closePath();ctx.fill();
    ctx.beginPath();ctx.ellipse(12,-7,9,7,-.25,0,Math.PI*2);ctx.fill();
    ctx.fillStyle='#f4edcf';ctx.beginPath();ctx.arc(16,-9,2,0,Math.PI*2);ctx.fill();
    if(hp!==undefined){ctx.fillStyle='#182018';ctx.fillRect(-15,-23,30,4);ctx.fillStyle='#e46d59';ctx.fillRect(-15,-23,30*Math.max(0,Math.min(1,hp/Math.max(1,maxHp||hp))),4)}
    ctx.restore();
  }
  function render(data){
    const p=data.player||{x:0,y:0,dx:1,dy:0},cx=w/2,cy=h*.52,unit=Math.min(w/560,h/800)*.85;
    ctx.clearRect(0,0,w,h);ctx.fillStyle='#263f2c';ctx.fillRect(0,0,w,h);
    ctx.fillStyle='rgba(150,180,120,.12)';
    for(let x=0;x<w;x+=48)for(let y=0;y<h;y+=48){ctx.beginPath();ctx.arc((x-(p.x*.18)%48+w)%w,(y-(p.y*.18)%48+h)%h,2,0,Math.PI*2);ctx.fill()}
    for(const e of (data.enemies||[])){
      const dx=(e.x-p.x)*unit*.8,dy=(e.y-p.y)*unit*.8;
      if(Math.abs(dx)>w*.62||Math.abs(dy)>h*.62)continue;
      const color=e.brute?'#944f40':e.behavior==='grazer'?'#9bbd72':e.behavior==='territorial'?'#c0a06a':'#bb7654';
      drawDino(cx+dx,cy+dy,color,Math.atan2(p.y-e.y,p.x-e.x),Math.max(.7,Math.min(1.2,unit*1.35)),e.hp,e.maxHp);
      if(e.attackWindup>0){ctx.strokeStyle='#e66d58';ctx.lineWidth=2;ctx.beginPath();ctx.arc(cx+dx,cy+dy,24,0,Math.PI*2);ctx.stroke()}
    }
    for(const o of (data.orbs||[])){ctx.fillStyle='#f5d77c';ctx.beginPath();ctx.arc(cx+(o.x-p.x)*unit*.8,cy+(o.y-p.y)*unit*.8,5,0,Math.PI*2);ctx.fill()}
    drawDino(cx,cy,'#83bd57',Math.atan2(p.dy||0,p.dx||1),Math.max(.9,Math.min(1.4,unit*1.5)));
    ctx.fillStyle='rgba(235,242,220,.8)';ctx.font='12px system-ui';ctx.textAlign='center';ctx.fillText('РЕЖИМ СОВМЕСТИМОСТИ',cx,h-22);
  }
  resize();
  window.Dino3D={ready:true,mode:'emergency-2d',error:null,resize,render};
  console.warn('Dino Game: activated emergency renderer because the 3D renderer was unavailable');
}
installEmergencyRenderer();
const ui={menu:$('menu'),hud:$('hud'),controls:$('mobileControls'),pause:$('pauseScreen'),level:$('levelScreen'),over:$('gameOverScreen'),changelog:$('changelog'),hint:$('worldHint'),profile:$('profileScreen')};
const SAVE_KEY='dino_game_rpg_save_v1';
const saved=(()=>{try{return JSON.parse(localStorage.getItem(SAVE_KEY)||'{}')}catch{return {}}})();
const defaultProfile={dna:0,runs:0,totalKills:0,stats:{vitality:0,power:0,agility:0,armor:0,haste:0,instinct:0},skills:{claws:false,tempo:false,pursuit:false,heart:false,scales:false,guard:false,senses:false,forager:false,endurance:false}};
saved.profile={...defaultProfile,...(saved.profile||{}),stats:{...defaultProfile.stats,...(saved.profile?.stats||{})},skills:{...defaultProfile.skills,...(saved.profile?.skills||{})}};
saved.profile.dna=Math.max(0,Math.floor(Number(saved.profile.dna)||0));
saved.profile.runs=Math.max(0,Math.floor(Number(saved.profile.runs)||0));
saved.profile.totalKills=Math.max(0,Math.floor(Number(saved.profile.totalKills)||0));
Object.keys(defaultProfile.stats).forEach(k=>saved.profile.stats[k]=clampProfileStat(saved.profile.stats[k]));
Object.keys(defaultProfile.skills).forEach(k=>saved.profile.skills[k]=saved.profile.skills[k]===true);
function clampProfileStat(value){return Math.max(0,Math.min(10,Math.floor(Number(value)||0)))}
let W=480,H=800,scale=1,last=0,raf=0,state='menu',worldTime=0,shake=0;
let player,enemies=[],orbs=[],foods=[],particles=[],decor=[],kills=0,spawnClock=0,elapsed=0,levelChoices=[],keys={},joy={x:0,y:0,active:false},pointerId=null,nextEnemyId=1;
const clamp=(v,a,b)=>Math.max(a,Math.min(b,v)),rand=(a,b)=>a+Math.random()*(b-a),dist=(a,b)=>Math.hypot(a.x-b.x,a.y-b.y);
function resize(){const tg=window.Telegram&&window.Telegram.WebApp?window.Telegram.WebApp:null,vv=window.visualViewport;W=Math.round((tg&&tg.viewportWidth)||(vv&&vv.width)||window.innerWidth);H=Math.round((tg&&tg.viewportHeight)||(vv&&vv.height)||window.innerHeight);if(window.Dino3D&&window.Dino3D.resize)window.Dino3D.resize()}
window.addEventListener('resize',resize);if(window.visualViewport)window.visualViewport.addEventListener('resize',resize);resize();
function freshPlayer(){
const st=saved.profile.stats,sk=saved.profile.skills;
const maxHp=56+st.vitality*3+(sk.heart?8:0);
return{x:0,y:0,r:5.8,hp:maxHp,maxHp,species:'theropod',ageStage:'hatchling',hunger:100,maxHunger:100,eatVisual:0,speed:132*(1+st.agility*.012),damage:(2.6+st.power*.28)*(sk.claws?1.08:1),attackRate:.92*Math.pow(.99,st.haste)*(sk.tempo?.96:1),attackCooldown:0,attackWindup:0,attackVisual:0,attackAngle:0,level:1,xp:0,xpMultiplier:sk.forager?1.25:1,nextXp:35,range:190+st.instinct*8+(sk.senses?35:0)+(sk.pursuit?30:0),specialCd:0,dashCd:0,dashCooldown:sk.endurance?1.9:2.4,dashInvuln:sk.guard?.55:.35,dashTime:0,dx:0,dy:0,invuln:0,armor:st.armor+(sk.scales?2:0)}}
let runReward=0,runSaved=false;
function saveProgress(){
try{
saved.bestKills=Math.max(saved.bestKills||0,kills);
saved.lastLevel=player?.level||1;
localStorage.setItem(SAVE_KEY,JSON.stringify(saved));
}catch{}
}
function awardRunProgress(){
if(runSaved)return;
runSaved=true;
const killDna=Math.floor(kills/5);
const levelDna=Math.floor(Math.max(0,(player?.level||1)-1)/3);
const survivalDna=Math.floor(elapsed/120);
const earned=killDna+levelDna+survivalDna;
runReward=earned;
saved.profile.dna+=earned;
saved.profile.runs++;
saved.profile.totalKills+=kills;
saveProgress();
renderProfile();
}
function show(name){Object.values(ui).forEach(x=>x.classList.add('hidden'));if(name&&ui[name])ui[name].classList.remove('hidden');ui.controls.classList.toggle('hidden',name!=='hud');$('pauseBtn').classList.toggle('hidden',name!=='hud')}
function start(){if(!window.Dino3D||!window.Dino3D.ready){const reason=window.Dino3D?.error?.message||'3D-рендерер ещё не готов';alert('Не удалось запустить 3D-мир Dino Game. '+reason+' Обнови страницу и попробуй снова.');return}player=freshPlayer();runReward=0;runSaved=false;enemies=[];orbs=[];foods=[];particles=[];decor=[];kills=0;spawnClock=.7;foodClock=3;elapsed=0;worldTime=0;state='playing';for(let i=0;i<45;i++)decor.push({x:rand(-500,500),y:rand(-650,650),type:Math.random()<.55?'fern':'rock',s:rand(.65,1.5)});show('hud');ui.hud.classList.remove('hidden');ui.controls.classList.remove('hidden');$('pauseBtn').classList.remove('hidden');ui.hint.classList.remove('hidden');setTimeout(()=>ui.hint.classList.add('hidden'),2800);updateHud();last=performance.now();cancelAnimationFrame(raf);raf=requestAnimationFrame(loop)}
function pause(){if(state!=='playing')return;state='paused';show('pause');$('pauseBtn').classList.add('hidden')}
function resume(){if(state!=='paused')return;state='playing';show('hud');ui.hud.classList.remove('hidden');ui.controls.classList.remove('hidden');$('pauseBtn').classList.remove('hidden');last=performance.now();raf=requestAnimationFrame(loop)}
function endRun(){state='over';awardRunProgress();$('runSummary').textContent='Побеждено хищников: '+kills+' · Уровень: '+player.level+' · Время: '+Math.floor(elapsed/60)+' мин. · ДНК: '+runReward+' (победы '+Math.floor(kills/5)+', уровни '+Math.floor(Math.max(0,player.level-1)/3)+', выживание '+Math.floor(elapsed/120)+')';show('over')}
function updateHud(){$('healthFill').style.width=(player.hp/player.maxHp*100)+'%';$('healthText').textContent=Math.ceil(player.hp)+' / '+player.maxHp;$('hungerFill').style.width=(player.hunger/player.maxHunger*100)+'%';$('hungerText').textContent='СЫТОСТЬ '+Math.ceil(player.hunger)+'%';$('xpFill').style.width=(player.xp/player.nextXp*100)+'%';$('levelText').textContent='УРОВЕНЬ '+player.level;$('killText').textContent='ПОБЕДЫ: '+kills}
const MAX_STAT_LEVEL=10;
const skillBranches=[
{ name:'ОХОТА',tag:'Урон и темп боя',skills:[
{id:'claws',name:'Рваные когти',desc:'Урон всех атак +15%',cost:2},
{id:'tempo',name:'Боевой ритм',desc:'Скорость атак +10%',cost:3},
{id:'pursuit',name:'Преследователь',desc:'Радиус атаки +30',cost:4}]},
{ name:'ЗАЩИТА',tag:'Здоровье и стойкость',skills:[
{id:'heart',name:'Крепкое сердце',desc:'Максимальное здоровье +25',cost:2},
{id:'scales',name:'Усиленная чешуя',desc:'Постоянная броня +2',cost:3},
{id:'guard',name:'Инстинкт защиты',desc:'Неуязвимость после рывка дольше',cost:4}]},
{ name:'ВЫЖИВАНИЕ',tag:'Исследование и развитие',skills:[
{id:'senses',name:'Острый нюх',desc:'Радиус притяжения опыта +35',cost:2},
{id:'forager',name:'Собиратель опыта',desc:'Получаемый опыт +25%',cost:3},
{id:'endurance',name:'Выносливость',desc:'Перезарядка рывка быстрее',cost:4}]}
];
const statCost=level=>1+Math.floor(level/3);
const permanentStats=[
{id:'vitality',name:'Живучесть',desc:'+10 к максимальному здоровью',value:l=>(100+l*10)+' ед.'},
{id:'power',name:'Сила',desc:'+1,5 к урону когтей',value:l=>(14+l*1.5).toFixed(1)+' урона'},
{id:'agility',name:'Ловкость',desc:'+3% к скорости передвижения',value:l=>Math.round(145*(1+l*.03))+' ед.'},
{id:'armor',name:'Природная броня',desc:'−1 к входящему урону',value:l=>l+' ед.'},
{id:'haste',name:'Скорость атаки',desc:'+2,5% к частоте атак',value:l=>Math.round((1-Math.pow(.975,l))*100)+'% быстрее'},
{id:'instinct',name:'Инстинкт',desc:'+8 к радиусу притяжения опыта',value:l=>(190+l*8)+' ед.'}
];
function renderSkillTree(){
const box=$('skillTree');if(!box)return;box.innerHTML='';
skillBranches.forEach(branch=>{
const section=document.createElement('section');section.className='skill-branch';
const heading=document.createElement('div');heading.className='skill-branch-head';
const title=document.createElement('b');title.textContent=branch.name;
const tag=document.createElement('small');tag.textContent=branch.tag;heading.append(title,tag);section.appendChild(heading);
branch.skills.forEach((skill,index)=>{
const unlocked=saved.profile.skills[skill.id]===true;
const previous=index===0||saved.profile.skills[branch.skills[index-1].id]===true;
const button=document.createElement('button');button.type='button';button.className='skill-node'+(unlocked?' is-unlocked':'');
const name=document.createElement('b');name.textContent=(unlocked?'✓ ':'')+skill.name;
const desc=document.createElement('small');desc.textContent=skill.desc;
const cost=document.createElement('small');cost.className='skill-cost';cost.textContent=unlocked?'НАВЫК ОТКРЫТ':(!previous?'СНАЧАЛА: '+branch.skills[index-1].name:'ОТКРЫТЬ · '+skill.cost+' ДНК');
button.append(name,desc,cost);button.disabled=unlocked||!previous||saved.profile.dna<skill.cost;
button.addEventListener('click',()=>buySkill(skill.id));section.appendChild(button);
});box.appendChild(section);
});
}
function buySkill(id){
const skill=skillBranches.flatMap(branch=>branch.skills).find(item=>item.id===id);if(!skill||saved.profile.skills[id])return;
const branch=skillBranches.find(item=>item.skills.some(entry=>entry.id===id));const index=branch.skills.findIndex(entry=>entry.id===id);
if(index>0&&!saved.profile.skills[branch.skills[index-1].id])return;
if(saved.profile.dna<skill.cost)return;
saved.profile.dna-=skill.cost;saved.profile.skills[id]=true;saveProgress();renderProfile();
}
function renderProfile(){
const p=saved.profile;
$('dnaCount').textContent=p.dna;
$('profileMeta').textContent='Забегов: '+p.runs+' · Побед: '+p.totalKills+' · Улучшения ограничены 10 уровнями';
const box=$('permanentStats');box.innerHTML='';
permanentStats.forEach(st=>{
const level=Math.min(MAX_STAT_LEVEL,Math.max(0,Number(p.stats[st.id])||0));
const cost=statCost(level),maxed=level>=MAX_STAT_LEVEL;
const row=document.createElement('div');row.className='stat-row';
const info=document.createElement('div');info.className='stat-info';
const name=document.createElement('b');name.textContent=st.name+' · '+level+'/'+MAX_STAT_LEVEL;
const desc=document.createElement('small');desc.textContent=st.desc+' · Сейчас: '+st.value(level)+(maxed?' · МАКСИМУМ':' · Следующий: '+st.value(level+1));
const price=document.createElement('small');price.className='stat-price';price.textContent=maxed?'Полностью развито':'Стоимость: '+cost+' ДНК';
info.append(name,desc,price);
const buy=document.createElement('button');buy.className='stat-buy';buy.textContent=maxed?'✓':'+';buy.disabled=maxed||p.dna<cost;buy.setAttribute('aria-label',maxed?'Максимальный уровень':('Улучшить '+st.name+' за '+cost+' ДНК'));
buy.addEventListener('click',()=>buyPermanentStat(st.id));
row.append(info,buy);box.appendChild(row);
});
renderSkillTree();
}
function buyPermanentStat(id){
const st=permanentStats.find(x=>x.id===id);
if(!st)return;
const level=Math.min(MAX_STAT_LEVEL,Math.max(0,Number(saved.profile.stats[id])||0));
const cost=statCost(level);
if(level>=MAX_STAT_LEVEL||saved.profile.dna<cost)return;
saved.profile.dna-=cost;saved.profile.stats[id]=level+1;
saveProgress();renderProfile();
}
const upgrades=[{name:'Усиленные когти',desc:'Урон основной атаки +25%',apply:p=>p.damage=Math.round(p.damage*1.25)},{name:'Быстрая реакция',desc:'Скорость атаки +20%',apply:p=>p.attackRate*=.8},{name:'Крепкая чешуя',desc:'Максимальное здоровье +25 и лечение',apply:p=>{p.maxHp+=25;p.hp=Math.min(p.maxHp,p.hp+35)}},{name:'Охотничий инстинкт',desc:'Дальность автоматической атаки +20%',apply:p=>p.range*=1.2},{name:'Мускулистые лапы',desc:'Скорость передвижения +12%',apply:p=>p.speed*=1.12},{name:'Природная броня',desc:'Получаемый урон снижается на 2',apply:p=>p.armor+=2}];
function levelUp(){state='level';const picks=[...upgrades].sort(()=>Math.random()-.5).slice(0,3);const box=$('upgradeChoices');box.innerHTML='';picks.forEach(u=>{const b=document.createElement('button');b.className='upgrade-choice';b.innerHTML=u.name+'<small>'+u.desc+'</small>';b.addEventListener('click',()=>{u.apply(player);state='playing';show('hud');ui.hud.classList.remove('hidden');ui.controls.classList.remove('hidden');$('pauseBtn').classList.remove('hidden');updateHud();last=performance.now();raf=requestAnimationFrame(loop)},{once:true});box.appendChild(b)});show('level')}
function gainXp(n){player.xp+=n*(player.xpMultiplier||1);if(player.xp>=player.nextXp){player.xp-=player.nextXp;player.level++;player.nextXp=Math.round(player.nextXp*1.32+12);updateHud();levelUp()}else updateHud()}
function spawnEnemy(){const a=rand(0,Math.PI*2),d=rand(300,420),x=player.x+Math.cos(a)*d,y=player.y+Math.sin(a)*d,roll=Math.random(),behavior=roll<.58?'grazer':roll<.82?'territorial':'hunter',brute=behavior==='hunter'&&Math.random()<Math.min(.2,.04+elapsed/260),species=brute?'tyrannosaur':behavior==='grazer'?'hadrosaur':behavior==='territorial'?'ceratopsian':'raptor',ageRoll=Math.random(),ageStage=ageRoll<.18?'juvenile':ageRoll<.43?'subadult':'adult',ageScale=ageStage==='juvenile'?.72:ageStage==='subadult'?.88:1,baseHp=brute?132:behavior==='hunter'?76:behavior==='territorial'?92:58,hp=Math.round(baseHp*(ageStage==='juvenile'?.58:ageStage==='subadult'?.8:1));enemies.push({id:nextEnemyId++,x,y,homeX:x,homeY:y,species,ageStage,r:(brute?19:behavior==='grazer'?13:14)*ageScale,hp,maxHp:hp,speed:behavior==='grazer'?rand(24,34):behavior==='territorial'?rand(30,40):brute?43:58,damage:(brute?20:behavior==='hunter'?14:behavior==='territorial'?13:6)*(ageStage==='juvenile'?.55:ageStage==='subadult'?.8:1),brute,behavior,hostile:false,alerted:false,alertTime:0,alertCooldown:0,fleeing:false,fleeCooldown:0,fleeAngle:rand(0,Math.PI*2),facingAngle:rand(0,Math.PI*2),vx:0,vy:0,wanderAngle:rand(0,Math.PI*2),wanderTimer:rand(.5,2.5),hit:0,attack:rand(.2,.8),attackWindup:0,attackAngle:0})}
function burst(x,y,color,n=8){for(let i=0;i<n;i++){const a=rand(0,Math.PI*2),s=rand(25,105);particles.push({x,y,vx:Math.cos(a)*s,vy:Math.sin(a)*s,t:rand(.2,.55),life:.55,color})}}
function special(){if(state!=='playing'||player.specialCd>0)return;player.specialCd=8;const radius=112;burst(player.x,player.y,'#a8e6ff',28);for(const e of enemies){const d=dist(player,e);if(d<radius+e.r){e.hp-=player.damage*.72;e.hit=.2;const dx=e.x-player.x,dy=e.y-player.y,l=Math.hypot(dx,dy)||1;e.x+=dx/l*34;e.y+=dy/l*34;if(e.hp<=0)killEnemy(e)}}enemies=enemies.filter(e=>e.hp>0);updateHud()}
function dash(){if(state!=='playing'||player.dashCd>0)return;let dx=joy.x+(keys.ArrowRight||keys.d?1:0)-(keys.ArrowLeft||keys.a?1:0),dy=joy.y+(keys.ArrowDown||keys.s?1:0)-(keys.ArrowUp||keys.w?1:0),l=Math.hypot(dx,dy);if(l<.1){dx=player.dx||1;dy=player.dy||0;l=Math.hypot(dx,dy)||1}player.dx=dx/l;player.dy=dy/l;player.dashTime=.18;player.dashCd=player.dashCooldown||2.4;player.invuln=player.dashInvuln||.35;burst(player.x,player.y,'#c4e99a',7)}
function killEnemy(e){if(e.dead)return;e.dead=true;kills++;orbs.push({x:e.x,y:e.y,r:5,value:e.brute?15:9});foods.push({id:'meat'+nextEnemyId++,x:e.x,y:e.y,r:7,kind:'meat',value:38});burst(e.x,e.y,e.brute?'#e4a76c':'#a8ce72',12);updateHud()}
let foodClock=3,hudClock=0;
function spawnFood(){const a=rand(0,Math.PI*2),d=rand(85,145);foods.push({id:'forage'+nextEnemyId++,x:player.x+Math.cos(a)*d,y:player.y+Math.sin(a)*d,r:7,kind:'meat',value:26});}
function update(dt){elapsed+=dt;worldTime+=dt;player.hunger=Math.max(0,player.hunger-dt*.72);player.eatVisual=Math.max(0,(player.eatVisual||0)-dt);if(player.hunger<=0){player.hp=Math.max(0,player.hp-dt*2.2);if(player.hp<=0){updateHud();endRun();return}}foodClock-=dt;if(foodClock<=0&&foods.length<4){spawnFood();foodClock=rand(13,19)}for(const food of foods){if(!food.got&&dist(player,food)<player.r+food.r+8){food.got=true;player.hunger=Math.min(player.maxHunger,player.hunger+food.value);player.eatVisual=.55;burst(player.x,player.y,'#d58a62',5);updateHud()}}foods=foods.filter(food=>!food.got);hudClock-=dt;if(hudClock<=0){updateHud();hudClock=.25}player.specialCd=Math.max(0,player.specialCd-dt);player.dashCd=Math.max(0,player.dashCd-dt);player.invuln=Math.max(0,player.invuln-dt);player.dashTime=Math.max(0,player.dashTime-dt);
let mx=joy.x+(keys.ArrowRight||keys.d?1:0)-(keys.ArrowLeft||keys.a?1:0),my=joy.y+(keys.ArrowDown||keys.s?1:0)-(keys.ArrowUp||keys.w?1:0),l=Math.hypot(mx,my);if(l>1){mx/=l;my/=l}DinoCombat.update(player,enemies,dt,burst,killEnemy);if(Math.hypot(mx,my)>.1){player.dx=mx;player.dy=my}
const boost=player.dashTime>0?3.5:1;player.x=clamp(player.x+mx*player.speed*boost*dt,-11400,11400);player.y=clamp(player.y+my*player.speed*boost*dt,-11400,11400);
spawnClock-=dt;if(spawnClock<=0&&enemies.length<Math.min(22,5+Math.floor(elapsed/18))){spawnEnemy();spawnClock=Math.max(.55,1.8-elapsed*.006)}
for(const e of enemies){const previousX=e.x,previousY=e.y;e.hit=Math.max(0,(e.hit||0)-dt);e.alertCooldown=Math.max(0,(e.alertCooldown||0)-dt);const dx=player.x-e.x,dy=player.y-e.y,d=Math.hypot(dx,dy)||1,homeDistance=Math.hypot(e.x-(e.homeX??e.x),e.y-(e.homeY??e.y));e.wanderTimer-=dt;if(e.behavior==='hunter'){if(!e.alerted&&e.alertCooldown<=0&&d<185){e.alerted=true;e.alertTime=0}if(e.alerted){e.alertTime=(e.alertTime||0)+dt;if(d>300||homeDistance>230||e.alertTime>7){e.alerted=false;e.alertCooldown=6}else{e.x=clamp(e.x+dx/d*e.speed*dt,-11350,11350);e.y=clamp(e.y+dy/d*e.speed*dt,-11350,11350)}}else{if(e.wanderTimer<=0){e.wanderAngle=rand(0,Math.PI*2);e.wanderTimer=rand(1.5,3.8)}e.x=clamp(e.x+Math.cos(e.wanderAngle)*e.speed*.34*dt,-11350,11350);e.y=clamp(e.y+Math.sin(e.wanderAngle)*e.speed*.34*dt,-11350,11350)}}else if(e.behavior==='territorial'){if(!e.alerted&&e.alertCooldown<=0&&d<115){e.alerted=true;e.alertTime=0}if(e.alerted){e.alertTime=(e.alertTime||0)+dt;if(d>180||homeDistance>125||e.alertTime>4.5){e.alerted=false;e.alertCooldown=4}else{e.x+=dx/d*e.speed*dt;e.y+=dy/d*e.speed*dt}}else{if(e.wanderTimer<=0){e.wanderAngle+=rand(-1.7,1.7);e.wanderTimer=rand(1.2,3.2)}e.x=clamp(e.x+Math.cos(e.wanderAngle)*e.speed*.38*dt,-11350,11350);e.y=clamp(e.y+Math.sin(e.wanderAngle)*e.speed*.38*dt,-11350,11350)}}else{
if(!e.fleeing&&e.fleeCooldown<=0&&d<175){e.fleeing=true;e.fleeAngle=Math.atan2(e.y-player.y,e.x-player.x)+rand(-.28,.28)}
if(e.fleeing){
if(d>245){e.fleeing=false;e.fleeCooldown=3.2;e.wanderTimer=rand(.8,1.8)}
else{
const away=Math.atan2(e.y-player.y,e.x-player.x);
let delta=Math.atan2(Math.sin(away-e.fleeAngle),Math.cos(away-e.fleeAngle));
e.fleeAngle+=clamp(delta,-2.2*dt,2.2*dt);
const side=Math.sin(e.fleeAngle-away);
e.x+=(Math.cos(e.fleeAngle)*e.speed*1.35-side* Math.sin(e.fleeAngle)*e.speed*.18)*dt;
e.y+=(Math.sin(e.fleeAngle)*e.speed*1.35+side* Math.cos(e.fleeAngle)*e.speed*.18)*dt;
}
}else{
e.fleeCooldown=Math.max(0,e.fleeCooldown-dt);
if(e.wanderTimer<=0){e.wanderAngle+=rand(-1.15,1.15);e.wanderTimer=rand(1.8,4.2)}
e.vx=Math.cos(e.wanderAngle)*e.speed*.42;e.vy=Math.sin(e.wanderAngle)*e.speed*.42;
e.x=clamp(e.x+e.vx*dt,-11350,11350);e.y=clamp(e.y+e.vy*dt,-11350,11350);
}
}
const movedX=e.x-previousX,movedY=e.y-previousY;if(movedX*movedX+movedY*movedY>.0004)e.facingAngle=Math.atan2(movedY,movedX);
const contactDistance=player.r+e.r+10;
const contactNow=Math.hypot(player.x-e.x,player.y-e.y);
e.attack=Math.max(0,(e.attack||0)-dt);
if(e.attackWindup>0){
  e.attackWindup=Math.max(0,e.attackWindup-dt);
  if(e.attackWindup===0){
    const impactDistance=Math.hypot(player.x-e.x,player.y-e.y);
    if(impactDistance<=contactDistance&&player.invuln<=0){
      player.hp=Math.max(0,player.hp-Math.max(1,e.damage-player.armor));
      player.invuln=.55;shake=5;
      burst(player.x,player.y,'#e66d58',8);updateHud();
      if(player.hp<=0){endRun();return}
    }else{
      burst(e.x,e.y,'#d98a69',4);
    }
    e.attack=.9;
  }
}else if((e.hostile||e.alerted)&&contactNow<=contactDistance&&e.attack<=0){
  e.attackWindup=e.brute ? 0.5 : 0.36;
  e.attackAngle=Math.atan2(player.y-e.y,player.x-e.x);
}
}
enemies=enemies.filter(e=>!e.dead);
for(const o of orbs){const dx=player.x-o.x,dy=player.y-o.y,d=Math.hypot(dx,dy);if(d<player.range*.72&&d>.001){o.x+=dx/d*220*dt;o.y+=dy/d*220*dt}if(d<player.r+o.r+4){o.got=true;gainXp(o.value)}}orbs=orbs.filter(o=>!o.got);
for(const p of particles){p.x+=p.vx*dt;p.y+=p.vy*dt;p.t-=dt;p.vx*=.94;p.vy*=.94}particles=particles.filter(p=>p.t>0);decor.forEach(d=>{if(d.x-player.x>620)d.x-=1240;if(d.x-player.x< -620)d.x+=1240;if(d.y-player.y>780)d.y-=1560;if(d.y-player.y< -780)d.y+=1560})}

function render(){window.Dino3D.render({player,enemies,orbs,foods,time:worldTime,moveX:joy.x,moveY:joy.y});if(shake>0)shake=Math.max(0,shake-1)}
function loop(now){if(state!=='playing')return;const dt=Math.min(.033,(now-last)/1000||0);last=now;update(dt);if(state==='playing'){render();raf=requestAnimationFrame(loop)}}
function bindHold(id,fn){const el=$(id);el.addEventListener('pointerdown',e=>{e.preventDefault();fn();el.setPointerCapture?.(e.pointerId)})}
const joyEl=$('joystick'),stick=$('stick');function joyMove(e){const r=joyEl.getBoundingClientRect(),cx=r.left+r.width/2,cy=r.top+r.height/2,dx=e.clientX-cx,dy=e.clientY-cy,max=42,l=Math.hypot(dx,dy),k=l>max?max/l:1;joy.x=dx*k/max;joy.y=dy*k/max;stick.style.transform='translate('+dx*k+'px,'+dy*k+'px)'}
joyEl.addEventListener('pointerdown',e=>{e.preventDefault();pointerId=e.pointerId;joy.active=true;joyEl.setPointerCapture(e.pointerId);joyMove(e)});joyEl.addEventListener('pointermove',e=>{if(joy.active&&e.pointerId===pointerId)joyMove(e)});function joyEnd(e){if(e.pointerId!==pointerId)return;joy.active=false;pointerId=null;joy.x=joy.y=0;stick.style.transform='translate(0,0)'}joyEl.addEventListener('pointerup',joyEnd);joyEl.addEventListener('pointercancel',joyEnd);
bindHold('specialBtn',special);bindHold('dashBtn',dash);$('pauseBtn').addEventListener('click',pause);$('resumeBtn').addEventListener('click',resume);$('menuBtn').addEventListener('click',()=>{state='menu';show('menu');$('pauseBtn').classList.add('hidden');saveProgress()});$('retryBtn').addEventListener('click',start);$('gameOverMenuBtn').addEventListener('click',()=>{state='menu';show('menu')});$('startBtn').addEventListener('click',start);$('continueBtn').addEventListener('click',()=>{renderProfile();show('profile')});$('closeProfile').addEventListener('click',()=>show('menu'));$('profileStartBtn').addEventListener('click',start);$('versionBtn').addEventListener('click',()=>show('changelog'));$('closeChangelog').addEventListener('click',()=>show('menu'));$('closeChangelogBtn').addEventListener('click',()=>show('menu'));
window.addEventListener('keydown',e=>{keys[e.key]=true;if(['ArrowUp','ArrowDown','ArrowLeft','ArrowRight',' '].includes(e.key))e.preventDefault();if(e.key==='Escape'||e.key==='p')pause();if(e.key===' '||e.key==='Shift')dash();if(e.key==='e'||e.key==='E')special()});window.addEventListener('keyup',e=>keys[e.key]=false);
$('continueBtn').classList.remove('hidden');
renderProfile();
show('menu');render();
})();