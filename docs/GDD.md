# Game Design Document (GDD) — Monopoly Multiplayer

## Ringkasan Konsep
- **Judul:** MONOPOLY — Multiplayer Property Trading Board Game
- **Genre / Mekanik Utama:** Turn-based board game, roll-and-move, property trading, auction, resource & monopoly management
- **Jumlah Pemain:** 2–8 Pemain (Human Multiplayer via Room Code & Optional AI Bots)
- **Mode Permainan:** Standard, Short Game, Time Limit Game

## Papan & Dek Kartu
- **40 Petak Papan Klasik:** GO (0), 22 Properti Berwarna (8 grup warna), 4 Railroad, 2 Utility (Electric Company & Water Works), Income Tax ($200), Luxury Tax ($100), 3 Community Chest, 3 Chance, Jail / Just Visiting (10), Free Parking (20), Go To Jail (30).
- **16 Kartu Chance & 16 Kartu Community Chest:** Dikelola dalam dek terpisah yang diacak di awal permainan; kartu normal kembali ke dasar dek setelah dijalankan, sedangkan *Get Out of Jail Free* disimpan oleh pemain sampai digunakan atau diperdagangkan.

## Ringkasan Aturan Inti
1. **Modal & Gaji:** Setiap pemain mulai dengan `$1,500`. Melewati atau berhenti di GO mendapat `$200`.
2. **Doubles:** Angka dadu kembar memberi giliran lempar ulang; 3× doubles berturut-turut langsung masuk Jail tanpa lewat GO.
3. **Beli atau Lelang:** Properti tak bertuan dapat dibeli sesuai harga cetak atau dilelang oleh Bank ke penawar tertinggi.
4. **Sewa & Monopoli:** Memiliki seluruh grup warna menggandakan sewa tanah kosong (selama tidak ada properti segrup yang digadai).
5. **Rumah & Hotel:** Bank memiliki persediaan terbatas **32 Rumah** dan **12 Hotel**. Pembangunan dan penjualan rumah wajib merata per grup warna.
6. **Gadai (Mortgage):** Bernilai 50% harga properti (harus kosong dari bangunan); penebusan dikenakan bunga 10%.
7. **Jail:** Keluar dengan bayar `$50`, memakai kartu *Get Out of Jail Free*, melempar doubles dalam 3 kesempatan, atau wajib bayar `$50` di giliran ke-3.
8. **Kebangkrutan:** Jika uang tunai tidak cukup membayar utang, pemain harus menjual bangunan, menggadaikan properti, berdagang, atau menyatakan bangkrut (aset diserahkan ke kreditur atau dilelang oleh Bank).
