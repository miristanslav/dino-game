/* Dino Game — integrated low-poly 3D world renderer.
   Gameplay remains owned by game.js; this module only renders its live state. */
(() => {
  'use strict';
  const sourceCanvas = document.getElementById('gameCanvas');
  if (!sourceCanvas) return;
  const THREE = window.THREE;

  // Lightweight 2D safety renderer keeps play available when WebGL is unavailable.
  let fallbackCtx=null, fallbackMode=false, fallbackWidth=innerWidth, fallbackHeight=innerHeight, fallbackDpr=1;
  function fallbackResize(){
    fallbackWidth=Math.max(1,innerWidth);fallbackHeight=Math.max(1,innerHeight);
    fallbackDpr=Math.min(1.5,window.devicePixelRatio||1);
    sourceCanvas.width=Math.round(fallbackWidth*fallbackDpr);
    sourceCanvas.height=Math.round(fallbackHeight*fallbackDpr);
    sourceCanvas.style.visibility='visible';
    if(fallbackCtx)fallbackCtx.setTransform(fallbackDpr,0,0,fallbackDpr,0,0);
  }
  function activateFallback(error){
    try{
      fallbackCtx=sourceCanvas.getContext('2d');
      if(!fallbackCtx)return false;
      fallbackMode=true;fallbackResize();
      console.warn('Dino Game: using 2D compatibility renderer',error||'Three.js unavailable');
      return true;
    }catch(fallbackError){console.error('Dino Game fallback renderer failed:',fallbackError);return false;}
  }
  function fallbackDino(ctx,x,y,color,angle,scale,isPlayer,hp,maxHp){
    ctx.save();ctx.translate(x,y);ctx.rotate(angle||0);ctx.scale(scale,scale);
    ctx.fillStyle='rgba(0,0,0,.24)';ctx.beginPath();ctx.ellipse(0,8,19,10,0,0,Math.PI*2);ctx.fill();
    ctx.fillStyle=color;ctx.beginPath();ctx.ellipse(-2,0,19,11,0,0,Math.PI*2);ctx.fill();
    ctx.beginPath();ctx.moveTo(-15,-2);ctx.lineTo(-31,-8);ctx.lineTo(-24,5);ctx.closePath();ctx.fill();
    ctx.beginPath();ctx.ellipse(12,-7,9,7,-.25,0,Math.PI*2);ctx.fill();
    ctx.fillStyle='#f4edcf';ctx.beginPath();ctx.arc(16,-9,2.2,0,Math.PI*2);ctx.fill();
    ctx.fillStyle='#182018';ctx.beginPath();ctx.arc(16.8,-9,1,0,Math.PI*2);ctx.fill();
    ctx.strokeStyle='rgba(20,30,18,.7)';ctx.lineWidth=2;
    ctx.beginPath();ctx.moveTo(-5,7);ctx.lineTo(-7,14);ctx.moveTo(8,7);ctx.lineTo(10,14);ctx.stroke();
    if(!isPlayer&&hp!==undefined){
      ctx.fillStyle='rgba(0,0,0,.55)';ctx.fillRect(-15,-23,30,4);
      ctx.fillStyle='#e46d59';ctx.fillRect(-15,-23,30*Math.max(0,Math.min(1,hp/Math.max(1,maxHp||hp))),4);
    }
    ctx.restore();
  }
  function fallbackRender(data){
    if(!fallbackCtx)return;
    const ctx=fallbackCtx,w=fallbackWidth,h=fallbackHeight,p=data.player||{x:0,y:0,dx:1,dy:0};
    ctx.clearRect(0,0,w,h);ctx.fillStyle='#263f2c';ctx.fillRect(0,0,w,h);
    const unit=Math.min(w/520,h/760)*.82,cx=w/2,cy=h*.52;
    ctx.fillStyle='rgba(116,151,82,.13)';
    for(let gx=0;gx<Math.ceil(w/54)+1;gx++)for(let gy=0;gy<Math.ceil(h/54)+1;gy++){
      const ox=((gx*54-(p.x*.22)%54)+w)%w,oy=((gy*54-(p.y*.22)%54)+h)%h;
      ctx.beginPath();ctx.arc(ox,oy,2,0,Math.PI*2);ctx.fill();
    }
    for(const e of (data.enemies||[])){
      const dx=(e.x-p.x)*unit*.78,dy=(e.y-p.y)*unit*.78;
      if(Math.abs(dx)>w*.65||Math.abs(dy)>h*.65)continue;
      const color=e.behavior==='grazer'?'#9bbd72':e.behavior==='territorial'?'#c0a06a':e.brute?'#944f40':'#bb7654';
      const angle=e.attackWindup>0&&Number.isFinite(e.attackAngle)?e.attackAngle:(Number.isFinite(e.facingAngle)?e.facingAngle:0);
      fallbackDino(ctx,cx+dx,cy+dy,color,angle,Math.max(.72,Math.min(1.2,unit*1.4)),false,e.hp,e.maxHp);
      if(e.attackWindup>0){
        ctx.strokeStyle='#e66d58';ctx.lineWidth=2;ctx.beginPath();ctx.arc(cx+dx,cy+dy,25+Math.sin((data.time||0)*22)*3,0,Math.PI*2);ctx.stroke();
      }
    }
    for(const o of (data.orbs||[])){
      const x=cx+(o.x-p.x)*unit*.78,y=cy+(o.y-p.y)*unit*.78;
      ctx.fillStyle='#f5d77c';ctx.beginPath();ctx.arc(x,y,5,0,Math.PI*2);ctx.fill();
    }
    fallbackDino(ctx,cx,cy,'#83bd57',Math.atan2(p.dy||0,p.dx||1),Math.max(.9,Math.min(1.45,unit*1.65)),true);
    ctx.fillStyle='rgba(235,242,220,.8)';ctx.font='12px system-ui';ctx.textAlign='center';
    ctx.fillText('РЕЖИМ СОВМЕСТИМОСТИ · 2D',cx,h-22);
  }
  if(!THREE){
    const fallbackReady=activateFallback(new Error('Библиотека Three.js не загрузилась'));
    window.Dino3D={ready:fallbackReady,error:fallbackReady?null:new Error('Не удалось создать 2D-режим'),mode:'2d-fallback',render:fallbackRender,resize:fallbackResize};
    return;
  }
  const canvas = document.createElement('canvas');
  canvas.id = 'game3dCanvas';
  canvas.setAttribute('aria-hidden', 'true');
  sourceCanvas.parentNode.insertBefore(canvas, sourceCanvas.nextSibling);

  let renderer, scene, camera, ground, worldRoot, decorMeshes=[], actors=new Map();
  let width=innerWidth,height=innerHeight,ready=false,initError=null;
  const MAP_HALF=420, MAP_LIMIT=11400, WORLD_UNIT=.035;
  const clock=new THREE.Clock();
  const mat=(color,roughness=.92)=>new THREE.MeshStandardMaterial({color,roughness,flatShading:true});
  const materials={
    ground:[mat('#294c31'),mat('#31583a'),mat('#355d3d'),mat('#28472f')],
    soil:mat('#3c5737'),fern:mat('#527b3e'),fernLight:mat('#79a653'),wood:mat('#594a32'),
    stone:mat('#69745e'),stoneLight:mat('#89927a'),eye:mat('#fff0c2'),pupil:mat('#172018'),
    player:mat('#83bd57'),playerLight:mat('#b0d878'),playerDark:mat('#527b3c'),belly:mat('#c7d99a'),
    grazer:mat('#9bbd72'),territorial:mat('#c0a06a'),hunter:mat('#bb7654'),brute:mat('#944f40'),
    claw:mat('#e5dfc4'),health:mat('#df6857'),xp:mat('#f5d77c'),leaf:mat('#426d3c')
  };
  const sphere=new THREE.SphereGeometry(1,8,6), cone=new THREE.ConeGeometry(1,1,5), box=new THREE.BoxGeometry(1,1,1);
  function mesh(geometry,material,parent,x=0,y=0,z=0,sx=1,sy=1,sz=1){
    const m=new THREE.Mesh(geometry,material);m.position.set(x,y,z);m.scale.set(sx,sy,sz);m.castShadow=false;m.receiveShadow=false;parent.add(m);return m;
  }
  function makeDino(kind,isPlayer=false,species=kind,ageStage='adult'){
    const root=new THREE.Group(), body=new THREE.Group();root.add(body);
    const quadruped=species==='hadrosaur'||species==='ceratopsian';
    const skin=isPlayer?materials.player:(kind==='grazer'?materials.grazer:kind==='territorial'?materials.territorial:kind==='brute'?materials.brute:materials.hunter);
    const bodyMass=mesh(sphere,skin,body,0,.64,0,.72,.48,.42);
    const neck=mesh(sphere,isPlayer?materials.playerLight:skin,body,.42,.98,0,.27,.48,.25);
    const head=mesh(sphere,skin,body,.76,1.3,0,.43,.3,.29);
    const snout=mesh(sphere,isPlayer?materials.playerLight:skin,body,1.02,1.18,0,.28,.17,.23);
    // A broad lower jaw is hinged behind the muzzle so the opening reads clearly in motion.
    const jawPivot=new THREE.Group();jawPivot.position.set(.79,1.105,0);body.add(jawPivot);
    mesh(sphere,materials.playerDark,jawPivot,.23,-.075,0,.34,.105,.235);
    for(let tooth=0;tooth<4;tooth++){
      const fang=mesh(cone,materials.claw,jawPivot,.12+tooth*.075,.018,(tooth-1.5)*.105,.032,.085,.032);
      fang.rotation.z=Math.PI;
    }
    const tailPivot=new THREE.Group();tailPivot.position.set(-.48,.66,0);body.add(tailPivot);
    const tailMesh=mesh(cone,skin,tailPivot,-.43,0,0,.2,.95,.2);
    tailMesh.rotation.z=-Math.PI/2;
    mesh(sphere,materials.belly,body,.05,.39,0,.48,.15,.34);
    for(let i=0;i<5;i++){
      const spike=mesh(cone,isPlayer?materials.playerLight:materials.claw,body,-.35+i*.19,1.08-Math.abs(i-2)*.035,0,.12,.28,.12);
      spike.rotation.z=Math.PI;
    }
    // Species anatomy is defined by the species rig below, not by behavior-color scaling.
    // Species-specific anatomy: each archetype changes the silhouette and functional body details.
    if(species==='hadrosaur'){
      body.scale.set(1.18,.98,1.04);bodyMass.scale.set(.88,.43,.4);
      neck.position.set(.43,.98,0);neck.scale.set(.3,.4,.27);
      head.position.set(.78,1.27,0);head.scale.set(.36,.24,.28);
      snout.position.set(1.03,1.16,0);snout.scale.set(.36,.11,.23);
      tailPivot.scale.set(1.32,.9,.9);
      const crest=mesh(sphere,skin,body,.69,1.53,0,.19,.16,.17);
      crest.rotation.z=.18;
      mesh(sphere,skin,body,.39,.57,0,.36,.27,.39);
    }else if(species==='ceratopsian'){
      body.scale.set(1.16,1.08,1.16);bodyMass.scale.set(.78,.57,.5);
      neck.position.set(.36,.91,0);neck.scale.set(.31,.42,.31);
      head.position.set(.72,1.25,0);head.scale.set(.54,.42,.43);
      snout.position.set(1.02,1.12,0);snout.scale.set(.34,.19,.32);
      tailPivot.scale.set(.78,.9,.9);
      const frill=mesh(new THREE.SphereGeometry(1,8,6),skin,body,.48,1.47,0,.4,.4,.1);
      frill.rotation.z=-.12;
      for(const side of [-1,1]){
        const browHorn=mesh(cone,materials.claw,body,.91,1.61,side*.22,.085,.31,.085);
        browHorn.rotation.z=-Math.PI/2.5;
      }
      const noseHorn=mesh(cone,materials.claw,body,1.13,1.29,0,.075,.22,.075);
      noseHorn.rotation.z=-Math.PI/2;
      mesh(sphere,skin,body,-.34,.56,0,.36,.32,.43);
    }else if(species==='raptor'||species==='theropod'){
      body.scale.set(.94,.9,.86);bodyMass.scale.set(.62,.36,.32);
      neck.position.set(.42,1.01,0);neck.scale.set(.22,.43,.19);
      head.position.set(.77,1.32,0);head.scale.set(.45,.22,.2);
      snout.position.set(1.04,1.2,0);snout.scale.set(.39,.105,.13);
      tailPivot.scale.set(1.5,.82,.82);
      mesh(sphere,skin,body,-.32,.61,0,.32,.28,.31);
    }else if(species==='tyrannosaur'){
      body.scale.set(1.22,1.1,1.08);bodyMass.scale.set(.88,.6,.49);
      neck.position.set(.42,.98,0);neck.scale.set(.31,.5,.27);
      head.position.set(.81,1.31,0);head.scale.set(.62,.43,.39);
      snout.position.set(1.16,1.18,0);snout.scale.set(.43,.22,.3);
      tailPivot.scale.set(1.24,1.05,1.05);
      mesh(sphere,skin,body,-.31,.61,0,.39,.34,.4);
    }
    const eyes=[];
    const eyeX=species==='ceratopsian'?.76:species==='tyrannosaur'?1.02:species==='hadrosaur'?.83:.93;
    const eyeY=species==='ceratopsian'?1.39:1.36;
    for(const side of [-1,1]){
      const eye=new THREE.Group();eye.position.set(eyeX,eyeY,side*(species==='ceratopsian'?.3:.205));body.add(eye);
      mesh(sphere,materials.eye,eye,0,0,0,.095,.105,.055);
      mesh(sphere,materials.pupil,eye,.035,0,side*.045,.043,.055,.028);
      eyes.push(eye);
    }
    const legs=[],arms=[];
    function makeLeg(x,baseY,side,front=false){
      const leg=new THREE.Group();leg.position.set(x,baseY,side*(quadruped?.31:.27));body.add(leg);
      const upperScale=front?(species==='ceratopsian'?.19:.15):(species==='tyrannosaur'?.23:species==='raptor'?.17:.19);
      mesh(sphere,skin,leg,0,-.14,0,upperScale,.28,upperScale*.9);
      const knee=new THREE.Group();knee.position.set(front?.01:.015,-.27,0);leg.add(knee);
      mesh(sphere,skin,knee,.015,-.1,0,front?.105:.12,.21,front?.1:.12);
      const foot=new THREE.Group();foot.position.set(.055,-.2,.015);knee.add(foot);
      mesh(box,skin,foot,.07,-.005,0,front?.27:.31,.095,front?.19:.22);
      for(let clawIndex=0;clawIndex<3;clawIndex++){const toe=mesh(cone,materials.claw,foot,.17,-.018,(clawIndex-1)*.06,.04,.1,.04);toe.rotation.z=-Math.PI/2;}
      leg.userData.knee=knee;leg.userData.foot=foot;leg.userData.baseY=baseY;legs.push(leg);return leg;
    }
    for(const side of [-1,1]){
      const hind=makeLeg(quadruped?-.3:-.12,quadruped?.52:.48,side,false);
      if(!quadruped&&(species==='raptor'||species==='theropod')){hind.scale.set(1.04,1.12,1.02);const sickle=mesh(cone,materials.claw,hind,.14,-.27,.12,.055,.2,.055);sickle.rotation.z=-.38;}
      else if(!quadruped&&species==='tyrannosaur')hind.scale.set(1.22,1.12,1.15);
      if(quadruped)makeLeg(.43,.52,side,true);
      else{const armGroup=new THREE.Group();armGroup.position.set(.43,.67,side*.25);body.add(armGroup);const arm=mesh(sphere,skin,armGroup,0,-.04,0,.12,.23,.11);arm.rotation.z=-.35;if(species==='tyrannosaur')armGroup.scale.set(.72,.72,.72);arms.push(armGroup);}
    }
    if(ageStage==='hatchling'){
      // Hatchlings have juvenile proportions, not merely a smaller adult mesh.
      body.scale.multiplyScalar(.94);
      head.scale.multiplyScalar(1.18);
      neck.scale.multiplyScalar(.9);
      legs.forEach(leg=>leg.scale.set(leg.scale.x*.92,leg.scale.y*.82,leg.scale.z*1.06));
      tailPivot.scale.multiplyScalar(.82);
      eyes.forEach(eye=>eye.scale.setScalar(1.2));
    }else if(ageStage==='juvenile'){
      head.scale.multiplyScalar(1.08);
      legs.forEach(leg=>leg.scale.y*=.94);
      eyes.forEach(eye=>eye.scale.setScalar(1.08));
    }
    const healthGroup=new THREE.Group();root.add(healthGroup);
    const healthBack=mesh(new THREE.BoxGeometry(.8,.075,.04),materials.playerDark,healthGroup,0,1.95,0);
    const healthFill=mesh(new THREE.BoxGeometry(1,.055,.05),materials.health,healthGroup,0,1.96,.03);
    const attackWarning=mesh(new THREE.RingGeometry(.19,.28,12),materials.health,root,0,.035,0);
    attackWarning.rotation.x=-Math.PI/2;attackWarning.visible=false;
    healthGroup.visible=false;
    body.traverse(node=>{if(node.isMesh)node.castShadow=true;});
    return {root,body,legs,arms,tailPivot,jawPivot,eyes,healthGroup,healthFill,attackWarning,kind,isPlayer,species,ageStage};
  }
  function addFern(x,z,s=1){
    const g=new THREE.Group();scene.add(g);g.position.set(x,0,z);g.scale.setScalar(s);
    mesh(box,materials.wood,g,0,.28,0,.07,.55,.07);
    for(let i=0;i<5;i++){
      const leaf=mesh(sphere,i%2?materials.fern:materials.fernLight,g,(i-2)*.16,.42+i*.035,0,.28,.055,.11);
      leaf.rotation.z=(i-2)*-.22;
      const leaf2=mesh(sphere,materials.fern,g,(i-2)*.16,.42+i*.035,.13,.22,.045,.09);
      leaf2.rotation.z=(i-2)*-.22;
    }
    decorMeshes.push({group:g,x,z});
  }
  function addRock(x,z,s=1){
    const g=new THREE.Group();scene.add(g);g.position.set(x,0,z);
    const rock=mesh(new THREE.DodecahedronGeometry(.42,0),materials.stone,g,0,.22,0,s,.55*s,.8*s);
    rock.rotation.set(.2,.5,.15);
    mesh(new THREE.DodecahedronGeometry(.18,0),materials.stoneLight,g,-.15,.48,-.1,s*.65,.45*s,s*.55);
    decorMeshes.push({group:g,x,z});
  }
  function hash2(x,z){let n=(Math.imul(x|0,374761393)+Math.imul(z|0,668265263))|0;n=Math.imul(n^(n>>>13),1274126177);return (n^(n>>>16))>>>0;}
  function riverCenter(x){return Math.sin(x*.0085)*48+Math.sin(x*.019)*13-18;}
  function terrainHeight(x,z){
    const broad=Math.sin(x*.012)*.65+Math.cos(z*.014)*.52+Math.sin((x+z)*.009)*.38;
    const ridgeA=Math.max(0,1-Math.abs(z-(145+Math.sin(x*.012)*24))/72);
    const ridgeB=Math.max(0,1-Math.abs(z-(-205+Math.cos(x*.01)*18))/58);
    const river=Math.abs(z-riverCenter(x));
    return broad+ridgeA*2.1+ridgeB*1.45-Math.max(0,1-river/10)*.34;
  }
  function distanceToSegment(x,z,a,b){
    const dx=b[0]-a[0],dz=b[1]-a[1],len=dx*dx+dz*dz;
    const t=len?THREE.MathUtils.clamp(((x-a[0])*dx+(z-a[1])*dz)/len,0,1):0;
    return Math.hypot(x-(a[0]+dx*t),z-(a[1]+dz*t));
  }
  const trailSegments=[
    [[-210,125],[-125,70],[-30,-25]],
    [[-30,-25],[48,-60],[128,-128]],
    [[-30,-25],[95,35],[250,170]],
    [[128,-128],[190,-190],[235,-255]]
  ];
  function makeTerrain(){
    const segments=168,size=MAP_HALF*2,positions=[],colors=[],indices=[];
    const low=new THREE.Color('#304d32'),mid=new THREE.Color('#456b3d'),high=new THREE.Color('#68734a'),bank=new THREE.Color('#786d4b'),meadow=new THREE.Color('#587747'),trail=new THREE.Color('#806d4b'),wet=new THREE.Color('#456b50');
    for(let iz=0;iz<=segments;iz++)for(let ix=0;ix<=segments;ix++){
      const x=-MAP_HALF+size*ix/segments,z=-MAP_HALF+size*iz/segments,h=terrainHeight(x,z);
      positions.push(x,h,z);
      const riverDist=Math.abs(z-riverCenter(x));
      const t=THREE.MathUtils.clamp((h+1.8)/5,0,1);
      const c=low.clone().lerp(mid,t*.72).lerp(high,Math.max(0,t-.55)*.65);
      if(riverDist<19)c.lerp(bank,Math.max(0,1-riverDist/19)*.62);
      const clearings=[[-30,-25,54],[130,-125,40],[-210,125,39],[250,170,37]];
      for(const patch of clearings){
        const d=Math.hypot(x-patch[0],z-patch[1]);
        if(d<patch[2])c.lerp(meadow,(1-d/patch[2])*.34);
      }
      const wetDist=Math.hypot(x-112,z-(-92));
      if(wetDist<58)c.lerp(wet,(1-wetDist/58)*.2);
      let pathDist=Infinity;
      for(const segment of trailSegments){
        for(let k=0;k<segment.length-1;k++)pathDist=Math.min(pathDist,distanceToSegment(x,z,segment[k],segment[k+1]));
      }
      if(pathDist<11)c.lerp(trail,(1-pathDist/11)*.62);
      const variation=(hash2(ix,iz)%100)/1000;c.offsetHSL(0,0,variation-.045);
      colors.push(c.r,c.g,c.b);
      if(ix<segments&&iz<segments){const a=iz*(segments+1)+ix,b=a+1,c0=a+segments+1,d=c0+1;indices.push(a,c0,b,b,c0,d);}
    }
    const g=new THREE.BufferGeometry();g.setAttribute('position',new THREE.Float32BufferAttribute(positions,3));g.setAttribute('color',new THREE.Float32BufferAttribute(colors,3));g.setIndex(indices);g.computeVertexNormals();
    ground=new THREE.Mesh(g,new THREE.MeshStandardMaterial({vertexColors:true,roughness:1,flatShading:true}));ground.receiveShadow=true;worldRoot.add(ground);
  }
  function makeRiver(){
    const positions=[],indices=[],steps=180;
    for(let i=0;i<=steps;i++){const x=-MAP_HALF+i*(MAP_HALF*2/steps),z=riverCenter(x),w=7.5+Math.sin(i*.19)*1.1,y=terrainHeight(x,z)+.12;positions.push(x,y,z-w,x,y,z+w);if(i<steps){const a=i*2;indices.push(a,a+1,a+2,a+1,a+3,a+2);}}
    const g=new THREE.BufferGeometry();g.setAttribute('position',new THREE.Float32BufferAttribute(positions,3));g.setIndex(indices);g.computeVertexNormals();
    const water=new THREE.Mesh(g,new THREE.MeshStandardMaterial({color:'#477f83',roughness:.42,metalness:.08,side:THREE.DoubleSide}));worldRoot.add(water);
    const lake=new THREE.Mesh(new THREE.CircleGeometry(24,40),new THREE.MeshStandardMaterial({color:'#477f83',roughness:.4,metalness:.08}));lake.rotation.x=-Math.PI/2;lake.position.set(128,terrainHeight(128,-128)+.13,-128);lake.scale.set(1.35,.78,1);worldRoot.add(lake);
  }
  function makeForest(){
    const trunkGeo=new THREE.CylinderGeometry(.16,.25,1.9,5),crownGeo=new THREE.ConeGeometry(1.15,2.9,6),trunkMat=mat('#594832'),crownMats=[mat('#345b35'),mat('#416b3b'),mat('#4b7540')];
    const centers=[[-280,-245,115],[-115,-250,100],[235,-255,115],[-300,30,105],[290,35,110],[-210,260,95],[80,270,105],[300,245,95],[-15,-55,70],[205,155,65]];
    const treeData=[],rocks=[];
    for(let i=0;i<420;i++){
      const h=hash2(i,71),angle=(h%100000)/100000*Math.PI*2,rad=18+((h>>>8)%10000)/10000*105;
      const ci=centers[i%centers.length],x=ci[0]+Math.cos(angle)*rad,z=ci[1]+Math.sin(angle)*rad;
      if(Math.hypot(x,z)>MAP_HALF-18||Math.abs(z-riverCenter(x))<17)continue;
      const clearings=[[-30,-25,47],[130,-125,35],[-210,125,34],[250,170,32]];
      if(clearings.some(c=>Math.hypot(x-c[0],z-c[1])<c[2]))continue;
      treeData.push({x,z,scale:.72+((h>>>19)%1000)/1000*.75,variant:(h>>>4)%3});
    }
    const dummy=new THREE.Object3D();
    const trunkBatch=new THREE.InstancedMesh(trunkGeo,trunkMat,treeData.length);
    const crownBatches=crownMats.map(m=>new THREE.InstancedMesh(crownGeo,m,treeData.filter(t=>t.variant===crownMats.indexOf(m)).length));
    const crownCounts=[0,0,0];
    for(const t of treeData){
      const y=terrainHeight(t.x,t.z);dummy.position.set(t.x,y+.9*t.scale,t.z);dummy.scale.setScalar(t.scale);dummy.rotation.set(0,0,0);dummy.updateMatrix();trunkBatch.setMatrixAt(crownCounts.reduce((a,b)=>a+b,0),dummy.matrix);
      dummy.position.set(t.x,y+2.65*t.scale,t.z);dummy.updateMatrix();const batch=crownBatches[t.variant];batch.setMatrixAt(crownCounts[t.variant]++,dummy.matrix);
    }
    trunkBatch.instanceMatrix.needsUpdate=true;worldRoot.add(trunkBatch);
    for(const batch of crownBatches){batch.instanceMatrix.needsUpdate=true;worldRoot.add(batch);}
    const rockGeo=new THREE.DodecahedronGeometry(1,0),rockMat=materials.stone;
    const rockBatch=new THREE.InstancedMesh(rockGeo,rockMat,95),rockDummy=new THREE.Object3D();let rockCount=0;
    for(let i=0;i<95;i++){
      const h=hash2(i,991),x=-MAP_HALF+((h%100000)/100000)*(MAP_HALF*2),z=-MAP_HALF+(((h>>>8)%100000)/100000)*(MAP_HALF*2);
      if(Math.abs(z-riverCenter(x))<18)continue;
      const sc=.8+((h>>>18)%1000)/1000*2.1;rockDummy.position.set(x,terrainHeight(x,z)+sc*.28,z);rockDummy.scale.set(sc,sc*.62,sc*.85);rockDummy.rotation.set(.1,(h%628)/100,.12);rockDummy.updateMatrix();rockBatch.setMatrixAt(rockCount++,rockDummy.matrix);
    }
    rockBatch.count=rockCount;rockBatch.instanceMatrix.needsUpdate=true;worldRoot.add(rockBatch);
    // A broken natural ridge marks the edge of the explorable valley.
    const ridgeBatch=new THREE.InstancedMesh(rockGeo,rockMat,180),ridgeDummy=new THREE.Object3D();
    for(let i=0;i<180;i++){
      const a=i/180*Math.PI*2,x=Math.cos(a)*(MAP_HALF-9),z=Math.sin(a)*(MAP_HALF-9),sc=3.5+(hash2(i,414)%1000)/1000*5;
      ridgeDummy.position.set(x,terrainHeight(x,z)+sc*.32,z);ridgeDummy.scale.set(sc,sc*1.1,sc*1.25);ridgeDummy.rotation.set(0,a,0);ridgeDummy.updateMatrix();ridgeBatch.setMatrixAt(i,ridgeDummy.matrix);
    }
    ridgeBatch.instanceMatrix.needsUpdate=true;worldRoot.add(ridgeBatch);
  }
  function isMobile(){return window.matchMedia('(max-width: 700px), (pointer: coarse)').matches;}
  function init(){
    try{
      renderer=new THREE.WebGLRenderer({canvas,antialias:false,alpha:false,powerPreference:'low-power'});
      renderer.setPixelRatio(Math.min(isMobile()?1.25:1.5,window.devicePixelRatio||1));
      renderer.setSize(width,height,false);
      renderer.shadowMap.enabled=true;
      renderer.shadowMap.type=THREE.PCFSoftShadowMap;
      renderer.outputColorSpace=THREE.SRGBColorSpace;
      renderer.toneMapping=THREE.ACESFilmicToneMapping;
      renderer.toneMappingExposure=1.12;
      scene=new THREE.Scene();scene.background=new THREE.Color('#263f2c');scene.fog=new THREE.FogExp2('#263f2c',.026);
      camera=new THREE.PerspectiveCamera(43,width/height,.1,120);
      camera.position.set(0,19,17);camera.lookAt(0,0,0);
      const hemi=new THREE.HemisphereLight('#d9edc4','#263b29',2.0);scene.add(hemi);
      const sun=new THREE.DirectionalLight('#fff0c8',2.25);sun.position.set(-9,18,10);sun.castShadow=true;
      sun.shadow.mapSize.set(isMobile()?512:1024,isMobile()?512:1024);sun.shadow.camera.left=-22;sun.shadow.camera.right=22;sun.shadow.camera.top=22;sun.shadow.camera.bottom=-22;sun.shadow.bias=-.0004;scene.add(sun);
      worldRoot=new THREE.Group();scene.add(worldRoot);
      makeTerrain();
      makeRiver();
      makeForest();
      ready=true;sourceCanvas.style.visibility='hidden';resize();
    }catch(err){initError=err;console.error('Dino Game 3D initialization failed:',err);canvas.style.display='none';ready=activateFallback(err);}
  }
  function resize(){
    if(fallbackMode){fallbackResize();return;}
    width=innerWidth;height=innerHeight;
    if(!ready||!renderer)return;
    renderer.setPixelRatio(Math.min(isMobile()?1.25:1.5,window.devicePixelRatio||1));renderer.setSize(width,height,false);
    camera.aspect=width/height;camera.updateProjectionMatrix();
  }
  function actor(id,kind,isPlayer=false,species=kind,ageStage='adult'){
    let a=actors.get(id);if(a)return a;
    a=makeDino(kind,isPlayer,species,ageStage);scene.add(a.root);actors.set(id,a);return a;
  }
  function ageScale(stage){
    return stage==='hatchling'?.88:stage==='juvenile'?.91:stage==='subadult'?.96:stage==='elder'?.98:1;
  }
  function render(data){
    if(fallbackMode){fallbackRender(data);return;}
    if(!ready)return;
    const p=data.player||{x:0,y:0,dx:1,dy:0};
    const px=p.x||0,pz=p.y||0,unit=WORLD_UNIT;
    worldRoot.position.set(-px*unit,0,-pz*unit);
    const aspect=width/Math.max(1,height),portraitZoom=aspect<1.15?Math.min(1.78,1+(1.15-aspect)*1.05):1;
    const ageCamera=p.ageStage==='hatchling'?.70:p.ageStage==='juvenile'?.82:p.ageStage==='subadult'?.92:1;
    camera.position.set(0,18.5*portraitZoom*ageCamera,16.5*portraitZoom*ageCamera);camera.lookAt(0,0,0);
    // Re-center a persistent jungle set around the moving player; avoid creating objects per frame.
    const playerActor=actor('player','player',true,p.species||'theropod',p.ageStage||'adult');
    playerActor.root.scale.setScalar(ageScale(p.ageStage));
    playerActor.root.position.set(0,terrainHeight(px*unit,pz*unit),0);
    const attacking=(p.attackVisual||0)>0;
    const facingAngle=attacking&&Number.isFinite(p.attackAngle)?p.attackAngle:Math.atan2(p.dy||0,p.dx||1);
    playerActor.root.rotation.y=-facingAngle;
    const moving=Math.hypot(data.moveX||0,data.moveY||0)>.08;
    const playerPhase=data.time*(moving?11.5:2.2);
    const attackPulse=attacking?Math.sin((1-(p.attackVisual/.24))*Math.PI):0;
    playerActor.body.position.y=moving?Math.max(0,Math.sin(playerPhase*2))*.055:Math.sin(data.time*1.8)*.008;
    playerActor.body.position.x=attacking?attackPulse*.105:0;
    playerActor.body.rotation.z=(moving?Math.sin(playerPhase*2)*.024:Math.sin(data.time*1.3)*.008)-(attacking?attackPulse*.055:0);
    const eating=(p.eatVisual||0)>0;
    const eatPulse=eating?Math.sin((1-p.eatVisual/.55)*Math.PI):0;
    playerActor.jawPivot.rotation.z=attacking?-.62*attackPulse:eating?-.42*eatPulse:Math.sin(data.time*1.7)*.008;
    const playerBlink=Math.pow(Math.max(0,Math.cos(data.time*.83+1.1)),48);
    playerActor.eyes.forEach(eye=>{eye.scale.y=1-playerBlink*.94;});
    playerActor.legs.forEach((leg,i)=>{
      const phase=playerPhase+((i===0||i===3)?0:Math.PI);
      const swing=moving?Math.sin(phase):0;
      const lift=moving?Math.max(0,Math.cos(phase))*.19:0;
      leg.rotation.z=swing*.48;
      leg.userData.knee.rotation.z=moving?Math.max(0,-Math.cos(phase))*.72:0;
      leg.userData.foot.rotation.z=moving?-swing*.22:0;
      leg.position.y=(leg.userData.baseY??.48)+lift*.22;
    });
    playerActor.arms.forEach((arm,i)=>{arm.rotation.z=attacking?(i===0?-.95:.45)+attackPulse*.18:(moving?Math.sin(playerPhase+(i===0?0:Math.PI))*(i===0?.2:-.2):0);});
    playerActor.tailPivot.rotation.y=Math.sin(data.time*4.2)*.16;
    playerActor.tailPivot.rotation.z=moving?Math.sin(playerPhase)*.045:Math.sin(data.time*1.3)*.012;
    const active=new Set(['player']);
    for(let i=0;i<(data.enemies||[]).length;i++){
      const e=data.enemies[i],id='enemy'+(e.id??i);active.add(id);
      const a=actor(id,e.brute?'brute':e.behavior,false,e.species||e.behavior,e.ageStage||'adult');
      a.root.scale.setScalar(ageScale(e.ageStage));
      a.root.visible=true;a.root.position.set((e.x-px)*unit,terrainHeight(e.x*unit,e.y*unit),(e.y-pz)*unit);
      const facing=e.attackWindup>0&&Number.isFinite(e.attackAngle)?e.attackAngle:(Number.isFinite(e.facingAngle)?e.facingAngle:0);a.root.rotation.y=-facing;
      const winding=(e.attackWindup||0)>0;
      const enemyMoving=!!(e.alerted||e.hostile||e.fleeing||winding);
      const gait=data.time*(enemyMoving?8.5:2.2)+i*.7;
      a.attackWarning.visible=winding;
      if(winding){
        const pulse=1+Math.sin(data.time*24)*.12;
        a.attackWarning.scale.setScalar(pulse);
        a.attackWarning.material=materials.health;
      }
      a.body.position.y=e.hit>0?.065:enemyMoving?Math.max(0,Math.sin(gait*2))*.035:Math.sin(gait)*.008;
      a.body.rotation.z=e.hit>0?-.075:winding?-.12+Math.sin(data.time*24)*.025:Math.sin(gait*.5)*.012;
      a.jawPivot.rotation.z=winding?-.48-Math.max(0,Math.sin(data.time*24))*.16:e.hit>0?-.38:Math.sin(gait*.7)*.006;
      const blink=Math.pow(Math.max(0,Math.cos(data.time*.71+i*2.37)),52);
      a.eyes.forEach(eye=>{eye.scale.y=1-blink*.94;});
      a.legs.forEach((leg,j)=>{
        const phase=gait+((j===0||j===3)?0:Math.PI),swing=enemyMoving?Math.sin(phase):0;
        leg.rotation.z=swing*.4;
        leg.userData.knee.rotation.z=enemyMoving?Math.max(0,-Math.cos(phase))*.55:0;
        leg.userData.foot.rotation.z=enemyMoving?-swing*.18:0;
        leg.position.y=(leg.userData.baseY??.48)+(enemyMoving?Math.max(0,Math.cos(phase))*.035:0);
      });
      a.arms.forEach((arm,j)=>{arm.rotation.z=winding?(j===0?-.82:.32)+Math.sin(data.time*24)*.08:(enemyMoving?Math.sin(gait+(j===0?0:Math.PI))*.15:0);});
      a.tailPivot.rotation.y=Math.sin(gait*.55)*.14;
      a.tailPivot.rotation.z=enemyMoving?Math.sin(gait)*.035:0;
      if(e.hostile||e.alerted||e.hit>0){
        const ratio=Math.max(0,Math.min(1,e.hp/e.maxHp));
        a.healthFill.scale.x=ratio;
        a.healthFill.position.x=-.4+.4*ratio;
        a.healthGroup.visible=true;
      }else a.healthGroup.visible=false;
    }
    for(const [id,a] of actors){if(id.startsWith('enemy')&&!active.has(id)){scene.remove(a.root);actors.delete(id);}}
    for(let i=0;i<(data.foods||[]).length;i++){
      const food=data.foods[i],id='food'+food.id;active.add(id);let item=actors.get(id);
      if(!item){const group=new THREE.Group();mesh(new THREE.SphereGeometry(.22,8,6),new THREE.MeshStandardMaterial({color:'#a96543',roughness:.92}),group,0,.17,0,.95,.58,.72);mesh(new THREE.SphereGeometry(.09,7,5),new THREE.MeshStandardMaterial({color:'#d7b17a',roughness:1}),group,.12,.25,.02,.8,.55,.7);scene.add(group);item={root:group};actors.set(id,item);}
      item.root.position.set((food.x-px)*unit,terrainHeight(food.x*unit,food.y*unit)+.04,(food.y-pz)*unit);item.root.rotation.y=Math.sin(data.time*1.7+i)*.12;
    }
    for(const [id,a] of actors){if(id.startsWith('food')&&!active.has(id)){scene.remove(a.root);actors.delete(id);}}
    for(let i=0;i<(data.orbs||[]).length;i++){
      const o=data.orbs[i],id='orb'+i;active.add(id);let orb=actors.get(id);
      if(!orb){const group=new THREE.Group();mesh(new THREE.IcosahedronGeometry(.16,1),materials.xp,group);scene.add(group);orb={root:group};actors.set(id,orb);}
      orb.root.position.set((o.x-px)*unit,.3+Math.sin(data.time*5+i)*.08,(o.y-pz)*unit);orb.root.rotation.y=data.time*2;
    }
    for(const [id,a] of actors){if(id.startsWith('orb')&&!active.has(id)){scene.remove(a.root);actors.delete(id);}}
    renderer.render(scene,camera);
  }
  window.addEventListener('resize',resize);
  window.Dino3D={render,resize,get ready(){return ready||fallbackMode;},get error(){return fallbackMode?null:initError;},get mode(){return fallbackMode?'2d-fallback':'3d'} };
  if(window.THREE) init();
})();