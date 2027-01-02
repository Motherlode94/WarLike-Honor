import '../campaign.js';
// Transport-independent authoritative room. Only the server advances campaign state.
export class CampaignRoom {
 constructor(send){this.send=send;this.seats=[];this.mission=null;this.last=null;this.snapshot=0}
 join(create=false){
  if(this.seats.length>=2||(!create&&!this.seats.length)||create&&this.seats.length)return -1;
  const seat=this.seats.length;this.seats.push({ready:false,moveAt:null});
  this.send(seat,{type:'seat',side:seat});if(this.seats.length===2)this.broadcast({type:'paired'});return seat
 }
 broadcast(m){for(let i=0;i<this.seats.length;i++)this.send(i,m)}
 message(i,m,now){
  const seat=this.seats[i];if(!seat||!m||typeof m!=='object')return;
  if(m.type==='ready'&&!this.mission){
   seat.ready=true;if(this.seats.length===2&&this.seats.every(s=>s.ready)){
    this.mission=new globalThis.KomgoCampaign(2);this.last=now;this.broadcast({type:'start'});this.sendState();
   }
  }else if(this.mission&&!this.mission.result){
   if(m.type==='move'){const dt=seat.moveAt==null?.1:Math.min(.25,Math.max(.001,(now-seat.moveAt)/1000));seat.moveAt=now;this.mission.move(i,m,dt)}
   else if(m.type==='shot')this.mission.shoot(i,m.id);
   else if(m.type==='vehicle'){if(this.mission.toggleVehicle(i))this.sendState()}
  }
 }
 sendState(){this.broadcast({type:'state',mission:this.mission})}
 tick(now){
  if(!this.mission||this.mission.result)return;const dt=Math.min(.1,Math.max(0,(now-this.last)/1000));this.last=now;this.mission.tick(dt);
  if(this.mission.result){this.sendState();this.broadcast({type:'complete',result:this.mission.result});return}
  if(now-this.snapshot>=100){this.snapshot=now;this.sendState()}
 }
}
