import test from 'node:test';
import assert from 'node:assert/strict';
import { BOARD_SPACES, MAX_BANK_HOTELS, MAX_BANK_HOUSES } from '../shared/board.js';
import { CHANCE_CARDS, COMMUNITY_CHEST_CARDS } from '../shared/cards.js';
import {
  acceptListingBid,
  addPlayer,
  buildHouse,
  buyProperty,
  calculateRent,
  cancelTradeListing,
  counterTrade,
  createInitialGameState,
  createTradeListing,
  declareBankruptcy,
  declineProperty,
  endTurn,
  getAuctionMinBid,
  getUnmortgageCost,
  mortgageProperty,
  passAuction,
  payJailFine,
  placeBid,
  proposeTrade,
  resolveDebt,
  resolveMortgageTransfer,
  respondTrade,
  rollDice,
  selectPlayerToken,
  sellAllBuildingsInGroup,
  sellHouse,
  sendAuctionChat,
  sendGlobalChat,
  sendListingChat,
  sendTradeChat,
  startGame,
  submitListingBid,
  surrenderPlayer,
  unmortgageProperty,
  useJailCard,
} from '../shared/engine/gameEngine.js';

/** Deterministic RNG that pops die values (1..6) mapped to [0, 1) */
function makeDiceRng(diceFaces: number[], fallback = 0.1): () => number {
  const queue = [...diceFaces];
  return () => {
    const face = queue.shift();
    if (face === undefined) return fallback;
    return (face - 1) / 6 + 0.01;
  };
}

function setupStartedGame(playerCount = 2, mode: 'standard' | 'short' | 'time_limit' = 'standard') {
  const state = createInitialGameState('TEST1', 'p1', mode, 30, () => 0.1);
  for (let i = 1; i <= playerCount; i++) {
    addPlayer(state, `p${i}`, `Player ${i}`);
  }
  // Opening roll-off: make p1 win highest roll
  const opening = [6, 6];
  for (let i = 1; i < playerCount; i++) opening.push(1, 1);
  startGame(state, 'p1', makeDiceRng(opening));
  return state;
}

test('Board data and card decks match Monopoly specifications', () => {
  assert.equal(BOARD_SPACES.length, 40);
  assert.equal(CHANCE_CARDS.length, 16);
  assert.equal(COMMUNITY_CHEST_CARDS.length, 16);

  // Indonesian landmarks spot checks
  const med = BOARD_SPACES[1];
  assert.equal(med.name, 'Kota Tua');
  assert.equal(med.price, 60);
  assert.deepEqual(med.rents, [2, 10, 30, 90, 160, 250]);
  assert.equal(med.mortgage, 30);

  const boardwalk = BOARD_SPACES[39];
  assert.equal(boardwalk.name, 'SCBD Jakarta');
  assert.equal(boardwalk.price, 400);
  assert.deepEqual(boardwalk.rents, [50, 200, 600, 1400, 1700, 2000]);
  assert.equal(boardwalk.mortgage, 200);

  const electric = BOARD_SPACES[12];
  assert.equal(electric.name, 'Listrik PLN');
  assert.equal(electric.price, 150);
  assert.equal(electric.mortgage, 75);

  const water = BOARD_SPACES[28];
  assert.equal(water.name, 'Air PDAM');
  assert.equal(water.price, 150);
  assert.equal(water.mortgage, 75);

  const rr = BOARD_SPACES[5];
  assert.equal(rr.name, 'Stasiun Gambir');
  assert.equal(rr.price, 200);
  assert.deepEqual(rr.railroadRents, [25, 50, 100, 200]);

  const state = setupStartedGame(2);
  assert.equal(state.bankHouses, MAX_BANK_HOUSES);
  assert.equal(state.bankHotels, MAX_BANK_HOTELS);
});

