import React, { useState, useEffect, useRef } from 'react';
import { ArrowLeftRight, Home, Building2, Clock, ScrollText, Users, Store, MessageCircle } from 'lucide-react';
import { BOARD_SPACES, COLOR_GROUP_HEX, TOKENS } from '@shared/board';
import { GameState } from '@shared/types';
import { calculatePlayerNetWorth } from './netWorth';
import { emitAction } from '../socket';
import { sfx } from '../sound';
import { GlobalChatBox } from './GlobalChatBox';

interface SidebarProps {
  gameState: GameState;
  myPlayerId: string | null;
  onOpenTrade: () => void;
  onOpenCreateListing: () => void;
  onOpenTradeRoom: (tradeId: string) => void;
  onOpenListingRoom: (listingId: string) => void;
  onSelectSpace: (index: number) => void;
  onError: (msg: string) => void;
}

interface CashDeltaEvent {
  id: number;
  delta: number;
}

export const Sidebar: React.FC<SidebarProps> = ({
  gameState,
  myPlayerId,
  onOpenTrade,
  onOpenCreateListing,
  onOpenTradeRoom,
  onOpenListingRoom,
  onSelectSpace,
  onError,
}) => {
  const [now, setNow] = useState(Date.now());
  const [bottomTab, setBottomTab] = useState<'chat' | 'log'>('chat');
  const [seenGlobalCount, setSeenGlobalCount] = useState<number>(
    (gameState.globalChat ?? []).length
  );
  const currentPlayer = gameState.players[gameState.currentPlayerIndex];
  const globalChatCount = (gameState.globalChat ?? []).length;
  const unreadGlobal = bottomTab === 'chat' ? 0 : Math.max(0, globalChatCount - seenGlobalCount);

  useEffect(() => {
    if (bottomTab === 'chat') {
      setSeenGlobalCount(globalChatCount);
    }
  }, [bottomTab, globalChatCount]);

  const prevCashRef = useRef<Record<string, number> | null>(null);
  const eventSeqRef = useRef(0);
  const [displayCash, setDisplayCash] = useState<Record<string, number>>(() => {
    const init: Record<string, number> = {};
    for (const p of gameState.players) init[p.id] = p.cash;
    return init;
  });
  const [cashEvents, setCashEvents] = useState<Record<string, CashDeltaEvent>>({});
  const animCashRef = useRef<Record<string, number>>({});
  const cashTimersRef = useRef<Record<string, number>>({});
  const rafRef = useRef<number | null>(null);

  useEffect(() => {
    if (!prevCashRef.current) {
      const init: Record<string, number> = {};
      for (const p of gameState.players) {
        init[p.id] = p.cash;
        animCashRef.current[p.id] = p.cash;
      }
      prevCashRef.current = init;
      setDisplayCash(init);
      return;
    }

    const nextPrev: Record<string, number> = { ...prevCashRef.current };
    const changed: Array<{ id: string; from: number; to: number; delta: number }> = [];

    for (const p of gameState.players) {
      const prev = nextPrev[p.id];
      if (prev === undefined) {
        nextPrev[p.id] = p.cash;
        animCashRef.current[p.id] = p.cash;
        setDisplayCash((d) => ({ ...d, [p.id]: p.cash }));
        continue;
      }
      if (prev !== p.cash) {
        changed.push({
          id: p.id,
          from: animCashRef.current[p.id] ?? prev,
          to: p.cash,
          delta: p.cash - prev,
        });
        nextPrev[p.id] = p.cash;
      }
    }
    prevCashRef.current = nextPrev;

    if (changed.length === 0) return;

    // Putar suara satu kali per perubahan transaksi
    const hasGain = changed.some((c) => c.delta > 0);
    const hasLoss = changed.some((c) => c.delta < 0);
    if (hasGain) sfx.cash();
    else if (hasLoss) sfx.pay();

    for (const item of changed) {
      eventSeqRef.current += 1;
      const evtId = eventSeqRef.current;
      setCashEvents((prev) => ({ ...prev, [item.id]: { id: evtId, delta: item.delta } }));

      if (cashTimersRef.current[item.id]) {
        window.clearTimeout(cashTimersRef.current[item.id]);
      }
      cashTimersRef.current[item.id] = window.setTimeout(() => {
        delete cashTimersRef.current[item.id];
        setCashEvents((prev) => {
          if (prev[item.id]?.id !== evtId) return prev;
          const copy = { ...prev };
          delete copy[item.id];
          return copy;
        });
      }, 1400);
    }

    // Animasi hitung angka kas secara halus (~420ms) menuju target terbaru tiap pemain
    if (rafRef.current !== null) {
      cancelAnimationFrame(rafRef.current);
    }
    const startValues = { ...animCashRef.current };
    const targets = { ...nextPrev };
    const startTime = performance.now();
    const duration = 420;

    const stepFrame = (ts: number) => {
      const progress = Math.min(1, (ts - startTime) / duration);
      const eased = 1 - Math.pow(1 - progress, 3);
      const updates: Record<string, number> = {};
      for (const pid of Object.keys(targets)) {
        const from = startValues[pid] ?? targets[pid];
        const to = targets[pid];
        const val = Math.round(from + (to - from) * eased);
        animCashRef.current[pid] = val;
        updates[pid] = val;
      }
      setDisplayCash(updates);
      if (progress < 1) {
        rafRef.current = requestAnimationFrame(stepFrame);
      } else {
        rafRef.current = null;
      }
    };
    rafRef.current = requestAnimationFrame(stepFrame);
  }, [gameState.players]);

  useEffect(() => {
    const timers = cashTimersRef.current;
    return () => {
      if (rafRef.current !== null) cancelAnimationFrame(rafRef.current);
      for (const t of Object.values(timers)) window.clearTimeout(t);
    };
  }, []);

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

  const myActiveTrades = gameState.pendingTrades.filter(
    (t) => t.status === 'negotiating' && (t.partyAId === myPlayerId || t.partyBId === myPlayerId)
  );
  const openListings = (gameState.tradeListings ?? []).filter((l) => l.status === 'open');

  const myProperties = Object.values(gameState.properties).filter(
    (p) => p.ownerId === myPlayerId
  );

  return (
    <div className="sidebar">
      {/* Stok Bangunan Bank & Timer */}
      <div className="panel-card" style={{ padding: 14 }}>
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: 8 }}>
          <div style={{ display: 'flex', gap: 8 }}>
            <span className="pill" title="Sisa Rumah di Bank">
              <Home size={14} color="#4ade80" /> Rumah: {gameState.bankHouses}/32
            </span>
            <span className="pill" title="Sisa Hotel di Bank">
              <Building2 size={14} color="#f87171" /> Hotel: {gameState.bankHotels}/12
            </span>
          </div>
          {remainingMs !== null && (
            <span className="pill" style={{ color: '#facc15' }}>
              <Clock size={14} /> {formatTimer(remainingMs)}
            </span>
          )}
        </div>
      </div>

      {/* Bursa Lelang Tukar Terbuka */}
      {openListings.length > 0 && (
        <div className="panel-card" style={{ padding: 14, borderColor: '#eab308' }}>
          <h3 style={{ margin: '0 0 10px', fontSize: '0.95rem', display: 'flex', alignItems: 'center', gap: 6 }}>
            <Store size={16} color="#facc15" /> Bursa Lelang Tukar ({openListings.length})
          </h3>
          {openListings.map((l) => {
            const parts: string[] = [];
            if ((l.offerCash ?? 0) > 0) parts.push(`$${l.offerCash}`);
            for (const i of l.propertyIndices) {
              if (BOARD_SPACES[i]) parts.push(BOARD_SPACES[i].name);
            }
            const propsLabel = parts.join(' + ');
            const isMine = l.sellerId === myPlayerId;
            return (
              <div key={l.id} className="panel-card" style={{ background: '#0e172a', padding: 10, marginBottom: 8 }}>
                <div style={{ fontWeight: 700, fontSize: '0.84rem', marginBottom: 3 }}>
                  {l.sellerName} menawarkan: <span style={{ color: '#facc15' }}>{propsLabel}</span>
                </div>
                <div style={{ fontSize: '0.76rem', color: '#94a3b8', marginBottom: 8 }}>
                  {l.bids.length} tawaran masuk • {l.messages.length} pesan
                </div>
                <button
                  className="btn btn-warning btn-sm"
                  style={{ width: '100%' }}
                  onClick={() => onOpenListingRoom(l.id)}
                >
                  {isMine ? 'Kelola Tawaran & Chat' : 'Lihat & Ikut Tawar'}
                </button>
              </div>
            );
          })}
        </div>
      )}

      {/* Ruang Negosiasi Trade Aktif */}
      {myActiveTrades.length > 0 && (
        <div className="panel-card" style={{ padding: 14, borderColor: '#a855f7' }}>
          <h3 style={{ margin: '0 0 10px', fontSize: '0.95rem' }}>Ruang Negosiasi Trade Aktif</h3>
          {myActiveTrades.map((t) => {
            const partnerId = t.partyAId === myPlayerId ? t.partyBId : t.partyAId;
            const partner = gameState.players.find((p) => p.id === partnerId);
            const myTurn = t.awaitingPlayerId === myPlayerId;
            return (
              <div key={t.id} className="panel-card" style={{ background: '#0e172a', padding: 10, marginBottom: 8 }}>
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 6 }}>
                  <strong>Dengan {partner?.name}</strong>
                  <span style={{ fontSize: '0.72rem', color: myTurn ? '#4ade80' : '#facc15', fontWeight: 700 }}>
                    {myTurn ? 'Giliranmu!' : `Menunggu ${partner?.name}`}
                  </span>
                </div>
                <div style={{ fontSize: '0.78rem', color: '#cbd5e1', marginBottom: 8 }}>
                  {t.messages.length} pesan/tawaran di ruang chat
                </div>
                <div style={{ display: 'flex', gap: 8 }}>
                  <button
                    className="btn btn-primary btn-sm"
                    style={{ flex: 1 }}
                    onClick={() => onOpenTradeRoom(t.id)}
                  >
                    Buka Ruang Chat &amp; Tawar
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
                    Tolak
                  </button>
                </div>
              </div>
            );
          })}
        </div>
      )}

      {/* Daftar Pemain */}
      <div className="panel-card" style={{ padding: 14 }}>
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 10 }}>
          <h3 style={{ margin: 0, fontSize: '0.98rem', display: 'flex', alignItems: 'center', gap: 6 }}>
            <Users size={16} /> Pemain
          </h3>
          {myPlayerId &&
            !gameState.players.find((p) => p.id === myPlayerId)?.bankrupt &&
            gameState.phase !== 'game_over' && (
              <div style={{ display: 'flex', gap: 6 }}>
                <button className="btn btn-warning btn-sm" onClick={onOpenCreateListing} title="Lelang tukar terbuka ke semua pembeli">
                  <Store size={14} /> Bursa
                </button>
                <button className="btn btn-primary btn-sm" onClick={onOpenTrade} title="Trade langsung 1-on-1">
                  <ArrowLeftRight size={14} /> Trade
                </button>
              </div>
            )}
        </div>

        {gameState.players.map((p) => {
          const token = TOKENS.find((t) => t.id === p.token);
          const ownedProps = Object.values(gameState.properties).filter(
            (pr) => pr.ownerId === p.id
          );
          const net = calculatePlayerNetWorth(gameState, p);

          const cashEvt = cashEvents[p.id];
          const cashClass = cashEvt ? (cashEvt.delta > 0 ? 'gain' : 'loss') : '';
          const rowCashClass = cashEvt ? (cashEvt.delta > 0 ? 'cash-gain-row' : 'cash-loss-row') : '';
          const shownCash = displayCash[p.id] ?? p.cash;

          return (
            <div
              key={p.id}
              className={`player-row ${currentPlayer?.id === p.id ? 'active' : ''} ${
                p.bankrupt ? 'bankrupt' : ''
              } ${rowCashClass}`}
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
                    {p.name} {p.id === myPlayerId ? '(Kamu)' : ''}
                    {p.inJail && ' 🔒'}
                    {p.bankrupt && ' 💀'}
                  </div>
                  <div style={{ fontSize: '0.72rem', color: '#94a3b8' }}>
                    Aset: ${net} • {ownedProps.length} properti
                    {p.getOutOfJailCards.length > 0 && ` • ${p.getOutOfJailCards.length} Kartu Bebas`}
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
              <div className="cash-wrap">
                {cashEvt && (
                  <span key={cashEvt.id} className={`cash-delta ${cashClass}`}>
                    {cashEvt.delta > 0 ? `+$${cashEvt.delta}` : `-$${Math.abs(cashEvt.delta)}`}
                  </span>
                )}
                <div key={cashEvt ? `amt-${cashEvt.id}` : 'amt'} className={`cash-amount ${cashClass}`}>
                  ${shownCash}
                </div>
              </div>
            </div>
          );
        })}
      </div>

      {/* Akses Cepat Properti Saya */}
      {myProperties.length > 0 && (
        <div className="panel-card" style={{ padding: 14 }}>
          <h3 style={{ margin: '0 0 8px', fontSize: '0.94rem' }}>
            Propertimu ({myProperties.length}) — klik untuk bangun/gadai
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
                  {p.mortgaged ? ' (Gadai)' : ''}
                </button>
              );
            })}
          </div>
        </div>
      )}

      {/* Chat Global & Log Permainan (Tab) */}
      <div className="panel-card" style={{ padding: 14 }}>
        <div style={{ display: 'flex', gap: 6, marginBottom: 10 }}>
          <button
            type="button"
            className={`btn btn-sm ${bottomTab === 'chat' ? 'btn-primary' : 'btn-ghost'}`}
            style={{ flex: 1, justifyContent: 'center' }}
            onClick={() => {
              setBottomTab('chat');
              setSeenGlobalCount(globalChatCount);
            }}
          >
            <MessageCircle size={15} /> Chat Global
            {unreadGlobal > 0 && (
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
                {unreadGlobal}
              </span>
            )}
          </button>
          <button
            type="button"
            className={`btn btn-sm ${bottomTab === 'log' ? 'btn-primary' : 'btn-ghost'}`}
            style={{ flex: 1, justifyContent: 'center' }}
            onClick={() => setBottomTab('log')}
          >
            <ScrollText size={15} /> Log ({gameState.logs.length})
          </button>
        </div>

        {bottomTab === 'chat' ? (
          <GlobalChatBox
            gameState={gameState}
            myPlayerId={myPlayerId}
            onError={onError}
            height={175}
          />
        ) : (
          <div className="log-list">
            {gameState.logs.map((entry) => (
              <div key={entry.id} className={`log-item ${entry.type}`}>
                {entry.message}
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
};
