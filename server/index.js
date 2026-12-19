import express from 'express';
import http from 'http';
import cors from 'cors';
import { Server } from 'socket.io';
import path from 'path';
import { fileURLToPath } from 'url';
import crypto from 'crypto';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const app = express(); app.use(cors()); app.use(express.json());
const server = http.createServer(app);
const io = new Server(server, { cors: { origin: '*' }, maxHttpBufferSize: 1e6 });
const rooms = new Map();
const WORDS = {
  'Karışık': ['güneş','kedi','roket','pizza','gökkuşağı','uçak','dondurma','kaplumbağa','şemsiye','deniz feneri','robot','kelebek','bisiklet','karpuz','penguen','kale','balon','piyano','ejderha','çilek'],
  'Meyveler': ['elma','armut','karpuz','çilek','muz','kiraz','ananas','portakal','üzüm','kivi'],
  'Yiyecekler': ['pizza','hamburger','dondurma','makarna','lahmacun','çorba','pasta','simit','patates kızartması'],
  'Hayvanlar': ['kedi','köpek','penguen','kaplumbağa','kelebek','zürafa','aslan','fil','yunus','tavşan'],
  'Eşyalar': ['şemsiye','telefon','sandalye','masa','piyano','anahtar','gözlük','valiz','lamba','saat'],
  'Taşıtlar': ['uçak','bisiklet','roket','araba','tren','gemi','helikopter','motosiklet','otobüs'],
  'Meslekler': ['doktor','öğretmen','aşçı','pilot','itfaiyeci','polis','ressam','astronot','çiftçi']
};
const makeCode = () => crypto.randomBytes(3).toString('hex').toUpperCase();
const cleanName = n => String(n || 'Oyuncu').trim().replace(/[<>]/g,'').slice(0,18) || 'Oyuncu';
const normalize = s => String(s).toLocaleLowerCase('tr').replace(/[^\p{L}\p{N}]/gu,'');
const roomOf = (socket, code) => {
  const normalized = String(code || '').toUpperCase();
  if (!normalized || socket.data.roomCode !== normalized) return null;
  const room = rooms.get(normalized);
  return room?.players.has(socket.id) ? room : null;
};
const publicRoom = room => ({
  code: room.code, hostId: room.hostId, status: room.status, round: room.round,
  maxRounds: room.settings.rounds, drawerId: room.drawerId, wordLength: room.word?.length || 0,
  endsAt: room.endsAt, settings: room.settings,
  players: [...room.players.values()].map(p => ({ id:p.id, name:p.name, avatar:p.avatar, score:p.score, connected:p.connected })),
  messages: room.messages.slice(-100)
});
function emitRoom(room) { io.to(room.code).emit('room:update', publicRoom(room)); }
function addMessage(room, message) {
  const item = { code: room.code, ...message, at: Date.now() };
  room.messages.push(item); if (room.messages.length > 200) room.messages.shift();
  io.to(room.code).emit('chat:message', item);
}
function chooseWord(room) {
  const categories = room.settings.categories?.length ? room.settings.categories : ['Karışık'];
  let pool = categories.flatMap(c => WORDS[c] || []);
  if (room.settings.customWords?.length) pool = [...pool, ...room.settings.customWords];
  if (!pool.length) pool = WORDS['Karışık'];
  const word = pool[Math.floor(Math.random()*pool.length)];
  if (room.settings.difficulty === 'Zor' && word.length < 6) return chooseWord(room);
  if (room.settings.difficulty === 'Kolay' && word.length > 9) return chooseWord(room);
  return word;
}
function pickDrawer(room) {
  if (!room.players.size) return;
  const players = [...room.players.values()];
  room.drawerId = players[room.drawerIndex % players.length].id;
  room.word = chooseWord(room); room.status = 'playing';
  room.endsAt = Date.now() + room.settings.duration * 1000;
  io.to(room.code).emit('round:start', { code:room.code, drawerId:room.drawerId, wordLength:room.word.length, round:room.round, maxRounds:room.settings.rounds, duration:room.settings.duration });
  io.to(room.drawerId).emit('round:word', { code:room.code, word:room.word });
  emitRoom(room); clearTimeout(room.timer);
  room.timer = setTimeout(() => finishRound(room, null), room.settings.duration * 1000);
}
function finishRound(room, winnerId) {
  if (!room || room.status !== 'playing') return;
  clearTimeout(room.timer); room.status = 'between';
  io.to(room.code).emit('round:end', { code:room.code, answer:room.word, winnerId, players:[...room.players.values()].map(p=>({id:p.id,name:p.name,score:p.score})) });
  emitRoom(room);
  clearTimeout(room.nextTimer);
  room.nextTimer = setTimeout(() => {
    if (!rooms.has(room.code) || room.status !== 'between') return;
    room.round++;
    if (room.round > room.settings.rounds) { room.status='finished'; io.to(room.code).emit('game:over',{code:room.code,room:publicRoom(room)}); emitRoom(room); }
    else { room.drawerIndex = (room.drawerIndex + 1) % room.players.size; pickDrawer(room); }
  }, 5000);
}
function leaveCurrentRoom(socket) {
  const code = socket.data.roomCode;
  if (!code) return;
  const room = rooms.get(code);
  socket.leave(code); socket.data.roomCode = null;
  if (!room) return;
  const player = room.players.get(socket.id);
  if (player) {
    room.players.delete(socket.id);
    if (room.hostId === socket.id) room.hostId = room.players.keys().next().value || null;
    if (!room.players.size) { clearTimeout(room.timer); clearTimeout(room.nextTimer); rooms.delete(code); }
    else emitRoom(room);
  }
}

