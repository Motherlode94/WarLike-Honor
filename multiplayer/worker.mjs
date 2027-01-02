import { DurableObject } from 'cloudflare:workers';
import { Match } from './room.mjs';
const allowedOrigin='https://warlike-honor.pages.dev';
export default {
  async fetch(req,env){
    const url=new URL(req.url);
    if(url.pathname==='/health')return Response.json({service:'warlike-honor-multi',protocol:1,maxPlayers:10});
    if(req.method!=='GET'||req.headers.get('Upgrade')?.toLowerCase()!=='websocket'||
      req.headers.get('Origin')!==allowedOrigin)return new Response('Forbidden',{status:403});
    const code=url.pathname.slice(1);
    if(!/^[A-F0-9]{8}$/.test(code))return new Response('Bad code',{status:400});
    return env.ROOMS.getByName(code).fetch(req);
  }
};
// Standard WebSocket API: the match is intentionally transient, no accounts or game history.
export class HonorRoom extends DurableObject {
  constructor(ctx,env){super(ctx,env);this.match=new Match();this.timer=null;}
  async fetch(req){
    const [client,ws]=Object.values(new WebSocketPair());ws.accept();
    const send=m=>{if(ws.readyState===1)ws.send(JSON.stringify(m));};
    const close=()=>{try{ws.close(1000,'Room closed');}catch{}};
    const p=this.match.join(new URL(req.url).searchParams.has('create'),send,close);
    if(p){
      ws.addEventListener('message',e=>this.match.receive(p,e.data));
      ws.addEventListener('close',()=>this.match.leave(p));
      ws.addEventListener('error',()=>this.match.leave(p));
      if(!this.timer)this.timer=setInterval(()=>{
        this.match.tick();
        if(!this.match.players.size){clearInterval(this.timer);this.timer=null;}
      },55);
    }
    return new Response(null,{status:101,webSocket:client});
  }
}