test('Rolling 3 consecutive doubles sends player straight to Jail without passing GO', () => {
  const state = setupStartedGame(2);
  const p1 = state.players[0];

  // Double 1: 1+1 -> pos 2 (Community Chest -> set safe card on top)
  state.communityChestDeck[0] = COMMUNITY_CHEST_CARDS.find((c) => c.id === 'cc_bank_error')!;
  rollDice(state, p1.id, makeDiceRng([1, 1]));
  assert.equal(p1.position, 2);
  assert.equal(state.turnEndNextAction, 'roll_again');
  endTurn(state, p1.id);
  assert.equal(state.phase, 'roll');
  assert.equal(state.players[state.currentPlayerIndex].id, p1.id);

  // Double 2: 2+2 -> pos 6 (Oriental Ave), buy it
  rollDice(state, p1.id, makeDiceRng([2, 2]));
  assert.equal(p1.position, 6);
  buyProperty(state, p1.id);
  assert.equal(state.turnEndNextAction, 'roll_again');
  endTurn(state, p1.id);

  // Double 3: 3+3 -> Go directly to Jail!
  const cashBefore = p1.cash;
  rollDice(state, p1.id, makeDiceRng([3, 3]));
  assert.equal(p1.inJail, true);
  assert.equal(p1.position, 10);
  assert.equal(p1.cash, cashBefore);
  assert.equal(state.turnEndNextAction, 'next_player');
});

test('Passing GO twice in one turn via card awards $200 twice', () => {
  const state = setupStartedGame(2);
  const p1 = state.players[0];
  p1.position = 38;
  state.communityChestDeck[0] = COMMUNITY_CHEST_CARDS.find((c) => c.id === 'cc_go')!;

  // Roll 2+2=4 -> passes GO (38+4=42 -> pos 2 Community Chest) -> +$200 -> draws Advance to GO -> +$200
  rollDice(state, p1.id, makeDiceRng([2, 2]));
  assert.equal(p1.position, 0);
  assert.equal(p1.cash, 1500 + 200 + 200);
});

test('Declining property triggers auction and declining player may still bid and win', () => {
  const state = setupStartedGame(2);
  const p1 = state.players[0];
  const p2 = state.players[1];

  // p1 lands on Baltic Ave (3)
  rollDice(state, p1.id, makeDiceRng([1, 2]));
  assert.equal(state.phase, 'buy_decision');
  declineProperty(state, p1.id);
  assert.equal(state.phase, 'auction');

  placeBid(state, p1.id, 35);
  passAuction(state, p2.id);

  assert.equal(state.properties[3].ownerId, p1.id);
  assert.equal(p1.cash, 1500 - 35);
  assert.equal(state.phase, 'turn_end');
});

test('Monopoly double rent applies only when no site in color group is mortgaged', () => {
  const state = setupStartedGame(2);
  const p1 = state.players[0];
  state.properties[1].ownerId = p1.id; // Mediterranean ($2 base)
  state.properties[3].ownerId = p1.id; // Baltic ($4 base)

  assert.equal(calculateRent(state, 1, 5), 4); // doubled!
  assert.equal(calculateRent(state, 3, 5), 8); // doubled!

  // Mortgage Baltic -> Mediterranean rent drops back to single ($2)! (Rulebook p.3)
  mortgageProperty(state, p1.id, 3);
  assert.equal(calculateRent(state, 1, 5), 2);
  assert.equal(calculateRent(state, 3, 5), 0);
});

test('Even building, hotel exchange, and bank shortage rules', () => {
  const state = setupStartedGame(2);
  const p1 = state.players[0];
  p1.cash = 5000;
  state.properties[1].ownerId = p1.id;
  state.properties[3].ownerId = p1.id;

  buildHouse(state, p1.id, 1);
  // Cannot build 2nd house on Mediterranean until Baltic has 1
  assert.throws(() => buildHouse(state, p1.id, 1), /merata/i);

  buildHouse(state, p1.id, 3);
  assert.equal(state.bankHouses, 30);

  // Build up to 4 houses each
  for (let i = 0; i < 3; i++) {
    buildHouse(state, p1.id, 1);
    buildHouse(state, p1.id, 3);
  }
  assert.equal(state.properties[1].houses, 4);
  assert.equal(state.properties[3].houses, 4);
  assert.equal(state.bankHouses, 24);

  // Upgrade Mediterranean to Hotel -> returns 4 houses to Bank, takes 1 hotel
  buildHouse(state, p1.id, 1);
  assert.equal(state.properties[1].houses, 5);
  assert.equal(state.bankHouses, 28);
  assert.equal(state.bankHotels, 11);

  // Simulate bank house shortage: cannot downgrade hotel if bankHouses < 4
  state.bankHouses = 2;
  assert.throws(() => sellHouse(state, p1.id, 1), /rumah di bank tidak cukup/i);

  // Selling all group buildings works even during house shortage
  const cashBefore = p1.cash;
  sellAllBuildingsInGroup(state, p1.id, 'brown');
  assert.equal(state.properties[1].houses, 0);
  assert.equal(state.properties[3].houses, 0);
  // 5 + 4 = 9 building units * $25 refund = $225
  assert.equal(p1.cash, cashBefore + 225);
  assert.equal(state.bankHotels, 12);
});