io.on('connection', socket => {
  socket.on('room:create', ({name,avatar,settings={}}, cb=()=>{}) => {
    leaveCurrentRoom(socket);
    let code; do { code=makeCode(); } while (rooms.has(code));
    const safeSettings = {
      duration: [30,45,60,80,90,120,180].includes(Number(settings.duration)) ? Number(settings.duration) : 90,
      rounds: Math.min(20,Math.max(3,Number(settings.rounds)||5)),
      maxPlayers: Math.min(12,Math.max(2,Number(settings.maxPlayers)||12)),
      categories: Array.isArray(settings.categories) && settings.categories.length ? settings.categories.filter(c=>WORDS[c]) : ['Karışık'],
      difficulty: ['Kolay','Orta','Zor'].includes(settings.difficulty) ? settings.difficulty : 'Orta',
      customWords: Array.isArray(settings.customWords) ? settings.customWords.map(w=>String(w).trim().slice(0,30)).filter(Boolean).slice(0,100) : []
    };
    const room={code,hostId:socket.id,players:new Map(),status:'lobby',round:0,drawerIndex:0,drawerId:null,word:'',timer:null,nextTimer:null,settings:safeSettings,messages:[]};
    room.players.set(socket.id,{id:socket.id,name:cleanName(name),avatar:avatar||'🦊',score:0,connected:true});
    rooms.set(code,room); socket.join(code); socket.data.roomCode=code;
    cb({ok:true,room:publicRoom(room)}); addMessage(room,{system:`${cleanName(name)} odayı oluşturdu.`}); emitRoom(room);
  });
  socket.on('room:join',({code,name,avatar},cb=()=>{})=>{
    const room=rooms.get(String(code||'').toUpperCase());
    if(!room) return cb({ok:false,error:'Bu oda bulunamadı.'});
    if(room.status!=='lobby') return cb({ok:false,error:'Oyun başlamış. Yeni oyuncu alınmıyor.'});
    const alreadyInTarget = socket.data.roomCode === room.code && room.players.has(socket.id);
    if(!alreadyInTarget && room.players.size>=room.settings.maxPlayers) return cb({ok:false,error:`Oda dolu (en fazla ${room.settings.maxPlayers} oyuncu).`});
    leaveCurrentRoom(socket);
    room.players.set(socket.id,{id:socket.id,name:cleanName(name),avatar:avatar||'🐸',score:0,connected:true});
    socket.join(room.code); socket.data.roomCode=room.code;
    cb({ok:true,room:publicRoom(room)}); addMessage(room,{system:`${cleanName(name)} odaya katıldı.`}); emitRoom(room);
  });
  socket.on('room:leave',({code}={})=>{ if(roomOf(socket,code)) leaveCurrentRoom(socket); });
  socket.on('room:settings',({code,settings},cb=()=>{})=>{
    const room=roomOf(socket,code); if(!room) return cb({ok:false,error:'Oda üyeliği doğrulanamadı.'});
    if(room.hostId!==socket.id||room.status!=='lobby') return cb({ok:false,error:'Ayarları yalnızca oda sahibi lobide değiştirebilir.'});
    room.settings={...room.settings,...settings}; room.settings.duration=[30,45,60,80,90,120,180].includes(Number(room.settings.duration))?Number(room.settings.duration):80;
    room.settings.rounds=Math.min(20,Math.max(3,Number(room.settings.rounds)||5)); room.settings.maxPlayers=Math.min(12,Math.max(2,Number(room.settings.maxPlayers)||12));
    emitRoom(room); cb({ok:true});
  });
  socket.on('game:start',({code},cb=()=>{})=>{
    const room=roomOf(socket,code); if(!room) return cb({ok:false,error:'Oda üyeliği doğrulanamadı.'});
    if(room.hostId!==socket.id) return cb({ok:false,error:'Oyunu yalnızca oda sahibi başlatabilir.'});
    if(room.players.size<2) return cb({ok:false,error:'Başlamak için en az 2 oyuncu gerekli.'});
    room.round=1;room.drawerIndex=0;[...room.players.values()].forEach(p=>p.score=0);pickDrawer(room);cb({ok:true});
  });
  socket.on('draw:stroke',({code,stroke})=>{const room=roomOf(socket,code);if(!room||room.status!=='playing'||room.drawerId!==socket.id)return;if(!stroke||!Array.isArray(stroke.points)||stroke.points.length>250)return;socket.to(room.code).emit('draw:stroke',{code:room.code,stroke});});
  socket.on('draw:clear',({code})=>{const room=roomOf(socket,code);if(room?.status==='playing'&&room.drawerId===socket.id)socket.to(room.code).emit('draw:clear',{code:room.code});});
  socket.on('chat:message',({code,message})=>{
    const room=roomOf(socket,code);const player=room?.players.get(socket.id);if(!room||!player)return;
    const value=String(message||'').trim().slice(0,100);if(!value)return;
    if(room.status==='playing'&&socket.id!==room.drawerId&&normalize(value)===normalize(room.word)){
      const elapsed=Math.max(0,(room.endsAt-Date.now())/Math.max(1,room.settings.duration*1000));player.score+=Math.round(500+elapsed*500);const drawer=room.players.get(room.drawerId);if(drawer)drawer.score+=150;
      addMessage(room,{id:socket.id,name:player.name,text:'Doğru tahmin etti! 🎉',correct:true});finishRound(room,socket.id);emitRoom(room);
    } else if(room.status!=='finished') { addMessage(room,{id:socket.id,name:player.name,text:value,guess:room.status==='playing'}); }
  });
  socket.on('disconnect',()=>{const code=socket.data.roomCode;if(!code)return;const room=rooms.get(code);if(!room)return;const p=room.players.get(socket.id);if(!p)return;p.connected=false;if(room.status==='lobby')room.players.delete(socket.id);if(room.hostId===socket.id)room.hostId=room.players.keys().next().value||null;if(!room.players.size){clearTimeout(room.timer);clearTimeout(room.nextTimer);rooms.delete(code);}else emitRoom(room);});
});
app.get('/health',(_,res)=>res.json({ok:true,service:'Doodle Party',rooms:rooms.size}));
const dist=path.resolve(__dirname,'../dist');app.use(express.static(dist));app.get('*',(req,res)=>res.sendFile(path.join(dist,'index.html')));
const port=process.env.PORT||3001;server.listen(port,()=>console.log(`Doodle Party listening on ${port}`));
