import React from 'react';
import { X, Home, Building2, Lock, Unlock } from 'lucide-react';
import {
  BOARD_SPACES,
  COLOR_GROUP_HEX,
  COLOR_GROUP_LABELS,
  isOwnableSpace,
} from '@shared/board';
import { GameState } from '@shared/types';
import { emitAction } from '../socket';

interface TitleDeedModalProps {
  spaceIndex: number;
  gameState: GameState;
  myPlayerId: string | null;
  onClose: () => void;
  onError: (msg: string) => void;
}

export const TitleDeedModal: React.FC<TitleDeedModalProps> = ({
  spaceIndex,
  gameState,
  myPlayerId,
  onClose,
  onError,
}) => {
  const space = BOARD_SPACES[spaceIndex];
  const prop = gameState.properties[spaceIndex];
  const owner = prop?.ownerId
    ? gameState.players.find((p) => p.id === prop.ownerId)
    : null;
  const isOwner = Boolean(myPlayerId && prop?.ownerId === myPlayerId);
  const canManageBuildings =
    isOwner &&
    gameState.phase !== 'lobby' &&
    gameState.phase !== 'auction' &&
    gameState.phase !== 'game_over';

  const mortgageVal = space.mortgage ?? Math.floor((space.price ?? 0) / 2);
  const unmortgageCost = mortgageVal + Math.ceil(mortgageVal / 10);

  const act = (event: string, payload: Record<string, unknown>) => {
    emitAction(event, { roomId: gameState.roomId, ...payload }).catch((e) =>
      onError(e.message)
    );
  };

  return (
    <div className="modal-backdrop" onClick={onClose}>
      <div className="modal-box" onClick={(e) => e.stopPropagation()}>
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 12 }}>
          <h3 style={{ margin: 0 }}>Space #{space.index} Details</h3>
          <button className="btn btn-ghost btn-sm" onClick={onClose}>
            <X size={16} />
          </button>
        </div>

        {isOwnableSpace(space) ? (
          <div className="deed-card">
            <div
              className="deed-header"
              style={{
                background: space.colorGroup
                  ? COLOR_GROUP_HEX[space.colorGroup]
                  : space.type === 'railroad'
                    ? '#1e293b'
                    : '#eab308',
                color:
                  space.colorGroup === 'yellow' || space.colorGroup === 'light_blue' || space.type === 'utility'
                    ? '#0f172a'
                    : '#fff',
              }}
            >
              <div style={{ fontSize: '0.7rem', letterSpacing: 1.5, textTransform: 'uppercase' }}>
                {space.colorGroup
                  ? `${COLOR_GROUP_LABELS[space.colorGroup]} Title Deed`
                  : space.type === 'railroad'
                    ? 'Railroad'
                    : 'Utility'}
              </div>
              <div style={{ fontSize: '1.15rem', marginTop: 2 }}>{space.name}</div>
            </div>

            <table className="deed-table">
              <tbody>
                <tr>
                  <td>Purchase Price</td>
                  <td>${space.price}</td>
                </tr>
                {space.rents && (
                  <>
                    <tr>
                      <td>Rent (Unimproved)</td>
                      <td>${space.rents[0]} (Monopoly: ${space.rents[0] * 2})</td>
                    </tr>
                    <tr>
                      <td>With 1 House</td>
                      <td>${space.rents[1]}</td>
                    </tr>
                    <tr>
                      <td>With 2 Houses</td>
                      <td>${space.rents[2]}</td>
                    </tr>
                    <tr>
                      <td>With 3 Houses</td>
                      <td>${space.rents[3]}</td>
                    </tr>
                    <tr>
                      <td>With 4 Houses</td>
                      <td>${space.rents[4]}</td>
                    </tr>
                    <tr>
                      <td>With HOTEL</td>
                      <td>${space.rents[5]}</td>
                    </tr>
                    <tr>
                      <td>House / Hotel Cost</td>
                      <td>${space.houseCost} each</td>
                    </tr>
                  </>
                )}
                {space.railroadRents && (
                  <>
                    <tr><td>1 Railroad owned</td><td>${space.railroadRents[0]}</td></tr>
                    <tr><td>2 Railroads owned</td><td>${space.railroadRents[1]}</td></tr>
                    <tr><td>3 Railroads owned</td><td>${space.railroadRents[2]}</td></tr>
                    <tr><td>4 Railroads owned</td><td>${space.railroadRents[3]}</td></tr>
                  </>
                )}
                {space.type === 'utility' && (
                  <>
                    <tr><td>If 1 Utility owned</td><td>4 × Dice Roll</td></tr>
                    <tr><td>If both Utilities owned</td><td>10 × Dice Roll</td></tr>
                  </>
                )}
                <tr>
                  <td>Mortgage Value</td>
                  <td>${mortgageVal} (Unmortgage: ${unmortgageCost})</td>
                </tr>
                <tr>
                  <td>Current Owner</td>
                  <td>{owner ? owner.name : 'Bank (Unowned)'}</td>
                </tr>
                {prop && (
                  <tr>
                    <td>Status</td>
                    <td>
                      {prop.mortgaged
                        ? 'MORTGAGED'
                        : prop.houses === 5
                          ? '1 Hotel'
                          : prop.houses > 0
                            ? `${prop.houses} House(s)`
                            : 'Undeveloped'}
                    </td>
                  </tr>
                )}
              </tbody>
            </table>

            {canManageBuildings && (
              <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8, marginTop: 14 }}>
                {space.type === 'property' && !prop.mortgaged && prop.houses < 5 && (
                  <button
                    className="btn btn-success btn-sm"
                    onClick={() => act('game:build', { spaceIndex })}
                  >
                    <Home size={14} /> Build (+${space.houseCost})
                  </button>
                )}
                {space.type === 'property' && prop.houses > 0 && (
                  <button
                    className="btn btn-warning btn-sm"
                    onClick={() => act('game:sell_house', { spaceIndex })}
                  >
                    <Building2 size={14} /> Sell Building (+${Math.floor((space.houseCost ?? 0) / 2)})
                  </button>
                )}
                {space.colorGroup && prop.houses > 0 && (
                  <button
                    className="btn btn-danger btn-sm"
                    onClick={() => act('game:sell_group_buildings', { colorGroup: space.colorGroup })}
                  >
                    Sell All Group Buildings
                  </button>
                )}
                {!prop.mortgaged ? (
                  <button
                    className="btn btn-ghost btn-sm"
                    onClick={() => act('game:mortgage', { spaceIndex })}
                  >
                    <Lock size={14} /> Mortgage (+${mortgageVal})
                  </button>
                ) : (
                  <button
                    className="btn btn-primary btn-sm"
                    onClick={() => act('game:unmortgage', { spaceIndex })}
                  >
                    <Unlock size={14} /> Unmortgage (-${unmortgageCost})
                  </button>
                )}
              </div>
            )}
          </div>
        ) : (
          <div className="panel-card" style={{ background: '#0e172a' }}>
            <h4 style={{ marginTop: 0 }}>{space.name}</h4>
            <p style={{ color: '#cbd5e1', marginBottom: 0 }}>
              {space.type === 'go' && 'Collect $200 salary every time you pass or land on GO.'}
              {space.type === 'jail' &&
                'If you land here normally, you are Just Visiting. If sent to Jail, roll doubles within 3 turns, pay $50, or use a Get Out of Jail Free card.'}
              {space.type === 'free_parking' && 'Free resting space — no penalty, continue transactions as usual.'}
              {space.type === 'go_to_jail' && 'Go directly to Jail. Do not pass GO, do not collect $200.'}
              {space.type === 'tax' && `Pay $${space.taxAmount} to the Bank when landing here.`}
              {space.type === 'chance' && 'Draw the top Chance card and follow its instructions immediately.'}
              {space.type === 'community_chest' &&
                'Draw the top Community Chest card and follow its instructions immediately.'}
            </p>
          </div>
        )}
      </div>
    </div>
  );
};
