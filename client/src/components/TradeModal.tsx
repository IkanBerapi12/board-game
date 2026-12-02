import React, { useState } from 'react';
import { ArrowLeftRight, X } from 'lucide-react';
import { BOARD_SPACES } from '@shared/board';
import { GameState } from '@shared/types';
import { emitAction } from '../socket';

interface TradeModalProps {
  gameState: GameState;
  myPlayerId: string;
  onClose: () => void;
  onError: (msg: string) => void;
}

export const TradeModal: React.FC<TradeModalProps> = ({
  gameState,
  myPlayerId,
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
      });
      onClose();
    } catch (err) {
      onError(err instanceof Error ? err.message : 'Trade gagal');
    }
  };

  return (
    <div className="modal-backdrop" onClick={onClose}>
      <div className="modal-box" style={{ maxWidth: 640 }} onClick={(e) => e.stopPropagation()}>
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 14 }}>
          <h3 style={{ margin: 0, display: 'flex', alignItems: 'center', gap: 8 }}>
            <ArrowLeftRight size={18} /> Ajukan Trade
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
                {myProperties.map((p) => (
                  <label key={p.spaceIndex} style={{ display: 'flex', gap: 6, fontSize: '0.82rem', cursor: 'pointer' }}>
                    <input
                      type="checkbox"
                      checked={offerProps.includes(p.spaceIndex)}
                      onChange={() => toggle(offerProps, setOfferProps, p.spaceIndex)}
                    />
                    {BOARD_SPACES[p.spaceIndex].name}
                    {p.mortgaged ? ' (Gadai)' : ''}
                  </label>
                ))}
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
                {targetProperties.map((p) => (
                  <label key={p.spaceIndex} style={{ display: 'flex', gap: 6, fontSize: '0.82rem', cursor: 'pointer' }}>
                    <input
                      type="checkbox"
                      checked={requestProps.includes(p.spaceIndex)}
                      onChange={() => toggle(requestProps, setRequestProps, p.spaceIndex)}
                    />
                    {BOARD_SPACES[p.spaceIndex].name}
                    {p.mortgaged ? ' (Gadai)' : ''}
                  </label>
                ))}
              </div>
            </div>
          </div>

          <button
            className="btn btn-primary"
            type="submit"
            disabled={!targetId}
            style={{ width: '100%', marginTop: 16 }}
          >
            Kirim Penawaran Trade
          </button>
        </form>
      </div>
    </div>
  );
};
