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
const WORD_BANK = {
  meyveler: ['elma','muz','çilek','karpuz','ananas','kiraz','portakal','üzüm','kivi','şeftali','nar','mango'],
  yiyecekler: ['pizza','hamburger','dondurma','simit','lahmacun','makarna','pasta','patates kızartması','sushi','tost','kek','çorba'],
  esyalar: ['şemsiye','sandalye','masa','lamba','saat','valiz','anahtar','gözlük','şişe','telefon','yastık','çanta'],
  hayvanlar: ['kedi','köpek','penguen','kaplumbağa','kelebek','zürafa','aslan','fil','yunus','tavşan','tilki','panda'],
  tasitlar: ['uçak','bisiklet','gemi','tren','helikopter','otobüs','motosiklet','roket','traktör','kaykay'],
  doga: ['güneş','gökkuşağı','volkan','dağ','şelale','bulut','şimşek','çiçek','mantar','palmiye'],
  meslekler: ['doktor','itfaiyeci','aşçı','öğretmen','astronot','polis','ressam','pilot','çiftçi','müzisyen'],
  spor: ['futbol','basketbol','tenis','kayak','yüzme','boks','voleybol','bisiklet yarışı'],
  teknoloji: ['bilgisayar','robot','kamera','kulaklık','klavye','drone','oyun kolu','televizyon'],
  muzik: ['gitar','piyano','davul','keman','mikrofon','nota','saksafon'],
  fantastik: ['ejderha','tek boynuzlu at','uzaylı','sihirli değnek','hayalet','deniz kızı','canavar'],
  ulkeler: ['Türkiye','Japonya','Fransa','Brezilya','Mısır','İtalya','Kanada','Avustralya'],
  karisik: []
};
WORD_BANK.karisik = Object.entries(WORD_BANK).filter(([k]) => k !== 'karisik').flatMap(([, words]) => words);

const makeCode = () => crypto.randomBytes(3).toString('hex').toUpperCase();
const publicRoom = room => ({
  code: room.code, hostId: room.hostId, status: room.status, round: room.round,
  maxRounds: room.maxRounds, duration: room.duration, category: room.category, difficulty: room.difficulty, maxPlayers: room.maxPlayers, drawerId: room.drawerId, wordLength: room.word?.length || 0,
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
  const pool = WORD_BANK[room.category] || WORD_BANK.karisik;
  const filtered = room.difficulty === 'kolay' ? pool.filter(w => w.length <= 7) : room.difficulty === 'zor' ? pool.filter(w => w.length >= 7) : pool;
  const choices = filtered.length ? filtered : pool;
  room.word = choices[Math.floor(Math.random() * choices.length)];
  room.status = 'playing';
  room.endsAt = Date.now() + room.duration * 1000;
  io.to(room.code).emit('round:start', {
    drawerId: room.drawerId, wordLength: room.word.length,
    round: room.round, maxRounds: room.maxRounds, duration: room.duration, category: room.category
  });
  io.to(drawer.id).emit('round:word', { word: room.word });
  emitRoom(room);
  clearTimeout(room.timer);
  room.timer = setTimeout(() => finishRound(room, null), room.duration * 1000);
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
  socket.on('room:create', ({ name, avatar, settings = {} }, cb = () => {}) => {
    const code = makeCode();
    const room = { code, hostId: socket.id, players: new Map(), status: 'lobby',
      round: 0, maxRounds: Math.min(20, Math.max(3, Number(settings.maxRounds) || 5)),
      duration: [30,45,60,90,120,180].includes(Number(settings.duration)) ? Number(settings.duration) : 80,
      category: WORD_BANK[settings.category] ? settings.category : 'karisik',
      difficulty: ['kolay','orta','zor'].includes(settings.difficulty) ? settings.difficulty : 'orta',
      maxPlayers: Math.min(12, Math.max(2, Number(settings.maxPlayers) || 12)),
      drawerIndex: 0, drawerId: null, word: '', timer: null };
    room.players.set(socket.id, { id: socket.id, name: cleanName(name), avatar: avatar || '🦊', score: 0, connected: true });
    rooms.set(code, room); socket.join(code);
    cb({ ok: true, room: publicRoom(room) }); emitRoom(room);
  });

  socket.on('room:join', ({ code, name, avatar }, cb = () => {}) => {
    const room = rooms.get(String(code || '').toUpperCase());
    if (!room) return cb({ ok:false, error:'Bu oda bulunamadı.' });
    if (room.status !== 'lobby') return cb({ ok:false, error:'Oyun başlamış. Yeni oyuncu alınmıyor.' });
    if (room.players.size >= room.maxPlayers) return cb({ ok:false, error:`Oda dolu (en fazla ${room.maxPlayers} oyuncu).` });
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
