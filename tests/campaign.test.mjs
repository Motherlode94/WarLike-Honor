import test from 'node:test';
import assert from 'node:assert/strict';
import '../campaign.js';
import {CampaignRoom} from '../multiplayer-campaign/room.mjs';
const C=globalThis.KomgoCampaign;
test('45 objectives, five distinct chapters, civilian actors are not damageable',()=>{
 assert.equal(C.chapters.length,5);assert.equal(C.chapters.reduce((n,c)=>n+c.tasks.length,0),45);
 const m=new C();assert.ok(m.civilians.length>0);assert.ok(m.civilians.every(c=>!('hp' in c)));
 assert.equal(m.shoot(0,9999),false);assert.equal(m.shoot(0,-1),false);
});
test('movement is bounded, teleports rejected, nearby movement accepted',()=>{
 const m=new C(),p=m.players[0];assert.equal(m.move(0,{x:200,z:200,yaw:0},.1),false);
 assert.equal(m.move(0,{x:p.x+.3,z:p.z,yaw:0},.1),true);
});
test('checkpoints restore chapter and objective, without trusting broken saves',()=>{
 const m=new C(1,{version:2,chapter:2,stage:3,saved:3,kills:12});assert.equal(m.chapter,2);assert.equal(m.stage,3);
 assert.equal(m.task,'escort');assert.equal(m.saved,3);assert.equal(new C(1,{version:2,chapter:99,stage:99}).chapter,0);
});
test('real objective gates: all 45 objectives; defense requires three waves; escape with protected civilians',()=>{
 const m=new C();let objectives=0,steps=0;
 while(!m.result&&steps++<150000){
  const p=m.players[0],t=m.target;
  // deterministic harness positions player near objective/enemy; tests rule gates, not actual navigation or player time.
  p.hp=100;p.x=t.x;p.z=t.z;
  if(m.escort){p.x=m.escort.x;p.z=m.escort.z}
  const chapter=m.chapter,stage=m.stage;
  if(m.started){
   const g=m.guards.find(g=>g.hp);
   if(g){p.x=g.x;p.z=g.z;p.yaw=0;m.shoot(0,m.guards.indexOf(g))}
  }
  m.tick(.1);
  if(chapter!==m.chapter||stage!==m.stage||m.result)objectives++;
 }
 assert.equal(m.result,'won',JSON.stringify({chapter:m.chapter,stage:m.stage,task:m.task,escort:m.escort,target:m.target,steps}));
 assert.equal(objectives,45);assert.ok(m.saved>=12);
 console.log('logic steps',steps,'saved',m.saved,'kills',m.kills);
});
test('civilian flees near active engagement and remains invulnerable',()=>{
 const m=new C(1,{version:2,chapter:0,stage:1});const c=m.civilians[0],p=m.players[0];p.x=c.x;p.z=c.z;p.shot=0;m.tick(.1);
 assert.equal(c.fleeing,true);assert.ok(!('hp' in c));const previous={x:c.x,z:c.z};for(let i=0;i<20;i++)m.tick(.1);
 assert.ok(Math.hypot(previous.x-c.x,previous.z-c.z)>.1);
});
test('two-client authoritative campaign room and rejected duplicate seat',()=>{
 const log=[];const room=new CampaignRoom((i,m)=>log.push([i,m.type]));assert.equal(room.join(true),0);assert.equal(room.join(false),1);assert.equal(room.join(false),-1);
 room.message(0,{type:'ready'},1000);assert.equal(room.mission,null);room.message(1,{type:'ready'},1000);assert.equal(room.mission.n,2);
 assert.equal(log.filter(x=>x[1]==='start').length,2);
 room.tick(1050);assert.ok(room.mission.time>0);
});
test('the route is kilometers long and cannot be finished with a 30-second teleport sequence',()=>{
 let total=0;for(const c of C.chapters){let prev=c.start;for(const p of c.route){total+=Math.hypot(p[0]-prev[0],p[1]-prev[1]);prev=p}}
 assert.ok(total>4500&&total<6000);console.log('Route length',Math.round(total),'m; walking time floor',Math.round(total/4.4/60),'min (excludes combat and detours)');
 const m=new C();for(let i=0;i<300;i++){m.move(0,{x:m.target.x,z:m.target.z,yaw:0},.1);m.tick(.1)}
 assert.notEqual(m.result,'won');assert.equal(m.chapter,0);assert.equal(m.stage,0)
});

