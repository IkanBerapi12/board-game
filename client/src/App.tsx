import React, { useEffect, useState } from 'react';
import { Volume2, VolumeX, LogOut, AlertTriangle, Trophy } from 'lucide-react';
import { BOARD_SPACES } from '@shared/board';
import { GameState } from '@shared/types';
import { emitAction, leaveRoomSession, socket } from './socket';
import { sfx } from './sound';
import { Lobby } from './components/Lobby';
import { Board } from './components/Board';
import { Sidebar } from './components/Sidebar';
import { TitleDeedModal } from './components/TitleDeedModal';
import { AuctionModal } from './components/AuctionModal';
import { TradeModal } from './components/TradeModal';

const STORAGE_KEY = 'monopoly_session_v1';

export default function App() {
  const [gameState, setGameState] = useState<GameState | null>(null);
  const [playerId, setPlayerId] = useState<string | null>(null);
  const [selectedSpace, setSelectedSpace] = useState<number | null>(null);
  const [showTrade, setShowTrade] = useState(false);
  const [muted, setMuted] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const urlRoom = new URLSearchParams(window.location.search).get('room')?.toUpperCase() ?? '';

  const showError = (msg: string) => {
    setErrorMsg(msg);
    setTimeout(() => {
      setErrorMsg((prev) => (prev === msg ? null : prev));
    }, 4500);
  };

  useEffect(() => {
    const handleState = (next: GameState) => {
      setGameState(next);
    };
    socket.on('game:state', handleState);

    // Attempt reconnect from sessionStorage if present
    const savedRaw = sessionStorage.getItem(STORAGE_KEY);
    if (savedRaw) {
      try {
        const saved = JSON.parse(savedRaw) as { roomId: string; playerId: string };
        if (saved.roomId && saved.playerId) {
          emitAction<{ ok: boolean; roomId: string; playerId: string; state: GameState }>(
            'room:rejoin',
            saved
          )
            .then((res) => {
              setPlayerId(res.playerId);
              setGameState(res.state);
            })
            .catch(() => {
              sessionStorage.removeItem(STORAGE_KEY);
            });
        }
      } catch {
        sessionStorage.removeItem(STORAGE_KEY);
      }
    }

    return () => {
      socket.off('game:state', handleState);
    };
  }, []);

  const handleSessionReady = (roomId: string, pid: string, state: GameState) => {
    setPlayerId(pid);
    setGameState(state);
    sessionStorage.setItem(STORAGE_KEY, JSON.stringify({ roomId, playerId: pid }));
  };

  const leaveSession = () => {
    leaveRoomSession();
    sessionStorage.removeItem(STORAGE_KEY);
    setGameState(null);
    setPlayerId(null);
  };

  const toggleMute = () => {
    sfx.muted = !muted;
    setMuted(!muted);
  };

  const myDebt =
    gameState?.phase === 'debt_resolution' && gameState.debt?.debtorId === playerId
      ? gameState.debt
      : null;
  const myPlayer = gameState?.players.find((p) => p.id === playerId) ?? null;

  const myMortgageTransfer = gameState?.pendingMortgageTransfers.find(
    (t) => t.playerId === playerId && t.propertyIndices.length > 0
  );

  return (
    <div className="app-shell">
      <header className="topbar">
        <div className="brand">
          <span className="brand-logo">MONOPOLY</span>
          {gameState && (
            <span className="pill">
              Room: <strong>{gameState.roomId}</strong> •{' '}
              {gameState.mode === 'short'
                ? 'Short Game'
                : gameState.mode === 'time_limit'
                  ? 'Time Limit'
                  : 'Standard'}
            </span>
          )}
        </div>
        <div className="topbar-meta">
          <button className="btn btn-ghost btn-sm" onClick={toggleMute}>
            {muted ? <VolumeX size={16} /> : <Volume2 size={16} />}
            {muted ? 'Muted' : 'SFX On'}
          </button>
          {gameState && (
            <button className="btn btn-ghost btn-sm" onClick={leaveSession}>
              <LogOut size={16} /> Leave Room
            </button>
          )}
        </div>
      </header>

      {errorMsg && (
        <div
          style={{
            background: '#dc2626',
            color: '#fff',
            padding: '8px 18px',
            textAlign: 'center',
            fontWeight: 700,
            fontSize: '0.88rem',
          }}
        >
          {errorMsg}
        </div>
      )}

      {myDebt && myPlayer && (
        <div className="debt-banner">
          <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
            <AlertTriangle size={20} />
            <div>
              <strong>Debt Due: ${myDebt.amount}</strong> ({myDebt.reason}) — Your Cash: $
              {myPlayer.cash}. Sell buildings, mortgage properties, or trade to raise funds!
            </div>
          </div>
          <div style={{ display: 'flex', gap: 8 }}>
            <button
              className="btn btn-success btn-sm"
              disabled={myPlayer.cash < myDebt.amount}
              onClick={() =>
                emitAction('game:resolve_debt', { roomId: gameState!.roomId }).catch((e) =>
                  showError(e.message)
                )
              }
            >
              Pay ${myDebt.amount}
            </button>
            <button
              className="btn btn-ghost btn-sm"
              style={{ background: '#450a0a', borderColor: '#fecaca' }}
              onClick={() =>
                emitAction('game:bankrupt', { roomId: gameState!.roomId }).catch((e) =>
                  showError(e.message)
                )
              }
            >
              Declare Bankruptcy
            </button>
          </div>
        </div>
      )}

      {!gameState || gameState.phase === 'lobby' ? (
        <Lobby
          gameState={gameState}
          playerId={playerId}
          initialRoomCode={urlRoom}
          onSessionReady={handleSessionReady}
          onError={showError}
        />
      ) : (
        <main className="game-layout">
          <Board
            gameState={gameState}
            myPlayerId={playerId}
            onSelectSpace={setSelectedSpace}
            onError={showError}
          />
          <Sidebar
            gameState={gameState}
            myPlayerId={playerId}
            onOpenTrade={() => setShowTrade(true)}
            onSelectSpace={setSelectedSpace}
            onError={showError}
          />
        </main>
      )}

      {gameState && selectedSpace !== null && (
        <TitleDeedModal
          spaceIndex={selectedSpace}
          gameState={gameState}
          myPlayerId={playerId}
          onClose={() => setSelectedSpace(null)}
          onError={showError}
        />
      )}

      {gameState && (
        <AuctionModal
          gameState={gameState}
          myPlayerId={playerId}
          onError={showError}
        />
      )}

      {gameState && showTrade && playerId && (
        <TradeModal
          gameState={gameState}
          myPlayerId={playerId}
          onClose={() => setShowTrade(false)}
          onError={showError}
        />
      )}

      {/* Pending Mortgage Transfer Decision Modal (Rulebook p.6) */}
      {gameState && myMortgageTransfer && myPlayer && (
        <div className="modal-backdrop">
          <div className="modal-box">
            {(() => {
              const idx = myMortgageTransfer.propertyIndices[0];
              const space = BOARD_SPACES[idx];
              const principal = space.mortgage ?? 0;
              return (
                <>
                  <h3 style={{ marginTop: 0 }}>Mortgaged Property Received</h3>
                  <p style={{ color: '#cbd5e1' }}>
                    You received <strong>{space.name}</strong> (mortgaged). You paid the 10%
                    interest fee. Would you like to pay off the ${principal} mortgage principal now
                    or keep it mortgaged?
                  </p>
                  <div style={{ display: 'flex', gap: 10 }}>
                    <button
                      className="btn btn-success"
                      disabled={myPlayer.cash < principal}
                      onClick={() =>
                        emitAction('game:resolve_mortgage_transfer', {
                          roomId: gameState.roomId,
                          spaceIndex: idx,
                          action: 'unmortgage_now',
                        }).catch((e) => showError(e.message))
                      }
                    >
                      Pay ${principal} &amp; Unmortgage Now
                    </button>
                    <button
                      className="btn btn-ghost"
                      onClick={() =>
                        emitAction('game:resolve_mortgage_transfer', {
                          roomId: gameState.roomId,
                          spaceIndex: idx,
                          action: 'keep_mortgaged',
                        }).catch((e) => showError(e.message))
                      }
                    >
                      Keep Mortgaged
                    </button>
                  </div>
                </>
              );
            })()}
          </div>
        </div>
      )}

      {/* Game Over Standings Modal */}
      {gameState && gameState.phase === 'game_over' && gameState.standings && (
        <div className="modal-backdrop">
          <div className="modal-box" style={{ textAlign: 'center' }}>
            <Trophy size={44} color="#facc15" style={{ marginBottom: 8 }} />
            <h2 style={{ margin: '0 0 6px' }}>
              {gameState.players.find((p) => p.id === gameState.winnerId)?.name ?? 'Winner'} Wins!
            </h2>
            <p style={{ color: '#94a3b8', marginTop: 0 }}>{gameState.winReason}</p>
            <div style={{ display: 'grid', gap: 8, textAlign: 'left', margin: '16px 0' }}>
              {gameState.standings.map((s, i) => (
                <div key={s.playerId} className="player-row" style={{ marginBottom: 0 }}>
                  <div>
                    <strong>#{i + 1} {s.name}</strong>
                    <div style={{ fontSize: '0.75rem', color: '#94a3b8' }}>
                      Cash: ${s.cash} • Properties: ${s.propertyValue} • Buildings: ${s.buildingsValue}
                    </div>
                  </div>
                  <strong style={{ color: '#4ade80' }}>${s.total}</strong>
                </div>
              ))}
            </div>
            <button className="btn btn-primary" onClick={leaveSession}>
              Back to Lobby
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
