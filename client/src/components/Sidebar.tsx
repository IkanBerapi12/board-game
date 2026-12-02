import React, { useState, useEffect } from 'react';
import { ArrowLeftRight, Home, Building2, Clock, ScrollText, Users } from 'lucide-react';
import { BOARD_SPACES, COLOR_GROUP_HEX, TOKENS } from '@shared/board';
import { GameState } from '@shared/types';
import { calculatePlayerNetWorth } from './netWorth';
import { emitAction } from '../socket';

interface SidebarProps {
  gameState: GameState;
  myPlayerId: string | null;
  onOpenTrade: () => void;
  onSelectSpace: (index: number) => void;
  onError: (msg: string) => void;
}

export const Sidebar: React.FC<SidebarProps> = ({
  gameState,
  myPlayerId,
  onOpenTrade,
  onSelectSpace,
  onError,
}) => {
  const [now, setNow] = useState(Date.now());
  const currentPlayer = gameState.players[gameState.currentPlayerIndex];

  useEffect(() => {
    if (gameState.mode !== 'time_limit' || !gameState.endsAt) return;
    const t = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(t);
  }, [gameState.mode, gameState.endsAt]);

  const remainingMs =
    gameState.mode === 'time_limit' && gameState.endsAt
      ? Math.max(0, gameState.endsAt - now)
      : null;

  const formatTimer = (ms: number) => {
    const totalSec = Math.floor(ms / 1000);
    const mins = Math.floor(totalSec / 60);
    const secs = totalSec % 60;
    return `${mins}:${secs.toString().padStart(2, '0')}`;
  };

  const myIncomingTrades = gameState.pendingTrades.filter(
    (t) => t.status === 'pending' && t.toPlayerId === myPlayerId
  );
  const myOutgoingTrades = gameState.pendingTrades.filter(
    (t) => t.status === 'pending' && t.fromPlayerId === myPlayerId
  );

  const myProperties = Object.values(gameState.properties).filter(
    (p) => p.ownerId === myPlayerId
  );

  return (
    <div className="sidebar">
      {/* Bank Supply & Mode Info */}
      <div className="panel-card" style={{ padding: 14 }}>
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: 8 }}>
          <div style={{ display: 'flex', gap: 8 }}>
            <span className="pill" title="Remaining Houses in Bank">
              <Home size={14} color="#4ade80" /> Houses: {gameState.bankHouses}/32
            </span>
            <span className="pill" title="Remaining Hotels in Bank">
              <Building2 size={14} color="#f87171" /> Hotels: {gameState.bankHotels}/12
            </span>
          </div>
          {remainingMs !== null && (
            <span className="pill" style={{ color: '#facc15' }}>
              <Clock size={14} /> {formatTimer(remainingMs)}
            </span>
          )}
        </div>
      </div>

      {/* Pending Trades */}
      {(myIncomingTrades.length > 0 || myOutgoingTrades.length > 0) && (
        <div className="panel-card" style={{ padding: 14, borderColor: '#a855f7' }}>
          <h3 style={{ margin: '0 0 10px', fontSize: '0.95rem' }}>Pending Trade Offers</h3>
          {myIncomingTrades.map((t) => {
            const from = gameState.players.find((p) => p.id === t.fromPlayerId);
            return (
              <div key={t.id} className="panel-card" style={{ background: '#0e172a', padding: 10, marginBottom: 8 }}>
                <div style={{ fontSize: '0.83rem', marginBottom: 6 }}>
                  <strong>{from?.name}</strong> offers: ${t.offerCash}
                  {t.offerJailCards > 0 && ` + ${t.offerJailCards} Jail Card`}
                  {t.offerPropertyIndices.length > 0 &&
                    ` + ${t.offerPropertyIndices.map((i) => BOARD_SPACES[i].name).join(', ')}`}
                </div>
                <div style={{ fontSize: '0.83rem', marginBottom: 8, color: '#cbd5e1' }}>
                  For your: ${t.requestCash}
                  {t.requestJailCards > 0 && ` + ${t.requestJailCards} Jail Card`}
                  {t.requestPropertyIndices.length > 0 &&
                    ` + ${t.requestPropertyIndices.map((i) => BOARD_SPACES[i].name).join(', ')}`}
                </div>
                <div style={{ display: 'flex', gap: 8 }}>
                  <button
                    className="btn btn-success btn-sm"
                    onClick={() =>
                      emitAction('game:respond_trade', {
                        roomId: gameState.roomId,
                        tradeId: t.id,
                        decision: 'accept',
                      }).catch((e) => onError(e.message))
                    }
                  >
                    Accept
                  </button>
                  <button
                    className="btn btn-danger btn-sm"
                    onClick={() =>
                      emitAction('game:respond_trade', {
                        roomId: gameState.roomId,
                        tradeId: t.id,
                        decision: 'decline',
                      }).catch((e) => onError(e.message))
                    }
                  >
                    Decline
                  </button>
                </div>
              </div>
            );
          })}
          {myOutgoingTrades.map((t) => {
            const to = gameState.players.find((p) => p.id === t.toPlayerId);
            return (
              <div key={t.id} style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', fontSize: '0.8rem', marginBottom: 4 }}>
                <span>Waiting on {to?.name}...</span>
                <button
                  className="btn btn-ghost btn-sm"
                  onClick={() =>
                    emitAction('game:respond_trade', {
                      roomId: gameState.roomId,
                      tradeId: t.id,
                      decision: 'cancel',
                    }).catch((e) => onError(e.message))
                  }
                >
                  Cancel
                </button>
              </div>
            );
          })}
        </div>
      )}

      {/* Players */}
      <div className="panel-card" style={{ padding: 14 }}>
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 10 }}>
          <h3 style={{ margin: 0, fontSize: '0.98rem', display: 'flex', alignItems: 'center', gap: 6 }}>
            <Users size={16} /> Players
          </h3>
          {myPlayerId &&
            !gameState.players.find((p) => p.id === myPlayerId)?.bankrupt &&
            gameState.phase !== 'game_over' && (
              <button className="btn btn-primary btn-sm" onClick={onOpenTrade}>
                <ArrowLeftRight size={14} /> Trade
              </button>
            )}
        </div>

        {gameState.players.map((p) => {
          const token = TOKENS.find((t) => t.id === p.token);
          const ownedProps = Object.values(gameState.properties).filter(
            (pr) => pr.ownerId === p.id
          );
          const net = calculatePlayerNetWorth(gameState, p);

          return (
            <div
              key={p.id}
              className={`player-row ${currentPlayer?.id === p.id ? 'active' : ''} ${
                p.bankrupt ? 'bankrupt' : ''
              }`}
            >
              <div style={{ display: 'flex', alignItems: 'center', gap: 8, minWidth: 0 }}>
                <span
                  style={{
                    width: 28,
                    height: 28,
                    borderRadius: '50%',
                    background: p.color,
                    display: 'inline-flex',
                    alignItems: 'center',
                    justifyContent: 'center',
                    flexShrink: 0,
                  }}
                >
                  {token?.emoji}
                </span>
                <div style={{ minWidth: 0 }}>
                  <div style={{ fontWeight: 700, fontSize: '0.86rem', whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>
                    {p.name} {p.id === myPlayerId ? '(You)' : ''}
                    {p.inJail && ' 🔒'}
                    {p.bankrupt && ' 💀'}
                  </div>
                  <div style={{ fontSize: '0.72rem', color: '#94a3b8' }}>
                    Net: ${net} • {ownedProps.length} deeds
                    {p.getOutOfJailCards.length > 0 && ` • ${p.getOutOfJailCards.length} GOOJF`}
                  </div>
                  {ownedProps.length > 0 && (
                    <div style={{ display: 'flex', flexWrap: 'wrap', gap: 3, marginTop: 3 }}>
                      {ownedProps.map((op) => {
                        const sp = BOARD_SPACES[op.spaceIndex];
                        const bg = sp.colorGroup
                          ? COLOR_GROUP_HEX[sp.colorGroup]
                          : sp.type === 'railroad'
                            ? '#64748b'
                            : '#eab308';
                        return (
                          <span
                            key={op.spaceIndex}
                            onClick={() => onSelectSpace(op.spaceIndex)}
                            title={sp.name}
                            style={{
                              width: 10,
                              height: 10,
                              borderRadius: 2,
                              background: bg,
                              opacity: op.mortgaged ? 0.35 : 1,
                              cursor: 'pointer',
                              border: '1px solid rgba(255,255,255,0.4)',
                            }}
                          />
                        );
                      })}
                    </div>
                  )}
                </div>
              </div>
              <div style={{ fontWeight: 800, color: '#4ade80', fontSize: '0.96rem', flexShrink: 0 }}>
                ${p.cash}
              </div>
            </div>
          );
        })}
      </div>

      {/* My Properties Quick Access */}
      {myProperties.length > 0 && (
        <div className="panel-card" style={{ padding: 14 }}>
          <h3 style={{ margin: '0 0 8px', fontSize: '0.94rem' }}>
            Your Properties ({myProperties.length}) — click to build/mortgage
          </h3>
          <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6 }}>
            {myProperties.map((p) => {
              const sp = BOARD_SPACES[p.spaceIndex];
              const color = sp.colorGroup ? COLOR_GROUP_HEX[sp.colorGroup] : '#64748b';
              return (
                <button
                  key={p.spaceIndex}
                  className="btn btn-ghost btn-sm"
                  style={{ borderLeft: `4px solid ${color}`, opacity: p.mortgaged ? 0.6 : 1 }}
                  onClick={() => onSelectSpace(p.spaceIndex)}
                >
                  {sp.name}
                  {p.houses === 5 ? ' 🏨' : p.houses > 0 ? ` 🏠×${p.houses}` : ''}
                  {p.mortgaged ? ' (M)' : ''}
                </button>
              );
            })}
          </div>
        </div>
      )}

      {/* Event Log */}
      <div className="panel-card" style={{ padding: 14 }}>
        <h3 style={{ margin: '0 0 8px', fontSize: '0.95rem', display: 'flex', alignItems: 'center', gap: 6 }}>
          <ScrollText size={16} /> Game Log
        </h3>
        <div className="log-list">
          {gameState.logs.map((entry) => (
            <div key={entry.id} className={`log-item ${entry.type}`}>
              {entry.message}
            </div>
          ))}
        </div>
      </div>
    </div>
  );
};
