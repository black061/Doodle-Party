# Doodle Party

Gartic/Skribbl tarzında, özgün arayüze sahip çevrimiçi çizim ve kelime tahmin oyunu.

## Özellikler
- Socket.IO ile gerçek zamanlı oda, oyuncu ve çizim aktarımı
- Oda koduyla katılma, oda sahibi ve 12 oyuncuya kadar lobi
- Çizim araçları: renk paleti, kalınlık, silgi, temizleme
- Tahmin sohbeti, süre ve puanlama
- Tek oyunculu bot meydan okuması (ilk prototip)
- Responsive arayüz
- Render dağıtım tanımı (`render.yaml`)

## Yerel çalıştırma
Node.js 18 veya üzeri gerekir.

```bash
npm install
npm run dev
```

Vite: http://localhost:5173  
Socket.IO sunucusu: http://localhost:3001

## Render üzerinde yayınlama
1. Bu klasörü GitHub deposuna yükle.
2. Render panelinde **New + → Blueprint** seç.
3. GitHub deposunu bağla ve `render.yaml` dosyasını onayla.
4. Render build ve start komutlarını otomatik kullanır.
5. Yayınlanan HTTPS adresini açıp iki ayrı tarayıcı/cihazla oda oluşturma ve katılmayı test et.

Alternatif olarak Render'da Web Service oluştur:
- Build Command: `npm install && npm run build`
- Start Command: `npm start`
- Runtime: Node

## Önemli teknik notlar
Bu proje çalışan bir başlangıç sürümüdür; oda/çizim/tahmin akışı gerçek Socket.IO sunucusu üzerinden çalışır. Bot modu şu an yerel bir demo mantığıdır; gelişmiş görsel tanıma yapan yapay zekâ değildir. İlk sürümde odalar sunucu belleğinde tutulur; sunucu yeniden başlarsa odalar sıfırlanır. Üretim ölçeği için Redis adaptörü, kalıcı hesap/veri tabanı, hız sınırlama, moderasyon ve reconnect senaryoları eklenmelidir.

## Oyun kuralları
- Çevrimiçi modda en az iki oyuncu gerekir.
- Oda sahibi oyunu başlatır.
- Çizen oyuncunun kelimesi yalnızca kendisine gönderilir.
- Doğru tahmin eden oyuncu puan kazanır ve tur biter.
- Varsayılan oyun 5 tur ve tur başına 80 saniyedir.

## Oda izolasyonu ve yeni oda seçenekleri

- Her Socket.IO bağlantısı aynı anda yalnızca bir oyun odasına bağlı tutulur. Başka odaya geçerken önceki odadan ayrılır.
- Oda güncellemeleri, çizimler, temizleme işlemleri, sohbet ve oyun olayları oda koduyla sınırlandırılır; başka odaların üyelerine gönderilmez.
- Davet bağlantısı `?room=ODA_KODU` biçimindedir. Bağlantıyı açan oyuncu kodu otomatik doldurulmuş şekilde katılabilir.
- Lobi sohbeti yalnızca o odadaki oyunculara görünür ve oda mesaj geçmişi oda belleğinde tutulur.
- Oda oluştururken süre, tur sayısı, oyuncu sınırı, zorluk, birden fazla kelime kategorisi ve özel kelime listesi seçilebilir.

Not: Odalar sunucu belleğinde tutulur. Sunucu yeniden başlatılırsa odalar ve geçici sohbet geçmişleri sıfırlanır. Kalıcı hesap/veritabanı bu sürümde bulunmaz.
