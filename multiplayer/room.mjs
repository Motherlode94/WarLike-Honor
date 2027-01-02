// Ephemeral, private team-elimination match. Transport-independent for testability.
export const MAX_PLAYERS = 10;
const LIMIT = 48, MATCH_MS = 6 * 60_000, LOBBY_MS = 5 * 60_000;
const clamp = (n, lo, hi) => Math.min(hi, Math.max(lo, n));
export function spawnFor(team, index) {
  return {x: (index - 2) * 7, z: team ? 36 : -36, yaw: team ? Math.PI : 0};
}
export class Match {
  constructor(clock = Date.now) {
    this.clock = clock; this.players = new Map(); this.nextId = 0;
    this.host = null; this.started = null; this.opened = null; this.ended = false;
  }
  send(p, m) { try { p.send(m); } catch {} }
  broadcast(m) { for (const p of this.players.values()) this.send(p,m); }
  roster() {
    return [...this.players.values()].map(({id,team,ready,hp,connected,x,z,yaw,jump,low}) =>
      ({id,team,ready,hp,connected,x,z,yaw,jump,low}));
  }
  lobby() {
    this.broadcast({type:'lobby',host:this.host,players:this.roster(),max:MAX_PLAYERS});
  }
  join(create, send, close) {
    const reject = create ? this.players.size ? 'Code occupé' : '' :
      !this.players.size ? 'Salon introuvable' : this.ended || this.started !== null ? 'Partie déjà lancée' :
      this.players.size >= MAX_PLAYERS ? 'Salon complet (10/10)' : '';
    if (reject) { send({type:'error',message:reject}); close(); return null; }
    if (!this.players.size) { this.opened=this.clock(); this.ended=false; this.started=null; this.nextId=0; }
    const counts=[0,0]; for(const p of this.players.values()) counts[p.team]++;
    const team=counts[0]<=counts[1]?0:1, id=this.nextId++, now=this.clock();
    const p={id,team,send,close,ready:false,connected:true,hp:100,x:0,z:0,yaw:0,jump:0,low:false,
      seen:now,window:now,count:0,moveAt:now,credit:0.8,shotAt:-Infinity,ammo:30,reloadUntil:0};
    this.players.set(id,p); if(this.host===null)this.host=id;
    this.send(p,{type:'seat',id,team}); this.lobby(); return p;
  }
  start(p) {
    if(p.id!==this.host||this.started!==null||this.players.size<2||
       ![...this.players.values()].every(q=>q.ready))return;
    // Rebalance deterministically so lobby changes cannot create one-sided matches.
    const slots=[0,0]; let i=0;
    for(const q of this.players.values()){
      q.team=i++%2; Object.assign(q,spawnFor(q.team,slots[q.team]++));
      q.moveAt=this.clock(); q.credit=0.8;
    }
    this.started=this.clock();
    this.broadcast({type:'start',players:this.roster(),duration:MATCH_MS});
  }
  receive(p,data) {
    if(!p||!p.connected||!this.players.has(p.id)||this.ended)return;
    const now=this.clock();
    if(now-p.window>=1000){p.window=now;p.count=0;}
    if(typeof data!=='string'||data.length>512||++p.count>80){this.leave(p);return;}
    let m;try{m=JSON.parse(data);}catch{return;}
    if(!m||typeof m!=='object')return;
    p.seen=now;
    if(m.type==='ping')return;
    if(this.started===null){
      if(m.type==='ready'){p.ready=m.ready!==false;this.lobby();}
      if(m.type==='start')this.start(p);
      return;
    }
    if(p.hp<=0)return;
    if(m.type==='move'){
      const {x,z,yaw,jump,low}=m;
      if(![x,z,yaw,jump].every(Number.isFinite)||Math.max(Math.abs(x),Math.abs(z))>LIMIT+0.01||
        Math.abs(yaw)>1e5||jump<0||jump>1.3)return;
      const elapsed=Math.max(0,now-p.moveAt)/1000;
      const credit=Math.min(2,p.credit+elapsed*8);
      const delta=Math.hypot(x-p.x,z-p.z);
      if(delta>credit)return;
      Object.assign(p,{x:clamp(x,-LIMIT,LIMIT),z:clamp(z,-LIMIT,LIMIT),yaw,jump,low:!!low,moveAt:now,credit:credit-delta});
      return;
    }
    if(m.type==='reload'){
      if(p.ammo<30&&p.reloadUntil<=now){p.reloadUntil=now+1600;}
      return;
    }
    if(m.type!=='shot'||now-p.shotAt<85||p.reloadUntil>now)return;
    if(p.reloadUntil){p.ammo=30;p.reloadUntil=0;}
    if(!p.ammo)return;
    p.ammo--;p.shotAt=now;
    const target=Number.isInteger(m.target)?this.players.get(m.target):null;
    let hit=false;
    if(target&&target!==p&&target.connected&&target.hp>0&&target.team!==p.team){
      const dx=target.x-p.x,dz=target.z-p.z,dist=Math.hypot(dx,dz);
      // Client does the original mesh/collider raycast; server checks team, range,
      // facing, cadence and ammunition. Not a competitive anti-cheat guarantee.
      const facing=dx*Math.sin(p.yaw)+dz*Math.cos(p.yaw);
      hit=dist<=135&&facing>=dist*.94-1;
      if(hit)target.hp=Math.max(0,target.hp-34);
    }
    this.broadcast({type:'shot',id:p.id,target:hit?target.id:null,hit,hp:hit?target.hp:null,ammo:p.ammo});
    if(hit&&!target.hp)this.checkEnd();
  }
  leave(p) {
    if(!p||!this.players.has(p.id)||!p.connected)return;
    p.connected=false;p.hp=0;try{p.close();}catch{}
    if(this.started===null){
      this.players.delete(p.id);
      if(!this.players.size){this.host=null;this.opened=null;return;}
      this.host=this.players.has(this.host)?this.host:this.players.keys().next().value;
      let i=0; for(const q of this.players.values()){q.team=i++%2;q.ready=false;}
      this.lobby();
    }else{
      this.broadcast({type:'snapshot',players:this.roster()});this.checkEnd();
    }
  }
  checkEnd(timed=false){
    if(this.ended||this.started===null)return;
    const alive=[0,0], hp=[0,0];
    for(const p of this.players.values())if(p.connected&&p.hp>0){alive[p.team]++;hp[p.team]+=p.hp;}
    if(!timed&&alive[0]&&alive[1])return;
    const winning=alive[0]!==alive[1]?Number(alive[1]>alive[0]):hp[0]!==hp[1]?Number(hp[1]>hp[0]):null;
    this.finish({type:'end',winner:winning,reason:timed?'Temps écoulé':'Manche terminée'});
  }
  tick(){
    if(this.ended||this.opened===null)return;
    const now=this.clock();
    for(const p of [...this.players.values()])if(p.connected&&now-p.seen>30_000)this.leave(p);
    if(this.ended||this.opened===null)return;
    if(this.started===null){if(now-this.opened>LOBBY_MS)this.finish({type:'end',winner:null,reason:'Salon expiré'});return;}
    if(now-this.started>=MATCH_MS){this.checkEnd(true);return;}
    for(const p of this.players.values())if(p.reloadUntil&&now>=p.reloadUntil){p.ammo=30;p.reloadUntil=0;this.send(p,{type:'ammo',ammo:30});}
    this.broadcast({type:'snapshot',players:this.roster(),remaining:Math.max(0,MATCH_MS-now+this.started)});
  }
  finish(m){
    if(this.ended)return;this.ended=true;this.broadcast(m);
    const old=[...this.players.values()];this.players.clear();this.host=null;
    for(const p of old){p.connected=false;try{p.close();}catch{}}
  }
}
