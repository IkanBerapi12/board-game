import React, { useEffect, useRef, useState } from 'react';
import { Volume2, VolumeX, LogOut, AlertTriangle, Trophy, BookOpen, Flag, MessageCircle, X } from 'lucide-react';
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
import { TradeRoomModal } from './components/TradeRoomModal';
import { CreateListingModal } from './components/CreateListingModal';
import { ListingRoomModal } from './components/ListingRoomModal';
import { RulesGuideModal } from './components/RulesGuideModal';
import { GlobalChatBox } from './components/GlobalChatBox';

const STORAGE_KEY = 'monopoly_session_v1';

export default function App() {
  const [gameState, setGameState] = useState<GameState | null>(null);
  const [playerId, setPlayerId] = useState<string | null>(null);
  const [selectedSpace, setSelectedSpace] = useState<number | null>(null);
  const [showTrade, setShowTrade] = useState(false);
  const [showCreateListing, setShowCreateListing] = useState(false);
  const [openTradeId, setOpenTradeId] = useState<string | null>(null);
  const [openListingId, setOpenListingId] = useState<string | null>(null);
  const autoOpenListingRef = useRef(false);
  const [minimizedTradeIds, setMinimizedTradeIds] = useState<Record<string, boolean>>({});
  const [showRules, setShowRules] = useState(false);
  const [showSurrenderConfirm, setShowSurrenderConfirm] = useState(false);
  const [showFloatingChat, setShowFloatingChat] = useState(false);
  const [seenGlobalCount, setSeenGlobalCount] = useState(0);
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

  useEffect(() => {
    if (!autoOpenListingRef.current || !gameState || !playerId) return;
    const latestMine = [...(gameState.tradeListings ?? [])]
      .reverse()
      .find((l) => l.status === 'open' && l.sellerId === playerId);
    if (latestMine) {
      autoOpenListingRef.current = false;
      setOpenListingId(latestMine.id);
    }
  }, [gameState, playerId]);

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
  const globalChatTotal = (gameState?.globalChat ?? []).length;
  const unreadFloating = showFloatingChat ? 0 : Math.max(0, globalChatTotal - seenGlobalCount);

  useEffect(() => {
    if (showFloatingChat) {
      setSeenGlobalCount(globalChatTotal);
    }
  }, [showFloatingChat, globalChatTotal]);

  const myMortgageTransfer = gameState?.pendingMortgageTransfers.find(
    (t) => t.playerId === playerId && t.propertyIndices.length > 0
  );

  const myNegotiatingTrades =
    gameState && playerId
      ? gameState.pendingTrades.filter(
          (t) =>
            t.status === 'negotiating' &&
            (t.partyAId === playerId || t.partyBId === playerId)
        )
      : [];

  const activeTradeRoom =
    (openTradeId
      ? myNegotiatingTrades.find((t) => t.id === openTradeId)
      : undefined) ??
    myNegotiatingTrades.find((t) => !minimizedTradeIds[t.id]) ??
    null;

  const activeListingRoom =
    openListingId && gameState
      ? (gameState.tradeListings ?? []).find(
          (l) => l.id === openListingId && l.status === 'open'
        ) ?? null
      : null;

  return (
    <div className="app-shell">
      <header className="topbar">
        <div className="brand">
          <span className="brand-logo">MONOPOLY</span>
          {gameState && (
            <span className="pill">
              Room: <strong>{gameState.roomId}</strong> •{' '}
              {gameState.mode === 'short'
                ? 'Permainan Singkat'
                : gameState.mode === 'time_limit'
                  ? 'Batas Waktu'
                  : 'Standar'}
            </span>
          )}
        </div>
        <div className="topbar-meta">
          {gameState && (
            <button
              className="btn btn-ghost btn-sm"
              onClick={() => {
                setShowFloatingChat((prev) => !prev);
                setSeenGlobalCount(globalChatTotal);
              }}
            >
              <MessageCircle size={16} color="#38bdf8" /> Chat Global
              {unreadFloating > 0 && (
                <span
                  style={{
                    background: '#ef4444',
                    color: '#fff',
                    borderRadius: 999,
                    padding: '0 6px',
                    fontSize: '0.7rem',
                    fontWeight: 800,
                  }}
                >
                  {unreadFloating}
                </span>
              )}
            </button>
          )}
          <button className="btn btn-ghost btn-sm" onClick={() => setShowRules(true)}>
            <BookOpen size={16} /> Peraturan
          </button>
          <button className="btn btn-ghost btn-sm" onClick={toggleMute}>
            {muted ? <VolumeX size={16} /> : <Volume2 size={16} />}
            {muted ? 'Bisu' : 'Suara Aktif'}
          </button>
          {gameState &&
            gameState.phase !== 'lobby' &&
            gameState.phase !== 'game_over' &&
            myPlayer &&
            !myPlayer.bankrupt && (
              <button
                className="btn btn-danger btn-sm"
                disabled={gameState.phase === 'auction'}
                title={
                  gameState.phase === 'auction'
                    ? 'Selesaikan lelang berjalan terlebih dahulu'
                    : 'Menyerah & lelang semua daerahmu lewat Bank'
                }
                onClick={() => setShowSurrenderConfirm(true)}
              >
                <Flag size={16} /> Menyerah
              </button>
            )}
          {gameState && (
            <button className="btn btn-ghost btn-sm" onClick={leaveSession}>
              <LogOut size={16} /> Keluar Room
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
              <strong>Utang Jatuh Tempo: ${myDebt.amount}</strong> ({myDebt.reason}) — Uangmu: $
              {myPlayer.cash}. Jual bangunan, gadai properti, atau lakukan Trade untuk melunasinya!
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
              Bayar ${myDebt.amount}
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
              Nyatakan Bangkrut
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
            onOpenCreateListing={() => setShowCreateListing(true)}
            onOpenTradeRoom={(tid) => {
              setMinimizedTradeIds((prev) => ({ ...prev, [tid]: false }));
              setOpenTradeId(tid);
            }}
            onOpenListingRoom={(lid) => setOpenListingId(lid)}
            onSelectSpace={setSelectedSpace}
            onError={showError}
          />
        </main>
      )}

      {showRules && <RulesGuideModal onClose={() => setShowRules(false)} />}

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
          onCreated={() => setOpenTradeId(null)}
          onClose={() => setShowTrade(false)}
          onError={showError}
        />
      )}

      {gameState && showCreateListing && playerId && (
        <CreateListingModal
          gameState={gameState}
          myPlayerId={playerId}
          onCreated={() => {
            autoOpenListingRef.current = true;
          }}
          onClose={() => setShowCreateListing(false)}
          onError={showError}
        />
      )}

      {gameState && activeListingRoom && playerId && (
        <ListingRoomModal
          gameState={gameState}
          listing={activeListingRoom}
          myPlayerId={playerId}
          onMinimize={() => setOpenListingId(null)}
          onError={showError}
        />
      )}

      {gameState && activeTradeRoom && playerId && (
        <TradeRoomModal
          gameState={gameState}
          trade={activeTradeRoom}
          myPlayerId={playerId}
          onMinimize={() => {
            setMinimizedTradeIds((prev) => ({ ...prev, [activeTradeRoom.id]: true }));
            setOpenTradeId(null);
          }}
          onError={showError}
        />
      )}

      {/* Modal Pilihan Properti Tergadai */}
      {gameState && myMortgageTransfer && myPlayer && (
        <div className="modal-backdrop">
          <div className="modal-box">
            {(() => {
              const idx = myMortgageTransfer.propertyIndices[0];
              const space = BOARD_SPACES[idx];
              const principal = space.mortgage ?? 0;
              return (
                <>
                  <h3 style={{ marginTop: 0 }}>Properti Tergadai Diterima</h3>
                  <p style={{ color: '#cbd5e1' }}>
                    Kamu menerima <strong>{space.name}</strong> (status tergadai). Biaya bunga
                    transfer 10% telah dibayar. Apakah kamu ingin melunasi pokok gadai sebesar $
                    {principal} sekarang atau membiarkannya tetap digadai?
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
                      Bayar ${principal} &amp; Tebus Sekarang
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
                      Biarkan Tergadai
                    </button>
                  </div>
                </>
              );
            })()}
          </div>
        </div>
      )}

      {/* Modal Konfirmasi Menyerah */}
      {gameState && showSurrenderConfirm && myPlayer && !myPlayer.bankrupt && (
        <div className="modal-backdrop" onClick={() => setShowSurrenderConfirm(false)}>
          <div className="modal-box" onClick={(e) => e.stopPropagation()}>
            <h3 style={{ marginTop: 0, display: 'flex', alignItems: 'center', gap: 8 }}>
              <Flag size={20} color="#ef4444" /> Konfirmasi Menyerah
            </h3>
            <p style={{ color: '#cbd5e1', lineHeight: 1.5 }}>
              Kamu yakin ingin menyerah? Semua bangunanmu akan dicairkan ke Bank, dan seluruh
              properti/daerah milikmu akan langsung dilelang oleh Bank mulai harga <strong>50%</strong>{' '}
              kepada pemain lain yang masih bertahan.
            </p>
            <div style={{ display: 'flex', gap: 10, justifyContent: 'flex-end' }}>
              <button
                className="btn btn-ghost"
                onClick={() => setShowSurrenderConfirm(false)}
              >
                Batal
              </button>
              <button
                className="btn btn-danger"
                onClick={() => {
                  setShowSurrenderConfirm(false);
                  emitAction('game:surrender', { roomId: gameState.roomId }).catch((e) =>
                    showError(e.message)
                  );
                }}
              >
                Ya, Menyerah &amp; Lelang Daerah
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Modal Klasemen Akhir Permainan */}
      {gameState && gameState.phase === 'game_over' && gameState.standings && (
        <div className="modal-backdrop">
          <div className="modal-box" style={{ textAlign: 'center' }}>
            <Trophy size={44} color="#facc15" style={{ marginBottom: 8 }} />
            <h2 style={{ margin: '0 0 6px' }}>
              {gameState.players.find((p) => p.id === gameState.winnerId)?.name ?? 'Pemenang'} Menang!
            </h2>
            <p style={{ color: '#94a3b8', marginTop: 0 }}>{gameState.winReason}</p>
            <div style={{ display: 'grid', gap: 8, textAlign: 'left', margin: '16px 0' }}>
              {gameState.standings.map((s, i) => (
                <div key={s.playerId} className="player-row" style={{ marginBottom: 0 }}>
                  <div>
                    <strong>#{i + 1} {s.name}</strong>
                    <div style={{ fontSize: '0.75rem', color: '#94a3b8' }}>
                      Tunai: ${s.cash} • Properti: ${s.propertyValue} • Bangunan: ${s.buildingsValue}
                    </div>
                  </div>
                  <strong style={{ color: '#4ade80' }}>${s.total}</strong>
                </div>
              ))}
            </div>
            <button className="btn btn-primary" onClick={leaveSession}>
              Kembali ke Lobby
            </button>
          </div>
        </div>
      )}
      {/* Floating Chat Global Drawer (dapat dibuka kapan saja sepanjang permainan) */}
      {gameState && showFloatingChat && (
        <div
          className="panel-card"
          style={{
            position: 'fixed',
            right: 16,
            bottom: 16,
            width: 'min(360px, 92vw)',
            zIndex: 1200,
            boxShadow: '0 20px 50px rgba(0, 0, 0, 0.7)',
            borderColor: '#38bdf8',
          }}
        >
          <div
            style={{
              display: 'flex',
              justifyContent: 'space-between',
              alignItems: 'center',
              marginBottom: 8,
            }}
          >
            <strong style={{ display: 'flex', alignItems: 'center', gap: 6, fontSize: '0.94rem' }}>
              <MessageCircle size={16} color="#38bdf8" /> Room Chat Global
            </strong>
            <button
              className="btn btn-ghost btn-sm"
              onClick={() => setShowFloatingChat(false)}
              aria-label="Tutup Chat Global"
            >
              <X size={15} />
            </button>
          </div>
          <GlobalChatBox
            gameState={gameState}
            myPlayerId={playerId}
            onError={showError}
            height={220}
          />
        </div>
      )}
    </div>
  );
}
