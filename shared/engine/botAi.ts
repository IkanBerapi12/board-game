import { BOARD_SPACES, COLOR_GROUP_INDICES } from '../board.js';
import { ColorGroup, GameState, PlayerState } from '../types.js';
import {
  buildHouse,
  buyProperty,
  counterTrade,
  declareBankruptcy,
  declineProperty,
  endTurn,
  getAuctionMinBid,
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
  submitListingBid,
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

  // Respond or counter-offer in active trade negotiation awaiting a bot
  const botTrade = state.pendingTrades.find((t) => {
    if (t.status !== 'negotiating') return false;
    const awaiting = state.players.find((p) => p.id === t.awaitingPlayerId);
    return awaiting?.isBot && !awaiting.bankrupt;
  });
  if (botTrade) {
    const bot = state.players.find((p) => p.id === botTrade.awaitingPlayerId)!;
    const botIsA = bot.id === botTrade.partyAId;
    const otherId = botIsA ? botTrade.partyBId : botTrade.partyAId;
    const other = state.players.find((p) => p.id === otherId)!;

    const aValue =
      botTrade.offerCash +
      botTrade.offerJailCards * 50 +
      botTrade.offerPropertyIndices.reduce(
        (sum, i) => sum + (BOARD_SPACES[i].price ?? 0),
        0
      );
    const bValue =
      botTrade.requestCash +
      botTrade.requestJailCards * 50 +
      botTrade.requestPropertyIndices.reduce(
        (sum, i) => sum + (BOARD_SPACES[i].price ?? 0),
        0
      );

    const botGain = botIsA ? bValue : aValue;
    const botGive = botIsA ? aValue : bValue;
    const botCashSpent = botIsA ? botTrade.offerCash : botTrade.requestCash;
    const proposalCount = botTrade.messages.filter((m) => m.kind === 'proposal').length;

    if (botGain >= botGive * 1.15 && bot.cash >= botCashSpent + 100) {
      respondTrade(state, botTrade.id, bot.id, 'accept');
    } else if (botGive > 0 && botGain >= botGive * 0.55 && proposalCount < 4) {
      // Bot mengajukan tawaran balik dengan penyesuaian uang tunai
      const desiredCashDiff = Math.max(10, Math.ceil((botGive * 1.15 - botGain) / 10) * 10);
      if (botIsA) {
        const nextBCash = Math.min(other.cash, botTrade.requestCash + desiredCashDiff);
        counterTrade(
          state,
          botTrade.id,
          bot.id,
          botTrade.offerCash,
          nextBCash,
          botTrade.offerPropertyIndices,
          botTrade.requestPropertyIndices,
          botTrade.offerJailCards,
          botTrade.requestJailCards,
          `Harga masih kurang pas nih, gimana kalau kamu tambah jadi $${nextBCash}?`
        );
      } else {
        const nextACash = Math.min(other.cash, botTrade.offerCash + desiredCashDiff);
        counterTrade(
          state,
          botTrade.id,
          bot.id,
          nextACash,
          botTrade.requestCash,
          botTrade.offerPropertyIndices,
          botTrade.requestPropertyIndices,
          botTrade.offerJailCards,
          botTrade.requestJailCards,
          `Tawarannya masih belum masuk, gimana kalau kamu bayar $${nextACash}?`
        );
      }
    } else {
      respondTrade(state, botTrade.id, bot.id, 'decline');
    }
    return true;
  }

  // Compete on open Trade Listings if a bot has not bid yet and can make a decent offer
  for (const listing of state.tradeListings) {
    if (listing.status !== 'open') continue;
    const candidateBot = state.players.find(
      (p) =>
        p.isBot &&
        !p.bankrupt &&
        p.id !== listing.sellerId &&
        !listing.bids.some((b) => b.bidderId === p.id) &&
        !listing.messages.some((m) => m.senderId === p.id)
    );
    if (!candidateBot) continue;

    const listedValue =
      (listing.offerCash ?? 0) +
      listing.propertyIndices.reduce(
        (sum, idx) => sum + (BOARD_SPACES[idx].price ?? 0),
        0
      );

    // Cari properti cadangan milik bot (bukan monopoli penuh, bebas bangunan) yang bisa ditukar
    const spareProps = Object.values(state.properties)
      .filter((pr) => {
        if (pr.ownerId !== candidateBot.id || pr.houses > 0) return false;
        const sp = BOARD_SPACES[pr.spaceIndex];
        if (sp.colorGroup && ownsFullColorGroup(state, candidateBot.id, sp.colorGroup)) {
          return false;
        }
        if (sp.colorGroup && groupHasAnyBuildings(state, sp.colorGroup)) return false;
        return true;
      })
      .map((pr) => ({
        index: pr.spaceIndex,
        name: BOARD_SPACES[pr.spaceIndex].name,
        price: BOARD_SPACES[pr.spaceIndex].price ?? 0,
      }))
      .sort((a, b) => a.price - b.price);

    const maxCashOffer = Math.max(0, candidateBot.cash - 220);

    // Jika penjual hanya menawarkan uang tunai, atau bot punya properti cadangan sepadan, tawarkan daerah!
    const matchingSpare = spareProps.find((sp) => sp.price <= listedValue * 1.15);
    if (matchingSpare && (listing.propertyIndices.length === 0 || spareProps.length > 0)) {
      const topUpCash = Math.max(
        0,
        Math.min(maxCashOffer, Math.floor(listedValue - matchingSpare.price))
      );
      try {
        submitListingBid(
          state,
          listing.id,
          candidateBot.id,
          topUpCash,
          [matchingSpare.index],
          0,
          topUpCash > 0
            ? `Saya tawar tukar ${matchingSpare.name} + $${topUpCash}!`
            : `Saya tawar tukar dengan ${matchingSpare.name}!`
        );
        return true;
      } catch {
        // fallback to cash bid
      }
    }

    if (
      listing.propertyIndices.length > 0 &&
      maxCashOffer >= Math.max(40, Math.floor(listedValue * 0.6))
    ) {
      const offerCash = Math.min(maxCashOffer, Math.floor(listedValue * 1.05));
      try {
        submitListingBid(
          state,
          listing.id,
          candidateBot.id,
          offerCash,
          [],
          0,
          `Saya berminat! Saya tawar $${offerCash} tunai.`
        );
        return true;
      } catch {
        // ignore invalid bid
      }
    }
  }

  // Auction turn
  if (state.phase === 'auction' && state.auction) {
    const bidderId =
      state.auction.activeBidderIds[state.auction.currentBidderIndex];
    const bidder = state.players.find((p) => p.id === bidderId);
    if (!bidder || !bidder.isBot) return false;

    const minBid = getAuctionMinBid(state.auction);
    const maxBid = getBotMaxBid(state, bidder, state.auction.propertyIndex);
    const nextBid = Math.max(minBid, state.auction.highestBid + 10);
    if (nextBid <= maxBid && bidder.cash >= nextBid) {
      placeBid(state, bidder.id, nextBid);
    } else if (minBid <= maxBid && bidder.cash >= minBid) {
      placeBid(state, bidder.id, minBid);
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
