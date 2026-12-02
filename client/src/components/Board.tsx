import React from 'react';
import { Dices, ShoppingBag, Gavel, ArrowRight, KeyRound, Coins } from 'lucide-react';
import { BOARD_SPACES, COLOR_GROUP_HEX, TOKENS } from '@shared/board';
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

function renderSpaceIcon(type: string, name: string): string {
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
      return name.includes('Electric') ? '💡' : '🚰';
    case 'tax':
      return '💸';
    default:
      return '';
  }
}

export const Board: React.FC<BoardProps> = ({
  gameState,
  myPlayerId,
  onSelectSpace,
  onError,
}) => {
  const currentPlayer = gameState.players[gameState.currentPlayerIndex];
  const isMyTurn = Boolean(myPlayerId && currentPlayer?.id === myPlayerId);
  const myPlayer = gameState.players.find((p) => p.id === myPlayerId);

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
          (p) => !p.bankrupt && p.position === space.index
        );
        const isCorner = placement.side === 'corner';
        const icon = renderSpaceIcon(space.type, space.name);

        return (
          <div
            key={space.index}
            className={`board-space ${isCorner ? 'corner-space' : `side-${placement.side}`} ${
              prop?.mortgaged ? 'mortgaged' : ''
            }`}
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
                    <span key={idx} className="house-pip" title="House" />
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
                title={`Owned by ${owner.name}${prop?.mortgaged ? ' (Mortgaged)' : ''}`}
              />
            )}

            {playersHere.length > 0 && (
              <div className="tokens-layer">
                {playersHere.map((p) => {
                  const t = TOKENS.find((tk) => tk.id === p.token);
                  return (
                    <div
                      key={p.id}
                      className={`board-token ${
                        currentPlayer?.id === p.id ? 'active-turn' : ''
                      }`}
                      style={{ backgroundColor: p.color }}
                      title={`${p.name}${p.inJail ? ' (In Jail)' : ''}`}
                    >
                      {t?.emoji}
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        );
      })}

      {/* Center 9x9 Tabletop Area */}
      <div className="board-center">
        <div className="decks-row">
          <div className="deck-box deck-cc">
            <div>COMMUNITY CHEST</div>
            <div style={{ fontSize: '0.68rem', opacity: 0.75, marginTop: 2 }}>
              {gameState.communityChestDeck.length} cards
            </div>
          </div>
          <div className="center-banner">MONOPOLY</div>
          <div className="deck-box deck-chance">
            <div>CHANCE</div>
            <div style={{ fontSize: '0.68rem', opacity: 0.75, marginTop: 2 }}>
              {gameState.chanceDeck.length} cards
            </div>
          </div>
        </div>

        {gameState.lastCardDrawn && (
          <div className={`card-popup ${gameState.lastCardDrawn.card.deck}`}>
            <div style={{ fontWeight: 800, marginBottom: 2 }}>
              {gameState.lastCardDrawn.card.deck === 'chance' ? 'CHANCE' : 'COMMUNITY CHEST'} —{' '}
              {gameState.lastCardDrawn.card.title}
            </div>
            <div>{gameState.lastCardDrawn.card.description}</div>
            <div style={{ fontSize: '0.72rem', opacity: 0.75, marginTop: 2 }}>
              Drawn by {gameState.lastCardDrawn.playerName}
            </div>
          </div>
        )}

        <div className="center-action-box">
          {gameState.lastDice && (
            <div className="dice-row">
              <div className="die-face">{gameState.lastDice[0]}</div>
              <div className="die-face">{gameState.lastDice[1]}</div>
            </div>
          )}

          {gameState.phase === 'game_over' ? (
            <div>
              <h3 style={{ margin: '0 0 6px', color: '#facc15' }}>🏆 Game Over!</h3>
              <p style={{ margin: 0, fontSize: '0.9rem' }}>{gameState.winReason}</p>
            </div>
          ) : (
            <>
              <div style={{ fontSize: '0.88rem', fontWeight: 700, marginBottom: 10 }}>
                {currentPlayer ? (
                  <>
                    <span style={{ color: '#facc15' }}>{currentPlayer.name}</span>&apos;s Turn
                    {currentPlayer.inJail ? ' (In Jail)' : ''}
                  </>
                ) : (
                  'Game Active'
                )}
              </div>

              {isMyTurn && gameState.phase === 'roll' && (
                <div style={{ display: 'flex', gap: 8, justifyContent: 'center', flexWrap: 'wrap' }}>
                  <button
                    className="btn btn-primary"
                    onClick={() => runAction('game:roll', () => sfx.dice())}
                  >
                    <Dices size={17} /> {myPlayer?.inJail ? 'Roll for Doubles' : 'Roll Dice'}
                  </button>
                  {myPlayer?.inJail && (
                    <>
                      <button
                        className="btn btn-warning"
                        disabled={myPlayer.cash < 50}
                        onClick={() => runAction('game:pay_jail_fine', () => sfx.cash())}
                      >
                        <Coins size={16} /> Pay $50 Bail
                      </button>
                      {myPlayer.getOutOfJailCards.length > 0 && (
                        <button
                          className="btn btn-success"
                          onClick={() => runAction('game:use_jail_card', () => sfx.card())}
                        >
                          <KeyRound size={16} /> Use Jail Free Card
                        </button>
                      )}
                    </>
                  )}
                </div>
              )}

              {isMyTurn && gameState.phase === 'utility_card_roll' && (
                <button
                  className="btn btn-warning"
                  onClick={() => runAction('game:roll', () => sfx.dice())}
                >
                  <Dices size={17} /> Roll Dice (Pay 10× for Utility Card)
                </button>
              )}

              {isMyTurn && gameState.phase === 'buy_decision' && landedSpace && (
                <div>
                  <div style={{ fontSize: '0.84rem', marginBottom: 8 }}>
                    Landed on <strong>{landedSpace.name}</strong> (${landedSpace.price})
                  </div>
                  <div style={{ display: 'flex', gap: 8, justifyContent: 'center', flexWrap: 'wrap' }}>
                    <button
                      className="btn btn-success"
                      disabled={(myPlayer?.cash ?? 0) < (landedSpace.price ?? 0)}
                      onClick={() => runAction('game:buy', () => sfx.cash())}
                    >
                      <ShoppingBag size={16} /> Buy (${landedSpace.price})
                    </button>
                    <button
                      className="btn btn-danger"
                      onClick={() => runAction('game:decline')}
                    >
                      <Gavel size={16} /> Decline (Auction)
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
                    ? 'Roll Again (Doubles!)'
                    : 'End Turn'}
                </button>
              )}

              {!isMyTurn && gameState.phase !== 'auction' && gameState.phase !== 'debt_resolution' && (
                <div style={{ fontSize: '0.82rem', color: '#94a3b8' }}>
                  Waiting for {currentPlayer?.name}...
                </div>
              )}
            </>
          )}
        </div>
      </div>
    </div>
  );
};
