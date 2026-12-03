import React, { useEffect, useRef, useState } from 'react';
import { Dices, ShoppingBag, Gavel, ArrowRight, KeyRound, Coins } from 'lucide-react';
import { BOARD_SIZE, BOARD_SPACES, COLOR_GROUP_HEX, JAIL_INDEX, TOKENS } from '@shared/board';
import { GameState } from '@shared/types';
import { emitAction } from '../socket';
import { sfx } from '../sound';

interface BoardProps {
  gameState: GameState;
  myPlayerId: string | null;
  onSelectSpace: (index: number) => void;
  onError: (msg: string) => void;
}

function getGridPlacement(index: number): {
  gridRow: number;
  gridColumn: number;
  side: 'corner' | 'bottom' | 'left' | 'top' | 'right';
} {
  if (index === 0) return { gridRow: 11, gridColumn: 11, side: 'corner' };
  if (index > 0 && index < 10) return { gridRow: 11, gridColumn: 11 - index, side: 'bottom' };
  if (index === 10) return { gridRow: 11, gridColumn: 1, side: 'corner' };
  if (index > 10 && index < 20) return { gridRow: 21 - index, gridColumn: 1, side: 'left' };
  if (index === 20) return { gridRow: 1, gridColumn: 1, side: 'corner' };
  if (index > 20 && index < 30) return { gridRow: 1, gridColumn: index - 19, side: 'top' };
  if (index === 30) return { gridRow: 1, gridColumn: 11, side: 'corner' };
  return { gridRow: index - 29, gridColumn: 11, side: 'right' };
}

function renderSpaceIcon(type: string, index: number): string {
  switch (type) {
    case 'go':
      return '⬅️';
    case 'jail':
      return '⛓️';
    case 'free_parking':
      return '🅿️';
    case 'go_to_jail':
      return '👮';
    case 'chance':
      return '❓';
    case 'community_chest':
      return '🧰';
    case 'railroad':
      return '🚂';
    case 'utility':
      return index === 12 ? '💡' : '🚰';
    case 'tax':
      return '💸';
    default:
      return '';
  }
}

const DIE_PIP_POSITIONS: Record<number, number[]> = {
  1: [4],
  2: [0, 8],
  3: [0, 4, 8],
  4: [0, 2, 6, 8],
  5: [0, 2, 4, 6, 8],
  6: [0, 2, 3, 5, 6, 8],
};

const DieFace: React.FC<{ value: number; rolling: boolean }> = ({ value, rolling }) => {
  const pips = DIE_PIP_POSITIONS[value] ?? DIE_PIP_POSITIONS[1];
  return (
    <div
      className={`die-face ${rolling ? 'rolling' : ''}`}
      data-value={value}
      aria-label={`Dadu ${value}`}
    >
      {Array.from({ length: 9 }).map((_, idx) => (
        <div key={idx} className="die-cell">
          {pips.includes(idx) && <span className="die-dot" />}
        </div>
      ))}
    </div>
  );
};