test('Chance Nearest Railroad (2x) and Nearest Utility (10x roll)', () => {
  const state = setupStartedGame(2);
  const p1 = state.players[0];
  const p2 = state.players[1];

  // p2 owns Pennsylvania Railroad (15) and Reading Railroad (5) -> 2 railroads = $50 normal, 2x = $100
  state.properties[5].ownerId = p2.id;
  state.properties[15].ownerId = p2.id;
  p1.position = 4;
  state.chanceDeck[0] = CHANCE_CARDS.find((c) => c.id === 'ch_nearest_rr_1')!;

  rollDice(state, p1.id, makeDiceRng([1, 2])); // lands on Chance (7) -> moves to 15 (Penn RR) -> pays 2*50=$100
  assert.equal(p1.position, 15);
  assert.equal(p1.cash, 1400);
  assert.equal(p2.cash, 1600);
  endTurn(state, p1.id);

  // p2's turn -> pass; then p1 rolls onto Chance (22) with Nearest Utility (28 = Water Works, owned by p2)
  rollDice(state, p2.id, makeDiceRng([1, 2]));
  buyProperty(state, p2.id); // buys Baltic (3) for $60 -> 1540
  endTurn(state, p2.id);

  state.properties[28].ownerId = p2.id;
  state.chanceDeck[0] = CHANCE_CARDS.find((c) => c.id === 'ch_nearest_util')!;
  p1.position = 19;
  rollDice(state, p1.id, makeDiceRng([1, 2])); // lands on 22 -> moves to 28 -> utility_card_roll
  assert.equal(state.phase, 'utility_card_roll');
  rollDice(state, p1.id, makeDiceRng([4, 5])); // rolls 9 -> pays 10*9=$90
  assert.equal(p1.cash, 1400 - 90);
  assert.equal(p2.cash, 1540 + 90);
});

test('Jail exit options: GOOJF card, $50 bail, and 3-turn rule', () => {
  const state = setupStartedGame(2);
  const p1 = state.players[0];
  const p2 = state.players[1];

  p1.inJail = true;
  p1.position = 10;
  p1.getOutOfJailCards.push('chance');
  const deckLenBefore = state.chanceDeck.length;

  useJailCard(state, p1.id);
  assert.equal(p1.inJail, false);
  assert.equal(p1.getOutOfJailCards.length, 0);
  assert.equal(state.chanceDeck.length, deckLenBefore + 1);
  rollDice(state, p1.id, makeDiceRng([1, 3])); // lands on 14
  buyProperty(state, p1.id);
  endTurn(state, p1.id);

  // p2 in jail, waits 3 turns without doubles -> pays $50 on 3rd turn
  p2.inJail = true;
  p2.position = 10;
  for (let turn = 1; turn <= 3; turn++) {
    // p2 rolls non-double 1+2
    rollDice(state, p2.id, makeDiceRng([1, 2]));
    if (turn < 3) {
      assert.equal(p2.inJail, true);
      endTurn(state, p2.id);
      // p1 takes quick turn onto Free Parking
      p1.position = 14;
      rollDice(state, p1.id, makeDiceRng([1, 5])); // 20 Free Parking
      endTurn(state, p1.id);
    } else {
      assert.equal(p2.inJail, false);
      assert.equal(p2.position, 13);
      assert.equal(p2.cash, 1500 - 50);
    }
  }

  // Test payJailFine directly
  buyProperty(state, p2.id); // buys States Ave (13)
  p2.inJail = true;
  p2.position = 10;
  endTurn(state, p2.id);
  p1.position = 14;
  rollDice(state, p1.id, makeDiceRng([1, 5]));
  endTurn(state, p1.id);
  payJailFine(state, p2.id);
  assert.equal(p2.inJail, false);
  assert.equal(p2.cash, 1260);
});

