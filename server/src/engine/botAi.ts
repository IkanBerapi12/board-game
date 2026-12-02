import { BOARD_SPACES, COLOR_GROUP_INDICES } from '../../../shared/board.js';
import { ColorGroup, GameState, PlayerState } from '../../../shared/types.js';
import {
  buildHouse,
  buyProperty,
  declareBankruptcy,
  declineProperty,
  endTurn,
  getCurrentPlayer,
  getHousesNeededForHotel,
  groupHasAnyBuildings,
  groupHasAnyMortgaged,
  mortgageProperty,
  ownsFullColorGroup,
  passAuction,
  payJailFine,
  placeBid,
  resolveDebt,
  resolveMortgageTransfer,
  respondTrade,
  rollDice,
  sellHouse,
  useJailCard,
} from './gameEngine.js';

function getBotMaxBid(state: GameState, bot: PlayerState, spaceIndex: number): number {
  const space = BOARD_SPACES[spaceIndex];
  const price = space.price ?? 100;
  let maxMult = 1.05;
  if (space.colorGroup) {
    const group = COLOR_GROUP_INDICES[space.colorGroup];
    const ownedInGroup = group.filter((i) => state.properties[i]?.ownerId === bot.id).length;
    if (ownedInGroup === group.length - 1) {
      maxMult = 1.5;
    } else if (ownedInGroup > 0) {
      maxMult = 1.25;
    }
  }
  const reserve = 120;
  return Math.max(0, Math.min(bot.cash - reserve, Math.floor(price * maxMult)));
}

function tryBotBuildAndEndTurn(state: GameState, bot: PlayerState): void {
  const colorGroups = Object.keys(COLOR_GROUP_INDICES) as ColorGroup[];
  const housesPerHotel = getHousesNeededForHotel(state.mode);

  for (const group of colorGroups) {
    if (!ownsFullColorGroup(state, bot.id, group)) continue;
    if (groupHasAnyMortgaged(state, group)) continue;

    const indices = COLOR_GROUP_INDICES[group];
    let safety = 0;
    while (safety < 6) {
      safety++;
      const sorted = [...indices].sort(
        (a, b) => state.properties[a].houses - state.properties[b].houses
      );
      const targetIdx = sorted[0];
      const prop = state.properties[targetIdx];
      const space = BOARD_SPACES[targetIdx];
      const cost = space.houseCost ?? 0;
      if (prop.houses >= 5) break;
      if (prop.houses < housesPerHotel && state.bankHouses < 1) break;
      if (prop.houses === housesPerHotel && state.bankHotels < 1) break;
      if (bot.cash - cost < 250) break;

      try {
        buildHouse(state, bot.id, targetIdx);
      } catch {
        break;
      }
    }
  }

  endTurn(state, bot.id);
}

function handleBotDebt(state: GameState, bot: PlayerState): void {
  const debt = state.debt;
  if (!debt || debt.debtorId !== bot.id) return;

  // 1. Sell houses evenly
  let safety = 0;
  while (bot.cash < debt.amount && safety < 50) {
    safety++;
    const candidates = Object.values(state.properties)
      .filter((p) => p.ownerId === bot.id && p.houses > 0)
      .sort((a, b) => b.houses - a.houses);
    if (candidates.length === 0) break;

    let sold = false;
    for (const c of candidates) {
      try {
        sellHouse(state, bot.id, c.spaceIndex);
        sold = true;
        break;
      } catch {
        // try next property in group with highest house count
      }
    }
    if (!sold) break;
  }

  // 2. Mortgage properties without buildings
  safety = 0;
  while (bot.cash < debt.amount && safety < 40) {
    safety++;
    const candidates = Object.values(state.properties).filter((p) => {
      if (p.ownerId !== bot.id || p.mortgaged) return false;
      const space = BOARD_SPACES[p.spaceIndex];
      if (space.colorGroup && groupHasAnyBuildings(state, space.colorGroup)) return false;
      return true;
    });
    if (candidates.length === 0) break;
    mortgageProperty(state, bot.id, candidates[0].spaceIndex);
  }

  if (bot.cash >= debt.amount) {
    resolveDebt(state, bot.id);
  } else {
    declareBankruptcy(state, bot.id);
  }
}

