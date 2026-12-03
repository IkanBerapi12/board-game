import React, { useEffect, useRef, useState } from 'react';
import { Gavel, MessageCircle, Send } from 'lucide-react';
import { BOARD_SPACES } from '@shared/board';
import { getAuctionMinBid } from '@shared/engine/gameEngine';
import { GameState } from '@shared/types';
import { emitAction } from '../socket';

interface AuctionModalProps {
  gameState: GameState;
  myPlayerId: string | null;
  onError: (msg: string) => void;
}

export const AuctionModal: React.FC<AuctionModalProps> = ({
  gameState,
  myPlayerId,
  onError,
}) => {
  const auction = gameState.auction;
  const minBid = auction ? getAuctionMinBid(auction) : 1;
  const [bidAmount, setBidAmount] = useState(minBid);
  const [chatText, setChatText] = useState('');
  const chatEndRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    if (!auction) return;
    const nextMin = getAuctionMinBid(auction);
    setBidAmount(auction.highestBid === 0 ? nextMin : Math.max(nextMin, auction.highestBid + 10));
  }, [auction?.highestBid, auction?.propertyIndex, auction?.startingBid]);

  useEffect(() => {
    chatEndRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [auction?.messages?.length, auction?.propertyIndex]);

  if (gameState.phase !== 'auction' || !auction) return null;

  const space = BOARD_SPACES[auction.propertyIndex];
  const currentBidderId = auction.activeBidderIds[auction.currentBidderIndex];
  const currentBidder = gameState.players.find((p) => p.id === currentBidderId);
  const highestBidder = auction.highestBidderId
    ? gameState.players.find((p) => p.id === auction.highestBidderId)
    : null;
  const creditor =
    auction.proceedsCreditorId && (auction.remainingDebtToCreditor ?? 0) > 0
      ? gameState.players.find((p) => p.id === auction.proceedsCreditorId)
      : null;
  const myTurn = myPlayerId === currentBidderId;
  const me = gameState.players.find((p) => p.id === myPlayerId);
  const canChat = Boolean(me && !me.bankrupt);

  const placeBid = (amount: number) => {
    emitAction('game:bid', { roomId: gameState.roomId, amount }).catch((e) =>
      onError(e.message)
    );
  };

  const pass = () => {
    emitAction('game:pass_auction', { roomId: gameState.roomId }).catch((e) =>
      onError(e.message)
    );
  };

  const sendChat = (e: React.FormEvent) => {
    e.preventDefault();
    const clean = chatText.trim();
    if (!clean) return;
    emitAction('game:auction_chat', { roomId: gameState.roomId, text: clean })
      .then(() => setChatText(''))
      .catch((err) => onError(err.message));
  };

  const reasonLabel =
    auction.reason === 'bankruptcy'
      ? `Lelang aset pemain bangkrut • Harga buka 50% ($${auction.startingBid})`
      : auction.reason === 'surrender'
        ? `Lelang aset pemain menyerah • Harga buka 50% ($${auction.startingBid})`
        : 'Properti ditolak — penawaran terbuka';

  const quickButtons =
    auction.highestBid === 0
      ? [0, 10, 25, 50, 100].map((inc) => ({
          label: inc === 0 ? `Buka $${minBid}` : `Tawar $${minBid + inc}`,
          target: minBid + inc,
        }))
      : [1, 10, 25, 50, 100].map((inc) => ({
          label: `Tawar $${auction.highestBid + inc} (+$${inc})`,
          target: auction.highestBid + inc,
        }));

  return (
    <div className="modal-backdrop">
      <div className="modal-box" style={{ maxWidth: 880 }}>
        <div
          style={{
            display: 'flex',
            justifyContent: 'space-between',
            alignItems: 'center',
            gap: 10,
            marginBottom: 12,
            flexWrap: 'wrap',
          }}
        >
          <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
            <Gavel size={22} color="#facc15" />
            <div>
              <h2 style={{ margin: 0 }}>Lelang Bank — {space.name}</h2>
              <div style={{ fontSize: '0.82rem', color: '#94a3b8' }}>{reasonLabel}</div>
            </div>
          </div>
          {auction.queuedPropertyIndices.length > 0 && (
            <span className="pill" style={{ borderColor: '#facc15', color: '#fef08a' }}>
              Antrean: +{auction.queuedPropertyIndices.length} daerah lagi
            </span>
          )}
        </div>

        <div
          style={{
            display: 'grid',
            gridTemplateColumns: 'repeat(auto-fit, minmax(300px, 1fr))',
            gap: 14,
            alignItems: 'stretch',
          }}
        >
          {/* Left column: Property & Bidding Controls */}
          <div style={{ display: 'flex', flexDirection: 'column', justifyContent: 'space-between' }}>
            <div>
              <div className="panel-card" style={{ background: '#0e172a', marginBottom: 12 }}>
                <div style={{ fontSize: '1.15rem', fontWeight: 800 }}>{space.name}</div>
                <div style={{ fontSize: '0.84rem', color: '#94a3b8' }}>
                  Harga Resmi: ${space.price} • Nilai Gadai (50%): ${space.mortgage} • Minimal Buka: ${auction.startingBid}
                </div>
                <div style={{ marginTop: 10, fontSize: '1.15rem', fontWeight: 800, color: '#4ade80' }}>
                  Tawaran Tertinggi: ${auction.highestBid}{' '}
                  {highestBidder ? `oleh ${highestBidder.name}` : '(Belum ada penawar)'}
                </div>
                {creditor && (
                  <div
                    style={{
                      marginTop: 8,
                      fontSize: '0.78rem',
                      color: '#fde68a',
                      background: 'rgba(234, 179, 8, 0.12)',
                      padding: '6px 8px',
                      borderRadius: 8,
                    }}
                  >
                    Hasil lelang disalurkan ke <strong>{creditor.name}</strong> untuk membayar sisa utang sewa (${auction.remainingDebtToCreditor}).
                  </div>
                )}
              </div>

              <div style={{ marginBottom: 12 }}>
                <div style={{ fontSize: '0.82rem', color: '#94a3b8', marginBottom: 6 }}>
                  Status Penawar (menang jika lawan klik Lewati):
                </div>
                <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6 }}>
                  {auction.activeBidderIds.map((id) => {
                    const p = gameState.players.find((pl) => pl.id === id);
                    const passed = auction.passedPlayerIds.includes(id);
                    const isCurrent = id === currentBidderId;
                    return (
                      <span
                        key={id}
                        className="pill"
                        style={{
                          borderColor: isCurrent ? '#facc15' : undefined,
                          opacity: passed ? 0.45 : 1,
                          textDecoration: passed ? 'line-through' : undefined,
                        }}
                      >
                        {p?.name} (${p?.cash})
                      </span>
                    );
                  })}
                </div>
              </div>
            </div>

            {myTurn && me ? (
              <div className="panel-card" style={{ background: '#0e172a' }}>
                <div style={{ fontSize: '0.82rem', color: '#fde68a', fontWeight: 700, marginBottom: 8 }}>
                  Giliranmu menawar! Minimal: ${minBid}
                </div>
                <div style={{ display: 'flex', gap: 6, marginBottom: 10, flexWrap: 'wrap' }}>
                  {quickButtons.map((btn) => (
                    <button
                      key={btn.label}
                      className="btn btn-primary btn-sm"
                      disabled={btn.target > me.cash}
                      onClick={() => placeBid(btn.target)}
                    >
                      {btn.label}
                    </button>
                  ))}
                </div>
                <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
                  <input
                    type="number"
                    className="input"
                    style={{ flex: '1 1 110px' }}
                    min={minBid}
                    max={me.cash}
                    value={bidAmount}
                    onChange={(e) => setBidAmount(Number(e.target.value))}
                  />
                  <button
                    className="btn btn-success btn-sm"
                    disabled={bidAmount < minBid || bidAmount > me.cash}
                    onClick={() => placeBid(bidAmount)}
                  >
                    Ajukan Tawaran
                  </button>
                  <button className="btn btn-danger btn-sm" onClick={pass}>
                    Lewati
                  </button>
                </div>
              </div>
            ) : (
              <div className="panel-card" style={{ background: '#0e172a', textAlign: 'center' }}>
                <p style={{ color: '#facc15', fontWeight: 600, margin: 0, fontSize: '0.9rem' }}>
                  Menunggu {currentBidder?.name} menawar atau melewati...
                </p>
              </div>
            )}
          </div>

          {/* Right column: Dedicated Per-Region Auction Chat Room */}
          <div
            className="panel-card"
            style={{
              background: '#0b1222',
              display: 'flex',
              flexDirection: 'column',
              minHeight: 300,
              maxHeight: 380,
            }}
          >
            <div
              style={{
                display: 'flex',
                alignItems: 'center',
                gap: 6,
                marginBottom: 8,
                paddingBottom: 8,
                borderBottom: '1px solid #1e293b',
              }}
            >
              <MessageCircle size={16} color="#38bdf8" />
              <strong style={{ fontSize: '0.9rem' }}>Room Chat Daerah: {space.name}</strong>
            </div>

            <div
              style={{
                flex: 1,
                overflowY: 'auto',
                display: 'flex',
                flexDirection: 'column',
                gap: 6,
                paddingRight: 4,
                marginBottom: 10,
              }}
            >
              {(auction.messages ?? []).map((msg) => {
                const isSystem = msg.kind === 'system';
                const isMine = msg.senderId === myPlayerId && !isSystem;
                return (
                  <div
                    key={msg.id}
                    style={{
                      alignSelf: isSystem ? 'stretch' : isMine ? 'flex-end' : 'flex-start',
                      maxWidth: isSystem ? '100%' : '88%',
                      background: isSystem
                        ? 'rgba(56, 189, 248, 0.1)'
                        : isMine
                          ? '#1d4ed8'
                          : '#1e293b',
                      border: isSystem ? '1px solid rgba(56, 189, 248, 0.25)' : 'none',
                      color: isSystem ? '#bae6fd' : '#f8fafc',
                      padding: isSystem ? '6px 9px' : '7px 10px',
                      borderRadius: 10,
                      fontSize: '0.8rem',
                    }}
                  >
                    {!isSystem && (
                      <div style={{ fontSize: '0.7rem', color: '#94a3b8', marginBottom: 2 }}>
                        {msg.senderName}
                      </div>
                    )}
                    <div>{msg.text}</div>
                  </div>
                );
              })}
              <div ref={chatEndRef} />
            </div>

            <form onSubmit={sendChat} style={{ display: 'flex', gap: 6 }}>
              <input
                type="text"
                className="input"
                style={{ flex: 1, fontSize: '0.85rem', padding: '7px 10px' }}
                placeholder={
                  canChat
                    ? `Diskusi lelang ${space.name}...`
                    : 'Pemain bangkrut hanya bisa menyimak'
                }
                disabled={!canChat}
                maxLength={240}
                value={chatText}
                onChange={(e) => setChatText(e.target.value)}
              />
              <button
                type="submit"
                className="btn btn-primary btn-sm"
                disabled={!canChat || !chatText.trim()}
              >
                <Send size={14} />
              </button>
            </form>
          </div>
        </div>
      </div>
    </div>
  );
};
