import React, { useState } from 'react';
import { BookOpen, X } from 'lucide-react';

interface RulesGuideModalProps {
  onClose: () => void;
}

type RulesTab = 'dasar' | 'properti' | 'penjara' | 'mode';

export const RulesGuideModal: React.FC<RulesGuideModalProps> = ({ onClose }) => {
  const [tab, setTab] = useState<RulesTab>('dasar');

  return (
    <div className="modal-backdrop" onClick={onClose}>
      <div className="modal-box" style={{ maxWidth: 620 }} onClick={(e) => e.stopPropagation()}>
        <div
          style={{
            display: 'flex',
            justifyContent: 'space-between',
            alignItems: 'center',
            marginBottom: 12,
          }}
        >
          <h3 style={{ margin: 0, display: 'flex', alignItems: 'center', gap: 8 }}>
            <BookOpen size={19} color="#38bdf8" /> Panduan Singkat Peraturan
          </h3>
          <button className="btn btn-ghost btn-sm" onClick={onClose} aria-label="Tutup">
            <X size={16} />
          </button>
        </div>

        <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap', marginBottom: 14 }}>
          <button
            className={`btn btn-sm ${tab === 'dasar' ? 'btn-primary' : 'btn-ghost'}`}
            onClick={() => setTab('dasar')}
          >
            Dasar &amp; Giliran
          </button>
          <button
            className={`btn btn-sm ${tab === 'properti' ? 'btn-primary' : 'btn-ghost'}`}
            onClick={() => setTab('properti')}
          >
            Properti, Rumah &amp; Gadai
          </button>
          <button
            className={`btn btn-sm ${tab === 'penjara' ? 'btn-primary' : 'btn-ghost'}`}
            onClick={() => setTab('penjara')}
          >
            Penjara &amp; Kartu
          </button>
          <button
            className={`btn btn-sm ${tab === 'mode' ? 'btn-primary' : 'btn-ghost'}`}
            onClick={() => setTab('mode')}
          >
            Bangkrut &amp; Mode Game
          </button>
        </div>

        <div className="panel-card" style={{ background: '#0e172a', padding: 14, fontSize: '0.88rem', lineHeight: 1.55 }}>
          {tab === 'dasar' && (
            <ul style={{ margin: 0, paddingLeft: 18, display: 'grid', gap: 8 }}>
              <li>
                <strong>Modal &amp; Gaji GO:</strong> Tiap pemain mulai dengan <strong>$1.500</strong>. Setiap melewati atau berhenti di <strong>GO</strong>, kamu mendapat gaji <strong>$200</strong> (bisa 2× dalam satu giliran lewat kartu).
              </li>
              <li>
                <strong>Dadu Kembar (Doubles):</strong> Jika kedua dadu angkanya sama, kamu mendapat giliran lempar lagi. Namun jika melempar kembar <strong>3× berturut-turut</strong>, kamu langsung masuk <strong>Penjara</strong>!
              </li>
              <li>
                <strong>Beli atau Lelang:</strong> Saat berhenti di properti tak bertuan, kamu boleh membelinya sesuai harga cetak. Jika menolak, Bank <strong>langsung melelang</strong> properti tersebut ke penawar tertinggi (kamu tetap boleh ikut menawar).
              </li>
              <li>
                <strong>Pajak &amp; Parkir Gratis:</strong> Berhenti di Pajak Penghasilan bayar $200 dan Pajak Mewah bayar $100 ke Bank. <strong>Parkir Gratis</strong> adalah tempat istirahat tanpa denda.
              </li>
            </ul>
          )}

          {tab === 'properti' && (
            <ul style={{ margin: 0, paddingLeft: 18, display: 'grid', gap: 8 }}>
              <li>
                <strong>Monopoli &amp; Sewa:</strong> Jika kamu memiliki <strong>seluruh properti dalam satu grup warna</strong>, sewa tanah kosong menjadi <strong>2× lipat</strong> — kecuali jika salah satu properti di grup itu sedang digadai.
              </li>
              <li>
                <strong>Stasiun &amp; Utilitas:</strong> Sewa Railroad adalah $25 / $50 / $100 / $200 sesuai jumlah yang dimiliki. Sewa Utility adalah <strong>4× angka dadu</strong> (1 milik) atau <strong>10× angka dadu</strong> (2 milik).
              </li>
              <li>
                <strong>Bangun Rumah &amp; Hotel:</strong> Klik petak properti di papan untuk membangun. Harus punya grup warna lengkap tanpa ada yang digadai, serta <strong>wajib dibangun dan dijual secara merata</strong>. Persediaan Bank terbatas: <strong>32 Rumah</strong> &amp; <strong>12 Hotel</strong>.
              </li>
              <li>
                <strong>Jual &amp; Gadai (Mortgage):</strong> Bangunan dapat dijual kembali ke Bank seharga <strong>50%</strong>. Properti kosong (tanpa bangunan di grupnya) dapat digadai untuk mendapat uang tunai 50%; menebusnya dikenakan <strong>bunga 10%</strong>.
              </li>
              <li>
                <strong>Trade:</strong> Kamu dapat bertukar uang, properti tanpa bangunan, maupun Kartu Bebas Penjara. Menerima properti tergadai dikenai biaya transfer <strong>10%</strong> ke Bank.
              </li>
            </ul>
          )}

          {tab === 'penjara' && (
            <ul style={{ margin: 0, paddingLeft: 18, display: 'grid', gap: 8 }}>
              <li>
                <strong>Masuk Penjara:</strong> Terjadi jika berhenti di petak <em>Masuk Penjara</em>, mendapat kartu perintah masuk Penjara, atau melempar dadu kembar 3× berturut-turut. Kamu tidak mendapat $200 saat masuk Penjara.
              </li>
              <li>
                <strong>Cara Keluar Penjara:</strong>
                <br />1) Bayar denda <strong>$50</strong> sebelum melempar dadu.
                <br />2) Gunakan <strong>Kartu Bebas Penjara</strong> (bisa juga dibeli lewat Trade).
                <br />3) Coba lempar dadu kembar (maksimal 3 giliran; jika berhasil langsung keluar &amp; jalan tanpa lempar ulang). Pada giliran ke-3 jika gagal, wajib bayar $50 lalu berjalan.
              </li>
              <li>
                <strong>Saat di Penjara:</strong> Kamu tetap berhak menagih sewa, membangun rumah/hotel, menggadai, ikut lelang, dan melakukan Trade.
              </li>
              <li>
                <strong>Kesempatan &amp; Dana Umum:</strong> Kartu dijalankan seketika lalu kembali ke tumpukan bawah dek, kecuali <strong>Kartu Bebas Penjara</strong> yang disimpan sampai dipakai/dijual.
              </li>
            </ul>
          )}

          {tab === 'mode' && (
            <ul style={{ margin: 0, paddingLeft: 18, display: 'grid', gap: 8 }}>
              <li>
                <strong>Utang, Bangkrut &amp; Menyerah:</strong> Jika uangmu kurang untuk membayar sewa/pajak/denda, jual bangunan, gadai properti, atau lakukan Trade untuk mengumpulkan dana. Jika tetap tidak sanggup, nyatakan <strong>Bangkrut</strong> — atau kapan saja tekan <strong>Menyerah</strong>. Seluruh daerah pemain yang bangkrut atau menyerah akan masuk <strong>Lelang Bank mulai 50% harga resmi</strong> (lengkap dengan Room Chat per daerah); jika bangkrut karena utang sewa ke pemain lain, hasil lelang dipakai membayar sisa utang ke kreditur.
              </li>
              <li>
                <strong>Mode Standar:</strong> 4 rumah per petak sebelum bisa upgrade ke Hotel. Pemain terakhir yang tidak bangkrut menjadi pemenang.
              </li>
              <li>
                <strong>Mode Permainan Singkat:</strong> Setiap pemain langsung diberi 2 sertifikat properti di awal (dibayar otomatis), cukup <strong>3 rumah</strong> per petak untuk membangun Hotel, dan permainan langsung berakhir saat terjadi <strong>kebangkrutan ke-2</strong> (pemenang ditentukan dari total kekayaan tertinggi).
              </li>
              <li>
                <strong>Mode Batas Waktu:</strong> Setiap pemain diberi 2 sertifikat di awal; saat timer habis, pemain dengan total kekayaan bersih (tunai + nilai properti + bangunan) terbesar menang.
              </li>
            </ul>
          )}
        </div>
      </div>
    </div>
  );
};
