# MONOPOLY — Multiplayer Board Game

Game Monopoly multiplayer real-time berbasis web (React + TypeScript + Express + Socket.IO) dengan aturan resmi lengkap: 40 petak klasik, 16 kartu Chance, 16 kartu Community Chest, lelang properti (Auction), sistem bangun rumah/hotel merata (32 Rumah & 12 Hotel), gadai (Mortgage +10% bunga), Trade antar pemain, Jail, Kebangkrutan, serta mode Standard, Short Game, dan Time Limit.

## Fitur Utama

- **Multiplayer Real-Time (2–8 Pemain):** Buat room baru untuk mendapatkan kode room & link undangan, atau bergabung ke room teman secara langsung melalui WebSocket (Socket.IO) dengan dukungan reconnect otomatis.
- **AI Bot Opsional:** Host dapat menambahkan AI Bot di lobby untuk bermain bersama atau menguji permainan.
- **Aturan Lengkap Sesuai Referensi:**
  - Harga, sewa, biaya rumah/hotel, dan nilai gadai untuk 22 properti berwarna, 4 Railroad, dan 2 Utility.
  - 16 kartu Chance & 16 kartu Community Chest (termasuk *Get Out of Jail Free* yang dapat disimpan/diperdagangkan, *Nearest Railroad 2×*, *Nearest Utility 10×*, *Repairs*, *Birthday*, dan *Chairman of the Board*).
  - **Doubles:** Lempar dadu kembar untuk giliran tambahan; 3× kembar berturut-turut langsung masuk Jail.
  - **Lelang (Auction):** Jika pemain menolak membeli properti yang disinggahi, langsung dibuka lelang terbuka antar pemain.
  - **Pembangunan Merata & Batas Bank:** Maksimal 32 Rumah & 12 Hotel di Bank, aturan bangun/jual merata dalam 1 grup warna, serta larangan membangun jika ada properti segrup yang digadai.
  - **Gadai & Trade:** Gadai 50% harga, tebus +10% bunga, serta transfer properti tergadai dalam trade/kebangkrutan dengan biaya 10%.
  - **3 Mode Permainan:** Standard, Short Game (2 Title Deed awal, 3 rumah untuk Hotel, berakhir saat bangkrut ke-2), dan Time Limit Game.

## Cara Menjalankan

```bash
# Install dependencies
npm install

# Jalankan mode development (Vite client + Express/Socket.IO server)
npm run dev

# Build & jalankan mode production di http://localhost:3001
npm run build
npm start

# Jalankan automated unit tests
npm test
```

## Struktur Proyek

- `shared/` — Tipe data TypeScript, data papan 40 petak (`shared/board.ts`), dan dek kartu (`shared/cards.ts`)
- `server/src/engine/` — Game rules engine (`gameEngine.ts`) & AI Bot (`botAi.ts`)
- `server/src/` — Room manager & Express + Socket.IO server (`roomManager.ts`, `index.ts`)
- `client/src/` — Antarmuka papan Monopoly 11×11, Lobby, Title Deed, Auction, Trade, dan Audio SFX
- `tests/` — Automated test suite dengan `tsx --test`
- `docs/GDD.md` — Game Design Document
