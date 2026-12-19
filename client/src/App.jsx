import React, { useEffect, useRef, useState } from 'react';
import { io } from 'socket.io-client';
import { Palette, Users, Trophy, Sparkles, Plus, DoorOpen, Copy, Send, Eraser, RotateCcw, Clock3, Crown, Wifi, WifiOff, Home, Bot, ArrowLeft, Volume2 } from 'lucide-react';

const AVATARS = ['🦊','🐸','🐼','🐯','🐸','🐙','🦄','🐵','🐻','🐧'];
const CATEGORIES = [{id:'karisik',label:'🎲 Karışık mod'},{id:'meyveler',label:'🍓 Meyveler'},{id:'yiyecekler',label:'🍕 Yiyecekler'},{id:'esyalar',label:'🪑 Eşyalar'},{id:'hayvanlar',label:'🐼 Hayvanlar'},{id:'tasitlar',label:'🚀 Taşıtlar'},{id:'doga',label:'🌈 Doğa'},{id:'meslekler',label:'🧑‍🚒 Meslekler'},{id:'spor',label:'⚽ Spor'},{id:'teknoloji',label:'💻 Teknoloji'},{id:'muzik',label:'🎸 Müzik'},{id:'fantastik',label:'🐉 Fantastik'},{id:'ulkeler',label:'🌍 Ülkeler'}];
const COLORS = ['#202033','#ffffff','#f43f5e','#fb923c','#facc15','#4ade80','#22d3ee','#3b82f6','#8b5cf6','#ec4899','#a3e635','#92400e'];
const socket = io({ autoConnect:true });

