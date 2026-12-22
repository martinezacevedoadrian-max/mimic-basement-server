const express = require('express');
const http = require('http');
const { Server } = require('socket.io');
const crypto = require('crypto');
const path = require('path');
const app = express();
const server = http.createServer(app);
const io = new Server(server, { cors: { origin: '*' } });
app.use(express.static(__dirname));
app.get('/health', (_req,res)=>res.json({ok:true,service:'MIMIC BASEMENT multiplayer'}));
const rooms = new Map();
const makeCode=()=>crypto.randomBytes(3).toString('hex').toUpperCase();
function roster(room){return [...room.players.values()].map(p=>({id:p.id,name:p.name,role:p.role}));}
function leave(socket){const c=socket.data.room;if(!c)return;const r=rooms.get(c);if(r){r.players.delete(socket.id);socket.to(c).emit('peer-left',socket.id);io.to(c).emit('players',roster(r));if(!r.players.size)rooms.delete(c);else if(r.host===socket.id)r.host=r.players.keys().next().value;}socket.leave(c);socket.data.room=null;}
io.on('connection',socket=>{
 socket.on('create-room',({mode='coop',name='Player'}={})=>{leave(socket);let code;do{code=makeCode()}while(rooms.has(code));const room={mode:['coop','survival','versus'].includes(mode)?mode:'coop',host:socket.id,players:new Map(),world:null};const role=room.mode==='versus'?'mimic':'player';room.players.set(socket.id,{id:socket.id,name:String(name).slice(0,20),role});rooms.set(code,room);socket.join(code);socket.data.room=code;socket.emit('room-created',{code,mode:room.mode,role,players:roster(room)});});
 socket.on('join-room',({code,name='Player'}={})=>{leave(socket);code=String(code||'').trim().toUpperCase();const room=rooms.get(code);if(!room)return socket.emit('room-error',{message:'Room not found. Check the code or create a new room.'});if(room.players.size>=8)return socket.emit('room-error',{message:'This room is full (8 players maximum).'});const role=room.mode==='versus'&&![...room.players.values()].some(p=>p.role==='mimic')?'mimic':'player';room.players.set(socket.id,{id:socket.id,name:String(name).slice(0,20),role});socket.join(code);socket.data.room=code;socket.emit('room-joined',{code,mode:room.mode,role,players:roster(room),world:room.world});io.to(code).emit('players',roster(room));});
 socket.on('player-state',p=>{const c=socket.data.room,r=rooms.get(c);if(!r||!p||!Number.isFinite(p.x)||!Number.isFinite(p.y))return;const me=r.players.get(socket.id);if(!me)return;io.to(c).except(socket.id).emit('peer-state',{id:socket.id,x:p.x,y:p.y,a:Number(p.a)||0,role:me.role,name:me.name});});
 socket.on('fuse-claim',pos=>{const c=socket.data.room,r=rooms.get(c);if(!r||socket.id===r.host||!pos||!Number.isFinite(pos.x)||!Number.isFinite(pos.y))return;io.to(r.host).emit('fuse-claim',{x:pos.x,y:pos.y})});
 socket.on('world',w=>{const c=socket.data.room,r=rooms.get(c);if(!r||r.host!==socket.id||!w||!Array.isArray(w.map)||!Array.isArray(w.things))return;r.world=w;socket.to(c).emit('world',w)});
 socket.on('disconnect',()=>leave(socket));
});
const port=process.env.PORT||3000;server.listen(port,()=>console.log(`MIMIC BASEMENT multiplayer listening on ${port}`));
