import React, { useEffect, useRef, useState } from 'react';
import { CheckCircle2, Gavel, Minimize2, Send, Store, XCircle } from 'lucide-react';
import { BOARD_SPACES, COLOR_GROUP_HEX } from '@shared/board';
import { GameState, TradeListing } from '@shared/types';
import { emitAction } from '../socket';

interface ListingRoomModalProps {
  gameState: GameState;
  listing: TradeListing;
  myPlayerId: string;
  onMinimize: () => void;
  onError: (msg: string) => void;
}

export const ListingRoomModal: React.FC<ListingRoomModalProps> = ({
  gameState,
  listing,
  myPlayerId,
  onMinimize,
  onError,
}) => {
  const me = gameState.players.find((p) => p.id === myPlayerId)!;
  const isSeller = listing.sellerId === myPlayerId;
  const myExistingBid = listing.bids.find((b) => b.bidderId === myPlayerId);

  const [bidCash, setBidCash] = useState(myExistingBid?.offerCash ?? 0);
  const [bidProps, setBidProps] = useState<number[]>(
    myExistingBid?.offerPropertyIndices ?? []
  );
  const [bidJail, setBidJail] = useState(myExistingBid?.offerJailCards ?? 0);
  const [chatText, setChatText] = useState('');
  const [busy, setBusy] = useState(false);

  const chatEndRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    chatEndRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [listing.messages.length]);

  const myEligibleProps = Object.values(gameState.properties).filter(
    (p) => p.ownerId === myPlayerId && p.houses === 0
  );

  const toggleProp = (idx: number) => {
    setBidProps((prev) =>
      prev.includes(idx) ? prev.filter((i) => i !== idx) : [...prev, idx]
    );
  };

  const submitBid = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusy(true);
    try {
      await emitAction('game:bid_listing', {
        roomId: gameState.roomId,
        listingId: listing.id,
        offerCash: bidCash,
        offerPropertyIndices: bidProps,
        offerJailCards: bidJail,
      });
    } catch (err) {
      onError(err instanceof Error ? err.message : 'Gagal mengirim tawaran');
    } finally {
      setBusy(false);
    }
  };

  const acceptBid = async (bidId: string) => {
    setBusy(true);
    try {
      await emitAction('game:accept_listing_bid', {
        roomId: gameState.roomId,
        listingId: listing.id,
        bidId,
      });
    } catch (err) {
      onError(err instanceof Error ? err.message : 'Gagal menyetujui tawaran');
    } finally {
      setBusy(false);
    }
  };

  const cancelListing = async () => {
    setBusy(true);
    try {
      await emitAction('game:cancel_listing', {
        roomId: gameState.roomId,
        listingId: listing.id,
      });
    } catch (err) {
      onError(err instanceof Error ? err.message : 'Gagal menutup bursa');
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
      await emitAction('game:listing_chat', {
        roomId: gameState.roomId,
        listingId: listing.id,
        text: clean,
      });
    } catch (err) {
      onError(err instanceof Error ? err.message : 'Gagal mengirim chat');
    }
  };

  const describeBid = (cash: number, props: number[], jail: number) => {
    const parts: string[] = [];
    if (cash > 0) parts.push(`$${cash}`);
    for (const idx of props) parts.push(BOARD_SPACES[idx]?.name ?? `#${idx}`);
    if (jail > 0) parts.push(`${jail} Kartu Bebas Penjara`);
    return parts.length > 0 ? parts.join(' + ') : 'Tidak ada';
  };

  return (
    <div className="modal-backdrop">
      <div
        className="modal-box"
        style={{ maxWidth: 940 }}
        onClick={(e) => e.stopPropagation()}
      >
        <div
          style={{
            display: 'flex',
            justifyContent: 'space-between',
            alignItems: 'flex-start',
            gap: 10,
            flexWrap: 'wrap',
            marginBottom: 12,
          }}
        >
          <div>
            <h3 style={{ margin: 0, display: 'flex', alignItems: 'center', gap: 8 }}>
              <Store size={19} color="#facc15" /> Bursa Lelang Tukar — Penjual:{' '}
              <span>{listing.sellerName}</span>
            </h3>
            <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap', marginTop: 6 }}>
              {(listing.offerCash ?? 0) > 0 && (
                <span
                  className="pill"
                  style={{ borderLeft: '5px solid #22c55e', background: '#0e172a', color: '#4ade80' }}
                >
                  Uang Tunai: ${listing.offerCash}
                </span>
              )}
              {listing.propertyIndices.map((idx) => {
                const sp = BOARD_SPACES[idx];
                const bar = sp.colorGroup ? COLOR_GROUP_HEX[sp.colorGroup] : '#64748b';
                return (
                  <span
                    key={idx}
                    className="pill"
                    style={{ borderLeft: `5px solid ${bar}`, background: '#0e172a' }}
                  >
                    {sp.name} (${sp.price})
                  </span>
                );
              })}
            </div>
          </div>
          <button className="btn btn-ghost btn-sm" onClick={onMinimize}>
            <Minimize2 size={15} /> Perkecil
          </button>
        </div>

        <div className="trade-room-grid">
          {/* Kolom Kiri: Daftar Tawaran Bersaing & Form Penawaran */}
          <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
            <div className="panel-card" style={{ background: '#0e172a', padding: 12 }}>
              <h4 style={{ margin: '0 0 8px', display: 'flex', alignItems: 'center', gap: 6 }}>
                <Gavel size={16} color="#facc15" /> Tawaran Pembeli Masuk ({listing.bids.length})
              </h4>
              {listing.bids.length === 0 ? (
                <div style={{ fontSize: '0.82rem', color: '#94a3b8' }}>
                  Belum ada tawaran masuk. Pembeli lain bisa menawar dengan uang atau daerahnya!
                </div>
              ) : (
                <div style={{ display: 'grid', gap: 8, maxHeight: 200, overflowY: 'auto' }}>
                  {listing.bids.map((bid) => (
                    <div
                      key={bid.id}
                      style={{
                        background: '#131f35',
                        border:
                          bid.bidderId === myPlayerId
                            ? '1px solid #38bdf8'
                            : '1px solid #2b3e63',
                        borderRadius: 10,
                        padding: '8px 10px',
                        display: 'flex',
                        justifyContent: 'space-between',
                        alignItems: 'center',
                        gap: 8,
                        flexWrap: 'wrap',
                      }}
                    >
                      <div>
                        <div style={{ fontWeight: 700, fontSize: '0.85rem' }}>
                          {bid.bidderName}{' '}
                          {bid.bidderId === myPlayerId && (
                            <span style={{ color: '#38bdf8' }}>(Tawaranmu)</span>
                          )}
                        </div>
                        <div style={{ fontSize: '0.82rem', color: '#4ade80', fontWeight: 700 }}>
                          {describeBid(bid.offerCash, bid.offerPropertyIndices, bid.offerJailCards)}
                        </div>
                      </div>
                      {isSeller && (
                        <button
                          className="btn btn-success btn-sm"
                          disabled={busy}
                          onClick={() => acceptBid(bid.id)}
                        >
                          <CheckCircle2 size={14} /> Pilih &amp; Sepakat
                        </button>
                      )}
                    </div>
                  ))}
                </div>
              )}
            </div>

            {isSeller ? (
              <button
                className="btn btn-danger"
                disabled={busy}
                onClick={cancelListing}
              >
                <XCircle size={16} /> Tutup Bursa Tanpa Menjual
              </button>
            ) : (
              <form
                className="panel-card"
                style={{ background: '#0e172a', padding: 12 }}
                onSubmit={submitBid}
              >
                <h4 style={{ margin: '0 0 8px' }}>
                  {myExistingBid ? 'Ubah / Naikkan Tawaranmu' : 'Ajukan Tawaran (Uang &/atau Daerah)'}
                </h4>
                <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 10, marginBottom: 10 }}>
                  <div>
                    <div className="form-group" style={{ marginBottom: 6 }}>
                      <label>Uang Tunai (maks ${me.cash})</label>
                      <input
                        type="number"
                        className="input"
                        min={0}
                        max={me.cash}
                        value={bidCash}
                        onChange={(e) =>
                          setBidCash(Math.max(0, Math.min(me.cash, Number(e.target.value))))
                        }
                      />
                      <div style={{ display: 'flex', gap: 4, marginTop: 4, flexWrap: 'wrap' }}>
                        {[-50, 25, 50, 100].map((d) => (
                          <button
                            key={d}
                            type="button"
                            className="btn btn-ghost btn-sm"
                            style={{ padding: '2px 7px', fontSize: '0.72rem' }}
                            onClick={() =>
                              setBidCash((prev) => Math.max(0, Math.min(me.cash, prev + d)))
                            }
                          >
                            {d > 0 ? `+$${d}` : `-$${Math.abs(d)}`}
                          </button>
                        ))}
                      </div>
                    </div>

                    {me.getOutOfJailCards.length > 0 && (
                      <div className="form-group" style={{ marginBottom: 0 }}>
                        <label>Kartu Bebas Penjara (maks {me.getOutOfJailCards.length})</label>
                        <input
                          type="number"
                          className="input"
                          min={0}
                          max={me.getOutOfJailCards.length}
                          value={bidJail}
                          onChange={(e) =>
                            setBidJail(
                              Math.max(0, Math.min(me.getOutOfJailCards.length, Number(e.target.value)))
                            )
                          }
                        />
                      </div>
                    )}
                  </div>

                  <div>
                    <label style={{ display: 'block', fontSize: '0.8rem', fontWeight: 600, color: '#94a3b8', marginBottom: 6 }}>
                      Tawarkan Daerahmu ({myEligibleProps.length})
                    </label>
                    <div style={{ maxHeight: 130, overflowY: 'auto', display: 'grid', gap: 4, background: '#0b1322', padding: 8, borderRadius: 8, border: '1px solid #2b3e63' }}>
                      {myEligibleProps.length === 0 && (
                        <span style={{ fontSize: '0.76rem', color: '#64748b' }}>
                          Belum punya properti bebas bangunan
                        </span>
                      )}
                      {myEligibleProps.map((p) => {
                        const sp = BOARD_SPACES[p.spaceIndex];
                        const bar = sp.colorGroup ? COLOR_GROUP_HEX[sp.colorGroup] : '#64748b';
                        return (
                          <label
                            key={p.spaceIndex}
                            style={{
                              display: 'flex',
                              alignItems: 'center',
                              gap: 6,
                              fontSize: '0.78rem',
                              cursor: 'pointer',
                            }}
                          >
                            <input
                              type="checkbox"
                              checked={bidProps.includes(p.spaceIndex)}
                              onChange={() => toggleProp(p.spaceIndex)}
                            />
                            <span
                              style={{
                                width: 8,
                                height: 8,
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
                </div>

                <button
                  className="btn btn-primary"
                  type="submit"
                  disabled={busy || (bidCash <= 0 && bidProps.length === 0 && bidJail <= 0)}
                  style={{ width: '100%' }}
                >
                  <Gavel size={15} />{' '}
                  {myExistingBid ? 'Perbarui Tawaran' : 'Kirim Tawaran'}
                </button>
              </form>
            )}
          </div>

          {/* Kolom Kanan: Chat Bursa Terbuka */}
          <div className="trade-chat-box">
            <div className="trade-chat-header">Chat Bursa Terbuka</div>
            <div className="trade-msg-list">
              {listing.messages.map((m) => {
                if (m.kind === 'proposal') {
                  return (
                    <div key={m.id} className="trade-proposal-card">
                      <div style={{ fontSize: '0.78rem', lineHeight: 1.35 }}>{m.text}</div>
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
                placeholder="Chat dengan penjual & penawar..."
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
