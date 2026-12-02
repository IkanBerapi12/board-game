import { BOARD_SPACES } from '@shared/board';
import { GameState, PlayerState } from '@shared/types';

export function calculatePlayerNetWorth(state: GameState, player: PlayerState): number {
  let total = player.cash;
  const housesPerHotel = state.mode === 'short' ? 3 : 4;

  for (const space of BOARD_SPACES) {
    const prop = state.properties[space.index];
    if (!prop || prop.ownerId !== player.id) continue;
    const price = space.price ?? 0;
    total += prop.mortgaged ? Math.floor(price / 2) : price;
    if (prop.houses > 0 && space.houseCost) {
      total +=
        prop.houses === 5
          ? space.houseCost * (housesPerHotel + 1)
          : space.houseCost * prop.houses;
    }
  }
  return total;
}
