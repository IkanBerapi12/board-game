import React, { useState, useEffect } from 'react';
import { Gavel } from 'lucide-react';
import { BOARD_SPACES } from '@shared/board';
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
  const minBid = auction ? Math.max(1, auction.highestBid + 1) : 1;
  const [bidAmount, setBidAmount] = useState(minBid);

  useEffect(() => {
    setBidAmount(Math.max(1, (auction?.highestBid ?? 0) + 10));
  }, [auction?.highestBid, auction?.propertyIndex]);

  if (gameState.phase !== 'auction' || !auction) return null;

  const space = BOARD_SPACES[auction.propertyIndex];
  const currentBidderId = auction.activeBidderIds[auction.currentBidderIndex];
  const currentBidder = gameState.players.find((p) => p.id === currentBidderId);
  const highestBidder = auction.highestBidderId
    ? gameState.players.find((p) => p.id === auction.highestBidderId)
    : null;
  const myTurn = myPlayerId === currentBidderId;
  const me = gameState.players.find((p) => p.id === myPlayerId);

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

  return (
    <div className="modal-backdrop">
      <div className="modal-box">
        <div style={{ display: 'flex', alignItems: 'center', gap: 10, marginBottom: 10 }}>
          <Gavel size={22} color="#facc15" />
          <div>
            <h2 style={{ margin: 0 }}>Lelang Bank</h2>
            <div style={{ fontSize: '0.82rem', color: '#94a3b8' }}>
              {auction.reason === 'bankruptcy'
                ? 'Lelang aset pemain yang bangkrut'
                : 'Properti ditolak — penawaran terbuka'}
            </div>
          </div>
        </div>

        <div className="panel-card" style={{ background: '#0e172a', marginBottom: 14 }}>
          <div style={{ fontSize: '1.15rem', fontWeight: 800 }}>{space.name}</div>
          <div style={{ fontSize: '0.85rem', color: '#94a3b8' }}>
            Harga Resmi: ${space.price} • Nilai Gadai: ${space.mortgage}
          </div>
          <div style={{ marginTop: 10, fontSize: '1.2rem', fontWeight: 800, color: '#4ade80' }}>
            Tawaran Tertinggi: ${auction.highestBid}{' '}
            {highestBidder ? `oleh ${highestBidder.name}` : '(Belum ada penawar)'}
          </div>
        </div>

        <div style={{ marginBottom: 14 }}>
          <div style={{ fontSize: '0.82rem', color: '#94a3b8', marginBottom: 6 }}>
            Status Penawar:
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

        {myTurn && me ? (
          <div>
            <div style={{ display: 'flex', gap: 8, marginBottom: 10, flexWrap: 'wrap' }}>
              {[1, 10, 25, 50, 100].map((inc) => {
                const target = auction.highestBid + inc;
                return (
                  <button
                    key={inc}
                    className="btn btn-primary btn-sm"
                    disabled={target > me.cash}
                    onClick={() => placeBid(target)}
                  >
                    Tawar ${target} (+${inc})
                  </button>
                );
              })}
            </div>
            <div style={{ display: 'flex', gap: 8 }}>
              <input
                type="number"
                className="input"
                min={minBid}
                max={me.cash}
                value={bidAmount}
                onChange={(e) => setBidAmount(Number(e.target.value))}
              />
              <button
                className="btn btn-success"
                disabled={bidAmount < minBid || bidAmount > me.cash}
                onClick={() => placeBid(bidAmount)}
              >
                Ajukan Tawaran
              </button>
              <button className="btn btn-danger" onClick={pass}>
                Lewati
              </button>
            </div>
          </div>
        ) : (
          <p style={{ textAlign: 'center', color: '#facc15', fontWeight: 600, margin: 0 }}>
            Menunggu {currentBidder?.name} menawar atau melewati...
          </p>
        )}
      </div>
    </div>
  );
};
