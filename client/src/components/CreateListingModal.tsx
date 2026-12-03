import React, { useState } from 'react';
import { Store, X } from 'lucide-react';
import { BOARD_SPACES, COLOR_GROUP_HEX } from '@shared/board';
import { GameState } from '@shared/types';
import { emitAction } from '../socket';

interface CreateListingModalProps {
  gameState: GameState;
  myPlayerId: string;
  onCreated: () => void;
  onClose: () => void;
  onError: (msg: string) => void;
}

export const CreateListingModal: React.FC<CreateListingModalProps> = ({
  gameState,
  myPlayerId,
  onCreated,
  onClose,
  onError,
}) => {
  const me = gameState.players.find((p) => p.id === myPlayerId)!;
  const [selectedProps, setSelectedProps] = useState<number[]>([]);
  const [offerCash, setOfferCash] = useState(0);
  const [askingNote, setAskingNote] = useState('');
  const [busy, setBusy] = useState(false);

  const myProperties = Object.values(gameState.properties).filter(
    (p) => p.ownerId === myPlayerId && p.houses === 0
  );

  const toggle = (idx: number) => {
    setSelectedProps((prev) =>
      prev.includes(idx) ? prev.filter((i) => i !== idx) : [...prev, idx]
    );
  };

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (selectedProps.length === 0 && offerCash <= 0) {
      return onError('Tawarkan minimal 1 daerah/properti atau uang tunai');
    }
    setBusy(true);
    try {
      await emitAction('game:create_listing', {
        roomId: gameState.roomId,
        propertyIndices: selectedProps,
        offerCash,
        askingNote: askingNote.trim() || undefined,
      });
      onCreated();
      onClose();
    } catch (err) {
      onError(err instanceof Error ? err.message : 'Gagal membuka bursa');
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="modal-backdrop" onClick={onClose}>
      <div className="modal-box" onClick={(e) => e.stopPropagation()}>
        <div
          style={{
            display: 'flex',
            justifyContent: 'space-between',
            alignItems: 'center',
            marginBottom: 12,
          }}
        >
          <h3 style={{ margin: 0, display: 'flex', alignItems: 'center', gap: 8 }}>
            <Store size={19} color="#facc15" /> Buka Bursa Lelang Tukar
          </h3>
          <button className="btn btn-ghost btn-sm" onClick={onClose}>
            <X size={16} />
          </button>
        </div>

        <p style={{ marginTop: 0, fontSize: '0.84rem', color: '#94a3b8' }}>
          Tawarkan <strong>daerah</strong> dan/atau <strong>uang tunai</strong> milikmu ke semua
          pemain. Pemain lain bisa saling bersaing menawar dengan uang maupun daerah mereka!
        </p>

        <form onSubmit={submit}>
          <div className="form-group">
            <label>Daerah / Properti yang Kamu Tawarkan (Tanpa Bangunan)</label>
            <div
              className="panel-card"
              style={{
                background: '#0e172a',
                padding: 10,
                maxHeight: 180,
                overflowY: 'auto',
                display: 'grid',
                gap: 6,
              }}
            >
              {myProperties.length === 0 && (
                <span style={{ fontSize: '0.82rem', color: '#64748b' }}>
                  Kamu belum memiliki properti bebas bangunan. Kamu masih bisa menawarkan uang tunai di bawah untuk mencari daerah!
                </span>
              )}
              {myProperties.map((p) => {
                const sp = BOARD_SPACES[p.spaceIndex];
                const bar = sp.colorGroup ? COLOR_GROUP_HEX[sp.colorGroup] : '#64748b';
                return (
                  <label
                    key={p.spaceIndex}
                    style={{
                      display: 'flex',
                      alignItems: 'center',
                      gap: 8,
                      fontSize: '0.85rem',
                      cursor: 'pointer',
                    }}
                  >
                    <input
                      type="checkbox"
                      checked={selectedProps.includes(p.spaceIndex)}
                      onChange={() => toggle(p.spaceIndex)}
                    />
                    <span
                      style={{
                        width: 10,
                        height: 10,
                        borderRadius: 2,
                        background: bar,
                        flexShrink: 0,
                      }}
                    />
                    <span>
                      {sp.name} (${sp.price}){p.mortgaged ? ' [Gadai]' : ''}
                    </span>
                  </label>
                );
              })}
            </div>
          </div>

          <div className="form-group">
            <label>Uang Tunai yang Kamu Tawarkan (maks ${me.cash}, opsional jika ada daerah)</label>
            <input
              type="number"
              className="input"
              min={0}
              max={me.cash}
              value={offerCash}
              onChange={(e) =>
                setOfferCash(Math.max(0, Math.min(me.cash, Number(e.target.value))))
              }
            />
          </div>

          <div className="form-group">
            <label>Catatan / Daerah yang Dicari (opsional)</label>
            <input
              className="input"
              placeholder="cth. Tukar sama komplek oranye atau minimal $250 ya!"
              maxLength={240}
              value={askingNote}
              onChange={(e) => setAskingNote(e.target.value)}
            />
          </div>

          <button
            className="btn btn-warning"
            type="submit"
            disabled={busy || (selectedProps.length === 0 && offerCash <= 0)}
            style={{ width: '100%' }}
          >
            Pasang di Bursa Lelang Tukar
          </button>
        </form>
      </div>
    </div>
  );
};