export const Board: React.FC<BoardProps> = ({
  gameState,
  myPlayerId,
  onSelectSpace,
  onError,
}) => {
  const currentPlayer = gameState.players[gameState.currentPlayerIndex];
  const isMyTurn = Boolean(myPlayerId && currentPlayer?.id === myPlayerId);
  const myPlayer = gameState.players.find((p) => p.id === myPlayerId);

  const latestRollLogId = gameState.logs.find((l) => l.type === 'roll')?.id ?? null;
  const lastDiceRef = useRef<[number, number] | null>(gameState.lastDice);
  lastDiceRef.current = gameState.lastDice;

  const [displayDice, setDisplayDice] = useState<[number, number] | null>(gameState.lastDice);
  const [isRollingDice, setIsRollingDice] = useState(false);
  const prevRollLogIdRef = useRef<string | null>(latestRollLogId);
  const diceAnimUntilRef = useRef<number>(0);

  const [displayPositions, setDisplayPositions] = useState<Record<string, number>>(() => {
    const init: Record<string, number> = {};
    for (const p of gameState.players) init[p.id] = p.position;
    return init;
  });
  const [steppingIds, setSteppingIds] = useState<Record<string, boolean>>({});
  const [tokenCashEvents, setTokenCashEvents] = useState<
    Record<string, { id: number; delta: number }>
  >({});
  const prevBoardCashRef = useRef<Record<string, number> | null>(null);
  const boardCashTimersRef = useRef<Record<string, number>>({});
  const cashEvtSeqRef = useRef(0);
  const animRef = useRef<
    Record<string, { timer: number | null; current: number; target: number }>
  >({});

  useEffect(() => {
    if (!prevBoardCashRef.current) {
      const init: Record<string, number> = {};
      for (const p of gameState.players) init[p.id] = p.cash;
      prevBoardCashRef.current = init;
      return;
    }
    for (const p of gameState.players) {
      const prev = prevBoardCashRef.current[p.id];
      if (prev === undefined) {
        prevBoardCashRef.current[p.id] = p.cash;
        continue;
      }
      if (prev !== p.cash) {
        const delta = p.cash - prev;
        prevBoardCashRef.current[p.id] = p.cash;
        cashEvtSeqRef.current += 1;
        const evtId = cashEvtSeqRef.current;
        setTokenCashEvents((old) => ({ ...old, [p.id]: { id: evtId, delta } }));
        if (boardCashTimersRef.current[p.id]) {
          window.clearTimeout(boardCashTimersRef.current[p.id]);
        }
        boardCashTimersRef.current[p.id] = window.setTimeout(() => {
          delete boardCashTimersRef.current[p.id];
          setTokenCashEvents((old) => {
            if (old[p.id]?.id !== evtId) return old;
            const copy = { ...old };
            delete copy[p.id];
            return copy;
          });
        }, 1500);
      }
    }
  }, [gameState.players]);

  useEffect(() => {
    const timers = boardCashTimersRef.current;
    return () => {
      for (const t of Object.values(timers)) window.clearTimeout(t);
    };
  }, []);

  useEffect(() => {
    const currentDice = lastDiceRef.current;
    if (!currentDice) {
      setDisplayDice(null);
      setIsRollingDice(false);
      prevRollLogIdRef.current = latestRollLogId;
      return;
    }

    if (latestRollLogId === prevRollLogIdRef.current) {
      return;
    }

    prevRollLogIdRef.current = latestRollLogId;
    const finalDice: [number, number] = [currentDice[0], currentDice[1]];
    const durationMs = 520;
    diceAnimUntilRef.current = Date.now() + durationMs;
    setIsRollingDice(true);
    sfx.dice();

    const intervalId = window.setInterval(() => {
      setDisplayDice([
        Math.floor(Math.random() * 6) + 1,
        Math.floor(Math.random() * 6) + 1,
      ]);
    }, 70);

    const stopId = window.setTimeout(() => {
      window.clearInterval(intervalId);
      setDisplayDice(finalDice);
      setIsRollingDice(false);
    }, durationMs);

    return () => {
      window.clearInterval(intervalId);
      window.clearTimeout(stopId);
    };
  }, [latestRollLogId]);

  useEffect(() => {
    const posSig = animRef.current;
    const stepWait = Math.max(60, diceAnimUntilRef.current - Date.now() + 40);

    for (const p of gameState.players) {
      const existing = posSig[p.id];
      if (!existing) {
        posSig[p.id] = { timer: null, current: p.position, target: p.position };
        setDisplayPositions((prev) => ({ ...prev, [p.id]: p.position }));
        continue;
      }

      if (existing.target === p.position) continue;

      if (existing.timer !== null) {
        window.clearTimeout(existing.timer);
        existing.timer = null;
      }
      existing.target = p.position;

      // Langsung masuk penjara tanpa berjalan melewati GO
      if (p.inJail && p.position === JAIL_INDEX) {
        existing.current = JAIL_INDEX;
        setDisplayPositions((prev) => ({ ...prev, [p.id]: JAIL_INDEX }));
        setSteppingIds((prev) => ({ ...prev, [p.id]: false }));
        sfx.jail();
        continue;
      }

      const forwardSteps = (existing.target - existing.current + BOARD_SIZE) % BOARD_SIZE;
      const backwardSteps = (existing.current - existing.target + BOARD_SIZE) % BOARD_SIZE;
      const dir = backwardSteps > 0 && backwardSteps <= 4 ? -1 : 1;
      const totalSteps = dir === 1 ? forwardSteps : backwardSteps;
      const stepDelay = totalSteps > 14 ? 70 : 145;

      if (totalSteps === 0) {
        setSteppingIds((prev) => ({ ...prev, [p.id]: false }));
        continue;
      }

      const tick = () => {
        const entry = posSig[p.id];
        if (!entry) return;
        if (entry.current === entry.target) {
          entry.timer = null;
          setSteppingIds((prev) => ({ ...prev, [p.id]: false }));
          return;
        }
        setSteppingIds((prev) => ({ ...prev, [p.id]: true }));
        entry.current = (entry.current + dir + BOARD_SIZE) % BOARD_SIZE;
        const nextPos = entry.current;
        setDisplayPositions((prev) => ({ ...prev, [p.id]: nextPos }));
        sfx.step();

        if (nextPos === entry.target) {
          entry.timer = window.setTimeout(() => {
            entry.timer = null;
            setSteppingIds((prev) => ({ ...prev, [p.id]: false }));
          }, 160);
        } else {
          entry.timer = window.setTimeout(tick, stepDelay);
        }
      };

      existing.timer = window.setTimeout(tick, stepWait);
    }
  }, [gameState.players]);

  useEffect(() => {
    const refMap = animRef.current;
    return () => {
      for (const entry of Object.values(refMap)) {
        if (entry.timer !== null) window.clearTimeout(entry.timer);
      }
    };
  }, []);

  const runAction = (event: string, sound?: () => void) => {
    sound?.();
    emitAction(event, { roomId: gameState.roomId }).catch((e) => onError(e.message));
  };

  const landedSpace = currentPlayer ? BOARD_SPACES[currentPlayer.position] : null;

  return (
    <div className="board-container">
      {BOARD_SPACES.map((space) => {
        const placement = getGridPlacement(space.index);
        const prop = gameState.properties[space.index];
        const owner = prop?.ownerId
          ? gameState.players.find((p) => p.id === prop.ownerId)
          : null;
        const playersHere = gameState.players.filter(
          (p) => !p.bankrupt && (displayPositions[p.id] ?? p.position) === space.index
        );
        const hasSteppingHere = playersHere.some((p) => steppingIds[p.id]);
        const hasCashBadgeHere = playersHere.some((p) => Boolean(tokenCashEvents[p.id]));
        const isCorner = placement.side === 'corner';
        const icon = renderSpaceIcon(space.type, space.index);

        return (
          <div
            key={space.index}
            className={`board-space ${isCorner ? 'corner-space' : `side-${placement.side}`} ${
              prop?.mortgaged ? 'mortgaged' : ''
            } ${hasSteppingHere ? 'step-highlight' : ''} ${hasCashBadgeHere ? 'has-cash-badge' : ''}`}
            style={{
              gridRow: placement.gridRow,
              gridColumn: placement.gridColumn,
            }}
            title={`${space.name}${space.price ? ` ($${space.price})` : ''}`}
            onClick={() => onSelectSpace(space.index)}
          >
            {!isCorner && space.colorGroup && (
              <div
                className="color-bar"
                style={{ backgroundColor: COLOR_GROUP_HEX[space.colorGroup] }}
              >
                {prop && prop.houses > 0 && prop.houses < 5 &&
                  Array.from({ length: prop.houses }).map((_, idx) => (
                    <span key={idx} className="house-pip" title="Rumah" />
                  ))}
                {prop && prop.houses === 5 && (
                  <span className="hotel-pip" title="Hotel" />
                )}
              </div>
            )}

            <div className="space-body">
              {isCorner ? (
                <>
                  <div className="space-icon">{icon}</div>
                  <div className="corner-title">{space.name}</div>
                </>
              ) : (
                <>
                  <div className="space-name">{space.name}</div>
                  {icon && <div className="space-icon">{icon}</div>}
                  {space.price ? (
                    <div className="space-price">${space.price}</div>
                  ) : space.taxAmount ? (
                    <div className="space-price">${space.taxAmount}</div>
                  ) : null}
                </>
              )}
            </div>

            {owner && (
              <span
                className="owner-dot"
                style={{ backgroundColor: owner.color }}
                title={`Milik ${owner.name}${prop?.mortgaged ? ' (Digadai)' : ''}`}
              />
            )}

            {playersHere.length > 0 && (
              <div className="tokens-layer">
                {playersHere.map((p) => {
                  const t = TOKENS.find((tk) => tk.id === p.token);
                  const isStepping = Boolean(steppingIds[p.id]);
                  const cashEvt = tokenCashEvents[p.id];
                  return (
                    <div
                      key={isStepping ? `${p.id}-${space.index}` : p.id}
                      className={`board-token ${
                        currentPlayer?.id === p.id ? 'active-turn' : ''
                      } ${isStepping ? 'stepping' : ''}`}
                      style={{ backgroundColor: p.color }}
                      title={`${p.name}${p.inJail ? ' (Di Penjara)' : ''}`}
                    >
                      {t?.emoji}
                      {cashEvt && (
                        <span
                          key={cashEvt.id}
                          className={`token-cash-badge ${cashEvt.delta > 0 ? 'gain' : 'loss'}`}
                        >
                          {cashEvt.delta > 0 ? `+$${cashEvt.delta}` : `-$${Math.abs(cashEvt.delta)}`}
                        </span>
                      )}
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        );
      })}

      {/* Tengah Papan 9x9 */}
      <div className="board-center">
        <div className="decks-row">
          <div className="deck-box deck-cc">
            <div>DANA UMUM</div>
            <div style={{ fontSize: '0.68rem', opacity: 0.75, marginTop: 2 }}>
              {gameState.communityChestDeck.length} kartu
            </div>
          </div>
          <div className="center-banner">MONOPOLY</div>
          <div className="deck-box deck-chance">
            <div>KESEMPATAN</div>
            <div style={{ fontSize: '0.68rem', opacity: 0.75, marginTop: 2 }}>
              {gameState.chanceDeck.length} kartu
            </div>
          </div>
        </div>

        {gameState.lastCardDrawn && (
          <div className={`card-popup ${gameState.lastCardDrawn.card.deck}`}>
            <div style={{ fontWeight: 800, marginBottom: 2 }}>
              {gameState.lastCardDrawn.card.deck === 'chance' ? 'KESEMPATAN' : 'DANA UMUM'} —{' '}
              {gameState.lastCardDrawn.card.title}
            </div>
            <div>{gameState.lastCardDrawn.card.description}</div>
            <div style={{ fontSize: '0.72rem', opacity: 0.75, marginTop: 2 }}>
              Diambil oleh {gameState.lastCardDrawn.playerName}
            </div>
          </div>
        )}

        <div className="center-action-box">
          {displayDice && (
            <div className="dice-row">
              <DieFace value={displayDice[0]} rolling={isRollingDice} />
              <DieFace value={displayDice[1]} rolling={isRollingDice} />
            </div>
          )}

          {gameState.phase === 'game_over' ? (
            <div>
              <h3 style={{ margin: '0 0 6px', color: '#facc15' }}>🏆 Permainan Selesai!</h3>
              <p style={{ margin: 0, fontSize: '0.9rem' }}>{gameState.winReason}</p>
            </div>
          ) : (
            <>
              <div style={{ fontSize: '0.88rem', fontWeight: 700, marginBottom: 10 }}>
                {currentPlayer ? (
                  <>
                    Giliran <span style={{ color: '#facc15' }}>{currentPlayer.name}</span>
                    {currentPlayer.inJail ? ' (Di Penjara)' : ''}
                  </>
                ) : (
                  'Permainan Berlangsung'
                )}
              </div>

              {isMyTurn && gameState.phase === 'roll' && (
                <div style={{ display: 'flex', gap: 8, justifyContent: 'center', flexWrap: 'wrap' }}>
                  <button
                    className="btn btn-primary"
                    disabled={isRollingDice}
                    onClick={() => runAction('game:roll')}
                  >
                    <Dices size={17} /> {myPlayer?.inJail ? 'Lempar Dadu Kembar' : 'Lempar Dadu'}
                  </button>
                  {myPlayer?.inJail && (
                    <>
                      <button
                        className="btn btn-warning"
                        disabled={myPlayer.cash < 50}
                        onClick={() => runAction('game:pay_jail_fine', () => sfx.cash())}
                      >
                        <Coins size={16} /> Bayar Denda $50
                      </button>
                      {myPlayer.getOutOfJailCards.length > 0 && (
                        <button
                          className="btn btn-success"
                          onClick={() => runAction('game:use_jail_card', () => sfx.card())}
                        >
                          <KeyRound size={16} /> Pakai Kartu Bebas Penjara
                        </button>
                      )}
                    </>
                  )}
                </div>
              )}

              {isMyTurn && gameState.phase === 'utility_card_roll' && (
                <button
                  className="btn btn-warning"
                  disabled={isRollingDice}
                  onClick={() => runAction('game:roll')}
                >
                  <Dices size={17} /> Lempar Dadu (Bayar 10× Kartu Utilitas)
                </button>
              )}

              {isMyTurn && gameState.phase === 'buy_decision' && landedSpace && (
                <div>
                  <div style={{ fontSize: '0.84rem', marginBottom: 8 }}>
                    Berhenti di <strong>{landedSpace.name}</strong> (${landedSpace.price})
                  </div>
                  <div style={{ display: 'flex', gap: 8, justifyContent: 'center', flexWrap: 'wrap' }}>
                    <button
                      className="btn btn-success"
                      disabled={(myPlayer?.cash ?? 0) < (landedSpace.price ?? 0)}
                      onClick={() => runAction('game:buy', () => sfx.cash())}
                    >
                      <ShoppingBag size={16} /> Beli (${landedSpace.price})
                    </button>
                    <button
                      className="btn btn-danger"
                      onClick={() => runAction('game:decline')}
                    >
                      <Gavel size={16} /> Tolak (Lelang)
                    </button>
                  </div>
                </div>
              )}

              {isMyTurn && gameState.phase === 'turn_end' && (
                <button
                  className="btn btn-success"
                  onClick={() => runAction('game:end_turn')}
                >
                  <ArrowRight size={16} />{' '}
                  {gameState.turnEndNextAction === 'roll_again' && !myPlayer?.inJail
                    ? 'Lempar Lagi (Kembar!)'
                    : 'Akhiri Giliran'}
                </button>
              )}

              {!isMyTurn && gameState.phase !== 'auction' && gameState.phase !== 'debt_resolution' && (
                <div style={{ fontSize: '0.82rem', color: '#94a3b8' }}>
                  Menunggu {currentPlayer?.name}...
                </div>
              )}
            </>
          )}
        </div>
      </div>
    </div>
  );
};
