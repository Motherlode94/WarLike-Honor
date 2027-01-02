// Shared mission rules. In co-op only the room advances the simulation.
(()=>{
const dist=(a,b)=>Math.hypot(a.x-b.x,a.z-b.z);
const posts=[[-4,-28],[5,-24],[-6,6],[5,11],[-3,18],[6,22],[-7,41],[7,43]];
const huts=[[-13,-31],[14,-22],[-15,-17],[-14,10],[14,15],[-13,26],[14,33],[-16,48]];
const points=[[0,-49],[0,-25],[0,16],[0,24],[0,51]];
function clear(a,b){
  for(const [x,z] of huts){
    let lo=0,hi=1;
    for(const [v,d,c] of [[a.x,b.x-a.x,x],[a.z,b.z-a.z,z]]){
      if(!d){if(Math.abs(v-c)>4)hi=-1;continue}
      const u=(c-4-v)/d,w=(c+4-v)/d;
      lo=Math.max(lo,Math.min(u,w));hi=Math.min(hi,Math.max(u,w));
    }
    if(lo<=hi)return false;
  }
  return true;
}
class Komgo {
  static huts=huts;
  static points=points;
  constructor(n){
    this.stage=0;this.progress=0;this.time=0;this.escort=24;
    this.players=Array.from({length:n},(_,i)=>({x:i?1:-1,z:-49,yaw:0,hp:100,shot:-1,hurt:-10}));
    this.guards=posts.map(([x,z],i)=>({x,z,hp:100,fire:1+i*.27,aim:-1}));
  }
  move(i,m){
    const p=this.players[i];
    if(!this.stage||!p.hp||![m.x,m.z,m.yaw].every(Number.isFinite)||Math.abs(m.x)>26||Math.abs(m.z)>60)return;
    if(Math.abs(m.z+7)<5&&Math.abs(m.x)>4)return;
    Object.assign(p,{x:m.x,z:m.z,yaw:m.yaw,low:!!m.low,jump:Math.min(1.3,Math.max(0,Number(m.jump)||0))});
  }
  shoot(i,id){
    const p=this.players[i],g=this.guards[id];
    if(!p.hp||!this.stage||this.time-p.shot<.075)return;
    p.shot=this.time;
    if(!Number.isInteger(id)||(id>=6&&this.stage<4)||!g?.hp||!clear(p,g))return;
    if((g.x-p.x)*Math.sin(p.yaw)+(g.z-p.z)*Math.cos(p.yaw)<dist(g,p)*.93-1)return;
    g.hp=Math.max(0,g.hp-34);
  }
  tick(dt){
    if(this.result)return;
    this.time+=dt;
    if(!this.stage){if(this.time>=4)this.stage=1;return}
    const alive=this.players.filter(p=>p.hp);
    for(const p of alive)if(this.time-p.hurt>4)p.hp=Math.min(100,p.hp+dt*6);
    for(const p of this.players)if(!p.hp&&alive.some(a=>dist(a,p)<3)){p.hp=55;p.hurt=this.time}
    this.guards.forEach((g,i)=>{
      if(!g.hp||(i>=6&&this.stage<4))return;
      g.x=posts[i][0]+Math.sin(this.time*.78+i)*1.6;
      if(g.fire>this.time)return;
      const p=alive.filter(p=>p.hp&&p.z>-46&&dist(g,p)<23&&clear(g,p)).sort((a,b)=>dist(g,a)-dist(g,b))[0];
      if(!p)return;
      g.fire=this.time+1.6+i%3*.25;g.aim=this.players.indexOf(p);
      p.hp=Math.max(0,p.hp-(p.low?4:7));p.hurt=this.time;
    });
    if(!this.players.some(p=>p.hp)){this.result='lost';return}
    const [x,z]=points[this.stage],near=p=>p.hp&&dist(p,{x,z})<5;
    if(this.stage===4){
      if(this.players.some(p=>p.hp&&p.z>=this.escort-2))this.escort=Math.min(51,this.escort+dt*4);
      if(this.escort<49||!this.players.every(near)){this.progress=0;return}
    }else if(!this.players.some(near)||this.stage===1&&this.guards.slice(0,2).some(g=>g.hp)){this.progress=0;return}
    this.progress+=dt;
    if(this.progress>=(this.stage===4?4:this.stage===2?3:1.5)){
      this.progress=0;
      if(this.stage===4)this.result='won';else this.stage++;
    }
  }
}
globalThis.Komgo=Komgo;
})();
