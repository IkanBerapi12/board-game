import React, { useEffect, useRef, useState } from 'react';
import { CheckCircle2, Minimize2, RefreshCw, Send, XCircle, MessageSquare } from 'lucide-react';
import { BOARD_SPACES, COLOR_GROUP_HEX } from '@shared/board';
import { GameState, TradeOffer } from '@shared/types';
import { emitAction } from '../socket';

interface TradeRoomModalProps {
  gameState: GameState;
  trade: TradeOffer;
  myPlayerId: string;
  onMinimize: () => void;
  onError: (msg: string) => void;
}

export const TradeRoomModal: React.FC<TradeRoomModalProps> = ({
  gameState,
  trade,
  myPlayerId,
  onMinimize,
  onError,
}) => {
  const partyA = gameState.players.find((p) => p.id === trade.partyAId)!;
  const partyB = gameState.players.find((p) => p.id === trade.partyBId)!;
  const isMyResponseTurn = trade.awaitingPlayerId === myPlayerId;
  const awaitingPlayer = gameState.players.find((p) => p.id === trade.awaitingPlayerId);

  const [aCash, setACash] = useState(trade.offerCash);
  const [bCash, setBCash] = useState(trade.requestCash);
  const [aProps, setAProps] = useState<number[]>(trade.offerPropertyIndices);
  const [bProps, setBProps] = useState<number[]>(trade.requestPropertyIndices);
  const [aJail, setAJail] = useState(trade.offerJailCards);
  const [bJail, setBJail] = useState(trade.requestJailCards);
  const [chatText, setChatText] = useState('');
  const [busy, setBusy] = useState(false);

  const chatEndRef = useRef<HTMLDivElement | null>(null);

  // Sinkronkan draft saat ada tawaran baru dari lawan
  useEffect(() => {
    setACash(trade.offerCash);
    setBCash(trade.requestCash);
    setAProps(trade.offerPropertyIndices);
    setBProps(trade.requestPropertyIndices);
    setAJail(trade.offerJailCards);
    setBJail(trade.requestJailCards);
  }, [
    trade.offerCash,
    trade.requestCash,
    trade.offerPropertyIndices,
    trade.requestPropertyIndices,
    trade.offerJailCards,
    trade.requestJailCards,
    trade.awaitingPlayerId,
  ]);

  useEffect(() => {
    chatEndRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [trade.messages.length]);

  const aEligibleProps = Object.values(gameState.properties).filter(
    (p) => p.ownerId === partyA.id && p.houses === 0
  );
  const bEligibleProps = Object.values(gameState.properties).filter(
    (p) => p.ownerId === partyB.id && p.houses === 0
  );

  const toggle = (list: number[], setList: (v: number[]) => void, idx: number) => {
    setList(list.includes(idx) ? list.filter((i) => i !== idx) : [...list, idx]);
  };

  const hasUnsentEdits =
    aCash !== trade.offerCash ||
    bCash !== trade.requestCash ||
    aJail !== trade.offerJailCards ||
    bJail !== trade.requestJailCards ||
    aProps.length !== trade.offerPropertyIndices.length ||
    bProps.length !== trade.requestPropertyIndices.length ||
    aProps.some((i) => !trade.offerPropertyIndices.includes(i)) ||
    bProps.some((i) => !trade.requestPropertyIndices.includes(i));

  const sendCounter = async () => {
    setBusy(true);
    try {
      await emitAction('game:counter_trade', {
        roomId: gameState.roomId,
        tradeId: trade.id,
        offerCash: aCash,
        requestCash: bCash,
        offerPropertyIndices: aProps,
        requestPropertyIndices: bProps,
        offerJailCards: aJail,
        requestJailCards: bJail,
      });
    } catch (err) {
      onError(err instanceof Error ? err.message : 'Gagal mengirim tawaran balik');
    } finally {
      setBusy(false);
    }
  };

  const acceptTrade = async () => {
    setBusy(true);
    try {
      await emitAction('game:respond_trade', {
        roomId: gameState.roomId,
        tradeId: trade.id,
        decision: 'accept',
      });
    } catch (err) {
      onError(err instanceof Error ? err.message : 'Gagal menyetujui trade');
    } finally {
      setBusy(false);
    }
  };

  const declineTrade = async () => {
    setBusy(true);
    try {
      await emitAction('game:respond_trade', {
        roomId: gameState.roomId,
        tradeId: trade.id,
        decision: 'decline',
      });
    } catch (err) {
      onError(err instanceof Error ? err.message : 'Gagal menolak trade');
    } finally {
      setBusy(false);
    }
  };

  const sendChat = async (e: React.FormEvent) => {
    e.preventDefault();
    const clean = chatText.trim();
    if (!clean) return;
    setChatText('');
    try {
      await emitAction('game:trade_chat', {
        roomId: gameState.roomId,
        tradeId: trade.id,
        text: clean,
      });
    } catch (err) {
      onError(err instanceof Error ? err.message : 'Gagal mengirim pesan');
    }
  };

  const resetDraft = () => {
    setACash(trade.offerCash);
    setBCash(trade.requestCash);
    setAProps(trade.offerPropertyIndices);
    setBProps(trade.requestPropertyIndices);
    setAJail(trade.offerJailCards);
    setBJail(trade.requestJailCards);
  };

  return (
    <div className="modal-backdrop">
      <div
        className="modal-box"
        style={{ maxWidth: 920 }}
        onClick={(e) => e.stopPropagation()}
      >
        <div
          style={{
            display: 'flex',
            justifyContent: 'space-between',
            alignItems: 'center',
            gap: 10,
            flexWrap: 'wrap',
            marginBottom: 12,
          }}
        >
          <div>
            <h3 style={{ margin: 0, display: 'flex', alignItems: 'center', gap: 8 }}>
              <MessageSquare size={19} color="#a855f7" /> Ruang Negosiasi Trade:{' '}
              <span>{partyA.name}</span> ⇄ <span>{partyB.name}</span>
            </h3>
            <div style={{ fontSize: '0.8rem', marginTop: 3 }}>
              {isMyResponseTurn ? (
                <span style={{ color: '#4ade80', fontWeight: 700 }}>
                  ● Giliranmu menanggapi: Terima kesepakatan, tawar balik, atau tolak.
                </span>
              ) : (
                <span style={{ color: '#facc15', fontWeight: 600 }}>
                  ● Menunggu tanggapan {awaitingPlayer?.name}... (Kamu tetap bisa chat atau ubah tawaran)
                </span>
              )}
            </div>
          </div>
          <button className="btn btn-ghost btn-sm" onClick={onMinimize} title="Perkecil untuk lihat papan">
            <Minimize2 size={15} /> Perkecil
          </button>
        </div>

        <div className="trade-room-grid">
          {/* Kolom Kiri: Panel Penawaran & Tawar Balik */}
          <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
            <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 10 }}>
              {/* Sisi A */}
              <div className="panel-card" style={{ background: '#0e172a', padding: 11 }}>
                <div style={{ fontWeight: 800, fontSize: '0.88rem', marginBottom: 8, color: '#38bdf8' }}>
                  {partyA.name} {partyA.id === myPlayerId ? '(Kamu)' : ''} Menawarkan
                </div>
                <div className="form-group" style={{ marginBottom: 8 }}>
                  <label>Uang (maks ${partyA.cash})</label>
                  <input
                    type="number"
                    className="input"
                    min={0}
                    max={partyA.cash}
                    value={aCash}
                    onChange={(e) => setACash(Math.max(0, Math.min(partyA.cash, Number(e.target.value))))}
                  />
                  <div style={{ display: 'flex', gap: 4, marginTop: 4, flexWrap: 'wrap' }}>
                    {[-50, 25, 50, 100].map((d) => (
                      <button
                        key={d}
                        type="button"
                        className="btn btn-ghost btn-sm"
                        style={{ padding: '2px 7px', fontSize: '0.72rem' }}
                        onClick={() =>
                          setACash((prev) => Math.max(0, Math.min(partyA.cash, prev + d)))
                        }
                      >
                        {d > 0 ? `+$${d}` : `-$${Math.abs(d)}`}
                      </button>
                    ))}
                  </div>
                </div>
                {partyA.getOutOfJailCards.length > 0 && (
                  <div className="form-group" style={{ marginBottom: 8 }}>
                    <label>Kartu Bebas Penjara (maks {partyA.getOutOfJailCards.length})</label>
                    <input
                      type="number"
                      className="input"
                      min={0}
                      max={partyA.getOutOfJailCards.length}
                      value={aJail}
                      onChange={(e) =>
                        setAJail(Math.max(0, Math.min(partyA.getOutOfJailCards.length, Number(e.target.value))))
                      }
                    />
                  </div>
                )}
                <div style={{ fontSize: '0.76rem', color: '#94a3b8', marginBottom: 4 }}>
                  Properti:
                </div>
                <div style={{ maxHeight: 130, overflowY: 'auto', display: 'grid', gap: 4 }}>
                  {aEligibleProps.length === 0 && (
                    <span style={{ fontSize: '0.75rem', color: '#64748b' }}>Tidak ada</span>
                  )}
                  {aEligibleProps.map((p) => {
                    const sp = BOARD_SPACES[p.spaceIndex];
                    const bar = sp.colorGroup ? COLOR_GROUP_HEX[sp.colorGroup] : '#64748b';
                    return (
                      <label
                        key={p.spaceIndex}
                        style={{ display: 'flex', alignItems: 'center', gap: 6, fontSize: '0.78rem', cursor: 'pointer' }}
                      >
                        <input
                          type="checkbox"
                          checked={aProps.includes(p.spaceIndex)}
                          onChange={() => toggle(aProps, setAProps, p.spaceIndex)}
                        />
                        <span style={{ width: 8, height: 8, borderRadius: 2, background: bar, flexShrink: 0 }} />
                        <span>
                          {sp.name} (${sp.price}){p.mortgaged ? ' [Gadai]' : ''}
                        </span>
                      </label>
                    );
                  })}
                </div>
              </div>

              {/* Sisi B */}
              <div className="panel-card" style={{ background: '#0e172a', padding: 11 }}>
                <div style={{ fontWeight: 800, fontSize: '0.88rem', marginBottom: 8, color: '#f472b6' }}>
                  {partyB.name} {partyB.id === myPlayerId ? '(Kamu)' : ''} Menawarkan
                </div>
                <div className="form-group" style={{ marginBottom: 8 }}>
                  <label>Uang (maks ${partyB.cash})</label>
                  <input
                    type="number"
                    className="input"
                    min={0}
                    max={partyB.cash}
                    value={bCash}
                    onChange={(e) => setBCash(Math.max(0, Math.min(partyB.cash, Number(e.target.value))))}
                  />
                  <div style={{ display: 'flex', gap: 4, marginTop: 4, flexWrap: 'wrap' }}>
                    {[-50, 25, 50, 100].map((d) => (
                      <button
                        key={d}
                        type="button"
                        className="btn btn-ghost btn-sm"
                        style={{ padding: '2px 7px', fontSize: '0.72rem' }}
                        onClick={() =>
                          setBCash((prev) => Math.max(0, Math.min(partyB.cash, prev + d)))
                        }
                      >
                        {d > 0 ? `+$${d}` : `-$${Math.abs(d)}`}
                      </button>
                    ))}
                  </div>
                </div>
                {partyB.getOutOfJailCards.length > 0 && (
                  <div className="form-group" style={{ marginBottom: 8 }}>
                    <label>Kartu Bebas Penjara (maks {partyB.getOutOfJailCards.length})</label>
                    <input
                      type="number"
                      className="input"
                      min={0}
                      max={partyB.getOutOfJailCards.length}
                      value={bJail}
                      onChange={(e) =>
                        setBJail(Math.max(0, Math.min(partyB.getOutOfJailCards.length, Number(e.target.value))))
                      }
                    />
                  </div>
                )}
                <div style={{ fontSize: '0.76rem', color: '#94a3b8', marginBottom: 4 }}>
                  Properti:
                </div>
                <div style={{ maxHeight: 130, overflowY: 'auto', display: 'grid', gap: 4 }}>
                  {bEligibleProps.length === 0 && (
                    <span style={{ fontSize: '0.75rem', color: '#64748b' }}>Tidak ada</span>
                  )}
                  {bEligibleProps.map((p) => {
                    const sp = BOARD_SPACES[p.spaceIndex];
                    const bar = sp.colorGroup ? COLOR_GROUP_HEX[sp.colorGroup] : '#64748b';
                    return (
                      <label
                        key={p.spaceIndex}
                        style={{ display: 'flex', alignItems: 'center', gap: 6, fontSize: '0.78rem', cursor: 'pointer' }}
                      >
                        <input
                          type="checkbox"
                          checked={bProps.includes(p.spaceIndex)}
                          onChange={() => toggle(bProps, setBProps, p.spaceIndex)}
                        />
                        <span style={{ width: 8, height: 8, borderRadius: 2, background: bar, flexShrink: 0 }} />
                        <span>
                          {sp.name} (${sp.price}){p.mortgaged ? ' [Gadai]' : ''}
                        </span>
                      </label>
                    );
                  })}
                </div>
              </div>
            </div>

            <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
              {isMyResponseTurn && (
                <button
                  className="btn btn-success"
                  disabled={busy || hasUnsentEdits}
                  title={hasUnsentEdits ? 'Kirim tawaran balik atau reset perubahan dulu untuk menerima tawaran aktif' : ''}
                  onClick={acceptTrade}
                  style={{ flex: '1 1 auto' }}
                >
                  <CheckCircle2 size={16} /> Sepakat &amp; Terima
                </button>
              )}

              <button
                className="btn btn-primary"
                disabled={busy}
                onClick={sendCounter}
                style={{ flex: '1 1 auto' }}
              >
                <RefreshCw size={15} />{' '}
                {hasUnsentEdits ? 'Kirim Tawaran Balik' : 'Ajukan Ulang Tawaran'}
              </button>

              {hasUnsentEdits && (
                <button className="btn btn-ghost btn-sm" onClick={resetDraft}>
                  Reset
                </button>
              )}

              <button
                className="btn btn-danger"
                disabled={busy}
                onClick={declineTrade}
              >
                <XCircle size={16} /> Tolak &amp; Tutup
              </button>
            </div>
          </div>

          {/* Kolom Kanan: Room Chat Negosiasi */}
          <div className="trade-chat-box">
            <div className="trade-chat-header">Chat Negosiasi</div>
            <div className="trade-msg-list">
              {trade.messages.map((m) => {
                if (m.kind === 'proposal') {
                  return (
                    <div key={m.id} className="trade-proposal-card">
                      <div style={{ fontWeight: 700, fontSize: '0.73rem', color: '#c084fc', marginBottom: 2 }}>
                        📋 Tawaran dari {m.senderName}
                      </div>
                      <div style={{ fontSize: '0.79rem', lineHeight: 1.35 }}>{m.text}</div>
                    </div>
                  );
                }
                if (m.kind === 'system') {
                  return (
                    <div key={m.id} className="trade-system-msg">
                      {m.text}
                    </div>
                  );
                }
                const isMine = m.senderId === myPlayerId;
                return (
                  <div
                    key={m.id}
                    className={`trade-bubble-wrap ${isMine ? 'mine' : 'theirs'}`}
                  >
                    <div className="trade-bubble-sender">{m.senderName}</div>
                    <div className={`trade-bubble ${isMine ? 'mine' : 'theirs'}`}>
                      {m.text}
                    </div>
                  </div>
                );
              })}
              <div ref={chatEndRef} />
            </div>
            <form className="trade-chat-form" onSubmit={sendChat}>
              <input
                className="input"
                placeholder="Tulis pesan tawar-menawar..."
                maxLength={240}
                value={chatText}
                onChange={(e) => setChatText(e.target.value)}
              />
              <button className="btn btn-primary btn-sm" type="submit" disabled={!chatText.trim()}>
                <Send size={15} />
              </button>
            </form>
          </div>
        </div>
      </div>
    </div>
  );
};
