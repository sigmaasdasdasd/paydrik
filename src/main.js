import * as THREE from 'https://cdn.jsdelivr.net/npm/three@0.175.0/build/three.module.js';
import { createVehicleDynamics, integrateVehicle, stepSuspension, resolveStaticImpact, resolveVehiclePair } from './vehicle-physics.js';
import { initialiseVehicleDamage, applyVehicleImpact, repairVehicle, updateLooseParts } from './damage-system.js';

const $ = (id) => document.getElementById(id);
const canvas = $('scene');
const isMobile = matchMedia('(pointer:coarse)').matches || innerWidth < 760;
let renderer, scene, camera, player, bodyMesh, traffic = [], pedestrians = [], buildings = [], rain, rainPositions;
let dayMode = 0, raining = true, qualityMode = 'AUTO', paused = false, toastTimer = 0;
let damage = 0, speed = 0, reverseGear = false, playerVelocity = new THREE.Vector3(), lastHit = 0, hornCooldown = 0;
const clock = new THREE.Clock();
const keys = Object.create(null);
const touch = {left:false,right:false,gas:false,brake:false,horn:false};
const citySize = 235;
const roadStep = 90;
const worldUp = new THREE.Vector3(0,1,0);
const tempObject = new THREE.Object3D();
const buildingMaterial = [];
let hemi, sun, roadMaterial;