export default function App() {
  const [screen,setScreen] = useState('home');
  const [name,setName] = useState(localStorage.getItem('dp-name') || 'Misafir');
  const [avatar,setAvatar] = useState('🦊');
  const [code,setCode] = useState('');
  const [room,setRoom] = useState(null);
  const [myId,setMyId] = useState(socket.id);
  const [messages,setMessages] = useState([]);
  const [guess,setGuess] = useState('');
  const [word,setWord] = useState('');
  const [drawerId,setDrawerId] = useState(null);
  const [round,setRound] = useState(0);
  const [duration,setDuration] = useState(80);
  const [settings,setSettings] = useState({duration:90,maxRounds:5,maxPlayers:12,category:'karisik',difficulty:'orta'});
  const [seconds,setSeconds] = useState(80);
  const [selectedColor,setSelectedColor] = useState('#202033');
  const [brush,setBrush] = useState(7);
  const [isEraser,setIsEraser] = useState(false);
  const [botMode,setBotMode] = useState(false);
  const [botAnswer,setBotAnswer] = useState('');
  const [notice,setNotice] = useState('');
  const [scores,setScores] = useState([]);
  const canvasRef = useRef(null);
  const ctxRef = useRef(null);
  const drawing = useRef(false);
  const currentStroke = useRef(null);
  const chatEnd = useRef(null);
  const inviteHandled = useRef(false);

  const isDrawer = drawerId === myId && !botMode;
  const isHost = room?.hostId === myId;
  const me = room?.players?.find(p=>p.id===myId);

  useEffect(()=>{
    const onConnect=()=>{setMyId(socket.id);const inviteCode=new URLSearchParams(window.location.search).get('room');if(inviteCode&&!inviteHandled.current){inviteHandled.current=true;const savedName=localStorage.getItem('dp-name')||name;socket.emit('room:join',{code:inviteCode,name:savedName,avatar},res=>{if(res.ok){setRoom(res.room);setScreen('lobby');}else setNotice(res.error);});}};
    socket.on('connect',onConnect);
    if(socket.connected) onConnect();
    socket.on('room:update',r=>setRoom(r));
    socket.on('round:start',d=>{setDrawerId(d.drawerId);setRound(d.round);setDuration(d.duration);setSeconds(d.duration);setWord('');setMessages(m=>[...m,{system:`Tur ${d.round}/${d.maxRounds} başladı!`}]);});
    socket.on('round:word',d=>setWord(d.word));
    socket.on('draw:stroke',s=>drawStroke(s,false));
    socket.on('draw:clear',clearCanvas);
    socket.on('chat:message',m=>setMessages(old=>[...old,m]));
    socket.on('round:end',d=>{setScores(d.players);setWord('');setMessages(m=>[...m,{system:`Kelime: ${d.answer}. Tur tamamlandı!`}]);});
    socket.on('game:over',()=>setScreen('result'));
    return ()=>{socket.off('connect',onConnect);socket.off('room:update');socket.off('round:start');socket.off('round:word');socket.off('draw:stroke');socket.off('draw:clear');socket.off('chat:message');socket.off('round:end');socket.off('game:over');};
  },[myId]);
  useEffect(()=>{if(screen==='game' && !botMode){const t=setInterval(()=>setSeconds(Math.max(0,Math.ceil((room?.endsAt-Date.now())/1000)||seconds-1)),500);return()=>clearInterval(t);}},[screen,room?.endsAt,botMode]);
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
  function createRoom(){localStorage.setItem('dp-name',name);socket.emit('room:create',{name,avatar,settings},res=>{if(res.ok){setRoom(res.room);setScreen('lobby');}else setNotice(res.error);});}
  function joinRoom(){localStorage.setItem('dp-name',name);socket.emit('room:join',{code:code.toUpperCase(),name,avatar},res=>{if(res.ok){setRoom(res.room);setScreen('lobby');}else setNotice(res.error);});}
  function startOnline(){socket.emit('game:start',{code:room.code},res=>{if(res.ok){setMessages([]);setScreen('game');}else setNotice(res.error);});}
  function sendGuess(e){e.preventDefault();if(!guess.trim())return;socket.emit('chat:message',{code:room?.code,message:guess});setGuess('');}
  function inviteLink(){return `${window.location.origin}${window.location.pathname}?room=${room?.code||''}`;}
  async function copyInvite(){try{await navigator.clipboard.writeText(inviteLink());setNotice('Davet bağlantısı kopyalandı! Arkadaşına gönderebilirsin.');}catch{setNotice(`Davet bağlantısı: ${inviteLink()}`);}setTimeout(()=>setNotice(''),3500);}
  function copyCode(){navigator.clipboard?.writeText(room?.code||'');setNotice('Oda kodu kopyalandı!');setTimeout(()=>setNotice(''),1800);}
  function startBot(){setBotMode(true);setScreen('game');setRound(1);setSeconds(settings.duration);setDuration(settings.duration);setDrawerId('bot');setWord('');setMessages([{system:'Bot meydan okuması başladı! Bu turda sen tahmin edeceksin.'}]);setBotAnswer('');}
  function botGuess(e){e.preventDefault();const value=guess.trim().toLocaleLowerCase('tr');if(!value)return;setMessages(m=>[...m,{name:'Sen',text:value}]);setGuess('');if(['kedi','güneş','pizza','roket'].some(w=>w===value)){setMessages(m=>[...m,{system:'Harika tahmin! +500 puan 🎉'}]);setScores([{name:name,score:500},{name:'Doodle Bot',score:250}]);setScreen('result');}else if(value.length>2){setMessages(m=>[...m,{name:'Doodle Bot',text:'Güzel deneme! Biraz daha düşün 😉'}]);}}
  function backHome(){setBotMode(false);setRoom(null);setMessages([]);setWord('');setScreen('home');}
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
      <div className="panel create-panel"><div className="panel-icon purple"><Plus size={23}/></div><h2>Yeni oda oluştur</h2><p>Kendi partini başlat, arkadaşlarını davet et.</p><label>OYUNCU ADIN</label><input value={name} maxLength={18} onChange={e=>setName(e.target.value)} placeholder="Adını yaz..."/><div className="avatar-row"><span>AVATARINI SEÇ</span>{AVATARS.slice(0,7).map(a=><button key={a} className={avatar===a?'avatar selected':'avatar'} onClick={()=>setAvatar(a)}>{a}</button>)}</div><div className="room-settings"><div className="settings-title">⚙️ ODA AYARLARI</div><div className="settings-grid"><label>Çizim süresi<select value={settings.duration} onChange={e=>setSettings(v=>({...v,duration:+e.target.value}))}><option value={30}>30 saniye</option><option value={45}>45 saniye</option><option value={60}>60 saniye</option><option value={90}>90 saniye</option><option value={120}>2 dakika</option><option value={180}>3 dakika</option></select></label><label>Tur sayısı<select value={settings.maxRounds} onChange={e=>setSettings(v=>({...v,maxRounds:+e.target.value}))}>{[3,5,7,10,15,20].map(n=><option key={n} value={n}>{n} tur</option>)}</select></label><label>Kategori<select value={settings.category} onChange={e=>setSettings(v=>({...v,category:e.target.value}))}>{CATEGORIES.map(c=><option key={c.id} value={c.id}>{c.label}</option>)}</select></label><label>Kelime zorluğu<select value={settings.difficulty} onChange={e=>setSettings(v=>({...v,difficulty:e.target.value}))}><option value="kolay">Kolay</option><option value="orta">Orta</option><option value="zor">Zor</option></select></label><label>Oyuncu sınırı<select value={settings.maxPlayers} onChange={e=>setSettings(v=>({...v,maxPlayers:+e.target.value}))}>{[2,4,6,8,10,12].map(n=><option key={n} value={n}>{n} oyuncu</option>)}</select></label></div></div><button className="primary-btn" onClick={createRoom}>Oda oluştur <Plus size={18}/></button></div>
      <div className="panel join-panel"><div className="panel-icon orange"><DoorOpen size={23}/></div><h2>Bir odaya katıl</h2><p>Arkadaşının gönderdiği oda kodunu gir.</p><label>ODA KODU</label><input className="code-input" value={code} maxLength={6} onChange={e=>setCode(e.target.value.toUpperCase())} placeholder="ÖRN. A8K2QX"/><div className="join-spacer"/><button className="secondary-btn" onClick={joinRoom} disabled={code.length<4}>Odaya katıl <ArrowLeft size={18}/></button></div>
      <div className="panel bot-panel"><div className="panel-icon green"><Bot size={23}/></div><h2>Bot ile oyna</h2><p>Tek başınaysan sorun değil. Doodle Bot seni bekliyor.</p><div className="bot-visual"><span>🤖</span><div><b>Doodle Bot</b><small>Her zaman oyuna hazır</small></div><span className="bot-online">●</span></div><button className="dark-btn" onClick={startBot}>Meydan okumayı başlat <Sparkles size={17}/></button></div>
    </section>
    <footer><span>© 2026 Doodle Party</span><span>Birlikte çizmek daha eğlenceli ✨</span><span>Made for fun</span></footer>
    {notice&&<div className="toast">{notice}</div>}
  </main>;

  if(screen==='lobby') return <main className="app-shell"><nav className="topbar"><button className="back-btn" onClick={backHome}><ArrowLeft size={18}/> Ana sayfa</button><div className="brand"><span className="brand-icon"><Palette size={20}/></span> DOODLE<span className="brand-accent"> PARTY</span></div><span className="online-pill"><i/> Oda lobisi</span></nav><section className="lobby-wrap"><div className="lobby-heading"><div className="eyebrow">PARTİYE HOŞ GELDİN</div><h1>Oyuncular hazır mı?</h1><p>Arkadaşlarını davet et ve çizim partisini başlat.</p></div><div className="lobby-card"><div className="room-code"><div><small>ODA KODUN</small><strong>{room?.code}</strong></div><button className="copy-btn" onClick={copyCode}><Copy size={17}/> Kodu kopyala</button></div><div className="invite-box"><div><b>🔗 Arkadaşlarını bağlantıyla davet et</b><small>Linke tıklayan arkadaşın doğrudan bu odaya gelir.</small></div><button className="invite-btn" onClick={copyInvite}><Copy size={16}/> Davet linkini kopyala</button></div><div className="room-config-summary"><span>⏱ {room?.duration || settings.duration} sn</span><span>🎯 {room?.maxRounds || settings.maxRounds} tur</span><span>{CATEGORIES.find(c=>c.id===room?.category)?.label || '🎲 Karışık mod'}</span><span>👥 En fazla {room?.maxPlayers || settings.maxPlayers}</span></div><div className="players-head"><h3><Users size={19}/> Oyuncular <span>{room?.players?.length||0}/{room?.maxPlayers||12}</span></h3><span className="waiting">● Bekleniyor</span></div><div className="players-grid">{room?.players?.map((p,i)=><div className="player-card" key={p.id}><div className="player-avatar">{p.avatar}</div><div><b>{p.name}</b><small>{p.id===room.hostId?'👑 Oda sahibi':'Oyuncu'}</small></div>{p.id===room.hostId&&<Crown className="crown" size={18}/>}</div>)}</div><div className="lobby-bottom"><span><Wifi size={16}/> Arkadaşların bu kodla katılabilir.</span><button className="primary-btn" onClick={startOnline} disabled={!isHost||room?.players?.length<2}>{isHost?'Oyunu başlat':'Oda sahibini bekle'} <Sparkles size={18}/></button></div></div></section>{notice&&<div className="toast">{notice}</div>}</main>;

  if(screen==='game') return <main className="game-shell"><header className="game-top"><button className="back-btn" onClick={backHome}><ArrowLeft size={17}/></button><div className="brand"><span className="brand-icon"><Palette size={18}/></span> DOODLE<span className="brand-accent"> PARTY</span></div><div className="round-pill">TUR {round||1}/{room?.maxRounds||settings.maxRounds}</div>{room?.category&&<div className="round-pill category-pill">{CATEGORIES.find(c=>c.id===room.category)?.label||'🎲 Karışık'}</div>}<div className="timer"><Clock3 size={17}/><div className="timer-track"><i style={{width:`${timerPct}%`}}/></div><b>{seconds}s</b></div></header><div className="game-layout"><aside className="score-panel"><h3><Trophy size={18}/> Sıralama</h3>{(room?.players||scores).slice().sort((a,b)=>b.score-a.score).map((p,i)=><div className="score-row" key={p.id||p.name}><span className="rank">{i+1}</span><span className="score-avatar">{p.avatar||'🤖'}</span><span className="score-name">{p.name}</span><b>{p.score}</b></div>)}{botMode&&<div className="score-row"><span className="rank">2</span><span className="score-avatar">🤖</span><span className="score-name">Doodle Bot</span><b>250</b></div>}</aside><section className="play-area"><div className="word-banner">{isDrawer?<><span>ÇİZECEĞİN KELİME</span><strong>{word||'••••••'}</strong></>:<><span>ÇİZİLEN KELİME</span><strong>{word?word.split('').map(()=> '_ ').join(''):`${room?.wordLength||5} harfli kelime`}</strong></>}</div><div className="canvas-wrap"><div className="canvas-tools"><div className="tool-label"><span className={isDrawer?'your-turn':''}>{isDrawer?'✏️ Sen çiziyorsun':'👀 Tahmin zamanı'}</span></div>{isDrawer&&<div className="tool-actions"><button onClick={()=>setIsEraser(false)} className={!isEraser?'tool-active':''} title="Kalem"><Palette size={17}/></button><button onClick={()=>setIsEraser(true)} className={isEraser?'tool-active':''} title="Silgi"><Eraser size={17}/></button><button onClick={clearBoard} title="Temizle"><RotateCcw size={17}/></button><input type="range" min="2" max="22" value={brush} onChange={e=>setBrush(+e.target.value)} aria-label="Fırça kalınlığı"/></div>}</div><canvas ref={canvasRef} className={isDrawer?'drawing-canvas can-draw':'drawing-canvas'} onPointerDown={startDraw} onPointerMove={moveDraw} onPointerUp={endDraw} onPointerCancel={endDraw}/>{isDrawer&&<div className="color-palette">{COLORS.map(c=><button key={c} style={{background:c}} className={selectedColor===c?'color-selected':''} onClick={()=>{setSelectedColor(c);setIsEraser(false)}}/>)}</div>}</div></section><aside className="chat-panel"><h3><span className="chat-dot"/> Parti sohbeti</h3><div className="chat-messages">{messages.map((m,i)=><div key={i} className={m.system?'system-message':m.correct?'correct-message':'chat-message'}>{m.system||<><b>{m.name||'Oyuncu'}:</b> {m.text}</>}</div>)}<div ref={chatEnd}/></div><form className="chat-form" onSubmit={botMode?botGuess:sendGuess}><input value={guess} onChange={e=>setGuess(e.target.value)} placeholder="Tahminini yaz..." maxLength={100}/><button type="submit"><Send size={17}/></button></form><div className="chat-hint">💡 Doğru tahmini ilk yapan daha çok puan kazanır.</div></aside></div>{notice&&<div className="toast">{notice}</div>}</main>;

  return <main className="app-shell result-screen"><div className="result-card"><div className="result-confetti">🎉 ✨ 🏆 ✨ 🎉</div><div className="eyebrow">PARTİ TAMAMLANDI</div><h1>Harika oynadınız!</h1><p>Bir sonraki çizim partisine hazır mısın?</p>{(room?.players||scores).slice().sort((a,b)=>b.score-a.score).map((p,i)=><div className="result-row" key={p.id||p.name}><b>#{i+1}</b><span>{p.avatar||'🎨'}</span><strong>{p.name}</strong><em>{p.score} puan</em></div>)}<button className="primary-btn" onClick={backHome}>Ana sayfaya dön <Home size={18}/></button></div></main>;
}
