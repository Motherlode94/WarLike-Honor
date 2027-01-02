// KOMGO II — original, deterministic campaign rules shared by solo and room server.
(()=>{
'use strict';
const clamp=(v,a,b)=>Math.max(a,Math.min(b,v));
const distance=(a,b)=>Math.hypot(a.x-b.x,a.z-b.z);
const point=(x,z)=>({x,z});
const mapLimit=232;
const chapters=[
 {name:'I · Insertion',area:'Vallée du fleuve',biome:'river',start:[-182,-211],
  route:[[-175,-160],[132,-174],[145,-68],[-135,-55],[0,-19],[0,20],[145,96],[-145,144],[0,210]],
  tasks:[['recon','Rejoindre le poste de reconnaissance'],['secure','Sécuriser le premier hameau',5],['relay','Rétablir les communications',5],['secure','Libérer la route du pont',6],['recon','Reconnaître le passage'],['secure','Sécuriser la rive opposée',5],['rescue','Retrouver les habitants isolés',5],['escort','Accompagner les habitants au refuge',4],['extract','Rejoindre le point de liaison',5]]},
 {name:'II · La vallée',area:'Villages et plantations',biome:'forest',start:[170,-210],
  route:[[174,-156],[-151,-162],[-140,-56],[145,-39],[-115,36],[-158,102],[146,113],[132,194],[-30,211]],
  tasks:[['recon','Repérer le village abandonné'],['secure','Rouvrir la route principale',6],['supply','Récupérer le ravitaillement',5],['secure','Protéger la place du marché',7],['rescue','Porter assistance aux habitants',5],['escort','Accompagner les habitants jusqu’au poste médical',5],['secure','Dégager la plantation',6],['defend','Tenir le poste radio',5],['extract','Rejoindre le prochain secteur',5]]},
 {name:'III · Sauvetage',area:'Ville basse',biome:'town',start:[-175,-211],
  route:[[-170,-156],[145,-165],[150,-65],[-145,-52],[-151,43],[150,57],[156,146],[-146,154],[0,212]],
  tasks:[['recon','Localiser le centre d’accueil'],['secure','Sécuriser les accès au quartier',6],['rescue','Retrouver le premier groupe de civils',6],['escort','Escorter le premier groupe au refuge',5],['supply','Récupérer des soins et du matériel',5],['secure','Rouvrir le second quartier',7],['rescue','Retrouver les personnes isolées',6],['escort','Escorter le second groupe au centre d’accueil',5],['extract','Rejoindre la liaison',6]]},
 {name:'IV · Contre-offensive',area:'Plateau des relais',biome:'plateau',start:[168,-211],
  route:[[170,-157],[-140,-159],[-153,-58],[135,-45],[140,42],[-142,56],[-143,145],[152,151],[0,212]],
  tasks:[['recon','Identifier la position de liaison'],['secure','Rouvrir le passage du plateau',7],['defend','Protéger le relais de secours',5],['supply','Récupérer les réserves',5],['secure','Sécuriser la route du refuge',7],['defend','Tenir le dépôt pendant les renforts',6],['secure','Dégager les accès au poste de secours',7],['defend','Protéger l’arrivée de la relève',6],['extract','Rejoindre le couloir d’évacuation',6]]},
 {name:'V · Extraction',area:'Route du dernier refuge',biome:'dry',start:[-170,-211],
  route:[[-170,-160],[146,-164],[145,-64],[-140,-50],[-145,42],[144,62],[145,145],[-140,153],[0,212]],
  tasks:[['recon','Confirmer le couloir d’évacuation'],['secure','Sécuriser la route de sortie',7],['rescue','Retrouver le dernier groupe de civils',6],['escort','Accompagner le groupe au refuge',5],['defend','Protéger le refuge',6],['supply','Rétablir le ravitaillement du refuge',6],['secure','Dégager le dernier passage',7],['defend','Tenir jusqu’à la relève',7],['extract','Atteindre le point d’extraction final',7]]}
];
// Preserve the 45 missions, but remove long alternating cross-map walks.
for(const c of chapters){c.start[0]*=.55;for(const p of c.route)p[0]*=.55}
const radius=9;
const vehicleSpeeds={car:18,tank:12};
const squadOffsets=[[-2,-3],[2,-3],[-3.5,-6],[3.5,-6]];
function lineDistance(p,a,b){
 const dx=b[0]-a[0],dz=b[1]-a[1],t=clamp(((p.x-a[0])*dx+(p.z-a[1])*dz)/(dx*dx+dz*dz||1),0,1);
 return Math.hypot(p.x-a[0]-t*dx,p.z-a[1]-t*dz)
}
function layout(chapter){
 const c=chapters[chapter], huts=[],villagers=[],route=[c.start,...c.route];
 // Local obstacles offset from objective centers, never on a bridge or objective.
 c.route.forEach(([x,z],i)=>{
  if(c.biome==='river'&&Math.abs(z)<30)return;
  for(let j=0;j<(c.biome==='town'?6:4);j++){
   const a=(j*2*Math.PI/(c.biome==='town'?6:4))+.39*(i%3);
   const p={x:clamp(x+Math.cos(a)*20,-211,211),z:clamp(z+Math.sin(a)*20,-211,211)};
   if(route.slice(1).some((b,j)=>lineDistance(p,route[j],b)<11)||c.route.some(([a,b])=>Math.hypot(a-p.x,b-p.z)<15)||huts.some(h=>distance(h,p)<10))continue;
   huts.push(p);
  }
  if(i%2===1&&i<8)for(let k=0;k<4;k++){
   const a=k*Math.PI/2+.18;
   const p={x:clamp(x+Math.cos(a)*12,-217,217),z:clamp(z+Math.sin(a)*12,-217,217)};
   villagers.push({...p,homeX:p.x,homeZ:p.z,hiding:false});
  }
 });
 return {huts,villagers,river:c.biome==='river'};
}
const maps=chapters.map((_,i)=>layout(i));
function blocked(x,z,map){
 return (map.river&&Math.abs(z)<5.4&&Math.abs(x)>4.4)||map.huts.some(h=>Math.abs(x-h.x)<4.4&&Math.abs(z-h.z)<4.4);
}
function clear(a,b,map){
 const d=distance(a,b),steps=Math.ceil(d/2);
 for(let i=1;i<steps;i++)if(map.huts.some(h=>Math.abs(a.x+(b.x-a.x)*i/steps-h.x)<4&&Math.abs(a.z+(b.z-a.z)*i/steps-h.z)<4))return false;
 return true;
}
function stepToward(p,target,s,map){
 // A bridge is the only crossing: route agents to its mouth on their own bank.
 if(map.river&&p.z*target.z<0&&Math.abs(p.x)>2.5&&Math.abs(p.z)>5.4)
  target={x:0,z:Math.sign(p.z)*7};
 else if(map.river&&Math.abs(p.z)<12&&p.z*target.z<0)
  target={x:0,z:Math.sign(target.z)*8};
 const d=distance(p,target);if(d<.05)return;
 const x=(target.x-p.x)*Math.min(1,s/d),z=(target.z-p.z)*Math.min(1,s/d);
 if(!blocked(p.x+x,p.z+z,map)){p.x+=x;p.z+=z;return}
 // Try deterministic angular detours when a building blocks the direct path.
 for(const a of [.65,-.65,1.3,-1.3,1.9,-1.9]){
  const nx=p.x+x*Math.cos(a)-z*Math.sin(a),nz=p.z+x*Math.sin(a)+z*Math.cos(a);
  if(!blocked(nx,nz,map)){p.x=nx;p.z=nz;return}
 }
}
class KomgoCampaign {
 static version=2; static chapters=chapters; static layout=layout; static limit=mapLimit;
 constructor(n=1,checkpoint=null){
  this.version=2;this.n=n===2?2:1;this.time=0;this.chapter=0;this.stage=0;this.chapterTime=0;
  this.progress=0;this.players=Array.from({length:this.n},()=>({x:0,z:0,yaw:0,hp:100,shot:-1,hurt:-10}));
  this.guards=[];this.squad=[];this.vehicles=[];this.civilians=[];this.escorted=0;this.saved=0;this.kills=0;this.wave=0;this.revision=0;
  const valid=checkpoint&&checkpoint.version===2&&Number.isInteger(checkpoint.chapter)&&checkpoint.chapter>=0&&checkpoint.chapter<chapters.length&&Number.isInteger(checkpoint.stage)&&checkpoint.stage>=0&&checkpoint.stage<chapters[checkpoint.chapter].tasks.length;
  this.loadChapter(valid?checkpoint.chapter:0,valid?checkpoint.stage:0);
  if(valid){this.saved=Number.isInteger(checkpoint.saved)?Math.max(0,checkpoint.saved):0;this.kills=Number.isInteger(checkpoint.kills)?Math.max(0,checkpoint.kills):0;}
 }
 get map(){return maps[this.chapter]}
 get spec(){return chapters[this.chapter]}
 get target(){return point(...this.spec.route[this.stage])}
 checkpoint(){return {version:2,chapter:this.chapter,stage:this.stage,saved:this.saved,kills:this.kills}}
 loadChapter(chapter,stage=0){
  this.chapter=chapter;this.stage=stage;this.chapterTime=0;this.revision++;
  const map=this.map;this.civilians=map.villagers.map(c=>({...c}));
  const spawn=stage?this.spec.route[stage-1]:this.spec.start;
  this.players.forEach((p,i)=>Object.assign(p,{x:spawn[0]+(i?1.5:-1.5),z:spawn[1],hp:100,yaw:0,shot:-1,hurt:-10,vehicle:-1}));
  this.squad=squadOffsets.map(([x,z],i)=>({x:spawn[0]+x,z:spawn[1]+z,yaw:0,hp:100,owner:i%this.n,slot:this.n===1?i:Math.floor(i/this.n),fire:this.time+1+i*.35,shot:-1,aim:-1,aboard:false,moving:0}));
  this.vehicles=[];
  // Vehicles near the insertion/checkpoint and on the route; use existing game models.
  for(const [x,z] of [spawn,...this.spec.route.filter((_,i)=>i>=stage&&i%3===2)]){
   for(const [kind,offset] of [['car',-7],['tank',7]]){
    const v={kind,x:clamp(x+offset,-222,222),z:clamp(z-3,-222,222),yaw:0,driver:-1};
    if(blocked(v.x,v.z,map))v.z=clamp(z+7,-222,222);
    if(!blocked(v.x,v.z,map)&&!this.vehicles.some(w=>distance(w,v)<5))this.vehicles.push(v)
   }
  }
  this.escort=null;this.startStage();
 }
 startStage(){
  this.progress=0;this.wave=0;this.guards=[];this.revision++;
  this.task=this.spec.tasks[this.stage][0];this.order=this.spec.tasks[this.stage][1];
  this.required=this.spec.tasks[this.stage][2]||0;this.totalWaves=this.task==='defend'?3:1;
  this.started=this.task!=='defend';this.escort=this.task==='escort'?{...point(...this.spec.route[this.stage-1]),count:3}:null;
  if(this.started)this.spawnWave();
 }
 spawnWave(){
  this.wave++;this.guards=[];
  const t=this.target,map=this.map,n=this.required+(this.n-1)*2;
  for(let i=0;i<n;i++){
   let x,z;for(let k=0;k<24;k++){
    const a=2*Math.PI*(i/n+k*.13)+this.stage*.73+this.wave*.9,r=18+(i%3)*7;
    x=clamp(t.x+Math.cos(a)*r,-220,220);z=clamp(t.z+Math.sin(a)*r,-220,220);
    if(!blocked(x,z,map)&&distance({x,z},t)>13)break;
   }
   if(blocked(x,z,map)) {x=t.x;z=t.z;}
   this.guards.push({x,z,homeX:x,homeZ:z,yaw:0,hp:100,fire:this.time+1+i*.36,shot:-1,aim:-1,aimSquad:-1,moving:0,phase:i*1.7});
  }
  this.revision++;
 }
 nearbyVehicle(i){
  const p=this.players[i];if(!p?.hp||p.vehicle>=0)return -1;
  let best=-1,d=8;
  this.vehicles.forEach((v,j)=>{const n=distance(p,v);if(v.driver<0&&n<d){best=j;d=n}});
  return best
 }
 toggleVehicle(i){
  const p=this.players[i];if(this.result||!p?.hp)return false;
  if(p.vehicle>=0){
   const v=this.vehicles[p.vehicle];if(!v||v.driver!==i)return false;
   for(const a of [Math.PI/2,-Math.PI/2,Math.PI,0]){
    const x=v.x+Math.sin(v.yaw+a)*3.4,z=v.z+Math.cos(v.yaw+a)*3.4;
    if(Math.abs(x)>mapLimit||Math.abs(z)>mapLimit||blocked(x,z,this.map))continue;
    p.x=x;p.z=z;p.vehicle=-1;v.driver=-1;return true
   }
   return false
  }
  const j=this.nearbyVehicle(i);if(j<0)return false;
  const v=this.vehicles[j];p.vehicle=j;v.driver=i;p.x=v.x;p.z=v.z;p.jump=0;return true
 }
 move(i,m,dt=.1){
  const p=this.players[i];if(this.result||!p||!p.hp||![m.x,m.z,m.yaw].every(Number.isFinite))return false;
  const map=this.map, dest={x:clamp(m.x,-mapLimit,mapLimit),z:clamp(m.z,-mapLimit,mapLimit)};
  if(blocked(dest.x,dest.z,map))return false;
  // Limit remote position updates; solo passes its frame delta. Prevent teleporting over objectives.
  const v=this.vehicles[p.vehicle],max=v?vehicleSpeeds[v.kind]+1:8.5;
  const allowed=max*clamp(dt,.001,.25)+.12,d=distance(p,dest);
  if(d>allowed)return false;
  // Cross-river checks along the actual movement segment.
  const steps=Math.max(1,Math.ceil(d/1.5));
  for(let k=1;k<=steps;k++)if(blocked(p.x+(dest.x-p.x)*k/steps,p.z+(dest.z-p.z)*k/steps,map))return false;
  if(v){if(v.driver!==i)return false;if(d>.025)v.yaw=Math.atan2(dest.x-p.x,dest.z-p.z);v.x=dest.x;v.z=dest.z}
  Object.assign(p,dest,{yaw:m.yaw,low:!v&&!!m.low,jump:v?0:clamp(Number(m.jump)||0,0,1.3)});
  return true;
 }
 shoot(i,id){
  const p=this.players[i],g=this.guards[id];
  if(this.result||!p?.hp||p.vehicle>=0||this.time-p.shot<.075)return false;
  p.shot=this.time;
  if(!Number.isInteger(id)||!g?.hp||distance(p,g)>70||!clear(p,g,this.map))return false;
  if((g.x-p.x)*Math.sin(p.yaw)+(g.z-p.z)*Math.cos(p.yaw)<distance(g,p)*.86-1)return false;
  g.hp=Math.max(0,g.hp-34);if(!g.hp)this.kills++;
  return true;
 }
 tick(dt){
  if(this.result)return;dt=clamp(dt,0,.1);this.time+=dt;this.chapterTime+=dt;
  const map=this.map,t=this.target, alive=this.players.filter(p=>p.hp);
  const close=alive.some(p=>distance(p,t)<radius);
  if(!this.started&&close){this.started=true;this.spawnWave()}
  for(const p of alive)if(this.time-p.hurt>5)p.hp=Math.min(100,p.hp+dt*4);
  for(const p of this.players)if(!p.hp&&alive.some(a=>distance(a,p)<3)){p.hp=55;p.hurt=this.time}
  // The four companions are shared by both players in co-op; no client owns their AI.
  for(const a of this.squad){
   a.moving=0;if(!a.hp)continue;
   const owner=this.players[a.owner];
   const p=owner?.hp?owner:alive.find(o=>o.hp);
   if(!p)continue;
   if(p.vehicle>=0){a.aboard=true;a.x=p.x;a.z=p.z;a.aim=-1;continue}
   const [ox,oz]=squadOffsets[a.slot+(this.n===1?0:a.owner*2)];
   const c=Math.cos(p.yaw),sn=Math.sin(p.yaw);
   const spot={x:clamp(p.x+ox*c+oz*sn,-mapLimit,mapLimit),z:clamp(p.z-ox*sn+oz*c,-mapLimit,mapLimit)};
   if(a.aboard){a.aboard=false;a.x=p.x;a.z=p.z}
   const g=this.guards.filter(g=>g.hp&&distance(a,g)<42&&clear(a,g,map)).sort((u,v)=>distance(a,u)-distance(a,v))[0];
   a.aim=g?this.guards.indexOf(g):-1;
   const oldX=a.x,oldZ=a.z;
   if(distance(a,spot)>1.2)stepToward(a,spot,dt*(distance(a,p)>12?8:5.5),map);
   a.moving=Math.hypot(a.x-oldX,a.z-oldZ)/Math.max(dt,.001);
   if(a.moving>.2)a.yaw=Math.atan2(a.x-oldX,a.z-oldZ);
   else if(g)a.yaw=Math.atan2(g.x-a.x,g.z-a.z);
   if(g?.hp&&a.fire<=this.time){a.fire=this.time+2.6;a.shot=this.time;g.hp=Math.max(0,g.hp-12);if(!g.hp)this.kills++}
  }
  for(const g of this.guards){
   g.moving=0;if(!g.hp)continue;
   const targets=[...alive,...this.squad.filter(a=>a.hp&&!a.aboard)];
   const p=targets.filter(p=>p.hp&&distance(p,g)<55).sort((a,b)=>distance(a,g)-distance(b,g))[0];
   const oldX=g.x,oldZ=g.z;
   if(!p){
    g.aim=-1;g.aimSquad=-1;
    const a=this.time*.36+g.phase;
    stepToward(g,{x:clamp(g.homeX+Math.cos(a)*5,-220,220),z:clamp(g.homeZ+Math.sin(a)*5,-220,220)},dt*2,map)
   }else{
    const d=distance(g,p),a=Math.atan2(p.x-g.x,p.z-g.z);
    g.aim=this.players.indexOf(p);g.aimSquad=this.squad.indexOf(p);
    if(d>15||!clear(g,p,map))stepToward(g,p,dt*2.9,map);
    else if(d<6)stepToward(g,{x:g.x-Math.sin(a)*6,z:g.z-Math.cos(a)*6},dt*2.2,map);
    else stepToward(g,{x:g.x+Math.cos(a)*Math.sin(this.time*.8+g.phase)*4,z:g.z-Math.sin(a)*Math.sin(this.time*.8+g.phase)*4},dt*1.3,map);
    if(p.hp&&g.fire<=this.time&&distance(g,p)<30&&clear(g,p,map)){
     g.fire=this.time+1.9;g.shot=this.time;
     p.hp=Math.max(0,p.hp-(p.vehicle>=0?2:p.low?3:6));p.hurt=this.time;
    }
   }
   g.moving=Math.hypot(g.x-oldX,g.z-oldZ)/Math.max(dt,.001);
   if(g.moving>.2)g.yaw=Math.atan2(g.x-oldX,g.z-oldZ);
   else if(p)g.yaw=Math.atan2(p.x-g.x,p.z-g.z);
  }
  // Release a disabled player's vehicle so a surviving co-op player can reuse it.
  for(const p of this.players)if(!p.hp&&p.vehicle>=0){this.vehicles[p.vehicle].driver=-1;p.vehicle=-1}
  // Protected NPCs: never enter the guard array, no HP, no hit handler.
  for(const c of this.civilians){
   if(c.hiding)continue;
   const danger=this.guards.some(g=>g.hp&&distance(g,c)<46)||alive.some(p=>this.time-p.shot<3&&distance(p,c)<45);
   if(!danger&&!c.fleeing)continue;
   if(!c.fleeing){
    c.fleeing=true;const source=alive.slice().sort((a,b)=>distance(a,c)-distance(b,c))[0]||t;
    let dx=c.x-source.x,dz=c.z-source.z;if(Math.hypot(dx,dz)<.1){dx=c.x-t.x;dz=c.z-t.z;if(Math.hypot(dx,dz)<.1)dx=1}const d=Math.hypot(dx,dz)||1;
    c.shelterX=clamp(c.x+dx/d*38,-222,222);c.shelterZ=clamp(c.z+dz/d*38,-222,222);
   }
   const shelter={x:c.shelterX,z:c.shelterZ};stepToward(c,shelter,dt*4.8,map);
   if(distance(c,shelter)<2)c.hiding=true;
  }
  if(!this.players.some(p=>p.hp)){this.result='lost';return}
  if(!this.started)return;
  const left=this.guards.some(g=>g.hp);
  if(this.task==='defend'&&!left&&this.wave<this.totalWaves){this.spawnWave();return}
  if(this.escort){
   if(alive.some(p=>distance(p,this.escort)<16)&&!this.guards.some(g=>g.hp&&distance(g,this.escort)<24))stepToward(this.escort,t,dt*3.1,map);
   this.progress=Math.round(Math.max(0,Math.min(1,1-distance(this.escort,t)/Math.max(1,distance(point(...this.spec.route[this.stage-1]),t))))*100);
   if(left||distance(this.escort,t)>3||!close)return;
   this.saved+=this.escort.count;this.escorted+=this.escort.count;this.advance();return;
  }
  if(left||!close){this.progress=0;return}
  this.progress+=dt;
  if(this.progress>=1.5){if(this.task==='supply')this.players.forEach(p=>{if(p.hp)p.hp=100});this.advance()}
 }
 advance(){
  if(this.stage+1<this.spec.tasks.length){this.stage++;this.startStage();return}
  if(this.chapter+1<chapters.length){this.loadChapter(this.chapter+1);return}
  this.result='won';
 }
}
globalThis.KomgoCampaign=KomgoCampaign;
})();
