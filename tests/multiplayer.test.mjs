import { test } from 'node:test';
import assert from 'node:assert/strict';
import {Match,MAX_PLAYERS} from '../multiplayer/room.mjs';
function fixture(){
  let now=1000;
  const match=new Match(()=>now);
  const clients=[];
  function connect(create=false){
    const c={messages:[],closed:false};
    c.p=match.join(create,m=>c.messages.push(structuredClone(m)),()=>{c.closed=true;});
    clients.push(c);return c;
  }
  const msg=(c,m)=>match.receive(c.p,JSON.stringify(m));
  const advance=ms=>{now+=ms;};
  function begin(n){const players=Array.from({length:n},(_,i)=>connect(i===0));for(const c of players)msg(c,{type:'ready'});msg(players[0],{type:'start'});return players;}
  return {match,connect,msg,advance,begin,clients};
}
test('10 seats, 11th refused, no start until all ready and host launches',()=>{
  const {match,connect,msg}=fixture();
  const a=Array.from({length:MAX_PLAYERS},(_,i)=>connect(i===0));
  assert.equal(match.players.size,10);
  const extra=connect();assert.equal(extra.closed,true);assert.match(extra.messages[0].message,/complet/);
  for(const p of a.slice(0,9))msg(p,{type:'ready'});
  msg(a[0],{type:'start'});assert.equal(match.started,null);
  msg(a[9],{type:'ready'});msg(a[1],{type:'start'});assert.equal(match.started,null);
  msg(a[0],{type:'start'});assert.notEqual(match.started,null);
  assert.deepEqual([0,1].map(t=>match.roster().filter(p=>p.team===t).length),[5,5]);
  assert.equal(new Set(match.roster().map(p=>p.x+','+p.z)).size,10);
  assert.ok(a.every(c=>c.messages.some(m=>m.type==='start'&&m.players.length===10)));
});
test('2–9 allowed; balanced teams; no join mid-match',()=>{
  for(let n=2;n<10;n++){const {match,begin,connect}=fixture();begin(n);
    assert.ok(Math.abs(match.roster().filter(p=>p.team===0).length-match.roster().filter(p=>p.team===1).length)<=1);
    assert.match(connect().messages[0].message,/lancée/);}
});
test('invalid room, duplicate creation, departure transfers host and resets ready',()=>{
  const {match,connect,msg}=fixture();assert.equal(connect().closed,true);
  const a=connect(true),b=connect(),c=connect();assert.equal(connect(true).closed,true);
  msg(b,{type:'ready'});match.leave(a.p);
  assert.equal(match.host,b.p.id);assert.equal(b.p.ready,false);assert.equal(match.players.size,2);
  assert.notEqual(b.p.team,c.p.team);
});
test('snapshots broadcast all poses; invalid teleport and NaN rejected; speed limited',()=>{
  const {match,begin,msg,advance}=fixture(),a=begin(10);
  advance(100);const p=a[0].p, x=p.x,z=p.z;
  msg(a[0],{type:'move',x:x+1,z,yaw:0,jump:.5,low:true});
  assert.equal(p.x,x+1);
  msg(a[0],{type:'move',x:47,z,yaw:0,jump:0});assert.equal(p.x,x+1);
  msg(a[0],{type:'move',x:null,z,yaw:0,jump:0});assert.equal(p.x,x+1);
  match.tick();
  for(const c of a){const snap=c.messages.at(-1);assert.equal(snap.type,'snapshot');assert.equal(snap.players.length,10);assert.equal(snap.players[0].x,x+1);}
});
test('damage is server state, friendly fire denied, cadence, death and victory',()=>{
  const {match,begin,msg,advance}=fixture(),[a,b,c,d]=begin(4);
  msg(a,{type:'shot',target:c.p.id});assert.equal(c.p.hp,100);
  assert.equal(a.p.ammo,29);
  msg(a,{type:'shot',target:b.p.id});assert.equal(b.p.hp,100); // too soon
  for(let i=0;i<3;i++){advance(100);msg(a,{type:'shot',target:b.p.id});}
  assert.equal(b.p.hp,0);assert.equal(match.ended,false);
  msg(b,{type:'shot',target:a.p.id});assert.equal(a.p.hp,100);
  for(let i=0;i<3;i++){advance(100);msg(a,{type:'shot',target:d.p.id});}
  assert.equal(d.p.hp,0);assert.equal(match.ended,true);
  assert.equal(a.messages.at(-1).winner,0);
});
test('reload must finish, disconnect does not end a 5v5 while both teams alive',()=>{
  const {match,begin,msg,advance}=fixture(),a=begin(10);advance(100);
  msg(a[0],{type:'shot',target:null});assert.equal(a[0].p.ammo,29);
  msg(a[0],{type:'reload'});advance(100);msg(a[0],{type:'shot',target:null});assert.equal(a[0].p.ammo,29);
  advance(1500);match.tick();assert.equal(a[0].p.ammo,30);
  match.leave(a[1].p);assert.equal(match.ended,false);
  assert.equal(match.players.size,10);
});
test('inactive lobby expires, timeout yields tie for equal teams',()=>{
  const {match,begin,advance}=fixture(),a=begin(2);
  // Maintain keepalive until match timeout.
  for(let i=0;i<36;i++){advance(10_000);for(const c of a)match.receive(c.p,'{"type":"ping"}');}
  match.tick();assert.equal(match.ended,true);assert.equal(a[0].messages.at(-1).winner,null);
});
