import express from 'express';
import http from 'http';
import cors from 'cors';
import { Server } from 'socket.io';
import path from 'path';
import { fileURLToPath } from 'url';
import crypto from 'crypto';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const app = express();
app.use(cors());
app.use(express.json());
const server = http.createServer(app);
const io = new Server(server, { cors: { origin: '*' }, maxHttpBufferSize: 1e6 });

const rooms = new Map();
const WORDS = ['güneş','kedi','roket','pizza','gökkuşağı','uçak','dondurma','kaplumbağa','şemsiye','deniz feneri','robot','kelebek','bisiklet','karpuz','penguen','kale','balon','piyano','ejderha','çilek'];

const makeCode = () => crypto.randomBytes(3).toString('hex').toUpperCase();
const publicRoom = room => ({
  code: room.code, hostId: room.hostId, status: room.status, round: room.round,
  maxRounds: room.maxRounds, drawerId: room.drawerId, wordLength: room.word?.length || 0,
  endsAt: room.endsAt, players: [...room.players.values()].map(p => ({
    id: p.id, name: p.name, avatar: p.avatar, score: p.score, connected: p.connected
  }))
});
function emitRoom(room) { io.to(room.code).emit('room:update', publicRoom(room)); }
function pickDrawer(room) {
  if (!room.players.size) return;
  const players = [...room.players.values()];
  const drawer = players[room.drawerIndex % players.length];
  room.drawerId = drawer.id;
  room.word = WORDS[Math.floor(Math.random() * WORDS.length)];
  room.status = 'playing';
  room.endsAt = Date.now() + 80000;
  io.to(room.code).emit('round:start', {
    drawerId: room.drawerId, wordLength: room.word.length,
    round: room.round, maxRounds: room.maxRounds, duration: 80
  });
  io.to(drawer.id).emit('round:word', { word: room.word });
  emitRoom(room);
  clearTimeout(room.timer);
  room.timer = setTimeout(() => finishRound(room, null), 80000);
}
function finishRound(room, winnerId) {
  if (!room || room.status !== 'playing') return;
  clearTimeout(room.timer);
  room.status = 'between';
  io.to(room.code).emit('round:end', {
    answer: room.word, winnerId,
    players: [...room.players.values()].map(p => ({ id:p.id, name:p.name, score:p.score }))
  });
  emitRoom(room);
  setTimeout(() => {
    if (!rooms.has(room.code) || room.status !== 'between') return;
    room.round += 1;
    if (room.round > room.maxRounds) {
      room.status = 'finished';
      io.to(room.code).emit('game:over', publicRoom(room));
      emitRoom(room);
    } else {
      room.drawerIndex = (room.drawerIndex + 1) % room.players.size;
      pickDrawer(room);
    }
  }, 5500);
}

io.on('connection', socket => {
  socket.on('room:create', ({ name, avatar }, cb = () => {}) => {
    const code = makeCode();
    const room = { code, hostId: socket.id, players: new Map(), status: 'lobby',
      round: 0, maxRounds: 5, drawerIndex: 0, drawerId: null, word: '', timer: null };
    room.players.set(socket.id, { id: socket.id, name: cleanName(name), avatar: avatar || '🦊', score: 0, connected: true });
    rooms.set(code, room); socket.join(code);
    cb({ ok: true, room: publicRoom(room) }); emitRoom(room);
  });

  socket.on('room:join', ({ code, name, avatar }, cb = () => {}) => {
    const room = rooms.get(String(code || '').toUpperCase());
    if (!room) return cb({ ok:false, error:'Bu oda bulunamadı.' });
    if (room.status !== 'lobby') return cb({ ok:false, error:'Oyun başlamış. Yeni oyuncu alınmıyor.' });
    if (room.players.size >= 12) return cb({ ok:false, error:'Oda dolu (en fazla 12 oyuncu).' });
    room.players.set(socket.id, { id:socket.id, name:cleanName(name), avatar:avatar || '🐸', score:0, connected:true });
    socket.join(room.code); cb({ ok:true, room:publicRoom(room) }); emitRoom(room);
  });

  socket.on('game:start', ({ code }, cb = () => {}) => {
    const room = rooms.get(String(code || '').toUpperCase());
    if (!room) return cb({ ok:false, error:'Oda bulunamadı.' });
    if (room.hostId !== socket.id) return cb({ ok:false, error:'Oyunu yalnızca oda sahibi başlatabilir.' });
    if (room.players.size < 2) return cb({ ok:false, error:'Başlamak için en az 2 oyuncu gerekli.' });
    room.round = 1; room.drawerIndex = 0;
    [...room.players.values()].forEach(p => p.score = 0);
    pickDrawer(room); cb({ ok:true });
  });

  socket.on('draw:stroke', ({ code, stroke }) => {
    const room = rooms.get(String(code || '').toUpperCase());
    if (!room || room.status !== 'playing' || room.drawerId !== socket.id) return;
    if (!stroke || !Array.isArray(stroke.points) || stroke.points.length > 250) return;
    socket.to(room.code).emit('draw:stroke', stroke);
  });
  socket.on('draw:clear', ({ code }) => {
    const room = rooms.get(String(code || '').toUpperCase());
    if (room?.status === 'playing' && room.drawerId === socket.id) socket.to(room.code).emit('draw:clear');
  });
  socket.on('chat:message', ({ code, message }) => {
    const room = rooms.get(String(code || '').toUpperCase());
    const player = room?.players.get(socket.id);
    if (!room || !player || room.status !== 'playing') return;
    const text = String(message || '').trim().slice(0, 100);
    if (!text) return;
    if (socket.id !== room.drawerId && normalize(text) === normalize(room.word)) {
      const elapsed = Math.max(0, (room.endsAt - Date.now()) / 80000);
      player.score += Math.round(500 + elapsed * 500);
      const drawer = room.players.get(room.drawerId);
      if (drawer) drawer.score += 150;
      io.to(room.code).emit('chat:message', { id:socket.id, name:player.name, text:'Doğru tahmin etti! 🎉', correct:true });
      finishRound(room, socket.id);
    } else {
      io.to(room.code).emit('chat:message', { id:socket.id, name:player.name, text, correct:false });
    }
    emitRoom(room);
  });
  socket.on('disconnect', () => {
    for (const room of rooms.values()) {
      const p = room.players.get(socket.id);
      if (!p) continue;
      p.connected = false;
      if (room.status === 'lobby') room.players.delete(socket.id);
      if (room.hostId === socket.id && room.players.size) room.hostId = [...room.players.keys()][0];
      if (!room.players.size) { clearTimeout(room.timer); rooms.delete(room.code); }
      else emitRoom(room);
    }
  });
});
function cleanName(n) { return String(n || 'Oyuncu').trim().replace(/[<>]/g,'').slice(0,18) || 'Oyuncu'; }
function normalize(s) { return String(s).toLocaleLowerCase('tr').replace(/[^\p{L}\p{N}]/gu,''); }

app.get('/health', (_,res) => res.json({ ok:true, service:'Doodle Party', rooms:rooms.size }));
const dist = path.resolve(__dirname, '../dist');
app.use(express.static(dist));
app.get('*', (req,res) => res.sendFile(path.join(dist,'index.html')));
const port = process.env.PORT || 3001;
server.listen(port, () => console.log(`Doodle Party listening on ${port}`));
