const express = require('express');
const http = require('http');
const { Server } = require('socket.io');
const crypto = require('crypto');

const app = express();
const server = http.createServer(app);
const io = new Server(server, {
  cors: { origin: '*' },
  transports: ['websocket', 'polling']
});

const rooms = new Map();
const MAX_PLAYERS = 8;
const makeCode = () => crypto.randomBytes(3).toString('hex').toUpperCase();

app.get('/health', (_req, res) => res.json({
  ok: true,
  service: 'MIMIC BASEMENT multiplayer',
  publicRoomCount: [...rooms.values()].filter(room => room.isPublic).length
}));

function roster(room) {
  return [...room.players.values()].map(p => ({
    id: p.id, name: p.name, role: p.role
  }));
}

function publicRooms() {
  return [...rooms.entries()]
    .filter(([, room]) => room.isPublic && room.players.size < MAX_PLAYERS)
    .map(([code, room]) => ({
      code,
      mode: room.mode,
      players: room.players.size,
      maxPlayers: MAX_PLAYERS
    }));
}

function publishPublicRooms() {
  io.emit('public-rooms', publicRooms());
}

function leave(socket) {
  const code = socket.data.room;
  if (!code) return;
  const room = rooms.get(code);
  if (room) {
    room.players.delete(socket.id);
    socket.to(code).emit('peer-left', socket.id);
    io.to(code).emit('players', roster(room));
    if (room.players.size === 0) rooms.delete(code);
    else if (room.host === socket.id) room.host = room.players.keys().next().value;
    publishPublicRooms();
  }
  socket.leave(code);
  socket.data.room = null;
}

function joinRoom(socket, rawCode, name, mustBePublic) {
  const code = String(rawCode || '').trim().toUpperCase();
  const room = rooms.get(code);
  if (!room) {
    socket.emit('room-error', { message: 'Room not found. Refresh the public list or check the room code.' });
    return;
  }
  if (mustBePublic && !room.isPublic) {
    socket.emit('room-error', { message: 'That room is private. Ask the host for its room code.' });
    return;
  }
  if (room.players.size >= MAX_PLAYERS) {
    socket.emit('room-error', { message: `This room is full (${MAX_PLAYERS} players maximum).` });
    publishPublicRooms();
    return;
  }

  leave(socket);
  const role = room.mode === 'versus' && ![...room.players.values()].some(p => p.role === 'mimic')
    ? 'mimic'
    : 'player';

  room.players.set(socket.id, {
    id: socket.id,
    name: String(name || 'Player').slice(0, 20),
    role
  });
  socket.join(code);
  socket.data.room = code;
  socket.emit('room-joined', {
    code, mode: room.mode, role,
    players: roster(room),
    world: room.world
  });
  io.to(code).emit('players', roster(room));
  publishPublicRooms();
}

io.on('connection', socket => {
  socket.data.room = null;

  socket.on('list-public-rooms', () => {
    socket.emit('public-rooms', publicRooms());
  });

  socket.on('create-room', (data = {}) => {
    leave(socket);
    let code;
    do { code = makeCode(); } while (rooms.has(code));

    const mode = ['coop', 'survival', 'versus'].includes(data.mode)
      ? data.mode : 'coop';

    const room = {
      mode,
      host: socket.id,
      players: new Map(),
      world: null,
      isPublic: data.isPublic === true
    };

    const role = mode === 'versus' ? 'mimic' : 'player';
    room.players.set(socket.id, {
      id: socket.id,
      name: String(data.name || 'Player').slice(0, 20),
      role
    });

    rooms.set(code, room);
    socket.join(code);
    socket.data.room = code;
    socket.emit('room-created', {
      code, mode, role, players: roster(room)
    });
    publishPublicRooms();
  });

  socket.on('join-public-room', data => {
    joinRoom(socket, data && data.code, data && data.name, true);
  });

  socket.on('join-room', data => {
    joinRoom(socket, data && data.code, data && data.name, false);
  });

  socket.on('player-state', p => {
    const code = socket.data.room;
    const room = rooms.get(code);
    if (!room || !p || !Number.isFinite(p.x) || !Number.isFinite(p.y)) return;
    const me = room.players.get(socket.id);
    if (!me) return;

    const hands = Array.isArray(p.hands)
      ? p.hands.slice(0, 2)
          .filter(h => h && Number.isFinite(h.x) && Number.isFinite(h.y))
          .map(h => ({
            handedness: h.handedness === 'left' ? 'left' : 'right',
            x: h.x, y: h.y,
            z: Number.isFinite(h.z) ? Math.max(0, Math.min(3, h.z)) : 1.1,
            yaw: Number.isFinite(h.yaw) ? h.yaw : 0
          }))
      : [];

    io.to(code).except(socket.id).emit('peer-state', {
      id: socket.id,
      x: p.x, y: p.y,
      a: Number(p.a) || 0,
      head: Number(p.head) || Number(p.a) || 0,
      hands,
      role: me.role,
      name: me.name
    });
  });

  socket.on('versus-caught', data => {
    const code = socket.data.room;
    const room = rooms.get(code);
    const me = room && room.players.get(socket.id);
    if (!room || room.mode !== 'versus' || !me || me.role !== 'mimic' ||
        !data || typeof data.target !== 'string') return;

    const target = room.players.get(data.target);
    if (target && target.role !== 'mimic')
      io.to(data.target).emit('versus-caught', { by: socket.id });
  });

  socket.on('fuse-claim', pos => {
    const code = socket.data.room;
    const room = rooms.get(code);
    if (!room || socket.id === room.host || !pos ||
        !Number.isFinite(pos.x) || !Number.isFinite(pos.y)) return;

    io.to(room.host).emit('fuse-claim', { x: pos.x, y: pos.y });
  });

  socket.on('world', world => {
    const code = socket.data.room;
    const room = rooms.get(code);
    if (!room || room.host !== socket.id || !world ||
        !Array.isArray(world.map) || !Array.isArray(world.things)) return;

    room.world = world;
    socket.to(code).emit('world', world);
  });

  socket.on('disconnect', () => leave(socket));
});

const port = process.env.PORT || 3000;
server.listen(port, () =>
  console.log(`MIMIC BASEMENT multiplayer listening on ${port}`)
);
