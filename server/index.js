import express from 'express';
import http from 'http';
import cors from 'cors';
import { Server } from 'socket.io';
import path from 'path';
import { fileURLToPath } from 'url';
import crypto from 'crypto';
import { dealOkey, sortTiles, isWinningHand } from './okey.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const app = express();
app.use(cors());
app.use(express.json({ limit: '32kb' }));
const server = http.createServer(app);
const io = new Server(server, {
  cors: { origin: process.env.CLIENT_ORIGIN?.split(',') || '*' },
  maxHttpBufferSize: 1e6,
  pingInterval: 25000,
  pingTimeout: 20000,
});
const rooms = new Map();
const WORDS = {
  Karışık: ['güneş','kedi','roket','pizza','gökkuşağı','uçak','dondurma','kaplumbağa','şemsiye','deniz feneri','robot','kelebek','bisiklet','karpuz','penguen','kale','balon','piyano','ejderha','çilek','gitar','dağ','uçurtma'],
  Meyveler: ['elma','armut','karpuz','çilek','muz','kiraz','ananas','portakal','üzüm','kivi','şeftali','nar'],
  Yiyecekler: ['pizza','hamburger','dondurma','makarna','lahmacun','çorba','pasta','simit','patates kızartması','sushi','tost'],
  Hayvanlar: ['kedi','köpek','penguen','kaplumbağa','kelebek','zürafa','aslan','fil','yunus','tavşan','tilki','kirpi'],
  Eşyalar: ['şemsiye','telefon','sandalye','masa','piyano','anahtar','gözlük','valiz','lamba','saat','kamera','diş fırçası'],
  Taşıtlar: ['uçak','bisiklet','roket','araba','tren','gemi','helikopter','motosiklet','otobüs','kaykay'],
  Meslekler: ['doktor','öğretmen','aşçı','pilot','itfaiyeci','polis','ressam','astronot','çiftçi','mimar'],
  Doğa: ['volkan','şelale','gökkuşağı','orman','dağ','güneş','ay','yıldız','kar tanesi'],
  Spor: ['futbol','basketbol','tenis','kayak','yüzme','bisiklet','voleybol'],
  Müzik: ['gitar','davul','keman','piyano','mikrofon','nota','kulaklık'],
};
const DURATIONS = [30,45,60,80,90,120,180];
const MINI_BANKS = {
 quiz:[
  {icon:'🌍',prompt:'Dünyanın en büyük okyanusu hangisidir?',options:['Atlas Okyanusu','Hint Okyanusu','Pasifik Okyanusu','Arktik Okyanusu'],answer:'Pasifik Okyanusu'},
  {icon:'🪐',prompt:'Güneş Sistemi’nin en büyük gezegeni hangisidir?',options:['Mars','Jüpiter','Venüs','Satürn'],answer:'Jüpiter'},
  {icon:'🧪',prompt:'Suyun kimyasal formülü nedir?',options:['CO₂','O₂','H₂O','NaCl'],answer:'H₂O'},
  {icon:'📚',prompt:'İstiklal Marşı’nın yazarı kimdir?',options:['Nazım Hikmet','Mehmet Akif Ersoy','Tevfik Fikret','Yahya Kemal'],answer:'Mehmet Akif Ersoy'},
  {icon:'🐝',prompt:'Balı hangi canlı üretir?',options:['Kelebek','Karınca','Arı','Uğur böceği'],answer:'Arı'}
 ],
 truefalse:[
  {icon:'🦇',prompt:'Yarasalar memeli hayvanlardır.',options:['Doğru','Yanlış'],answer:'Doğru'},
  {icon:'🌙',prompt:'Ay kendi ışığını üretir.',options:['Doğru','Yanlış'],answer:'Yanlış'},
  {icon:'🐙',prompt:'Ahtapotların üç kalbi vardır.',options:['Doğru','Yanlış'],answer:'Doğru'},
  {icon:'🌡️',prompt:'Saf su deniz seviyesinde 100°C’de kaynar.',options:['Doğru','Yanlış'],answer:'Doğru'},
  {icon:'🦒',prompt:'Zürafaların ses telleri yoktur.',options:['Doğru','Yanlış'],answer:'Yanlış'}
 ],
 wordrace:[
  {icon:'🔤',prompt:'“A, K, T, E, P” harfleriyle anlamlı bir kelime bul.',hint:'5 harfli bir eşya.',answer:'paket'},
  {icon:'🔤',prompt:'“K, A, L, E, M” harfleriyle anlamlı bir kelime bul.',hint:'Yazı yazmak için kullanılır.',answer:'kalem'},
  {icon:'🔤',prompt:'“A, R, M, U, T” harflerini kullanarak meyveyi bul.',hint:'5 harfli.',answer:'armut'}
 ],
 whoami:[
  {icon:'🕵️',prompt:'Benimle ilgili ipuçları: Güneş Sistemi’nde kırmızı renkle anılırım. Bir gezegenim. Ben kimim?',hint:'Adım 4 harfli.',answer:'Mars'},
  {icon:'🕵️',prompt:'Hem karada hem suda yaşayabilirim. Zıplarım ve vıraklarım. Ben kimim?',hint:'Bir amfibiyim.',answer:'Kurbağa'},
  {icon:'🕵️',prompt:'Dört telliyim, yayla çalınırım ve orkestrada yer alırım. Ben kimim?',hint:'Bir müzik aleti.',answer:'Keman'}
 ],
 taboo:[
  {icon:'🎭',prompt:'Takımına anlat: “Diş fırçası”. Bu kelimeyi ve “diş, macun, ağız” kelimelerini kullanma.',hint:'Anlatıcı sırayla ipucu yazabilir; bilen ilk oyuncu cevabı girer.',answer:'diş fırçası'},
  {icon:'🎭',prompt:'Takımına anlat: “Uçak”. “Pilot, kanat, havaalanı” kelimelerini kullanma.',hint:'Sohbetten tarif et, bilen cevabı yazsın.',answer:'uçak'},
  {icon:'🎭',prompt:'Takımına anlat: “Dondurma”. “Soğuk, külah, tatlı” kelimelerini kullanma.',hint:'Sohbetten tarif et, bilen cevabı yazsın.',answer:'dondurma'}
 ]
};
const GAME_TYPES = ['doodle','quiz','truefalse','wordrace','whoami','taboo','okey'];
const normAnswer = value => String(value||'').toLocaleLowerCase('tr').normalize('NFD').replace(/[\u0300-\u036f]/g,'').replace(/ı/g,'i').replace(/[^\p{L}\p{N}]/gu,'');
const makeCode = () => crypto.randomBytes(3).toString('hex').toUpperCase();
const cleanName = n => String(n || 'Oyuncu').replace(/[<>\u0000-\u001f]/g, '').trim().slice(0, 18) || 'Oyuncu';
const cleanAvatar = a => ['🦊','🐸','🐼','🐯','🐙','🦄','🐵','🐻','🐧','🐨'].includes(a) ? a : '🦊';
const normalize = s => String(s).toLocaleLowerCase('tr').normalize('NFD').replace(/[\u0300-\u036f]/g,'').replace(/ı/g,'i').replace(/[^\p{L}\p{N}]/gu,'');
const roomOf = (socket, code) => {
  const key = String(code || '').toUpperCase();
  if (!key || socket.data.roomCode !== key) return null;
  const room = rooms.get(key);
  return room?.players.has(socket.id) ? room : null;
};
const publicRoom = room => ({
  code: room.code, hostId: room.hostId, status: room.status, round: room.round,
  maxRounds: room.settings.rounds, drawerId: room.drawerId,
  wordLength: room.word?.length || 0, endsAt: room.endsAt,
  settings: room.settings,
  players: [...room.players.values()].map(p => ({ id:p.id, name:p.name, avatar:p.avatar, score:p.score, connected:p.connected })),
  messages: room.messages.slice(-100),
});
function emitRoom(room) { io.to(room.code).emit('room:update', publicRoom(room)); }
function addMessage(room, message) {
  const item = { code: room.code, ...message, at: Date.now() };
  room.messages.push(item);
  if (room.messages.length > 200) room.messages.splice(0, room.messages.length - 200);
  io.to(room.code).emit('chat:message', item);
}
function cleanupRoom(room) {
  clearTimeout(room.timer); clearTimeout(room.nextTimer);
  rooms.delete(room.code);
}
function safeSettings(input = {}) {
  const categories = Array.isArray(input.categories) ? [...new Set(input.categories.filter(c => WORDS[c]))].slice(0, Object.keys(WORDS).length) : [];
  const customWords = Array.isArray(input.customWords)
    ? [...new Set(input.customWords.map(w => String(w).trim().replace(/[<>\u0000-\u001f]/g,'').slice(0,30)).filter(w => w.length >= 2))].slice(0,100)
    : [];
  return {
    duration: DURATIONS.includes(Number(input.duration)) ? Number(input.duration) : 90,
    rounds: Math.min(20, Math.max(3, Math.floor(Number(input.rounds) || 5))),
    maxPlayers: input.gameType === 'okey' ? 4 : Math.min(12, Math.max(2, Math.floor(Number(input.maxPlayers) || 12))),
    categories: categories.length ? categories : ['Karışık'],
    difficulty: ['Kolay','Orta','Zor'].includes(input.difficulty) ? input.difficulty : 'Orta',
    customWords,
    gameType: GAME_TYPES.includes(input.gameType) ? input.gameType : 'doodle',
  };
}
function chooseWord(room) {
  const pool = [...new Set([
    ...room.settings.categories.flatMap(c => WORDS[c] || []),
    ...room.settings.customWords,
  ])];
  const suitable = pool.filter(w => room.settings.difficulty === 'Zor' ? w.length >= 6 : room.settings.difficulty === 'Kolay' ? w.length <= 9 : true);
  const choices = suitable.length ? suitable : pool.length ? pool : WORDS.Karışık;
  return choices[crypto.randomInt(choices.length)];
}
function emitOkeyState(room){
  const state=room.okey; if(!state)return;
  io.to(room.code).emit('okey:state',{code:room.code,turnPlayerId:room.playersOrder[state.turn],phase:state.phase,discard:state.discard.slice(-1)[0]||null,discardCount:state.discard.length,wallCount:state.wall.length,indicator:state.indicator,joker:state.joker});
  for(const id of room.playersOrder){const player=room.players.get(id);if(player)io.to(id).emit('okey:hand',{code:room.code,hand:state.hands[id]||[],yourTurn:room.playersOrder[state.turn]===id,phase:state.phase});}
}
function startOkey(room){const ids=[...room.players.values()].filter(p=>p.connected).map(p=>p.id);if(ids.length!==4)throw new Error('Klasik Okey için tam 4 oyuncu gerekir.');room.playersOrder=ids;room.okey=dealOkey(ids);room.status='playing';room.round=1;room.okey.phase='discard';io.to(room.code).emit('okey:started',{code:room.code});emitOkeyState(room);}
function endGame(room) {
  clearTimeout(room.timer); clearTimeout(room.nextTimer);
  room.status = 'finished'; room.endsAt = null;
  io.to(room.code).emit('game:over', { code: room.code, room: publicRoom(room) });
  emitRoom(room);
}
function pickDrawer(room) {
  const players = [...room.players.values()].filter(p => p.connected);
  if (!players.length) return cleanupRoom(room);
  if (players.length < 2) return endGame(room);
  room.drawerIndex = ((room.drawerIndex % players.length) + players.length) % players.length;
  const drawer = players[room.drawerIndex];
  room.drawerId = drawer.id;
  room.word = chooseWord(room);
  room.status = 'playing';
  room.endsAt = Date.now() + room.settings.duration * 1000;
  room.strokes = [];
  io.to(room.code).emit('draw:clear', { code: room.code });
  io.to(room.code).emit('round:start', {
    code: room.code, drawerId: room.drawerId, wordLength: room.word.length,
    round: room.round, maxRounds: room.settings.rounds, duration: room.settings.duration,
  });
  io.to(room.drawerId).emit('round:word', { code: room.code, word: room.word });
  emitRoom(room);
  clearTimeout(room.timer);
  room.timer = setTimeout(() => finishRound(room, null), room.settings.duration * 1000);
}
function finishRound(room, winnerId) {
  if (!room || room.status !== 'playing') return;
  clearTimeout(room.timer); room.status = 'between'; room.endsAt = null;
  io.to(room.code).emit('round:end', {
    code: room.code, answer: room.word, winnerId,
    players: [...room.players.values()].map(p => ({id:p.id,name:p.name,score:p.score})),
  });
  emitRoom(room);
  clearTimeout(room.nextTimer);
  room.nextTimer = setTimeout(() => {
    if (rooms.get(room.code) !== room || room.status !== 'between') return;
    const active = [...room.players.values()].filter(p => p.connected);
    if (active.length < 2) return endGame(room);
    room.round += 1;
    if (room.round > room.settings.rounds) return endGame(room);
    room.drawerIndex = (room.drawerIndex + 1) % active.length;
    pickDrawer(room);
  }, 4500);
}
function startMiniRound(room, first = false) {
  if (!room || rooms.get(room.code)!==room) return;
  if (room.round > room.settings.rounds) return endGame(room);
  const bank = MINI_BANKS[room.settings.gameType] || MINI_BANKS.quiz;
  const item = bank[crypto.randomInt(bank.length)];
  room.miniCurrent = item; room.status='playing'; room.endsAt=Date.now()+room.settings.duration*1000;
  const payload={code:room.code,round:room.round,duration:room.settings.duration,icon:item.icon,prompt:item.prompt,hint:item.hint||'',options:item.options||[]};
  io.to(room.code).emit(first?'mini:question':'mini:next',payload);
  clearTimeout(room.timer);
  room.timer=setTimeout(()=>finishMiniRound(room,'Süre doldu! Doğru cevap: '+item.answer),room.settings.duration*1000);
  emitRoom(room);
}
function finishMiniRound(room,message) {
  if(!room||room.status!=='playing'||!room.miniCurrent)return;
  clearTimeout(room.timer); room.status='between'; room.endsAt=null;
  const scores=[...room.players.values()].map(p=>({id:p.id,name:p.name,score:p.score}));
  io.to(room.code).emit('mini:result',{code:room.code,message,scores}); emitRoom(room);
  clearTimeout(room.nextTimer);
  room.nextTimer=setTimeout(()=>{if(rooms.get(room.code)!==room||room.status!=='between')return;room.round++;if(room.round>room.settings.rounds)return endGame(room);startMiniRound(room,false);},3500);
}
function leaveCurrentRoom(socket, announce = true) {
  const code = socket.data.roomCode;
  if (!code) return;
  const room = rooms.get(code);
  socket.leave(code); socket.data.roomCode = null;
  if (!room) return;
  const player = room.players.get(socket.id);
  if (player) {
    room.players.delete(socket.id);
    if (room.hostId === socket.id) room.hostId = room.players.keys().next().value || null;
    if (announce) addMessage(room, { system: `${player.name} odadan ayrıldı.` });
    if (!room.players.size) return cleanupRoom(room);
    if (room.status === 'playing' && room.drawerId === socket.id) finishRound(room, null);
    emitRoom(room);
  }
}