test('Chance Go Back 3 Spaces, Repairs, Chairman, and Community Chest Birthday cards', () => {
  const state = setupStartedGame(3);
  const [p1, p2, p3] = state.players;

  // Go Back 3 Spaces from Chance (36) -> 33 (Community Chest) -> Birthday (+$10 from each = +$20)
  p1.position = 29;
  state.chanceDeck[0] = CHANCE_CARDS.find((c) => c.id === 'ch_back_3')!;
  state.communityChestDeck[0] = COMMUNITY_CHEST_CARDS.find((c) => c.id === 'cc_birthday')!;
  rollDice(state, p1.id, makeDiceRng([3, 4])); // 29+7 = 36 Chance -> back 3 = 33 CC -> Birthday
  assert.equal(p1.position, 33);
  assert.equal(p1.cash, 1520);
  assert.equal(p2.cash, 1490);
  assert.equal(p3.cash, 1490);
  endTurn(state, p1.id);

  // Chairman of the Board (-$50 to each player)
  p2.position = 4;
  state.chanceDeck[0] = CHANCE_CARDS.find((c) => c.id === 'ch_chairman')!;
  rollDice(state, p2.id, makeDiceRng([1, 2])); // lands on 7 Chance -> Chairman
  assert.equal(p2.cash, 1490 - 100);
  assert.equal(p1.cash, 1520 + 50);
  assert.equal(p3.cash, 1490 + 50);
  endTurn(state, p2.id);

  // Street Repairs ($40/house, $115/hotel)
  state.properties[1].ownerId = p3.id;
  state.properties[1].houses = 2;
  state.properties[3].ownerId = p3.id;
  state.properties[3].houses = 5; // 1 hotel
  p3.position = 15;
  state.communityChestDeck[0] = COMMUNITY_CHEST_CARDS.find((c) => c.id === 'cc_street_repairs')!;
  rollDice(state, p3.id, makeDiceRng([1, 1])); // 17 CC -> 2*40 + 1*115 = $195
  assert.equal(p3.cash, 1540 - 195);
});

test('Trading mortgaged property charges 10% transfer fee and allows immediate unmortgage', () => {
  const state = setupStartedGame(2);
  const p1 = state.players[0];
  const p2 = state.players[1];

  state.properties[1].ownerId = p1.id; // Mediterranean (mortgage $30)
  mortgageProperty(state, p1.id, 1);
  assert.equal(p1.cash, 1530);

  // Unmortgage cost check: $30 + 10% = $33; $200 + 10% = $220 (no float rounding drift); $175 + 10% = $193
  assert.equal(getUnmortgageCost(39), 220);
  assert.equal(getUnmortgageCost(37), 193);
  unmortgageProperty(state, p1.id, 1);
  assert.equal(p1.cash, 1497);
  mortgageProperty(state, p1.id, 1); // $1527

  const trade = proposeTrade(state, p1.id, p2.id, 0, 40, [1], [], 0, 0);
  respondTrade(state, trade.id, p2.id, 'accept');

  // p2 paid $40 to p1 + 10% ($3) transfer fee to Bank = $1457
  assert.equal(p2.cash, 1500 - 40 - 3);
  assert.equal(state.pendingMortgageTransfers.length, 1);

  resolveMortgageTransfer(state, p2.id, 1, 'unmortgage_now');
  assert.equal(state.properties[1].mortgaged, false);
  assert.equal(p2.cash, 1500 - 40 - 3 - 30);
});

test('Trade negotiation chat room supports bargaining counter-offers until accepted or declined', () => {
  const state = setupStartedGame(2);
  const [p1, p2] = state.players;
  state.properties[1].ownerId = p1.id; // Mediterranean ($60)
  state.properties[6].ownerId = p2.id; // Oriental ($100)

  const trade = proposeTrade(state, p1.id, p2.id, 0, 50, [1], [6], 0, 0, 'Mau tukar?');
  assert.equal(trade.status, 'negotiating');
  assert.equal(trade.awaitingPlayerId, p2.id);
  assert.equal(trade.messages.length, 2);

  // Chat freely during negotiation
  sendTradeChat(state, trade.id, p2.id, 'Kejauhan harganya, tambahin dong!');
  assert.equal(trade.messages.length, 3);
  assert.equal(trade.status, 'negotiating');

  // p2 counters: asks p1 to pay $30 instead of p2 paying $50
  counterTrade(state, trade.id, p2.id, 30, 0, [1], [6], 0, 0, 'Gimana kalau kamu tambah $30?');
  assert.equal(trade.status, 'negotiating');
  assert.equal(trade.awaitingPlayerId, p1.id);
  assert.equal(trade.offerCash, 30);
  assert.equal(trade.requestCash, 0);

  // p2 cannot accept their own counter-offer while awaiting p1
  assert.throws(() => respondTrade(state, trade.id, p2.id, 'accept'), /menunggu tanggapan/i);

  // p1 accepts counter-offer -> trade completes and room closes
  respondTrade(state, trade.id, p1.id, 'accept');
  assert.equal(trade.status, 'accepted');
  assert.equal(state.properties[1].ownerId, p2.id);
  assert.equal(state.properties[6].ownerId, p1.id);
  assert.equal(p1.cash, 1470);
  assert.equal(p2.cash, 1530);

  // Opening a new trade and declining closes it cleanly
  const trade2 = proposeTrade(state, p2.id, p1.id, 10, 0, [1], [], 0, 0);
  assert.equal(trade2.status, 'negotiating');
  respondTrade(state, trade2.id, p1.id, 'decline');
  assert.equal(trade2.status, 'declined');
});

