# MONOPOLY — Multiplayer Board Game

Game Monopoly multiplayer real-time berbasis web (React + TypeScript + Vite + PeerJS WebRTC P2P) yang dapat langsung dimainkan secara online melalui **GitHub Pages** tanpa server backend terpisah!

**Live Play (GitHub Pages):** https://ikanberapi12.github.io/board-game/

## Fitur Utama

- **Serverless Multiplayer Real-Time (2–8 Pemain via PeerJS):** Host membuat room di browser dan membagikan **Room Code** atau **Invite Link** (`?room=XXXXX`). Teman langsung bergabung secara peer-to-peer tanpa perlu menjalankan server lokal!
- **AI Bot Opsional:** Host dapat menambahkan AI Bot di lobby untuk bermain bersama atau menguji permainan.
- **Aturan Lengkap Sesuai Referensi:**
  - 40 petak klasik dengan harga beli, sewa, biaya rumah/hotel, dan nilai gadai untuk 22 properti berwarna, 4 Railroad, dan 2 Utility.
  - 16 kartu Chance & 16 kartu Community Chest (termasuk *Get Out of Jail Free*, *Nearest Railroad 2×*, *Nearest Utility 10×*, *Repairs*, *Birthday*, dan *Chairman of the Board*).
  - **Doubles:** Lempar dadu kembar untuk giliran tambahan; 3× kembar berturut-turut langsung masuk Jail.
  - **Lelang (Auction):** Properti yang ditolak langsung masuk lelang terbuka antar pemain.
  - **Pembangunan Merata & Batas Bank:** Maksimal 32 Rumah & 12 Hotel di Bank, aturan bangun/jual merata per grup warna, dan larangan membangun jika ada properti segrup yang digadai.
  - **Gadai & Trade:** Gadai 50% harga, tebus +10% bunga, serta transfer properti tergadai dengan biaya 10%.
  - **3 Mode Permainan:** Standard, Short Game, dan Time Limit Game.

## Cara Menjalankan Lokal

```bash
npm install
npm run dev       # Jalankan Vite dev server
npm run build     # Build static bundle ke ./dist
npm run preview   # Preview hasil build produksi
npm test          # Jalankan automated unit tests
```

## Struktur Proyek

- `shared/` — Tipe data TypeScript, data papan (`shared/board.ts`), dek kartu (`shared/cards.ts`), dan rules engine + AI Bot (`shared/engine/`)
- `client/src/` — Antarmuka papan Monopoly 11×11, PeerJS P2P transport (`socket.ts`), Lobby, Title Deed, Auction, Trade, dan Audio SFX
- `tests/` — Automated test suite dengan `tsx --test`
- `.github/workflows/deploy.yml` — Workflow otomatis build & deploy ke GitHub Pages
- `docs/GDD.md` — Game Design Document