io.on('connection', socket => {
  socket.data.lastChatAt = 0;
  socket.on('room:create', (payload = {}, cb = () => {}) => {
    leaveCurrentRoom(socket, false);
    let code; do { code = makeCode(); } while (rooms.has(code));
    const settings = safeSettings(payload.settings);
    const room = {
      code, hostId:socket.id, players:new Map(), status:'lobby', round:0,
      drawerIndex:0, drawerId:null, word:'', timer:null, nextTimer:null,
      endsAt:null, settings, messages:[], strokes:[], miniCurrent:null,
    };
    const player = { id:socket.id, name:cleanName(payload.name), avatar:cleanAvatar(payload.avatar), score:0, connected:true };
    room.players.set(socket.id, player); rooms.set(code, room);
    socket.join(code); socket.data.roomCode = code;
    cb({ ok:true, room:publicRoom(room) });
    addMessage(room, { system:`${player.name} odayı oluşturdu.` }); emitRoom(room);
  });
  socket.on('room:join', (payload = {}, cb = () => {}) => {
    const room = rooms.get(String(payload.code || '').toUpperCase());
    if (!room) return cb({ok:false,error:'Bu oda bulunamadı.'});
    if (room.status !== 'lobby') return cb({ok:false,error:'Oyun başlamış. Yeni oyuncu alınmıyor.'});
    const already = socket.data.roomCode === room.code && room.players.has(socket.id);
    if (!already && room.players.size >= room.settings.maxPlayers) return cb({ok:false,error:`Oda dolu (en fazla ${room.settings.maxPlayers} oyuncu).`});
    leaveCurrentRoom(socket, false);
    const player = { id:socket.id, name:cleanName(payload.name), avatar:cleanAvatar(payload.avatar), score:0, connected:true };
    room.players.set(socket.id, player); socket.join(room.code); socket.data.roomCode = room.code;
    cb({ok:true,room:publicRoom(room)});
    addMessage(room, {system:`${player.name} odaya katıldı.`}); emitRoom(room);
  });
  socket.on('room:leave', payload => { if (roomOf(socket, payload?.code)) leaveCurrentRoom(socket); });
  socket.on('room:settings', (payload = {}, cb = () => {}) => {
    const room = roomOf(socket, payload.code);
    if (!room) return cb({ok:false,error:'Oda üyeliği doğrulanamadı.'});
    if (room.hostId !== socket.id || room.status !== 'lobby') return cb({ok:false,error:'Ayarları yalnızca oda sahibi lobide değiştirebilir.'});
    room.settings = safeSettings({...room.settings, ...payload.settings});
    emitRoom(room); cb({ok:true,settings:room.settings});
  });
  socket.on('game:start', (payload = {}, cb = () => {}) => {
    const room = roomOf(socket, payload.code);
    if (!room) return cb({ok:false,error:'Oda üyeliği doğrulanamadı.'});
    if (room.hostId !== socket.id) return cb({ok:false,error:'Oyunu yalnızca oda sahibi başlatabilir.'});
    if (room.status !== 'lobby' && room.status !== 'finished') return cb({ok:false,error:'Oyun zaten devam ediyor.'});
    const activeCount=[...room.players.values()].filter(p=>p.connected).length;
    if(room.settings.gameType==='okey'){if(activeCount!==4)return cb({ok:false,error:'Klasik Okey için tam 4 oyuncu gerekli.'});try{startOkey(room);cb({ok:true});return;}catch(e){return cb({ok:false,error:e.message});}}
    if (activeCount < 2) return cb({ok:false,error:'Başlamak için en az 2 oyuncu gerekli.'});
    clearTimeout(room.timer); clearTimeout(room.nextTimer);
    room.round = 1; room.drawerIndex = 0;
    for (const player of room.players.values()) player.score = 0;
    addMessage(room, {system:'Yeni oyun başladı! İyi eğlenceler.'});
    pickDrawer(room); cb({ok:true});
  });
  socket.on('mini:answer',(payload={},cb=()=>{})=>{
    const room=roomOf(socket,payload.code); const player=room?.players.get(socket.id);
    if(!room||!player||room.settings.gameType==='doodle'||room.status!=='playing'||!room.miniCurrent)return cb({ok:false,error:'Şu anda cevap kabul edilmiyor.'});
    const answer=String(payload.answer||'').trim().slice(0,100);
    if(!answer)return cb({ok:false,error:'Önce bir cevap yaz.'});
    if(normAnswer(answer)===normAnswer(room.miniCurrent.answer)){
      const remaining=Math.max(0,(room.endsAt-Date.now())/(room.settings.duration*1000));
      const points=Math.round(150+remaining*350); player.score+=points;
      addMessage(room,{id:socket.id,name:player.name,text:`Doğru cevap! +${points} puan 🎉`,correct:true});
      cb({ok:true,message:`Doğru! +${points} puan`}); finishMiniRound(room,`${player.name} doğru cevapladı! Cevap: ${room.miniCurrent.answer}`);
    } else { cb({ok:true,message:'Cevabın alındı; tekrar deneyebilirsin.'}); addMessage(room,{id:socket.id,name:player.name,text:'Bir cevap denedi.',guess:true}); }
  });
  socket.on('okey:draw',(payload={},cb=()=>{})=>{const room=roomOf(socket,payload.code);const st=room?.okey;if(!room||room.settings.gameType!=='okey'||room.status!=='playing'||!st)return cb({ok:false,error:'Okey masası bulunamadı.'});if(room.playersOrder[st.turn]!==socket.id||st.phase!=='draw')return cb({ok:false,error:'Sıra sende değil veya önceki hamle tamamlanmadı.'});let tile;if(payload.from==='discard'){tile=st.discard.pop();if(!tile)return cb({ok:false,error:'Atılan taş yok.'});}else tile=st.wall.pop();if(!tile)return cb({ok:false,error:'Ortadaki taşlar bitti.'});st.hands[socket.id].push(tile);st.hands[socket.id]=sortTiles(st.hands[socket.id]);st.phase='discard';st.drawnBy=socket.id;emitOkeyState(room);cb({ok:true});});
  socket.on('okey:discard',(payload={},cb=()=>{})=>{const room=roomOf(socket,payload.code);const st=room?.okey;if(!room||room.settings.gameType!=='okey'||room.status!=='playing'||!st)return cb({ok:false,error:'Okey masası bulunamadı.'});if(room.playersOrder[st.turn]!==socket.id||st.phase!=='discard'||st.drawnBy!==socket.id)return cb({ok:false,error:'Önce taş çekmelisin.'});const hand=st.hands[socket.id];const index=hand.findIndex(t=>t.id===payload.tileId);if(index<0)return cb({ok:false,error:'Bu taş elinde yok.'});const [tile]=hand.splice(index,1);st.discard.push(tile);if(isWinningHand(hand,st.joker)){room.status='finished';io.to(room.code).emit('okey:winner',{code:room.code,winnerId:socket.id,winnerName:room.players.get(socket.id)?.name});emitRoom(room);return cb({ok:true,winner:true});}st.turn=(st.turn+1)%4;st.phase='draw';st.drawnBy=null;emitOkeyState(room);emitRoom(room);cb({ok:true});});
  socket.on('draw:stroke', (payload = {}) => {
    const room = roomOf(socket, payload.code); const stroke = payload.stroke;
    if (!room || room.status !== 'playing' || room.drawerId !== socket.id) return;
    if (!stroke || !Array.isArray(stroke.points) || stroke.points.length < 1 || stroke.points.length > 300) return;
    const color = /^#[0-9a-f]{6}$/i.test(stroke.color) ? stroke.color : '#202033';
    const size = Math.min(40, Math.max(1, Number(stroke.size) || 5));
    const points = stroke.points.slice(0,300).map(p => ({x:Math.min(1,Math.max(0,Number(p.x)||0)),y:Math.min(1,Math.max(0,Number(p.y)||0))}));
    const safeStroke = {color,size,points};
    room.strokes.push(safeStroke);
    if (room.strokes.length > 4000) room.strokes.splice(0, room.strokes.length - 4000);
    socket.to(room.code).emit('draw:stroke', {code:room.code,stroke:safeStroke});
  });
  socket.on('draw:sync', payload => {
    const room = roomOf(socket, payload?.code);
    if (!room) return;
    socket.emit('draw:sync', {code:room.code,strokes:room.strokes.slice(-4000)});
  });
  socket.on('draw:clear', payload => {
    const room = roomOf(socket, payload?.code);
    if (!room || room.status !== 'playing' || room.drawerId !== socket.id) return;
    room.strokes = []; io.to(room.code).emit('draw:clear', {code:room.code});
  });
  socket.on('chat:message', (payload = {}) => {
    const room = roomOf(socket, payload.code); const player = room?.players.get(socket.id);
    if (!room || !player || room.status === 'finished') return;
    const now = Date.now(); if (now - socket.data.lastChatAt < 450) return;
    socket.data.lastChatAt = now;
    const value = String(payload.message || '').replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f]/g,'').trim().slice(0,100);
    if (!value) return;
    if (room.settings.gameType === 'doodle' && room.status === 'playing' && socket.id !== room.drawerId && normalize(value) === normalize(room.word)) {
      const remaining = Math.max(0, (room.endsAt - now) / (room.settings.duration * 1000));
      player.score += Math.round(500 + remaining * 500);
      const drawer = room.players.get(room.drawerId); if (drawer) drawer.score += 150;
      addMessage(room, {id:socket.id,name:player.name,text:'Doğru tahmin etti! 🎉',correct:true});
      finishRound(room, socket.id); emitRoom(room);
    } else {
      addMessage(room, {id:socket.id,name:player.name,text:value,guess:room.status === 'playing'});
    }
  });
  socket.on('disconnect', () => {
    const room = rooms.get(socket.data.roomCode);
    if (!room) return;
    const player = room.players.get(socket.id);
    if (!player) return;
    room.players.delete(socket.id);
    if (room.hostId === socket.id) room.hostId = room.players.keys().next().value || null;
    addMessage(room, {system:`${player.name} bağlantıyı kaybetti.`});
    if (!room.players.size) return cleanupRoom(room);
    if (room.status === 'playing' && room.drawerId === socket.id) finishRound(room, null);
    emitRoom(room);
  });
});

app.get('/health', (_, res) => res.json({ok:true,service:'Doodle Party',rooms:rooms.size,uptime:Math.round(process.uptime())}));
const dist = path.resolve(__dirname, '../dist');
app.use(express.static(dist));
app.get('*', (req,res) => res.sendFile(path.join(dist,'index.html')));
const port = process.env.PORT || 3001;
server.listen(port, () => console.log(`Doodle Party listening on ${port}`));