function toast(message) {
  $('toast').textContent = message;
  $('toast').classList.add('show');
  toastTimer = 2.8;
}
function seeded(seed) {
  let x = seed >>> 0;
  return () => { x = (Math.imul(x,1664525) + 1013904223) >>> 0; return x / 4294967296; };
}
function makeNoiseTexture() {
  const c = document.createElement('canvas'); c.width = c.height = 256;
  const ctx = c.getContext('2d');
  ctx.fillStyle = '#30383d'; ctx.fillRect(0,0,256,256);
  const r = seeded(91);
  for (let i=0;i<9000;i++) {
    const v = 35 + Math.floor(r()*48);
    ctx.fillStyle = 'rgba('+v+','+v+','+(v+4)+','+(r()*.22)+')';
    ctx.fillRect(r()*256,r()*256,1+r()*2,1+r()*2);
  }
  for(let i=0;i<35;i++){
    ctx.strokeStyle='rgba(8,14,18,.12)';ctx.lineWidth=1;
    ctx.beginPath();ctx.moveTo(r()*256,r()*256);ctx.lineTo(r()*256,r()*256);ctx.stroke();
  }
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(2,2);
  return tex;
}
function makeWindowMaterial() {
  return new THREE.MeshStandardMaterial({color:0x9ec2c4, emissive:0x52777d, emissiveIntensity:.23, roughness:.25, metalness:.24});
}
function addBox(parent, w,h,d, x,y,z, material, cast=false) {
  const mesh = new THREE.Mesh(new THREE.BoxGeometry(w,h,d), material);
  mesh.position.set(x,y,z); mesh.castShadow = cast; mesh.receiveShadow = true; parent.add(mesh);
  return mesh;
}
function createCity() {
  const ground = new THREE.Mesh(new THREE.PlaneGeometry(600,600), new THREE.MeshStandardMaterial({color:0x34433d,roughness:1}));
  ground.rotation.x=-Math.PI/2; ground.position.y=-.12; ground.receiveShadow=true; scene.add(ground);
  roadMaterial = new THREE.MeshStandardMaterial({color:0x687278,map:makeNoiseTexture(),roughness:.27,metalness:.28});
  const concrete = new THREE.MeshStandardMaterial({color:0x757d7b,roughness:.94});
  const lineMat = new THREE.MeshStandardMaterial({color:0xe9e5d6,roughness:.75,emissive:0x29251d,emissiveIntensity:.1});
  const roadLen = 510;
  for(let n=-2;n<=2;n++){
    const p=n*roadStep;
    const rx = new THREE.Mesh(new THREE.PlaneGeometry(roadLen,18),roadMaterial); rx.rotation.x=-Math.PI/2; rx.position.set(0,.012,p); scene.add(rx);
    const rz = new THREE.Mesh(new THREE.PlaneGeometry(18,roadLen),roadMaterial); rz.rotation.x=-Math.PI/2; rz.position.set(p,.014,0); scene.add(rz);
    for(let k=-24;k<24;k++){
      const d=k*10;
      const dash1=addBox(scene,4,.018,.16, d,.03,p,lineMat);
      const dash2=addBox(scene,.16,.018,4, p,.031,d,lineMat);
      dash1.receiveShadow=dash2.receiveShadow=false;
    }
    for(const side of [-1,1]){
      const sx=p+side*11.2;
      const sw=new THREE.Mesh(new THREE.PlaneGeometry(roadLen,4),concrete);sw.rotation.x=-Math.PI/2;sw.position.set(0,.035,sx);scene.add(sw);
      const sz=new THREE.Mesh(new THREE.PlaneGeometry(4,roadLen),concrete);sz.rotation.x=-Math.PI/2;sz.position.set(sx,.036,0);scene.add(sz);
    }
  }
  const curbMat=new THREE.MeshStandardMaterial({color:0xaaa99e,roughness:.9});
  for(let n=-2;n<=2;n++){
    const p=n*roadStep;
    addBox(scene,roadLen,.25,.35,0,.16,p+11.1,curbMat);
    addBox(scene,roadLen,.25,.35,0,.16,p-11.1,curbMat);
    addBox(scene,.35,.25,roadLen,p+11.1,.16,0,curbMat);
    addBox(scene,.35,.25,roadLen,p-11.1,.16,0,curbMat);
  }
  const r=seeded(2451);
  const facades=[0x747b79,0x8c8173,0x66747a,0x9a9284,0x646d6b,0x817c75,0x6d777c];
  let windowCount=0;
  const windowGeo=new THREE.BoxGeometry(.64,.74,.065);
  const windowMat=makeWindowMaterial();
  const windows=new THREE.InstancedMesh(windowGeo,windowMat,2600);
  windows.instanceMatrix.setUsage(THREE.StaticDrawUsage);
  for(let gx=-2;gx<=1;gx++) for(let gz=-2;gz<=1;gz++){
    const cx=(gx+.5)*roadStep, cz=(gz+.5)*roadStep;
    const count=3+Math.floor(r()*3);
    for(let b=0;b<count;b++){
      const w=10+r()*13, d=10+r()*13, h=10+r()*31;
      const x=cx+(r()-.5)*53, z=cz+(r()-.5)*53;
      const mat=new THREE.MeshStandardMaterial({color:facades[Math.floor(r()*facades.length)],roughness:.88});
      const building=addBox(scene,w,h,d,x,h/2,z,mat,true);
      building.userData={x,z,hx:w/2+1,hz:d/2+1};
      buildings.push(building.userData);
      const roof=addBox(scene,w+.2,.35,d+.2,x,h+.17,z,new THREE.MeshStandardMaterial({color:0x454c4c,roughness:.95}),false);
      roof.receiveShadow=true;
      const cols=Math.max(2,Math.floor(w/2.25)), rows=Math.max(2,Math.floor(h/2.8));
      for(let side=0;side<4;side++){
        for(let ix=0;ix<cols;ix++) for(let iy=1;iy<rows;iy++){
          if(windowCount>=windows.count) break;
          const ox=(ix/(cols-1)-.5)*(w-1.5);
          const oy=iy*2.35-h/2;
          const oz=(side===0?d/2+.035:side===1?-d/2-.035:0);
          tempObject.position.set(x+ox,h/2+oy,z+oz);
          tempObject.rotation.set(0,side===0?0:Math.PI,0);
          if(side===2||side===3){tempObject.position.set(x+(side===2?w/2+.035:-w/2-.035),h/2+oy,z+ox);tempObject.rotation.y=side===2?Math.PI/2:-Math.PI/2;}
          const night= r()>.28;
          tempObject.scale.set(1,1,1);tempObject.updateMatrix();
          windows.setMatrixAt(windowCount,tempObject.matrix);
          if(night) windows.setColorAt(windowCount,new THREE.Color().setHSL(.12+r()*.08,.4,.48+r()*.18));
          windowCount++;
        }
      }
    }
  }
  windows.count=windowCount; windows.instanceMatrix.needsUpdate=true;
  if(windows.instanceColor) windows.instanceColor.needsUpdate=true;
  scene.add(windows);
  createStreetProps();
  createPuddles();
}
function createStreetProps() {
  const trunk=new THREE.MeshStandardMaterial({color:0x594638,roughness:1});
  const leafMats=[0x496951,0x5d745b,0x3e6258].map(c=>new THREE.MeshStandardMaterial({color:c,roughness:.94}));
  const r=seeded(773);
  for(let i=0;i<(isMobile?58:100);i++){
    const axis=Math.floor(r()*2), road=Math.floor(r()*5-2)*roadStep, along=(r()-.5)*410, side=r()>.5?1:-1;
    const x=axis===0?road+side*(14+r()*2):along;
    const z=axis===0?along:road+side*(14+r()*2);
    const tree=new THREE.Group();tree.position.set(x,0,z);
    addBox(tree,.34,2.1,.34,0,1.05,0,trunk);
    const crown=new THREE.Mesh(new THREE.IcosahedronGeometry(1.25,1),leafMats[Math.floor(r()*leafMats.length)]);
    crown.position.y=2.65;crown.scale.set(.9,1.15,.9);crown.castShadow=true;tree.add(crown);scene.add(tree);
  }
  const poleMat=new THREE.MeshStandardMaterial({color:0x333e42,metalness:.7,roughness:.4});
  const lampMat=new THREE.MeshStandardMaterial({color:0xffe6bd,emissive:0xffbd73,emissiveIntensity:.6});
  for(let x=-2;x<=2;x++) for(let z=-2;z<=2;z++) for(const sx of [-1,1]){
    const px=x*roadStep+sx*13.5, pz=z*roadStep+13.5;
    addBox(scene,.15,6,.15,px,3,pz,poleMat);
    addBox(scene,1.1,.12,.12,px+sx*.48,5.8,pz,poleMat);
    const bulb=new THREE.Mesh(new THREE.SphereGeometry(.16,8,6),lampMat);bulb.position.set(px+sx,5.7,pz);scene.add(bulb);
  }
}
function createPuddles() {
  const mat=new THREE.MeshStandardMaterial({color:0x1b2b31,roughness:.075,metalness:.8,transparent:true,opacity:.66});
  const r=seeded(820);
  for(let i=0;i<50;i++){
    const x=(r()-.5)*420,z=(r()-.5)*420;
    const puddle=new THREE.Mesh(new THREE.CircleGeometry(1.4+r()*3,16),mat);
    puddle.rotation.x=-Math.PI/2;puddle.position.set(x,.052,z);puddle.scale.set(1.5+r()*2,.65+r(),1);scene.add(puddle);
  }
}
function makeCar(color,isPlayerCar) {
  const root=new THREE.Group();
  const paint=new THREE.MeshStandardMaterial({color,metalness:.58,roughness:.24});
  const dark=new THREE.MeshStandardMaterial({color:0x11191e,metalness:.2,roughness:.65});
  const glass=new THREE.MeshPhysicalMaterial({color:0x172b32,metalness:.34,roughness:.12,transparent:true,opacity:.88,clearcoat:1});
  const rubber=new THREE.MeshStandardMaterial({color:0x0b0d0e,roughness:.95});
  const rim=new THREE.MeshStandardMaterial({color:0x9ba9aa,metalness:.9,roughness:.22});
  const lamp=new THREE.MeshStandardMaterial({color:0xe6f8ff,emissive:0xa8eaff,emissiveIntensity:2});
  const rearLamp=new THREE.MeshStandardMaterial({color:0xff3f29,emissive:0xff160a,emissiveIntensity:1.6});
  const bodyGeo=new THREE.BoxGeometry(2.08,.64,4.18,12,5,20);
  const body=new THREE.Mesh(bodyGeo,paint);body.position.y=.78;body.castShadow=true;body.receiveShadow=true;root.add(body);
  const hood=addBox(root,1.84,.17,1.05,0,1.04,-1.34,paint);
  const trunk=addBox(root,1.82,.18,.78,0,1.02,1.52,paint);
  const cabin=addBox(root,1.55,.8,1.82,0,1.42,.02,glass);
  const roof=addBox(root,1.42,.11,1.45,0,1.87,.02,paint);
  const frontBumper=addBox(root,1.86,.13,.16,0,.48,-2.05,dark);
  const rearBumper=addBox(root,1.86,.13,.16,0,.49,2.05,dark);
  const headlights=[];
  for(const z of [-1.76,1.76]) for(const x of [-.73,.73]){
    const head=new THREE.Mesh(new THREE.BoxGeometry(.48,.16,.06),z<0?lamp:rearLamp);
    head.position.set(x,1.0,z);root.add(head);headlights.push(head);
  }
  const wheels=[];
  for(const x of [-1.06,1.06]) for(const z of [-1.35,1.35]){
    const wheel=new THREE.Group();wheel.position.set(x,.43,z);
    const tire=new THREE.Mesh(new THREE.CylinderGeometry(.39,.39,.25,16,1),rubber);tire.rotation.z=Math.PI/2;wheel.add(tire);
    const disc=new THREE.Mesh(new THREE.CylinderGeometry(.22,.22,.265,12),rim);disc.rotation.z=Math.PI/2;wheel.add(disc);
    for(let s=0;s<5;s++){const spoke=addBox(wheel,.045,.36,.055,0,0,0,rim);spoke.rotation.z=s*Math.PI/5;}
    root.add(wheel);wheels.push(wheel);
  }
  const shadow=new THREE.Mesh(new THREE.CircleGeometry(2.3,20),new THREE.MeshBasicMaterial({color:0x05090c,transparent:true,opacity:.28,depthWrite:false}));
  shadow.rotation.x=-Math.PI/2;shadow.position.y=.04;root.add(shadow);
  scene.add(root);
  const mass=isPlayerCar?1580:1320;
  const car={root,body,wheels,paint,isPlayerCar,mass,hood,trunk,frontBumper,rearBumper,headlights};
  car.physics=createVehicleDynamics(mass);
  initialiseVehicleDamage(car,mass);
  return car;
}
function recordImpact(car,point,normal,relativeSpeed,otherMass) {
  const result=applyVehicleImpact(car,point,normal,relativeSpeed,otherMass,scene);
  if(car===player?.userData?.car&&result.severity>0){
    damage=Math.round(result.total);
    $('damageText').textContent=damage+'% повреждений';
    $('damageFill').style.width=damage+'%';
    if(result.severity>.82)toast('Сильный удар. Детали кузова деформированы.');
  }
  return result;
}
function createPlayer() {
  const car=makeCar(0x20bac0,true);
  car.root.position.set(0,0,34);
  player=car.root;bodyMesh=car.body;
  player.userData.car=car;
  player.userData.wheels=car.wheels;
}
function createTraffic() {
  const colors=[0xc9c5b7,0xb35e43,0x4e7582,0x8a9b9b,0x4c5359,0xc0a56f,0x6b7896];
  const r=seeded(491);
  for(let i=0;i<(isMobile?8:14);i++){
    const axis=i%2, dir=r()>.5?1:-1, lane= r()>.5?4.7:-4.7, road=(Math.floor(r()*5)-2)*roadStep;
    const car=makeCar(colors[Math.floor(r()*colors.length)],false);
    const x=axis===0?road+lane:(r()-.5)*390;
    const z=axis===0?(r()-.5)*390:road+lane;
    car.root.position.set(x,0,z);
    const angle=axis===0?(dir>0?0:Math.PI):(dir>0?-Math.PI/2:Math.PI/2);
    car.root.rotation.y=angle;
    traffic.push({car,axis,dir,lane,road,velocity:7+r()*8,cooldown:0});
  }
}
function makePedestrian(x,z,dirX,dirZ,seed) {
  const group=new THREE.Group();
  const r=seeded(seed+20);
  const skin=[0xc58d6c,0x9f6e54,0xe0b99a][Math.floor(r()*3)];
  const shirt=[0x436d73,0x9c5a48,0x696b83,0x9b947e,0x47604d][Math.floor(r()*5)];
  const bodyMat=new THREE.MeshStandardMaterial({color:shirt,roughness:.88});
  const skinMat=new THREE.MeshStandardMaterial({color:skin,roughness:.9});
  const pants=new THREE.MeshStandardMaterial({color:0x29343b,roughness:.95});
  const torso=new THREE.Mesh(new THREE.CapsuleGeometry(.22,.55,3,6),bodyMat);torso.position.y=1.05;group.add(torso);
  const head=new THREE.Mesh(new THREE.SphereGeometry(.17,10,8),skinMat);head.position.y=1.55;group.add(head);
  const armGeo=new THREE.CapsuleGeometry(.075,.38,2,5);
  const a1=new THREE.Mesh(armGeo,skinMat);a1.position.set(-.28,1.02,0);a1.rotation.z=-.2;group.add(a1);
  const a2=new THREE.Mesh(armGeo,skinMat);a2.position.set(.28,1.02,0);a2.rotation.z=.2;group.add(a2);
  const legGeo=new THREE.CapsuleGeometry(.09,.43,2,5);
  const l1=new THREE.Mesh(legGeo,pants);l1.position.set(-.12,.42,0);group.add(l1);
  const l2=new THREE.Mesh(legGeo,pants);l2.position.set(.12,.42,0);group.add(l2);
  group.position.set(x,0,z);scene.add(group);
  pedestrians.push({group,dir:new THREE.Vector3(dirX,0,dirZ).normalize(),speed:.75+r()*.5,phase:r()*6,panic:0,stun:0,arms:[a1,a2],legs:[l1,l2],cooldown:0});
}
function createPedestrians() {
  const r=seeded(1295);
  for(let i=0;i<(isMobile?24:52);i++){
    const axis=i%2, road=(Math.floor(r()*5)-2)*roadStep, side=r()>.5?1:-1, along=(r()-.5)*400;
    const offset=11.4+ r()*1.7;
    const x=axis===0?road+side*offset:along;
    const z=axis===0?along:road+side*offset;
    makePedestrian(x,z,axis===0?0:(r()>.5?1:-1),axis===0?(r()>.5?1:-1):0,100+i);
  }
}
function createRain() {
  const count=isMobile?420:850;
  rainPositions=new Float32Array(count*6);
  for(let i=0;i<count;i++){
    const x=(Math.random()-.5)*70,y=Math.random()*32+2,z=(Math.random()-.5)*70;
    const p=i*6;rainPositions[p]=x;rainPositions[p+1]=y;rainPositions[p+2]=z;
    rainPositions[p+3]=x-.13;rainPositions[p+4]=y-1.25;rainPositions[p+5]=z+.08;
  }
  const geo=new THREE.BufferGeometry();geo.setAttribute('position',new THREE.BufferAttribute(rainPositions,3));
  const mat=new THREE.LineBasicMaterial({color:0xb8dce6,transparent:true,opacity:.38});
  rain=new THREE.LineSegments(geo,mat);rain.frustumCulled=false;scene.add(rain);rain.visible=raining;
}
function updateRain(dt) {
  if(!rain||!rain.visible)return;
  const a=rain.geometry.attributes.position.array;
  for(let i=0;i<a.length;i+=6){
    a[i]+=.25*dt;a[i+1]-=27*dt;a[i+2]+=1.7*dt;
    if(a[i+1]<-1){a[i]=(Math.random()-.5)*72;a[i+1]=22+Math.random()*18;a[i+2]=(Math.random()-.5)*72;}
    a[i+3]=a[i]-.13;a[i+4]=a[i+1]-1.25;a[i+5]=a[i+2]+.08;
  }
  rain.geometry.attributes.position.needsUpdate=true;
  rain.position.set(player.position.x,0,player.position.z);
}
function setWeather() {
  rain.visible=raining;
  $('weatherLabel').textContent=raining?'ДОЖДЬ':'СУХО';
  $('weatherBtn').innerHTML=raining?'☂ <span>ДОЖДЬ: ON</span>':'☀ <span>ДОЖДЬ: OFF</span>';
  roadMaterial.roughness=raining?.2:.72;
  roadMaterial.metalness=raining?.42:.06;
  toast(raining?'Начался дождь. Асфальт мокрый.':'Дождь закончился.');
}
function setDay() {
  const night=dayMode===1;
  hemi.intensity=night?.48:1.45;
  sun.intensity=night?.18:2.1;
  sun.position.set(night?-35: -65,night?24:75,night?20:35);
  scene.background=new THREE.Color(night?0x111e2a:0x8ea7b0);
  scene.fog.color.copy(scene.background);
  scene.fog.near=night?45:75;scene.fog.far=night?310:430;
  $('timeLabel').textContent=night?'НОЧЬ':'ДЕНЬ';
  $('timeBtn').innerHTML=night?'☀ <span>ДЕНЬ</span>':'◐ <span>НОЧЬ</span>';
  toast(night?'Ночной город. Фары выглядят лучше.':'Солнце снова над городом.');
}
function setQuality() {
  qualityMode=qualityMode==='AUTO'?'LOW':qualityMode==='LOW'?'HIGH':'AUTO';
  const ratio=qualityMode==='LOW'?.85:qualityMode==='HIGH'?Math.min(devicePixelRatio,2):Math.min(devicePixelRatio,isMobile?1.35:1.65);
  renderer.setPixelRatio(ratio);renderer.setSize(innerWidth,innerHeight);
  if(qualityMode==='LOW'){renderer.shadowMap.enabled=false;rain.material.opacity=.2;}
  else{renderer.shadowMap.enabled=!isMobile;rain.material.opacity=.38;}
  $('qualityBtn').innerHTML='◈ <span>ГРАФИКА: '+qualityMode+'</span>';
  toast('Режим графики: '+qualityMode);
}
function updateControls() {
  const left=keys.ArrowLeft||keys.KeyA||touch.left;
  const right=keys.ArrowRight||keys.KeyD||touch.right;
  const gas=keys.ArrowUp||keys.KeyW||touch.gas;
  const brake=keys.ArrowDown||keys.KeyS||touch.brake;
  return {steer:(right?1:0)-(left?1:0),throttle:gas?1:0,brake:brake?1:0,hand:keys.Space||false};
}
function collideWithWorld() {
  let hit=false;
  for(const b of buildings){
    const dx=player.position.x-b.x,dz=player.position.z-b.z;
    if(Math.abs(dx)<b.hx+1.05&&Math.abs(dz)<b.hz+1.05){
      const px=b.hx+1.05-Math.abs(dx),pz=b.hz+1.05-Math.abs(dz);
      let normal;
      if(px<pz){
        normal=new THREE.Vector3(Math.sign(dx||1),0,0);
        player.position.x+=normal.x*(px+.05);
      }else{
        normal=new THREE.Vector3(0,0,Math.sign(dz||1));
        player.position.z+=normal.z*(pz+.05);
      }
      const closing=Math.max(0,-playerVelocity.dot(normal));
      const contact=player.position.clone().addScaledVector(normal,-1.02);contact.y=.84;
      if(closing>1.3&&performance.now()-lastHit>420){
        recordImpact(player.userData.car,contact,normal,closing,24000);
        lastHit=performance.now();toast('Удар о здание · кузов смят в зоне контакта');
      }
      resolveStaticImpact(playerVelocity,normal,.10);
      hit=true;break;
    }
  }
  if(Math.abs(player.position.x)>citySize||Math.abs(player.position.z)>citySize){
    let normal;
    if(Math.abs(player.position.x)>citySize){
      normal=new THREE.Vector3(-Math.sign(player.position.x),0,0);
      player.position.x=THREE.MathUtils.clamp(player.position.x,-citySize,citySize);
    }else{
      normal=new THREE.Vector3(0,0,-Math.sign(player.position.z));
      player.position.z=THREE.MathUtils.clamp(player.position.z,-citySize,citySize);
    }
    const closing=Math.max(0,-playerVelocity.dot(normal));
    if(closing>3&&performance.now()-lastHit>600){
      const contact=player.position.clone().addScaledVector(normal,-1);contact.y=.8;
      recordImpact(player.userData.car,contact,normal,closing,18000);
      lastHit=performance.now();
    }
    resolveStaticImpact(playerVelocity,normal,.08);hit=true;
  }
  return hit;
}
function updatePlayer(dt) {
  const input=updateControls();
  const car=player.userData.car;
  const result=integrateVehicle(player,playerVelocity,input,dt,raining?0.92:0.03,car.physics);
  player.position.addScaledVector(playerVelocity,dt);
  collideWithWorld();
  speed=playerVelocity.length();
  reverseGear=result.longitudinal<-.35;
  stepSuspension(car,car.physics,input,dt,speed);
  if(!car.physics || !car.wheels) return;
  player.position.y=car.physics.heave;
}
function updateTraffic(dt) {
  for(const item of traffic){
    const p=item.car.root.position;
    const baseVelocity=item.axis===0
      ? new THREE.Vector3(0,0,-item.dir*item.velocity)
      : new THREE.Vector3(item.dir*item.velocity,0,0);
    item.impulse ??=new THREE.Vector3();
    p.addScaledVector(baseVelocity,dt);
    p.addScaledVector(item.impulse,dt);
    item.impulse.multiplyScalar(Math.exp(-3.8*dt));
    if(item.axis===0&&Math.abs(p.z)>citySize-5)p.z=-Math.sign(p.z)*(citySize-5);
    if(item.axis===1&&Math.abs(p.x)>citySize-5)p.x=-Math.sign(p.x)*(citySize-5);
    item.cooldown=Math.max(0,item.cooldown-dt);

    const dx=player.position.x-p.x,dz=player.position.z-p.z,dist=Math.hypot(dx,dz);
    if(dist<2.8&&item.cooldown<=0){
      const normal=new THREE.Vector3(dx,0,dz).normalize();
      if(normal.lengthSq()<.1)normal.set(1,0,0);
      const trafficVelocity=baseVelocity.clone().add(item.impulse);
      const playerMass=player.userData.car.mass;
      const trafficMass=item.car.mass;
      const relative=playerVelocity.clone().sub(trafficVelocity);
      const closing=Math.max(0,-relative.dot(normal));
      if(closing>1.0){
        const contact=new THREE.Vector3((player.position.x+p.x)*.5,.84,(player.position.z+p.z)*.5);
        recordImpact(player.userData.car,contact,normal,closing,trafficMass);
        recordImpact(item.car,contact,normal.clone().negate(),closing,playerMass);
        resolveVehiclePair(playerVelocity,trafficVelocity,normal,playerMass,trafficMass,.14);
        item.impulse.copy(trafficVelocity.sub(baseVelocity));
        player.position.addScaledVector(normal,.42);
        item.car.root.rotation.y+=normal.x*.055;
        item.cooldown=1.15;lastHit=performance.now();
        toast('Столкновение · импульс передан обеим машинам');
      }else{
        item.cooldown=.35;
      }
    }
    item.car.wheels.forEach(w=>{w.rotation.x+=item.dir*item.velocity*dt/.39;});
  }
}
function updatePedestrians(dt) {
  const carSpeed=playerVelocity.length();
  for(const npc of pedestrians){
    const p=npc.group.position;
    const dx=p.x-player.position.x,dz=p.z-player.position.z,dist=Math.hypot(dx,dz);
    npc.cooldown=Math.max(0,npc.cooldown-dt);
    npc.stun=Math.max(0,npc.stun-dt);
    if(dist<14&&carSpeed>2.8){
      npc.panic=THREE.MathUtils.damp(npc.panic,1,5,dt);
      const away=new THREE.Vector3(dx,0,dz).normalize();
      if(away.lengthSq()<.1)away.set(1,0,0);
      npc.dir.lerp(away,Math.min(1,dt*4)).normalize();
      if(dist<2.5&&carSpeed>8&&npc.cooldown<=0){
        npc.cooldown=2.5;npc.stun=.85;toast('Пешеход испугался и убежал!');
      }
    }else npc.panic=THREE.MathUtils.damp(npc.panic,0,1.7,dt);
    const pace=npc.stun>0?0:npc.speed*(1+npc.panic*2.3);
    p.addScaledVector(npc.dir,pace*dt);
    if(Math.abs(p.x)>citySize-10||Math.abs(p.z)>citySize-10)npc.dir.negate();
    npc.group.rotation.y=Math.atan2(npc.dir.x,npc.dir.z);
    npc.phase+=dt*(4+npc.panic*8);
    npc.legs[0].rotation.x=Math.sin(npc.phase)*.55*(.3+npc.panic);
    npc.legs[1].rotation.x=-npc.legs[0].rotation.x;
    npc.arms[0].rotation.x=-npc.legs[0].rotation.x*.65;
    npc.arms[1].rotation.x=-npc.legs[1].rotation.x*.65;
    npc.group.rotation.z=THREE.MathUtils.damp(npc.group.rotation.z,npc.panic*.1,5,dt);
  }
}
function updateCamera(dt) {
  const offset=new THREE.Vector3(0,6.7,12.7).applyQuaternion(player.quaternion);
  const target=player.position.clone().add(offset);
  camera.position.lerp(target,1-Math.exp(-4.3*dt));
  const look=new THREE.Vector3(0,1.1,-4).applyQuaternion(player.quaternion).add(player.position);
  camera.lookAt(look);
}
function drawMap() {
  const c=$('map'),ctx=c.getContext('2d'),w=c.width,h=c.height;
  ctx.clearRect(0,0,w,h);ctx.fillStyle='#19282e';ctx.fillRect(0,0,w,h);
  const s=w/470;
  ctx.strokeStyle='#68767a';ctx.lineWidth=18*s;
  for(let n=-2;n<=2;n++){const p=(n*roadStep+235)*s;ctx.beginPath();ctx.moveTo(p,0);ctx.lineTo(p,h);ctx.stroke();ctx.beginPath();ctx.moveTo(0,p);ctx.lineTo(w,p);ctx.stroke();}
  ctx.fillStyle='rgba(156,178,171,.6)';
  for(const b of buildings){ctx.fillRect((b.x-b.hx+235)*s,(b.z-b.hz+235)*s,b.hx*2*s,b.hz*2*s);}
  for(const item of traffic){ctx.fillStyle='#ffae74';ctx.fillRect((item.car.root.position.x+235)*s-1,(item.car.root.position.z+235)*s-1,3,3);}
  ctx.save();ctx.translate((player.position.x+235)*s,(player.position.z+235)*s);ctx.rotate(-player.rotation.y);
  ctx.fillStyle='#79f0e8';ctx.beginPath();ctx.moveTo(0,-7);ctx.lineTo(5,6);ctx.lineTo(0,3);ctx.lineTo(-5,6);ctx.closePath();ctx.fill();ctx.restore();
}
function flashHorn() {
  if(hornCooldown>0)return;
  hornCooldown=1.1;toast('БИП-БИП! Пешеходы обернулись.');
  for(const npc of pedestrians){
    const d=npc.group.position.distanceTo(player.position);
    if(d<32){npc.panic=Math.max(npc.panic,.85);npc.dir.subVectors(npc.group.position,player.position).setY(0).normalize();}
  }
}
function resetCar() {
  player.position.set(0,0,34);player.rotation.set(0,0,0);playerVelocity.set(0,0,0);
  repairVehicle(player.userData.car,scene);
  player.rotation.set(0,0,0);player.position.y=0;
  Object.assign(player.userData.car.physics,{yawRate:0,pitch:0,pitchVelocity:0,roll:0,rollVelocity:0,heave:0,heaveVelocity:0});
  damage=0;$('damageText').textContent='0% повреждений';$('damageFill').style.width='0%';
  toast('Машина восстановлена.');
}
function bindUI() {
  $('weatherBtn').addEventListener('click',()=>{raining=!raining;setWeather();});
  $('timeBtn').addEventListener('click',()=>{dayMode=1-dayMode;setDay();});
  $('qualityBtn').addEventListener('click',setQuality);
  $('pauseBtn').addEventListener('click',togglePause);
  $('resumeBtn').addEventListener('click',togglePause);
  $('resetBtn').addEventListener('click',()=>{resetCar();togglePause();});
  document.querySelectorAll('[data-control]').forEach((button)=>{
    const key=button.dataset.control;
    const down=(e)=>{e.preventDefault();if(button.setPointerCapture)button.setPointerCapture(e.pointerId);touch[key]=true;button.classList.add('active');if(key==='horn')flashHorn();};
    const up=(e)=>{e.preventDefault();touch[key]=false;button.classList.remove('active');};
    button.addEventListener('pointerdown',down);
    button.addEventListener('pointerup',up);
    button.addEventListener('pointercancel',up);
    button.addEventListener('lostpointercapture',up);
  });
  window.addEventListener('keydown',(e)=>{
    keys[e.code]=true;
    if(['ArrowUp','ArrowDown','ArrowLeft','ArrowRight','Space'].includes(e.code))e.preventDefault();
    if(e.repeat)return;
    if(e.code==='Escape'||e.code==='KeyP')togglePause();
    if(e.code==='KeyH')flashHorn();
    if(e.code==='KeyR')resetCar();
    if(e.code==='KeyT'){dayMode=1-dayMode;setDay();}
    if(e.code==='KeyY'){raining=!raining;setWeather();}
  });
  window.addEventListener('keyup',(e)=>{keys[e.code]=false;});
  window.addEventListener('blur',()=>{Object.keys(keys).forEach(k=>keys[k]=false);Object.keys(touch).forEach(k=>touch[k]=false);});
}
function togglePause() {
  paused=!paused;$('pauseScreen').classList.toggle('hidden',!paused);
  if(paused)toast('Пауза');
}
function animate() {
  requestAnimationFrame(animate);
  const dt=Math.min(clock.getDelta(),.04);
  if(paused)return;
  updatePlayer(dt);updateTraffic(dt);updatePedestrians(dt);updateRain(dt);updateLooseParts(scene,dt);updateCamera(dt);
  hornCooldown=Math.max(0,hornCooldown-dt);toastTimer=Math.max(0,toastTimer-dt);
  if(toastTimer<=0)$('toast').classList.remove('show');
  $('speed').textContent=String(Math.round(speed*3.6)).padStart(3,'0');
  $('gear').textContent=speed<.4?'N':(reverseGear?'R':'D');
  if(Math.random()<.045)drawMap();
  renderer.render(scene,camera);
}
function init() {
  try {
    renderer=new THREE.WebGLRenderer({canvas,antialias:!isMobile,powerPreference:'high-performance',alpha:false});
    renderer.setPixelRatio(Math.min(devicePixelRatio,isMobile?1.25:1.65));
    renderer.setSize(innerWidth,innerHeight);
    renderer.outputColorSpace=THREE.SRGBColorSpace;
    renderer.toneMapping=THREE.ACESFilmicToneMapping;
    renderer.toneMappingExposure=1.08;
    renderer.shadowMap.enabled=!isMobile;
    renderer.shadowMap.type=THREE.PCFSoftShadowMap;
    scene=new THREE.Scene();scene.background=new THREE.Color(0x8ea7b0);scene.fog=new THREE.Fog(0x8ea7b0,75,430);
    camera=new THREE.PerspectiveCamera(61,innerWidth/innerHeight,.1,620);
    camera.position.set(0,8,48);
    hemi=new THREE.HemisphereLight(0xc9e7f2,0x566047,1.45);scene.add(hemi);
    sun=new THREE.DirectionalLight(0xffe2c1,2.1);sun.position.set(-65,75,35);sun.castShadow=!isMobile;sun.shadow.mapSize.set(1024,1024);sun.shadow.camera.left=-90;sun.shadow.camera.right=90;sun.shadow.camera.top=90;sun.shadow.camera.bottom=-90;scene.add(sun);
    scene.add(new THREE.AmbientLight(0xffffff,.16));
    $('loadingNote').textContent='Строим город...';
    createCity();createPlayer();createTraffic();createPedestrians();createRain();
    bindUI();setWeather();setDay();
    window.addEventListener('resize',()=>{camera.aspect=innerWidth/innerHeight;camera.updateProjectionMatrix();renderer.setSize(innerWidth,innerHeight);renderer.setPixelRatio(Math.min(devicePixelRatio,isMobile?1.25:1.65));});
    drawMap();
    setTimeout(()=>$('loading').classList.add('done'),450);
    toast('Город загружен. Приятной поездки.');
    animate();
  } catch(error) {
    $('fatal').classList.remove('hidden');
    $('fatal').textContent='Не удалось запустить 3D-сцену.\n'+(error?.stack||error);
    console.error(error);
  }
}
init();