test('Bursa Lelang Tukar allows multiple competing buyers to bid properties & cash on a seller listing', () => {
  const state = setupStartedGame(3);
  const [p1, p2, p3] = state.players;
  state.properties[39].ownerId = p1.id; // Boardwalk
  state.properties[3].ownerId = p2.id; // Baltic
  state.properties[5].ownerId = p3.id; // Reading Railroad

  const listing = createTradeListing(state, p1.id, [39], 'Cari properti bagus atau tunai');
  assert.equal(listing.status, 'open');

  // Buyer 1 (p2) submits bid
  submitListingBid(state, listing.id, p2.id, 150, [3], 0, 'Tawar Baltic + $150');
  // Buyer 2 (p3) also wants Boardwalk and submits competing bid
  submitListingBid(state, listing.id, p3.id, 220, [5], 0, 'Reading RR + $220!');
  assert.equal(listing.bids.length, 2);

  // Buyer 1 raises their competing bid
  submitListingBid(state, listing.id, p2.id, 280, [3], 0);
  assert.equal(listing.bids.length, 2); // updated in place
  assert.equal(listing.bids[0].offerCash, 280);

  // Public chat works
  sendListingChat(state, listing.id, p1.id, 'Reading RR menarik sih!');

  // Seller picks Buyer 2's bid
  const p3Bid = listing.bids.find((b) => b.bidderId === p3.id)!;
  acceptListingBid(state, listing.id, p1.id, p3Bid.id);

  assert.equal(listing.status, 'completed');
  assert.equal(state.properties[39].ownerId, p3.id);
  assert.equal(state.properties[5].ownerId, p1.id);
  assert.equal(p1.cash, 1500 + 220);
  assert.equal(p3.cash, 1500 - 220);

  // Seller can also cancel an open listing
  const listing2 = createTradeListing(state, p1.id, [5]);
  cancelTradeListing(state, listing2.id, p1.id);
  assert.equal(listing2.status, 'cancelled');

  // Pure cash listing in Bursa where a buyer bids their property (daerah)
  state.properties[39].ownerId = p2.id;
  const p1CashBefore = p1.cash;
  const p2CashBefore = p2.cash;
  const cashListing = createTradeListing(state, p1.id, [], 'Cari properti bebas dengan tunai', 200);
  assert.equal(cashListing.offerCash, 200);
  assert.deepEqual(cashListing.propertyIndices, []);

  submitListingBid(state, cashListing.id, p2.id, 0, [39], 0, 'Tawar Boardwalk saya!');
  const cashBid = cashListing.bids[0];
  acceptListingBid(state, cashListing.id, p1.id, cashBid.id);

  assert.equal(cashListing.status, 'completed');
  assert.equal(state.properties[39].ownerId, p1.id);
  assert.equal(p1.cash, p1CashBefore - 200);
  assert.equal(p2.cash, p2CashBefore + 200);
});

