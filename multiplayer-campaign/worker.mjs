// Cloudflare Durable Object worker, proposed deployment; no deployed endpoint assumed.
import {CampaignRoom} from './room.mjs';
export default {fetch(request,env){
 const u=new URL(request.url),code=u.pathname.slice(1).toUpperCase();
 if(!/^[0-9A-F]{8}$/.test(code)||request.headers.get('Upgrade')?.toLowerCase()!=='websocket')return new Response('Salon invalide',{status:400});
 return env.ROOM.get(env.ROOM.idFromName(code)).fetch(request)
}};
export class Room {
 constructor(){this.sockets=[];this.room=new CampaignRoom((i,m)=>{const ws=this.sockets[i];if(ws?.readyState===1)try{ws.send(JSON.stringify(m))}catch{}});this.timer=null}
 fetch(request){
  const create=new URL(request.url).searchParams.has('create');
  if(this.sockets.length>=2||(!create&&!this.sockets.length)||create&&this.sockets.length)return new Response('Salon indisponible',{status:409});
  const pair=new WebSocketPair(),client=pair[0],server=pair[1];server.accept();const i=this.sockets.length;this.sockets.push(server);this.room.join(create);
  server.addEventListener('message',e=>{if(typeof e.data!=='string'||e.data.length>2048)return;try{this.room.message(i,JSON.parse(e.data),Date.now())}catch{}});
  const activeRoom=this.room;const close=()=>{if(this.room!==activeRoom)return;clearInterval(this.timer);this.timer=null;for(const ws of this.sockets)if(ws.readyState===1)try{ws.close(1000,'Salon quitté')}catch{};this.sockets=[];this.room=new CampaignRoom((j,m)=>{const ws=this.sockets[j];if(ws?.readyState===1)try{ws.send(JSON.stringify(m))}catch{}})};
  server.addEventListener('close',close,{once:true});server.addEventListener('error',close,{once:true});
  if(!this.timer)this.timer=setInterval(()=>this.room.tick(Date.now()),50);
  return new Response(null,{status:101,webSocket:client})
 }
}
