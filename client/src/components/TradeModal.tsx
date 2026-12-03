import React, { useState } from 'react';
import { ArrowLeftRight, X } from 'lucide-react';
import { BOARD_SPACES, COLOR_GROUP_HEX } from '@shared/board';
import { GameState } from '@shared/types';
import { emitAction } from '../socket';

interface TradeModalProps {
  gameState: GameState;
  myPlayerId: string;
  onCreated: (tradePartnerId: string) => void;
  onClose: () => void;
  onError: (msg: string) => void;
}

export const TradeModal: React.FC<TradeModalProps> = ({
  gameState,
  myPlayerId,
  onCreated,
  onClose,
  onError,
}) => {
  const me = gameState.players.find((p) => p.id === myPlayerId)!;
  const opponents = gameState.players.filter((p) => p.id !== myPlayerId && !p.bankrupt);

  const [targetId, setTargetId] = useState(opponents[0]?.id ?? '');
  const [offerCash, setOfferCash] = useState(0);
  const [requestCash, setRequestCash] = useState(0);
  const [offerProps, setOfferProps] = useState<number[]>([]);
  const [requestProps, setRequestProps] = useState<number[]>([]);
  const [offerJail, setOfferJail] = useState(0);
  const [requestJail, setRequestJail] = useState(0);
  const [initialNote, setInitialNote] = useState('');

  const target = opponents.find((p) => p.id === targetId);

  const myProperties = Object.values(gameState.properties).filter(
    (p) => p.ownerId === me.id && p.houses === 0
  );
  const targetProperties = Object.values(gameState.properties).filter(
    (p) => p.ownerId === targetId && p.houses === 0
  );

  const toggle = (list: number[], setList: (v: number[]) => void, idx: number) => {
    setList(list.includes(idx) ? list.filter((i) => i !== idx) : [...list, idx]);
  };

  const submitTrade = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      await emitAction('game:propose_trade', {
        roomId: gameState.roomId,
        toPlayerId: targetId,
        offerCash,
        requestCash,
        offerPropertyIndices: offerProps,
        requestPropertyIndices: requestProps,
        offerJailCards: offerJail,
        requestJailCards: requestJail,
        initialNote: initialNote.trim() || undefined,
      });
      onCreated(targetId);
      onClose();
    } catch (err) {
      onError(err instanceof Error ? err.message : 'Trade gagal');
    }
  };

  return (
    <div className="modal-backdrop" onClick={onClose}>
      <div className="modal-box" style={{ maxWidth: 660 }} onClick={(e) => e.stopPropagation()}>
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 14 }}>
          <h3 style={{ margin: 0, display: 'flex', alignItems: 'center', gap: 8 }}>
            <ArrowLeftRight size={18} /> Buka Ruang Negosiasi Trade
          </h3>
          <button className="btn btn-ghost btn-sm" onClick={onClose}>
            <X size={16} />
          </button>
        </div>

        <form onSubmit={submitTrade}>
          <div className="form-group">
            <label>Partner Trade</label>
            <select
              className="select"
              value={targetId}
              onChange={(e) => {
                setTargetId(e.target.value);
                setRequestProps([]);
                setRequestJail(0);
              }}
            >
              {opponents.map((o) => (
                <option key={o.id} value={o.id}>
                  {o.name} (${o.cash})
                </option>
              ))}
            </select>
          </div>

          <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 14 }}>
            <div className="panel-card" style={{ background: '#0e172a', padding: 12 }}>
              <h4 style={{ marginTop: 0 }}>Yang Kamu Tawarkan</h4>
              <div className="form-group">
                <label>Uang Tunai (maks ${me.cash})</label>
                <input
                  type="number"
                  className="input"
                  min={0}
                  max={me.cash}
                  value={offerCash}
                  onChange={(e) => setOfferCash(Math.max(0, Number(e.target.value)))}
                />
              </div>
              {me.getOutOfJailCards.length > 0 && (
                <div className="form-group">
                  <label>Kartu Bebas Penjara (maks {me.getOutOfJailCards.length})</label>
                  <input
                    type="number"
                    className="input"
                    min={0}
                    max={me.getOutOfJailCards.length}
                    value={offerJail}
                    onChange={(e) => setOfferJail(Math.max(0, Number(e.target.value)))}
                  />
                </div>
              )}
              <div style={{ fontSize: '0.8rem', color: '#94a3b8', marginBottom: 6 }}>
                Properti Tanpa Bangunan:
              </div>
              <div style={{ maxHeight: 160, overflowY: 'auto', display: 'grid', gap: 4 }}>
                {myProperties.length === 0 && (
                  <span style={{ fontSize: '0.78rem', color: '#64748b' }}>Tidak ada</span>
                )}
                {myProperties.map((p) => {
                  const sp = BOARD_SPACES[p.spaceIndex];
                  const bar = sp.colorGroup ? COLOR_GROUP_HEX[sp.colorGroup] : '#64748b';
                  return (
                    <label key={p.spaceIndex} style={{ display: 'flex', alignItems: 'center', gap: 6, fontSize: '0.82rem', cursor: 'pointer' }}>
                      <input
                        type="checkbox"
                        checked={offerProps.includes(p.spaceIndex)}
                        onChange={() => toggle(offerProps, setOfferProps, p.spaceIndex)}
                      />
                      <span style={{ width: 8, height: 8, borderRadius: 2, background: bar, flexShrink: 0 }} />
                      {sp.name} (${sp.price}){p.mortgaged ? ' (Gadai)' : ''}
                    </label>
                  );
                })}
              </div>
            </div>

            <div className="panel-card" style={{ background: '#0e172a', padding: 12 }}>
              <h4 style={{ marginTop: 0 }}>Yang Kamu Minta</h4>
              <div className="form-group">
                <label>Uang Tunai (maks ${target?.cash ?? 0})</label>
                <input
                  type="number"
                  className="input"
                  min={0}
                  max={target?.cash ?? 0}
                  value={requestCash}
                  onChange={(e) => setRequestCash(Math.max(0, Number(e.target.value)))}
                />
              </div>
              {target && target.getOutOfJailCards.length > 0 && (
                <div className="form-group">
                  <label>Kartu Bebas Penjara (maks {target.getOutOfJailCards.length})</label>
                  <input
                    type="number"
                    className="input"
                    min={0}
                    max={target.getOutOfJailCards.length}
                    value={requestJail}
                    onChange={(e) => setRequestJail(Math.max(0, Number(e.target.value)))}
                  />
                </div>
              )}
              <div style={{ fontSize: '0.8rem', color: '#94a3b8', marginBottom: 6 }}>
                Properti Tanpa Bangunan Miliknya:
              </div>
              <div style={{ maxHeight: 160, overflowY: 'auto', display: 'grid', gap: 4 }}>
                {targetProperties.length === 0 && (
                  <span style={{ fontSize: '0.78rem', color: '#64748b' }}>Tidak ada</span>
                )}
                {targetProperties.map((p) => {
                  const sp = BOARD_SPACES[p.spaceIndex];
                  const bar = sp.colorGroup ? COLOR_GROUP_HEX[sp.colorGroup] : '#64748b';
                  return (
                    <label key={p.spaceIndex} style={{ display: 'flex', alignItems: 'center', gap: 6, fontSize: '0.82rem', cursor: 'pointer' }}>
                      <input
                        type="checkbox"
                        checked={requestProps.includes(p.spaceIndex)}
                        onChange={() => toggle(requestProps, setRequestProps, p.spaceIndex)}
                      />
                      <span style={{ width: 8, height: 8, borderRadius: 2, background: bar, flexShrink: 0 }} />
                      {sp.name} (${sp.price}){p.mortgaged ? ' (Gadai)' : ''}
                    </label>
                  );
                })}
              </div>
            </div>
          </div>

          <div className="form-group" style={{ marginTop: 12, marginBottom: 0 }}>
            <label>Pesan Pembuka di Chat Negosiasi (opsional)</label>
            <input
              className="input"
              placeholder="cth. Gimana kalau tukar properti ini biar sama-sama lengkap?"
              maxLength={240}
              value={initialNote}
              onChange={(e) => setInitialNote(e.target.value)}
            />
          </div>

          <button
            className="btn btn-primary"
            type="submit"
            disabled={!targetId}
            style={{ width: '100%', marginTop: 14 }}
          >
            Buka Ruang Chat &amp; Tawar-Menawar
          </button>
        </form>
      </div>
    </div>
  );
};