test('Debt resolution & bankruptcy to Bank triggers auctions, and Short Game ends on 2nd bankruptcy', () => {
  const state = setupStartedGame(3, 'short');
  const [p1, p2, p3] = state.players;
  // Short game dealt 2 deeds to each player at start
  const p1Deeds = Object.values(state.properties).filter((p) => p.ownerId === p1.id);
  assert.equal(p1Deeds.length, 2);

  // Put p1 into debt to Bank ($5000 Income Tax / forced debt)
  p1.cash = 10;
  state.phase = 'debt_resolution';
  state.debt = {
    debtorId: p1.id,
    creditorId: null,
    amount: 5000,
    reason: 'Test tax',
    resumePhaseAfterPay: 'turn_end',
  };

  declareBankruptcy(state, p1.id);
  assert.equal(p1.bankrupt, true);
  assert.equal(state.bankruptCount, 1);
  assert.equal(state.phase, 'auction'); // Bank auctions p1's 2 deeds

  // Quick-resolve both auctions (starting at 50% of official price)
  for (let a = 0; a < 2; a++) {
    assert.equal(state.phase, 'auction');
    const firstBidder = state.auction!.activeBidderIds[state.auction!.currentBidderIndex];
    const secondBidder = state.auction!.activeBidderIds.find((id) => id !== firstBidder)!;
    const minBid = getAuctionMinBid(state.auction!);
    placeBid(state, firstBidder, minBid);
    passAuction(state, secondBidder);
  }
  assert.equal(state.phase, 'roll');

  // Now put p2 into debt to p3 -> 2nd bankruptcy ends Short Game!
  p2.cash = 5;
  state.phase = 'debt_resolution';
  state.debt = {
    debtorId: p2.id,
    creditorId: p3.id,
    amount: 5000,
    reason: 'Huge rent',
    resumePhaseAfterPay: 'turn_end',
  };
  declareBankruptcy(state, p2.id);
  assert.equal(state.phase, 'game_over');
  assert.equal(state.winnerId, p3.id);
  assert.ok(state.standings && state.standings.length === 1);

  // Also test resolveDebt when raising cash succeeds
  const s2 = setupStartedGame(2);
  const a1 = s2.players[0];
  s2.properties[39].ownerId = a1.id; // Boardwalk mortgage $200
  a1.cash = 50;
  s2.phase = 'debt_resolution';
  s2.debt = {
    debtorId: a1.id,
    creditorId: null,
    amount: 200,
    reason: 'Luxury Tax',
    resumePhaseAfterPay: 'turn_end',
  };
  mortgageProperty(s2, a1.id, 39);
  assert.equal(a1.cash, 250);
  resolveDebt(s2, a1.id);
  assert.equal(a1.cash, 50);
  assert.equal(s2.phase, 'turn_end');
});