test('four companions follow actual movement and board/disembark with the player',()=>{
 const m=new C(),p=m.players[0],initial=m.squad.map(a=>[a.x,a.z]);
 assert.equal(m.squad.length,4);assert.ok(m.squad.every(a=>a.hp===100));
 for(let k=0;k<30;k++){assert.ok(m.move(0,{x:p.x,z:p.z+.55,yaw:0},.1));m.tick(.1)}
 assert.ok(m.squad.every((a,i)=>Math.hypot(a.x-initial[i][0],a.z-initial[i][1])>5));
 assert.ok(m.squad.every(a=>Math.hypot(a.x-p.x,a.z-p.z)<15));
 const v=m.vehicles[0];p.x=v.x;p.z=v.z+2;assert.ok(m.toggleVehicle(0));m.tick(.1);
 assert.ok(m.squad.every(a=>a.aboard));assert.ok(m.toggleVehicle(0));m.tick(.1);
 assert.ok(m.squad.every(a=>!a.aboard));assert.equal(v.driver,-1)
});
test('enemies patrol out of contact, approach and allies can engage without targeting civilians',()=>{
 const m=new C(1,{version:2,chapter:1,stage:1}),p=m.players[0],g=m.guards[0],old={x:g.x,z:g.z};
 for(let k=0;k<20;k++)m.tick(.1);
 assert.ok(Math.hypot(g.x-old.x,g.z-old.z)>1);assert.ok(Number.isFinite(g.yaw));
 // In this fixture, move the squad and player into an unobstructed area.
 m.guards=[{...g,x:0,z:-110,homeX:0,homeZ:-110,hp:100,fire:m.time+1}];
 const foe=m.guards[0];p.x=0;p.z=-75;p.yaw=Math.PI;
 m.squad.forEach((a,i)=>{a.x=(i-1.5)*2;a.z=-80;a.fire=m.time});
 for(let k=0;k<15;k++)m.tick(.1);
 assert.ok(foe.hp<100);assert.ok(foe.z>-110);assert.ok(m.squad.some(a=>a.shot>=0));
 assert.ok(m.civilians.every(c=>!('hp' in c)));
});
test('vehicle movement is authoritative, limited, exclusive and cannot fire as infantry',()=>{
 const m=new C(2),p=m.players[0],q=m.players[1],v=m.vehicles[0];
 p.x=v.x;p.z=v.z;q.x=v.x;q.z=v.z;
 assert.ok(m.toggleVehicle(0));assert.equal(p.vehicle,0);assert.equal(v.driver,0);assert.equal(m.toggleVehicle(1),false);
 assert.equal(m.move(0,{x:p.x,z:p.z+6,yaw:0},.1),false);
 assert.ok(m.move(0,{x:p.x,z:p.z+1.6,yaw:0},.1));assert.equal(v.z,p.z);
 assert.equal(m.shoot(0,0),false);assert.ok(m.toggleVehicle(0));assert.equal(p.vehicle,-1);assert.equal(v.driver,-1);
 assert.equal(m.move(0,{x:p.x,z:p.z+1.6,yaw:0},.1),false)
});
test('river crossing only through bridge, including vehicle transport',()=>{
 const m=new C(),p=m.players[0],v=m.vehicles[0];p.x=v.x=10;p.z=v.z=-6;p.vehicle=0;v.driver=0;
 assert.equal(m.move(0,{x:10,z:-4.8,yaw:0},.1),false);
 p.x=v.x=0;p.z=v.z=-6;
 for(let k=0;k<9;k++)assert.ok(m.move(0,{x:0,z:p.z+1.5,yaw:0},.1));
 assert.ok(p.z>5.4)
});
test('room handles vehicle request and broadcasts shared ownership to both seats',()=>{
 const out=[];const r=new CampaignRoom((i,a)=>out.push([i,a.type]));
 r.join(true);r.join(false);r.message(0,{type:'ready'},1000);r.message(1,{type:'ready'},1000);
 const m=r.mission,v=m.vehicles[0],p=m.players[0];
 p.x=v.x;p.z=v.z;r.message(0,{type:'vehicle'},1050);
 assert.equal(v.driver,0);assert.equal(m.players[0].vehicle,0);
 assert.ok(out.filter(x=>x[1]==='state').length>=4)
});