/**
 * Executes a single step for a bot if one is needed. Returns true if state changed.
 */
export function stepBot(state: GameState): boolean {
  if (state.phase === 'lobby' || state.phase === 'game_over') return false;

  // Resolve any bot pending mortgage transfers first
  const botMortgage = state.pendingMortgageTransfers.find((t) => {
    const p = state.players.find((pl) => pl.id === t.playerId);
    return p?.isBot && !p.bankrupt;
  });
  if (botMortgage && botMortgage.propertyIndices.length > 0) {
    const bot = state.players.find((p) => p.id === botMortgage.playerId)!;
    const idx = botMortgage.propertyIndices[0];
    const principal = BOARD_SPACES[idx].mortgage ?? 0;
    const action = bot.cash >= principal + 250 ? 'unmortgage_now' : 'keep_mortgaged';
    resolveMortgageTransfer(state, bot.id, idx, action);
    return true;
  }

  // Respond to pending trades targeted at a bot
  const botTrade = state.pendingTrades.find((t) => {
    if (t.status !== 'pending') return false;
    const to = state.players.find((p) => p.id === t.toPlayerId);
    return to?.isBot && !to.bankrupt;
  });
  if (botTrade) {
    const bot = state.players.find((p) => p.id === botTrade.toPlayerId)!;
    const offerValue =
      botTrade.offerCash +
      botTrade.offerJailCards * 50 +
      botTrade.offerPropertyIndices.reduce(
        (sum, i) => sum + (BOARD_SPACES[i].price ?? 0),
        0
      );
    const requestValue =
      botTrade.requestCash +
      botTrade.requestJailCards * 50 +
      botTrade.requestPropertyIndices.reduce(
        (sum, i) => sum + (BOARD_SPACES[i].price ?? 0),
        0
      );
    const goodDeal =
      offerValue >= requestValue * 1.25 &&
      bot.cash >= botTrade.requestCash + 100;
    respondTrade(state, botTrade.id, bot.id, goodDeal ? 'accept' : 'decline');
    return true;
  }

  // Auction turn
  if (state.phase === 'auction' && state.auction) {
    const bidderId =
      state.auction.activeBidderIds[state.auction.currentBidderIndex];
    const bidder = state.players.find((p) => p.id === bidderId);
    if (!bidder || !bidder.isBot) return false;

    const maxBid = getBotMaxBid(state, bidder, state.auction.propertyIndex);
    const nextBid = Math.max(10, state.auction.highestBid + 10);
    if (nextBid <= maxBid && bidder.cash >= nextBid) {
      placeBid(state, bidder.id, nextBid);
    } else if (state.auction.highestBid + 1 <= maxBid && bidder.cash >= state.auction.highestBid + 1) {
      placeBid(state, bidder.id, state.auction.highestBid + 1);
    } else {
      passAuction(state, bidder.id);
    }
    return true;
  }

  // Debt resolution
  if (state.phase === 'debt_resolution' && state.debt) {
    const debtor = state.players.find((p) => p.id === state.debt!.debtorId);
    if (!debtor || !debtor.isBot) return false;
    handleBotDebt(state, debtor);
    return true;
  }

  // Current player turn
  const current = getCurrentPlayer(state);
  if (!current || !current.isBot || current.bankrupt) return false;

  switch (state.phase) {
    case 'roll': {
      if (current.inJail) {
        if (current.getOutOfJailCards.length > 0) {
          useJailCard(state, current.id);
          return true;
        }
        if (current.cash >= 350) {
          payJailFine(state, current.id);
          return true;
        }
      }
      rollDice(state, current.id);
      return true;
    }

    case 'utility_card_roll': {
      rollDice(state, current.id);
      return true;
    }

    case 'buy_decision': {
      const space = BOARD_SPACES[current.position];
      const price = space.price ?? 0;
      if (current.cash >= price + 80) {
        buyProperty(state, current.id);
      } else {
        declineProperty(state, current.id);
      }
      return true;
    }

    case 'turn_end': {
      tryBotBuildAndEndTurn(state, current);
      return true;
    }

    default:
      return false;
  }
}