test('Surrender & creditor bankruptcy auction properties starting at 50%, pay creditor cash only, and provide per-region chat', () => {
  // 1. Surrender mid-game auctions properties starting at 50% with dedicated chat per region
  const s1 = setupStartedGame(3, 'standard');
  const [p1, p2, p3] = s1.players;
  s1.properties[39].ownerId = p2.id; // SCBD Jakarta ($400 -> 50% = $200)
  s1.properties[1].ownerId = p2.id;  // Kota Tua ($60 -> 50% = $30)

  s1.phase = 'turn_end'; // p1 finished rolling; p2 surrenders mid-turn
  surrenderPlayer(s1, p2.id);
  assert.equal(p2.bankrupt, true);
  assert.equal(s1.phase, 'auction');
  assert.equal(s1.auction!.reason, 'surrender');

  // First queued property opens at 50% ($30 for index 1 or $200 for index 39 depending on property map order)
  const firstPropIdx = s1.auction!.propertyIndex;
  const expectedFirstMin = Math.floor((BOARD_SPACES[firstPropIdx].price ?? 0) / 2);
  assert.equal(getAuctionMinBid(s1.auction!), expectedFirstMin);
  assert.throws(() => placeBid(s1, p1.id, expectedFirstMin - 1));

  // Dedicated per-region auction chat works
  sendAuctionChat(s1, p1.id, 'Ini daerah bagus nih, saya tawar!');
  sendAuctionChat(s1, p3.id, 'Silakan ambil dulu deh.');
  assert.ok(s1.auction!.messages.some((m) => m.kind === 'chat' && m.text.includes('daerah bagus')));

  // p1 bids minBid, p3 passes -> p1 wins first property and moves cleanly to second property with fresh chat
  placeBid(s1, p1.id, expectedFirstMin);
  passAuction(s1, p3.id);
  assert.equal(s1.properties[firstPropIdx].ownerId, p1.id);
  assert.equal(s1.phase, 'auction');
  const secondPropIdx = s1.auction!.propertyIndex;
  assert.notEqual(secondPropIdx, firstPropIdx);
  assert.equal(
    s1.auction!.messages.some((m) => m.text.includes('daerah bagus')),
    false
  );

  const secondMin = getAuctionMinBid(s1.auction!);
  const secondFirstBidder = s1.auction!.activeBidderIds[s1.auction!.currentBidderIndex];
  const secondOtherBidder = s1.auction!.activeBidderIds.find((id) => id !== secondFirstBidder)!;
  placeBid(s1, secondFirstBidder, secondMin);
  passAuction(s1, secondOtherBidder);
  assert.equal(s1.properties[secondPropIdx].ownerId, secondFirstBidder);
  // Restores p1's turn_end phase since p1 didn't surrender
  assert.equal(s1.phase, 'turn_end');

  // 2. Bankruptcy to a creditor pays creditor cash (remaining + auction proceeds up to debt) without direct property transfer
  const s2 = setupStartedGame(3, 'standard');
  const [d1, c2, o3] = s2.players;
  s2.properties[39].ownerId = d1.id; // $400 -> 50% opening bid = $200
  d1.cash = 50;
  const c2CashStart = c2.cash;
  s2.phase = 'debt_resolution';
  s2.debt = {
    debtorId: d1.id,
    creditorId: c2.id,
    amount: 200,
    reason: 'Sewa Menteng',
    resumePhaseAfterPay: 'turn_end',
  };
  declareBankruptcy(s2, d1.id);
  // $50 immediate cash paid -> $150 remaining debt
  assert.equal(c2.cash, c2CashStart + 50);
  assert.equal(s2.phase, 'auction');
  assert.equal(s2.properties[39].ownerId, null);
  assert.equal(s2.auction!.startingBid, 200);
  assert.equal(s2.auction!.remainingDebtToCreditor, 150);

  // c2 passes and o3 wins SCBD Jakarta at $220 -> c2 receives remaining $150 (total $200 rent covered), $70 stays with Bank!
  const o3CashStart = o3.cash;
  const firstCreditorAuctionBidder = s2.auction!.activeBidderIds[s2.auction!.currentBidderIndex];
  if (firstCreditorAuctionBidder === c2.id) {
    passAuction(s2, c2.id);
    placeBid(s2, o3.id, 220);
  } else {
    placeBid(s2, o3.id, 220);
    passAuction(s2, c2.id);
  }
  assert.equal(c2.cash, c2CashStart + 200);
  assert.equal(o3.cash, o3CashStart - 220);
  assert.equal(s2.properties[39].ownerId, o3.id);
});

test('Global chat room works continuously from lobby through active game and bankruptcy', () => {
  const state = createInitialGameState('CHAT1', 'p1', 'standard', 30);
  const p1 = addPlayer(state, 'p1', 'Riko');
  const p2 = addPlayer(state, 'p2', 'Budi');
  assert.ok(state.globalChat.length >= 1); // welcome system message

  // Works in lobby
  sendGlobalChat(state, p1.id, 'Siap main nih!');
  assert.equal(state.globalChat.some((m) => m.senderId === p1.id && m.text === 'Siap main nih!'), true);

  // Continues working throughout active match
  startGame(state, p1.id);
  sendGlobalChat(state, p2.id, 'Gas, semoga hoki dadunya!');
  assert.equal(state.globalChat.some((m) => m.senderId === p2.id && m.text.includes('hoki dadunya')), true);

  // Still works even if a player is marked bankrupt/surrendered (only non-empty rejected)
  p1.bankrupt = true;
  sendGlobalChat(state, p1.id, 'GG guys, lanjut terus!');
  assert.equal(state.globalChat.some((m) => m.senderId === p1.id && m.text === 'GG guys, lanjut terus!'), true);
  assert.throws(() => sendGlobalChat(state, p1.id, '   '));
});

test('Players select exclusive tokens inside the lobby waiting room without duplicates', () => {
  const state = createInitialGameState('TOK1', 'p1', 'standard', 30);
  const p1 = addPlayer(state, 'p1', 'Alex');
  const p2 = addPlayer(state, 'p2', 'Dina');
  assert.notEqual(p1.token, p2.token); // auto-assigned distinct initial tokens

  // p2 cannot pick p1's currently held token
  assert.throws(() => selectPlayerToken(state, p2.id, p1.token));

  // p2 can switch to an available token ('dog'), updating token & color
  selectPlayerToken(state, p2.id, 'dog');
  assert.equal(p2.token, 'dog');

  // Once game starts, token cannot be changed
  startGame(state, p1.id);
  assert.throws(() => selectPlayerToken(state, p1.id, 'boot'));
});
