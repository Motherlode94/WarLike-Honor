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
 assert.ok(total>7000);console.log('Route length',Math.round(total),'m; walking time floor',Math.round(total/4.4/60),'min (excludes combat and detours)');
 const m=new C();for(let i=0;i<300;i++){m.move(0,{x:m.target.x,z:m.target.z,yaw:0},.1);m.tick(.1)}
 assert.notEqual(m.result,'won');assert.equal(m.chapter,0);assert.equal(m.stage,0)
});
