import React, { useEffect, useRef, useState } from 'react';
import { io } from 'socket.io-client';
import { Palette, Users, Trophy, Sparkles, Plus, DoorOpen, Copy, Send, Eraser, RotateCcw, Clock3, Crown, Wifi, WifiOff, Home, Bot, ArrowLeft, Volume2, Smile } from 'lucide-react';

const AVATARS = ['🦊','🐸','🐼','🐯','🐸','🐙','🦄','🐵','🐻','🐧'];
const CHAT_EMOJIS = ['😀','😂','🤣','😊','😍','😎','🥳','🤔','😭','😡','👍','👎','👏','❤️','🔥','🎉','✨','💜','🎨','✏️'];
const COLORS = ['#202033','#ffffff','#f43f5e','#fb923c','#facc15','#4ade80','#22d3ee','#3b82f6','#8b5cf6','#ec4899','#a3e635','#92400e'];
const socket = io({ autoConnect:true });

export default function App() {
  const [screen,setScreen] = useState('home');
  const [name,setName] = useState(localStorage.getItem('dp-name') || 'Misafir');
  const [avatar,setAvatar] = useState('🦊');
  const [code,setCode] = useState(new URLSearchParams(window.location.search).get('room') || '');
  const [settings,setSettings] = useState({duration:90,rounds:5,maxPlayers:12,categories:['Karışık'],difficulty:'Orta',customWords:[]});
  const [room,setRoom] = useState(null);
  const [myId,setMyId] = useState(socket.id);
  const [messages,setMessages] = useState([]);
  const [guess,setGuess] = useState('');
  const [emojiOpen,setEmojiOpen] = useState(false);
  const [word,setWord] = useState('');
  const [drawerId,setDrawerId] = useState(null);
  const [round,setRound] = useState(0);
  const [duration,setDuration] = useState(80);
  const [seconds,setSeconds] = useState(80);
  const [selectedColor,setSelectedColor] = useState('#202033');
  const [brush,setBrush] = useState(7);
  const [isEraser,setIsEraser] = useState(false);
  const [botMode,setBotMode] = useState(false);
  const [userDrawsBot,setUserDrawsBot] = useState(false);
  const [botAnswer,setBotAnswer] = useState('');
  const [botEmoji,setBotEmoji] = useState('🤖');
  const [botHint,setBotHint] = useState('');
  const botTimerRef = useRef(null);
  const [notice,setNotice] = useState('');
  const [scores,setScores] = useState([]);
  const canvasRef = useRef(null);
  const ctxRef = useRef(null);
  const drawing = useRef(false);
  const currentStroke = useRef(null);
  const chatEnd = useRef(null);
  const roomRef = useRef(null);
  useEffect(()=>{roomRef.current=room;},[room]);

  const isDrawer = (drawerId === myId && !botMode) || (botMode && userDrawsBot);
  const isHost = room?.hostId === myId;
  const me = room?.players?.find(p=>p.id===myId);

  useEffect(()=>{
    const onConnect=()=>setMyId(socket.id);
    socket.on('connect',onConnect);
    socket.on('room:update',r=>{if(roomRef.current?.code===r.code){setRoom(r);if(Array.isArray(r.messages))setMessages(r.messages);}});
    socket.on('round:start',d=>{if(roomRef.current?.code!==d.code)return;setDrawerId(d.drawerId);setRound(d.round);setDuration(d.duration);setSeconds(d.duration);setWord('');setMessages(m=>[...m,{system:`Tur ${d.round}/${d.maxRounds} başladı!`}]);});
    socket.on('round:word',d=>{if(roomRef.current?.code===d.code)setWord(d.word);});
    socket.on('draw:stroke',d=>{if(roomRef.current?.code===d.code)drawStroke(d.stroke,false);});
    socket.on('draw:clear',d=>{if(roomRef.current?.code===d.code)clearCanvas();});
    socket.on('chat:message',m=>{if(roomRef.current?.code===m.code)setMessages(old=>[...old,m]);});
    socket.on('round:end',d=>{if(roomRef.current?.code!==d.code)return;setScores(d.players);setWord('');setMessages(m=>[...m,{system:`Kelime: ${d.answer}. Tur tamamlandı!`}]);});
    socket.on('game:over',d=>{if(roomRef.current?.code===d.code)setScreen('result');});
    return ()=>{socket.off('connect',onConnect);socket.off('room:update');socket.off('round:start');socket.off('round:word');socket.off('draw:stroke');socket.off('draw:clear');socket.off('chat:message');socket.off('round:end');socket.off('game:over');};
  },[myId]);
  useEffect(()=>{if(screen==='game' && !botMode){const t=setInterval(()=>setSeconds(Math.max(0,Math.ceil((room?.endsAt-Date.now())/1000)||seconds-1)),500);return()=>clearInterval(t);}},[screen,room?.endsAt,botMode]);
  useEffect(()=>{if(screen!=='game'||!botMode)return;botTimerRef.current=setInterval(()=>setSeconds(v=>Math.max(0,v-1)),1000);return()=>clearInterval(botTimerRef.current);},[screen,botMode]);
  useEffect(()=>{if(!botMode||screen!=='game')return;if(seconds===0){setMessages(m=>[...m,{system:`Süre doldu! Kelime: ${botAnswer}.`}]);setScores([{name:name,score:0},{name:'Doodle Bot',score:250}]);setTimeout(()=>setScreen('result'),1400);}else if(seconds===60||seconds===40||seconds===20){const shown=botAnswer.slice(0,Math.max(1,Math.ceil((80-seconds)/20)));setBotHint(shown+' _'.repeat(Math.max(0,botAnswer.length-shown.length)));setMessages(m=>[...m,{name:'Doodle Bot',text:`İpucu: ${shown}... (${botAnswer.length} harf)`}]);}},[seconds,botMode,screen,botAnswer,name]);
  useEffect(()=>{if(screen!=='game'||!botMode||userDrawsBot||!botEmoji)return;const t=setTimeout(()=>{initCanvas();drawBotIllustration(botEmoji);},500);return()=>clearTimeout(t);},[screen,botMode,userDrawsBot,botEmoji]);
  useEffect(()=>{chatEnd.current?.scrollIntoView({behavior:'smooth'});},[messages]);
  useEffect(()=>{if(screen==='game') initCanvas();},[screen]);
  useEffect(()=>{const resize=()=>{if(screen==='game') initCanvas();};window.addEventListener('resize',resize);return()=>window.removeEventListener('resize',resize);},[screen]);

  function initCanvas(){
    const c=canvasRef.current;if(!c)return;
    const rect=c.getBoundingClientRect(),dpr=window.devicePixelRatio||1;
    const old=document.createElement('canvas');old.width=c.width;old.height=c.height;old.getContext('2d').drawImage(c,0,0);
    c.width=rect.width*dpr;c.height=rect.height*dpr;
    const ctx=c.getContext('2d');ctx.scale(dpr,dpr);ctx.lineCap='round';ctx.lineJoin='round';ctx.fillStyle='#fff';ctx.fillRect(0,0,rect.width,rect.height);
    if(old.width&&old.height)ctx.drawImage(old,0,0,old.width,old.height,0,0,rect.width,rect.height);
    ctxRef.current=ctx;
  }
  function drawStroke(stroke,send=true){
    const c=canvasRef.current,ctx=ctxRef.current;if(!c||!ctx||!stroke.points?.length)return;
    const rect=c.getBoundingClientRect();ctx.beginPath();ctx.strokeStyle=stroke.color;ctx.lineWidth=stroke.size;ctx.moveTo(stroke.points[0].x*rect.width,stroke.points[0].y*rect.height);
    stroke.points.slice(1).forEach(p=>ctx.lineTo(p.x*rect.width,p.y*rect.height));ctx.stroke();
    if(send&&room)socket.emit('draw:stroke',{code:room.code,stroke});
  }
  function point(e){const r=canvasRef.current.getBoundingClientRect();return{x:(e.clientX-r.left)/r.width,y:(e.clientY-r.top)/r.height};}
  function startDraw(e){if(!isDrawer)return;e.preventDefault();drawing.current=true;canvasRef.current.setPointerCapture(e.pointerId);currentStroke.current={color:isEraser?'#ffffff':selectedColor,size:isEraser?24:brush,points:[point(e)]};}
  function moveDraw(e){if(!drawing.current)return;currentStroke.current.points.push(point(e));drawStroke({ ...currentStroke.current,points:currentStroke.current.points.slice(-2)},true);}
  function endDraw(){if(!drawing.current)return;drawing.current=false;currentStroke.current=null;}
  function clearCanvas(){const c=canvasRef.current;if(!c)return;const r=c.getBoundingClientRect();ctxRef.current?.clearRect(0,0,r.width,r.height);ctxRef.current.fillStyle='#fff';ctxRef.current?.fillRect(0,0,r.width,r.height);}
  function clearBoard(){clearCanvas();if(room)socket.emit('draw:clear',{code:room.code});}
  function createRoom(){localStorage.setItem('dp-name',name);socket.emit('room:create',{name,avatar,settings},res=>{if(res.ok){roomRef.current=res.room;setRoom(res.room);setMessages(res.room.messages||[]);setScreen('lobby');}else setNotice(res.error);});}
  function joinRoom(){localStorage.setItem('dp-name',name);socket.emit('room:join',{code:code.toUpperCase(),name,avatar},res=>{if(res.ok){roomRef.current=res.room;setRoom(res.room);setMessages(res.room.messages||[]);setScreen('lobby');window.history.replaceState({},'',`?room=${res.room.code}`);}else setNotice(res.error);});}
  function startOnline(){socket.emit('game:start',{code:room.code},res=>{if(res.ok){setMessages([]);setScreen('game');}else setNotice(res.error);});}
  function sendGuess(e){e.preventDefault();if(!guess.trim())return;socket.emit('chat:message',{code:room?.code,message:guess});setGuess('');setEmojiOpen(false);}
  function addChatEmoji(value){setGuess(v=>v+value);setEmojiOpen(false);}
  async function copyCode(){const invite=`${window.location.origin}${window.location.pathname}?room=${room?.code||''}`;try{if(navigator.clipboard?.writeText)await navigator.clipboard.writeText(invite);else{const field=document.createElement('textarea');field.value=invite;document.body.appendChild(field);field.select();document.execCommand('copy');field.remove();}setNotice('Davet bağlantısı kopyalandı!');}catch{setNotice(`Davet bağlantısı: ${invite}`);}setTimeout(()=>setNotice(''),3500);}
  function drawBotIllustration(emoji){const c=canvasRef.current;if(!c)return;const r=c.getBoundingClientRect(),ctx=c.getContext('2d');if(!ctx)return;const dpr=window.devicePixelRatio||1;c.width=Math.max(1,Math.round(r.width*dpr));c.height=Math.max(1,Math.round(r.height*dpr));ctx.setTransform(dpr,0,0,dpr,0,0);ctx.fillStyle='#fff';ctx.fillRect(0,0,r.width,r.height);ctx.save();ctx.globalAlpha=.12;ctx.fillStyle='#8b5cf6';for(let i=0;i<18;i++){const x=24+(i*83)%(Math.max(1,r.width-48)),y=30+(i*57)%(Math.max(1,r.height-60));ctx.beginPath();ctx.arc(x,y,3+(i%3)*2,0,Math.PI*2);ctx.fill();}ctx.restore();ctx.textAlign='center';ctx.textBaseline='middle';ctx.font=`${Math.min(190,Math.max(100,r.height*.43))}px "Apple Color Emoji","Segoe UI Emoji",sans-serif`;ctx.fillText(emoji,r.width/2,r.height/2);ctx.fillStyle='#8b5cf6';ctx.font='600 13px Inter, sans-serif';ctx.fillText('Doodle Bot çiziyor…',r.width/2,r.height*.82);}
  function startBot(){const choices=[['kedi','🐱'],['güneş','☀️'],['pizza','🍕'],['roket','🚀'],['araba','🚗'],['çiçek','🌸'],['balık','🐟'],['ev','🏠'],['ağaç','🌳'],['dondurma','🍦'],['uçak','✈️'],['kelebek','🦋'],['şemsiye','☂️'],['muz','🍌'],['kaplumbağa','🐢']];const picked=choices[Math.floor(Math.random()*choices.length)];setBotMode(true);setUserDrawsBot(false);setBotAnswer(picked[0]);setBotEmoji(picked[1]);setBotHint('');setScreen('game');setRound(1);setSeconds(80);setDuration(80);setDrawerId('bot');setWord('');setGuess('');setScores([{name:name,score:0},{name:'Doodle Bot',score:0}]);setMessages([{system:'Bot meydan okuması başladı! Doodle Bot çiziyor; kelimeyi tahmin et.'}]);}
  function switchBotTurn(){if(!botMode)return;setUserDrawsBot(v=>{const next=!v;if(next){setWord(botAnswer);setMessages(m=>[...m,{system:'Şimdi sen çiziyorsun! Kelimeyi tuvalde çiz. Kalem ve renk araçları açıldı.'}]);setTimeout(()=>clearCanvas(),0);}else{setWord('');setMessages(m=>[...m,{system:'Doodle Bot yeniden çiziyor. Kelimeyi tahmin et!'}]);setTimeout(()=>drawBotIllustration(botEmoji),350);}return next;});}
  function finishUserDrawing(){setMessages(m=>[...m,{name:'Doodle Bot',text:'Çizimini gördüm! Bu turda çizim modu deneme amaçlı; gerçek görsel tanıma henüz bağlı değil.'}]);}
  function botGuess(e){e.preventDefault();if(botMode&&userDrawsBot)return;const raw=guess.trim();const value=raw.toLocaleLowerCase('tr').replace(/[\s\p{P}]/gu,'');if(!value)return;setMessages(m=>[...m,{name:'Sen',text:raw}]);setGuess('');const answer=botAnswer.toLocaleLowerCase('tr').replace(/[\s\p{P}]/gu,'');if(value===answer){const earned=Math.max(100,Math.round(500*(seconds/80)));setMessages(m=>[...m,{system:`Harika! Doğru tahmin: ${botAnswer}. +${earned} puan 🎉`}]);setScores([{name:name,score:earned},{name:'Doodle Bot',score:0}]);clearInterval(botTimerRef.current);setTimeout(()=>setScreen('result'),1200);}else{setMessages(m=>[...m,{name:'Doodle Bot',text:value.length>2?'Güzel deneme! Çizime biraz daha dikkat et 😉':'Biraz daha düşün!'}]);}}
  function backHome(){clearInterval(botTimerRef.current);if(room?.code)socket.emit('room:leave',{code:room.code});setBotMode(false);setUserDrawsBot(false);setRoom(null);roomRef.current=null;setMessages([]);setWord('');setScreen('home');window.history.replaceState({},'',window.location.pathname);}
  const timerPct=Math.max(0,seconds/duration*100);

  if(screen==='home') return <main className="app-shell">
    <nav className="topbar"><div className="brand"><span className="brand-icon"><Palette size={22}/></span><span>DOODLE<span className="brand-accent"> PARTY</span></span></div><div className="nav-right"><span className="online-pill"><i/> Eğlence başlasın</span><button className="icon-btn" title="Ses ayarları"><Volume2 size={18}/></button></div></nav>
    <section className="hero">
      <div className="hero-copy"><div className="eyebrow"><Sparkles size={15}/> ÇİZ • TAHMİN ET • KAHKAHA AT</div><h1>Hayal et.<br/><span>Çiz ve kazan!</span></h1><p>Arkadaşlarınla çizim düellosuna katıl. Kelimeyi çiz, en hızlı tahmini yap ve partinin yıldızı ol!</p>
        <div className="hero-stats"><div><strong>12</strong><small>Oyuncuya kadar</small></div><div><strong>∞</strong><small>Eğlence</small></div><div><strong>80s</strong><small>Her tur</small></div></div>
      </div>
      <div className="hero-art"><div className="art-sun">✦</div><div className="floating-note note-one">✏️</div><div className="floating-note note-two">⭐</div><div className="doodle-card"><div className="doodle-cloud">☁️</div><div className="doodle-rainbow">🌈</div><div className="doodle-character">🦊</div><div className="doodle-caption">LET'S DOODLE!</div></div><div className="art-spark s1">✦</div><div className="art-spark s2">✧</div></div>
    </section>
    <section className="entry-grid">
      <div className="panel create-panel"><div className="panel-icon purple"><Plus size={23}/></div><h2>Yeni oda oluştur</h2><p>Kendi partini başlat, arkadaşlarını davet et.</p><label>OYUNCU ADIN</label><input value={name} maxLength={18} onChange={e=>setName(e.target.value)} placeholder="Adını yaz..."/><div className="avatar-row"><span>AVATARINI SEÇ</span>{AVATARS.slice(0,7).map(a=><button key={a} className={avatar===a?'avatar selected':'avatar'} onClick={()=>setAvatar(a)}>{a}</button>)}</div><div className="room-settings"><div className="settings-heading"><div><span className="settings-kicker">PARTİNİ KİŞİSELLEŞTİR</span><label>Oda ayarları</label></div><span className="settings-spark">✦</span></div><div className="settings-grid"><label className="setting-field"><span>Tur süresi</span><select value={settings.duration} onChange={e=>setSettings(v=>({...v,duration:+e.target.value}))}><option value="30">30 saniye</option><option value="45">45 saniye</option><option value="60">60 saniye</option><option value="80">80 saniye</option><option value="90">90 saniye</option><option value="120">120 saniye</option><option value="180">180 saniye</option></select></label><label className="setting-field"><span>Tur sayısı</span><select value={settings.rounds} onChange={e=>setSettings(v=>({...v,rounds:+e.target.value}))}>{Array.from({length:18},(_,i)=>i+3).map(n=><option key={n} value={n}>{n} tur</option>)}</select></label><label className="setting-field"><span>Oyuncu sınırı</span><select value={settings.maxPlayers} onChange={e=>setSettings(v=>({...v,maxPlayers:+e.target.value}))}>{Array.from({length:11},(_,i)=>i+2).map(n=><option key={n} value={n}>{n} oyuncu</option>)}</select></label><label className="setting-field"><span>Zorluk</span><select value={settings.difficulty} onChange={e=>setSettings(v=>({...v,difficulty:e.target.value}))}><option>Kolay</option><option>Orta</option><option>Zor</option></select></label></div><div className="category-head"><span>Kelime kategorileri</span><small>Birden fazla seçebilirsin</small></div><div className="category-options">{["Karışık","Meyveler","Yiyecekler","Hayvanlar","Eşyalar","Taşıtlar","Meslekler"].map(c=><button type="button" key={c} className={settings.categories.includes(c)?'category-chip active':'category-chip'} onClick={()=>setSettings(v=>({...v,categories:c==='Karışık'?['Karışık']:(v.categories.includes(c)?v.categories.filter(x=>x!==c).filter(x=>x!=='Karışık'):[...v.categories.filter(x=>x!=='Karışık'),c])}))}>{settings.categories.includes(c)&&<span>✓</span>}{c}</button>)}</div><label className="setting-field custom-word-field"><span>Özel kelimeler <small>(isteğe bağlı)</small></span><input placeholder="Örn: uzay gemisi, dondurma, gitar" onChange={e=>setSettings(v=>({...v,customWords:e.target.value.split(",").map(w=>w.trim()).filter(Boolean)}))}/></label></div><button className="primary-btn" onClick={createRoom}>Oda oluştur <Plus size={18}/></button></div>
      <div className="panel join-panel"><div className="panel-icon orange"><DoorOpen size={23}/></div><h2>Bir odaya katıl</h2><p>Arkadaşının gönderdiği oda kodunu gir.</p><label>ODA KODU</label><input className="code-input" value={code} maxLength={6} onChange={e=>setCode(e.target.value.toUpperCase())} placeholder="ÖRN. A8K2QX"/><div className="join-spacer"/><button className="secondary-btn" onClick={joinRoom} disabled={code.length<4}>Odaya katıl <ArrowLeft size={18}/></button></div>
      <div className="panel bot-panel"><div className="panel-icon green"><Bot size={23}/></div><h2>Bot ile oyna</h2><p>Tek başınaysan sorun değil. Doodle Bot seni bekliyor.</p><div className="bot-visual"><span>🤖</span><div><b>Doodle Bot</b><small>Her zaman oyuna hazır</small></div><span className="bot-online">●</span></div><button className="dark-btn" onClick={startBot}>Meydan okumayı başlat <Sparkles size={17}/></button></div>
    </section>
    <footer><span>© 2026 Doodle Party</span><span>Birlikte çizmek daha eğlenceli ✨</span><span>Made for fun</span></footer>
    {notice&&<div className="toast">{notice}</div>}
  </main>;

  if(screen==='lobby') return <main className="app-shell"><nav className="topbar"><button className="back-btn" onClick={backHome}><ArrowLeft size={18}/> Ana sayfa</button><div className="brand"><span className="brand-icon"><Palette size={20}/></span> DOODLE<span className="brand-accent"> PARTY</span></div><span className="online-pill"><i/> Oda lobisi</span></nav><section className="lobby-wrap"><div className="lobby-heading"><div className="eyebrow">PARTİYE HOŞ GELDİN</div><h1>Oyuncular hazır mı?</h1><p>Arkadaşlarını davet et ve çizim partisini başlat.</p></div><div className="lobby-card"><div className="room-code"><div><small>ODA KODUN</small><strong>{room?.code}</strong></div><button className="copy-btn" onClick={copyCode}><Copy size={17}/> Davet linkini kopyala</button></div><div className="players-head"><h3><Users size={19}/> Oyuncular <span>{room?.players?.length||0}/{room?.settings?.maxPlayers||12}</span></h3><span className="waiting">● Bekleniyor</span></div><div className="players-grid">{room?.players?.map((p,i)=><div className="player-card" key={p.id}><div className="player-avatar">{p.avatar}</div><div><b>{p.name}</b><small>{p.id===room.hostId?'👑 Oda sahibi':'Oyuncu'}</small></div>{p.id===room.hostId&&<Crown className="crown" size={18}/>}</div>)}</div><div className="lobby-chat"><div className="lobby-chat-title"><div><span className="chat-dot"/><h3>Bu odaya özel sohbet</h3></div><div className="lobby-chat-actions"><small>Yalnızca bu odadakiler görür</small><button type="button" className="chat-invite-btn" onClick={copyCode}><Copy size={14}/> Davet linki</button></div></div><div className="lobby-chat-messages">{messages.map((m,i)=><div key={i} className={m.system?'lobby-system-message':'lobby-user-message'}>{m.system||<><b>{m.name||'Oyuncu'}</b><span>{m.text}</span></>}</div>)}</div><div className="chat-compose-wrap">{emojiOpen&&<div className="emoji-picker" role="group" aria-label="Emoji seç">{CHAT_EMOJIS.map(em=><button type="button" key={em} onClick={()=>addChatEmoji(em)}>{em}</button>)}</div>}<form onSubmit={sendGuess}><button type="button" className="emoji-toggle" aria-label="Emoji ekle" title="Emoji ekle" onClick={()=>setEmojiOpen(v=>!v)}><Smile size={18}/></button><input value={guess} onChange={e=>setGuess(e.target.value)} placeholder="Odadakilere mesaj yaz..." maxLength={100}/><button type="submit" aria-label="Mesaj gönder"><Send size={16}/></button></form></div></div><div className="lobby-bottom"><span><Wifi size={16}/> Arkadaşların bu kodla katılabilir.</span><button className="primary-btn" onClick={startOnline} disabled={!isHost||room?.players?.length<2}>{isHost?'Oyunu başlat':'Oda sahibini bekle'} <Sparkles size={18}/></button></div></div></section>{notice&&<div className="toast">{notice}</div>}</main>;

  if(screen==='game') return <main className="game-shell"><header className="game-top"><button className="back-btn" onClick={backHome}><ArrowLeft size={17}/></button><div className="brand"><span className="brand-icon"><Palette size={18}/></span> DOODLE<span className="brand-accent"> PARTY</span></div><div className="round-pill">TUR {round||1}/{room?.settings?.rounds||5}</div><div className="timer"><Clock3 size={17}/><div className="timer-track"><i style={{width:`${timerPct}%`}}/></div><b>{seconds}s</b></div></header><div className="game-layout"><aside className="score-panel"><h3><Trophy size={18}/> Sıralama</h3>{(room?.players||scores).slice().sort((a,b)=>b.score-a.score).map((p,i)=><div className="score-row" key={p.id||p.name}><span className="rank">{i+1}</span><span className="score-avatar">{p.avatar||'🤖'}</span><span className="score-name">{p.name}</span><b>{p.score}</b></div>)}</aside><section className="play-area"><div className="word-banner">{isDrawer?<><span>ÇİZECEĞİN KELİME</span><strong>{word||'••••••'}</strong></>:<><span>ÇİZİLEN KELİME</span><strong>{botMode?(botHint||`${botAnswer.length} harfli kelime`):(word?word.split('').map(()=> '_ ').join(''):`${room?.wordLength||5} harfli kelime`)}</strong></>}</div><div className="canvas-wrap"><div className="canvas-tools"><div className="tool-label"><span className={isDrawer?'your-turn':''}>{botMode?(userDrawsBot?'✏️ Şimdi sen çiziyorsun':'🤖 Doodle Bot çiziyor'):(isDrawer?'✏️ Sen çiziyorsun':'👀 Tahmin zamanı')}</span></div><div className="canvas-tool-right">{botMode&&<button className="bot-turn-toggle" onClick={switchBotTurn}>{userDrawsBot?'Bot çizsin':'Ben çizeyim'}</button>}{isDrawer&&<div className="tool-actions"><button onClick={()=>setIsEraser(false)} className={!isEraser?'tool-active':''} title="Kalem"><Palette size={17}/></button><button onClick={()=>setIsEraser(true)} className={isEraser?'tool-active':''} title="Silgi"><Eraser size={17}/></button><button onClick={clearBoard} title="Temizle"><RotateCcw size={17}/></button><input type="range" min="2" max="22" value={brush} onChange={e=>setBrush(+e.target.value)} aria-label="Fırça kalınlığı"/></div>}</div></div><canvas ref={canvasRef} className={isDrawer?'drawing-canvas can-draw':'drawing-canvas'} onPointerDown={startDraw} onPointerMove={moveDraw} onPointerUp={endDraw} onPointerCancel={endDraw}/>{isDrawer&&<div className="color-palette">{COLORS.map(c=><button key={c} style={{background:c}} className={selectedColor===c?'color-selected':''} onClick={()=>{setSelectedColor(c);setIsEraser(false)}}/>)}</div>}</div></section><aside className="chat-panel"><h3><span className="chat-dot"/> Parti sohbeti</h3><div className="chat-messages">{messages.map((m,i)=><div key={i} className={m.system?'system-message':m.correct?'correct-message':'chat-message'}>{m.system||<><b>{m.name||'Oyuncu'}:</b> {m.text}</>}</div>)}<div ref={chatEnd}/></div><div className="chat-compose-wrap game-chat-compose">{emojiOpen&&<div className="emoji-picker" role="group" aria-label="Emoji seç">{CHAT_EMOJIS.map(em=><button type="button" key={em} onClick={()=>addChatEmoji(em)}>{em}</button>)}</div>}<form className="chat-form" onSubmit={botMode?botGuess:sendGuess}><button type="button" className="emoji-toggle" aria-label="Emoji ekle" title="Emoji ekle" onClick={()=>setEmojiOpen(v=>!v)} disabled={botMode&&userDrawsBot}><Smile size={17}/></button><input value={guess} onChange={e=>setGuess(e.target.value)} placeholder={botMode&&userDrawsBot?"Çizimini tamamla...":"Tahminini yaz..."} maxLength={100} disabled={botMode&&userDrawsBot}/><button type="submit" disabled={botMode&&userDrawsBot}><Send size={17}/></button></form></div><div className="chat-hint">{botMode&&userDrawsBot?'🎨 Çizimini bitirdiğinde Bot yanıt verecek.':'💡 Doğru tahmini ilk yapan daha çok puan kazanır.'}</div>{botMode&&userDrawsBot&&<button className="finish-drawing-btn" onClick={finishUserDrawing}>Çizimi bitir</button>}</aside></div>{notice&&<div className="toast">{notice}</div>}</main>;

  return <main className="app-shell result-screen"><div className="result-card"><div className="result-confetti">🎉 ✨ 🏆 ✨ 🎉</div><div className="eyebrow">PARTİ TAMAMLANDI</div><h1>Harika oynadınız!</h1><p>Bir sonraki çizim partisine hazır mısın?</p>{(room?.players||scores).slice().sort((a,b)=>b.score-a.score).map((p,i)=><div className="result-row" key={p.id||p.name}><b>#{i+1}</b><span>{p.avatar||'🎨'}</span><strong>{p.name}</strong><em>{p.score} puan</em></div>)}<button className="primary-btn" onClick={backHome}>Ana sayfaya dön <Home size={18}/></button></div></main>;
}
