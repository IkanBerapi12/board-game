import {
  BOARD_SIZE,
  BOARD_SPACES,
  COLOR_GROUP_INDICES,
  GO_SALARY,
  JAIL_FINE,
  JAIL_INDEX,
  MAX_BANK_HOTELS,
  MAX_BANK_HOUSES,
  RAILROAD_INDICES,
  STARTING_CASH,
  TOKENS,
  UTILITY_INDICES,
  isOwnableSpace,
} from '../../../shared/board.js';
import { CHANCE_CARDS, COMMUNITY_CHEST_CARDS } from '../../../shared/cards.js';
import {
  ColorGroup,
  GameCard,
  GameLogEntry,
  GameMode,
  GameState,
  PlayerNetWorth,
  PlayerState,
  PropertyState,
  TokenId,
} from '../../../shared/types.js';

export type RngFn = () => number;

let idCounter = 0;
function nextId(prefix: string): string {
  idCounter += 1;
  return `${prefix}_${Date.now().toString(36)}_${idCounter}`;
}

export function shuffle<T>(items: T[], rng: RngFn = Math.random): T[] {
  const arr = [...items];
  for (let i = arr.length - 1; i > 0; i--) {
    const j = Math.floor(rng() * (i + 1));
    [arr[i], arr[j]] = [arr[j], arr[i]];
  }
  return arr;
}

export function rollDie(rng: RngFn = Math.random): number {
  return Math.floor(rng() * 6) + 1;
}

export function rollTwoDice(rng: RngFn = Math.random): [number, number] {
  return [rollDie(rng), rollDie(rng)];
}

function addLog(
  state: GameState,
  type: GameLogEntry['type'],
  message: string
): void {
  state.logs.unshift({
    id: nextId('log'),
    timestamp: Date.now(),
    type,
    message,
  });
  if (state.logs.length > 150) {
    state.logs.length = 150;
  }
}

export function getHousesNeededForHotel(mode: GameMode): number {
  return mode === 'short' ? 3 : 4;
}

export function createInitialGameState(
  roomId: string,
  hostId: string,
  mode: GameMode = 'standard',
  timeLimitMinutes = 30,
  rng: RngFn = Math.random
): GameState {
  const properties: Record<number, PropertyState> = {};
  for (const space of BOARD_SPACES) {
    if (isOwnableSpace(space)) {
      properties[space.index] = {
        spaceIndex: space.index,
        ownerId: null,
        houses: 0,
        mortgaged: false,
      };
    }
  }

  return {
    roomId,
    hostId,
    mode,
    timeLimitMinutes,
    startedAt: null,
    endsAt: null,
    phase: 'lobby',
    players: [],
    currentPlayerIndex: 0,
    properties,
    bankHouses: MAX_BANK_HOUSES,
    bankHotels: MAX_BANK_HOTELS,
    chanceDeck: shuffle(CHANCE_CARDS, rng),
    communityChestDeck: shuffle(COMMUNITY_CHEST_CARDS, rng),
    lastDice: null,
    lastCardDrawn: null,
    auction: null,
    debt: null,
    pendingUtilityCard: null,
    pendingMortgageTransfers: [],
    pendingTrades: [],
    turnEndNextAction: 'next_player',
    bankruptCount: 0,
    winnerId: null,
    winReason: null,
    standings: null,
    logs: [],
  };
}

export function addPlayer(
  state: GameState,
  id: string,
  name: string,
  token?: TokenId,
  isBot = false
): PlayerState {
  if (state.phase !== 'lobby') {
    throw new Error('Cannot join after game has started');
  }
  if (state.players.length >= 8) {
    throw new Error('Room is full (maximum 8 players)');
  }
  const trimmed = name.trim();
  if (!trimmed) {
    throw new Error('Player name is required');
  }

  const usedTokens = new Set(state.players.map((p) => p.token));
  let chosenToken = token;
  if (!chosenToken || usedTokens.has(chosenToken)) {
    const available = TOKENS.find((t) => !usedTokens.has(t.id));
    if (!available) throw new Error('No tokens available');
    chosenToken = available.id;
  }
  const tokenInfo = TOKENS.find((t) => t.id === chosenToken) ?? TOKENS[0];

  const player: PlayerState = {
    id,
    name: trimmed.slice(0, 24),
    token: chosenToken,
    color: tokenInfo.color,
    isBot,
    connected: true,
    cash: STARTING_CASH,
    position: 0,
    inJail: false,
    jailTurns: 0,
    getOutOfJailCards: [],
    bankrupt: false,
    doublesCount: 0,
  };

  state.players.push(player);
  addLog(state, 'info', `${player.name} (${tokenInfo.emoji} ${tokenInfo.name}) joined the room.`);
  return player;
}

export function removePlayerFromLobby(state: GameState, playerId: string): void {
  if (state.phase !== 'lobby') {
    throw new Error('Can only remove players in lobby');
  }
  const idx = state.players.findIndex((p) => p.id === playerId);
  if (idx === -1) return;
  const [removed] = state.players.splice(idx, 1);
  addLog(state, 'info', `${removed.name} left the room.`);
  if (state.hostId === playerId && state.players.length > 0) {
    const nextHuman = state.players.find((p) => !p.isBot) ?? state.players[0];
    state.hostId = nextHuman.id;
  }
}

export function setGameSettings(
  state: GameState,
  playerId: string,
  mode: GameMode,
  timeLimitMinutes?: number
): void {
  if (state.phase !== 'lobby') throw new Error('Settings can only be changed in lobby');
  if (state.hostId !== playerId) throw new Error('Only host can change settings');
  state.mode = mode;
  if (timeLimitMinutes !== undefined) {
    state.timeLimitMinutes = Math.max(5, Math.min(180, Math.round(timeLimitMinutes)));
  }
}

export function startGame(
  state: GameState,
  requesterId: string,
  rng: RngFn = Math.random
): void {
  if (state.phase !== 'lobby') throw new Error('Game already started');
  if (state.hostId !== requesterId) throw new Error('Only the host can start the game');
  if (state.players.length < 2) throw new Error('At least 2 players are required');

  // Opening roll-off to decide first player (Rulebook p.2)
  const openingRolls = state.players.map((p, idx) => {
    const [d1, d2] = rollTwoDice(rng);
    return { player: p, idx, total: d1 + d2, d1, d2 };
  });
  let bestIdx = 0;
  for (let i = 1; i < openingRolls.length; i++) {
    if (openingRolls[i].total > openingRolls[bestIdx].total) {
      bestIdx = i;
    }
  }
  const rotated = [
    ...state.players.slice(bestIdx),
    ...state.players.slice(0, bestIdx),
  ];
  state.players = rotated;
  state.currentPlayerIndex = 0;

  addLog(
    state,
    'roll',
    `Opening roll-off: ${openingRolls
      .map((r) => `${r.player.name} rolled ${r.total}`)
      .join(', ')}. ${state.players[0].name} goes first!`
  );

  // Short Game & Time Limit Game: deal 2 Title Deeds to each player & pay printed price (Rulebook p.7-8)
  if (state.mode === 'short' || state.mode === 'time_limit') {
    const deedIndices = shuffle(
      Object.keys(state.properties).map((k) => Number(k)),
      rng
    );
    for (const player of state.players) {
      for (let i = 0; i < 2; i++) {
        const spaceIndex = deedIndices.pop();
        if (spaceIndex === undefined) break;
        const space = BOARD_SPACES[spaceIndex];
        const price = space.price ?? 0;
        player.cash -= price;
        state.properties[spaceIndex].ownerId = player.id;
        addLog(
          state,
          'property',
          `${player.name} was dealt ${space.name} and paid $${price} (${state.mode === 'short' ? 'Short Game' : 'Time Limit'} setup).`
        );
      }
    }
  }

  state.startedAt = Date.now();
  if (state.mode === 'time_limit') {
    state.endsAt = state.startedAt + state.timeLimitMinutes * 60_000;
    addLog(state, 'info', `Time Limit Game started (${state.timeLimitMinutes} minutes).`);
  } else if (state.mode === 'short') {
    addLog(state, 'info', 'Short Game started (3 houses per hotel; ends on 2nd bankruptcy).');
  } else {
    addLog(state, 'info', 'Standard Monopoly game started!');
  }

  state.phase = 'roll';
}

export function getActivePlayers(state: GameState): PlayerState[] {
  return state.players.filter((p) => !p.bankrupt);
}

export function getPlayer(state: GameState, playerId: string): PlayerState {
  const p = state.players.find((pl) => pl.id === playerId);
  if (!p) throw new Error('Player not found');
  return p;
}

export function getCurrentPlayer(state: GameState): PlayerState {
  return state.players[state.currentPlayerIndex];
}

export function ownsFullColorGroup(
  state: GameState,
  playerId: string,
  colorGroup: ColorGroup
): boolean {
  const indices = COLOR_GROUP_INDICES[colorGroup];
  return indices.every((idx) => state.properties[idx]?.ownerId === playerId);
}

export function groupHasAnyMortgaged(
  state: GameState,
  colorGroup: ColorGroup
): boolean {
  const indices = COLOR_GROUP_INDICES[colorGroup];
  return indices.some((idx) => state.properties[idx]?.mortgaged);
}

export function groupHasAnyBuildings(
  state: GameState,
  colorGroup: ColorGroup
): boolean {
  const indices = COLOR_GROUP_INDICES[colorGroup];
  return indices.some((idx) => (state.properties[idx]?.houses ?? 0) > 0);
}

export function countOwnedRailroads(state: GameState, ownerId: string): number {
  return RAILROAD_INDICES.filter(
    (idx) => state.properties[idx]?.ownerId === ownerId
  ).length;
}

export function countOwnedUtilities(state: GameState, ownerId: string): number {
  return UTILITY_INDICES.filter(
    (idx) => state.properties[idx]?.ownerId === ownerId
  ).length;
}

export function calculateRent(
  state: GameState,
  spaceIndex: number,
  diceTotal: number,
  railroadMultiplier = 1
): number {
  const space = BOARD_SPACES[spaceIndex];
  const prop = state.properties[spaceIndex];
  if (!prop || !prop.ownerId || prop.mortgaged) return 0;

  if (space.type === 'property' && space.rents && space.colorGroup) {
    if (prop.houses === 0) {
      const hasMonopoly = ownsFullColorGroup(state, prop.ownerId, space.colorGroup);
      const anyMortgaged = groupHasAnyMortgaged(state, space.colorGroup);
      return hasMonopoly && !anyMortgaged ? space.rents[0] * 2 : space.rents[0];
    }
    return space.rents[prop.houses] ?? space.rents[0];
  }

  if (space.type === 'railroad' && space.railroadRents) {
    const owned = countOwnedRailroads(state, prop.ownerId);
    const base = space.railroadRents[Math.max(0, owned - 1)] ?? 25;
    return base * railroadMultiplier;
  }

  if (space.type === 'utility') {
    const owned = countOwnedUtilities(state, prop.ownerId);
    return owned >= 2 ? 10 * diceTotal : 4 * diceTotal;
  }

  return 0;
}

export function calculatePlayerNetWorth(
  state: GameState,
  player: PlayerState
): PlayerNetWorth {
  let propertyValue = 0;
  let buildingsValue = 0;
  const housesPerHotel = getHousesNeededForHotel(state.mode);

  for (const space of BOARD_SPACES) {
    const prop = state.properties[space.index];
    if (!prop || prop.ownerId !== player.id) continue;
    const price = space.price ?? 0;
    propertyValue += prop.mortgaged ? Math.floor(price / 2) : price;
    if (prop.houses > 0 && space.houseCost) {
      if (prop.houses === 5) {
        // Hotel value = hotel price + houses exchanged (Rulebook p.7-8)
        buildingsValue += space.houseCost * (housesPerHotel + 1);
      } else {
        buildingsValue += space.houseCost * prop.houses;
      }
    }
  }

  return {
    playerId: player.id,
    name: player.name,
    cash: player.cash,
    propertyValue,
    buildingsValue,
    total: player.cash + propertyValue + buildingsValue,
  };
}

export function checkTimeLimitEnd(state: GameState, now = Date.now()): boolean {
  if (
    state.mode === 'time_limit' &&
    state.endsAt !== null &&
    now >= state.endsAt &&
    state.phase !== 'game_over' &&
    state.phase !== 'lobby'
  ) {
    endGameByNetWorth(state, 'Time limit expired! Richest player wins.');
    return true;
  }
  return false;
}

function endGameByNetWorth(state: GameState, reason: string): void {
  const active = getActivePlayers(state);
  const standings = active
    .map((p) => calculatePlayerNetWorth(state, p))
    .sort((a, b) => b.total - a.total);
  state.standings = standings;
  state.winnerId = standings[0]?.playerId ?? null;
  state.winReason = reason;
  state.phase = 'game_over';
  if (standings[0]) {
    addLog(
      state,
      'alert',
      `GAME OVER — ${reason} ${standings[0].name} wins with $${standings[0].total} net worth!`
    );
  }
}

function sendToJail(state: GameState, player: PlayerState): void {
  player.position = JAIL_INDEX;
  player.inJail = true;
  player.jailTurns = 0;
  player.doublesCount = 0;
  state.turnEndNextAction = 'next_player';
}

function movePlayerForward(
  state: GameState,
  player: PlayerState,
  steps: number
): boolean {
  const oldPos = player.position;
  const rawNew = oldPos + steps;
  const passedOrLandedGo = rawNew >= BOARD_SIZE;
  player.position = rawNew % BOARD_SIZE;
  if (passedOrLandedGo) {
    player.cash += GO_SALARY;
    addLog(state, 'money', `${player.name} passed/landed on GO and collected $${GO_SALARY}.`);
  }
  return passedOrLandedGo;
}

function movePlayerToIndex(
  state: GameState,
  player: PlayerState,
  targetIndex: number,
  collectGo: boolean
): boolean {
  const oldPos = player.position;
  const passedGo = collectGo && (targetIndex < oldPos || targetIndex === 0);
  player.position = targetIndex;
  if (passedGo) {
    player.cash += GO_SALARY;
    addLog(state, 'money', `${player.name} passed/landed on GO and collected $${GO_SALARY}.`);
  }
  return passedGo;
}

function chargePlayer(
  state: GameState,
  debtor: PlayerState,
  creditorId: string | null,
  amount: number,
  reason: string
): void {
  if (amount <= 0) {
    state.phase = 'turn_end';
    return;
  }

  if (debtor.cash >= amount) {
    debtor.cash -= amount;
    if (creditorId === '__EACH_PLAYER__') {
      const others = getActivePlayers(state).filter((p) => p.id !== debtor.id);
      const perPlayer = Math.floor(amount / Math.max(1, others.length));
      for (const other of others) {
        other.cash += perPlayer;
      }
      addLog(state, 'money', `${debtor.name} paid $${perPlayer} to each player (${reason}).`);
    } else if (creditorId) {
      const creditor = getPlayer(state, creditorId);
      creditor.cash += amount;
      addLog(state, 'money', `${debtor.name} paid $${amount} to ${creditor.name} (${reason}).`);
    } else {
      addLog(state, 'money', `${debtor.name} paid $${amount} to the Bank (${reason}).`);
    }
    state.phase = 'turn_end';
  } else {
    state.debt = {
      debtorId: debtor.id,
      creditorId,
      amount,
      reason,
      resumePhaseAfterPay: 'turn_end',
    };
    state.phase = 'debt_resolution';
    addLog(
      state,
      'alert',
      `${debtor.name} owes $${amount} (${reason}) and must raise $${amount - debtor.cash} or declare bankruptcy.`
    );
  }
}

function drawCard(
  state: GameState,
  deckType: 'chance' | 'community_chest'
): GameCard {
  const deck = deckType === 'chance' ? state.chanceDeck : state.communityChestDeck;
  if (deck.length === 0) {
    throw new Error(`Empty ${deckType} deck`);
  }
  const card = deck.shift()!;
  if (card.action.kind !== 'get_out_of_jail_free') {
    deck.push(card);
  }
  return card;
}

function resolveSpace(
  state: GameState,
  player: PlayerState,
  diceTotal: number,
  rng: RngFn,
  options: { railroadMultiplier?: number } = {}
): void {
  const space = BOARD_SPACES[player.position];

  switch (space.type) {
    case 'go':
    case 'jail':
    case 'free_parking': {
      state.phase = 'turn_end';
      return;
    }

    case 'go_to_jail': {
      sendToJail(state, player);
      addLog(state, 'jail', `${player.name} landed on Go To Jail!`);
      state.phase = 'turn_end';
      return;
    }

    case 'tax': {
      const tax = space.taxAmount ?? 100;
      chargePlayer(state, player, null, tax, space.name);
      return;
    }

    case 'property':
    case 'railroad':
    case 'utility': {
      const prop = state.properties[space.index];
      if (!prop.ownerId) {
        state.phase = 'buy_decision';
        return;
      }
      if (prop.ownerId === player.id) {
        addLog(state, 'info', `${player.name} landed on their own property (${space.name}).`);
        state.phase = 'turn_end';
        return;
      }
      if (prop.mortgaged) {
        addLog(
          state,
          'info',
          `${player.name} landed on ${space.name}, which is mortgaged (no rent due).`
        );
        state.phase = 'turn_end';
        return;
      }
      const owner = getPlayer(state, prop.ownerId);
      const rent = calculateRent(
        state,
        space.index,
        diceTotal,
        options.railroadMultiplier ?? 1
      );
      chargePlayer(state, player, owner.id, rent, `Rent at ${space.name}`);
      return;
    }

    case 'chance':
    case 'community_chest': {
      const card = drawCard(state, space.type);
      state.lastCardDrawn = {
        card,
        playerId: player.id,
        playerName: player.name,
        timestamp: Date.now(),
      };
      const deckLabel = space.type === 'chance' ? 'Chance' : 'Community Chest';
      addLog(state, 'card', `${player.name} drew ${deckLabel}: "${card.title}" — ${card.description}`);
      executeCard(state, player, card, diceTotal, rng);
      return;
    }
  }
}

function executeCard(
  state: GameState,
  player: PlayerState,
  card: GameCard,
  diceTotal: number,
  rng: RngFn
): void {
  const action = card.action;

  switch (action.kind) {
    case 'move_to': {
      movePlayerToIndex(state, player, action.targetIndex, action.collectGo);
      resolveSpace(state, player, diceTotal, rng);
      return;
    }

    case 'move_back': {
      player.position = (player.position - action.spaces + BOARD_SIZE) % BOARD_SIZE;
      addLog(
        state,
        'info',
        `${player.name} moved back ${action.spaces} spaces to ${BOARD_SPACES[player.position].name}.`
      );
      resolveSpace(state, player, diceTotal, rng);
      return;
    }

    case 'move_nearest': {
      const candidates =
        action.targetType === 'railroad' ? RAILROAD_INDICES : UTILITY_INDICES;
      let target = candidates.find((idx) => idx > player.position);
      if (target === undefined) {
        target = candidates[0];
      }
      movePlayerToIndex(state, player, target, true);
      const prop = state.properties[target];
      const targetSpace = BOARD_SPACES[target];

      if (!prop.ownerId) {
        state.phase = 'buy_decision';
        return;
      }
      if (prop.ownerId === player.id || prop.mortgaged) {
        state.phase = 'turn_end';
        return;
      }

      if (action.targetType === 'railroad') {
        resolveSpace(state, player, diceTotal, rng, {
          railroadMultiplier: action.multiplier,
        });
      } else {
        // Nearest utility card: roll dice and pay owner 10x amount thrown
        state.pendingUtilityCard = {
          playerId: player.id,
          propertyIndex: target,
        };
        state.phase = 'utility_card_roll';
        addLog(
          state,
          'info',
          `${player.name} must roll the dice to pay 10x roll at ${targetSpace.name}.`
        );
      }
      return;
    }

    case 'go_to_jail': {
      sendToJail(state, player);
      addLog(state, 'jail', `${player.name} was sent directly to Jail!`);
      state.phase = 'turn_end';
      return;
    }

    case 'get_out_of_jail_free': {
      player.getOutOfJailCards.push(card.deck);
      state.phase = 'turn_end';
      return;
    }

    case 'bank_delta': {
      if (action.amount >= 0) {
        player.cash += action.amount;
        addLog(state, 'money', `${player.name} received $${action.amount} (${card.title}).`);
        state.phase = 'turn_end';
      } else {
        chargePlayer(state, player, null, -action.amount, card.title);
      }
      return;
    }

    case 'repairs': {
      let houses = 0;
      let hotels = 0;
      for (const prop of Object.values(state.properties)) {
        if (prop.ownerId !== player.id) continue;
        if (prop.houses === 5) hotels += 1;
        else houses += prop.houses;
      }
      const total = houses * action.perHouse + hotels * action.perHotel;
      if (total === 0) {
        addLog(state, 'info', `${player.name} has no buildings to repair ($0).`);
        state.phase = 'turn_end';
      } else {
        chargePlayer(
          state,
          player,
          null,
          total,
          `${card.title} (${houses} houses, ${hotels} hotels)`
        );
      }
      return;
    }

    case 'each_player': {
      const others = getActivePlayers(state).filter((p) => p.id !== player.id);
      if (action.amount > 0) {
        let collected = 0;
        for (const other of others) {
          const paid = Math.min(other.cash, action.amount);
          other.cash -= paid;
          collected += paid;
        }
        player.cash += collected;
        addLog(
          state,
          'money',
          `${player.name} collected $${collected} ($${action.amount} from each player) for ${card.title}.`
        );
        state.phase = 'turn_end';
      } else {
        const totalOwed = -action.amount * others.length;
        chargePlayer(state, player, '__EACH_PLAYER__', totalOwed, card.title);
      }
      return;
    }
  }
}

export function payJailFine(state: GameState, playerId: string): void {
  const player = getCurrentPlayer(state);
  if (player.id !== playerId) throw new Error('Not your turn');
  if (state.phase !== 'roll') throw new Error('Can only pay Jail fine at start of turn');
  if (!player.inJail) throw new Error('Player is not in Jail');
  if (player.cash < JAIL_FINE) throw new Error('Not enough cash to pay $50 Jail fine');

  player.cash -= JAIL_FINE;
  player.inJail = false;
  player.jailTurns = 0;
  addLog(state, 'jail', `${player.name} paid $${JAIL_FINE} fine and is out of Jail.`);
}

export function useJailCard(state: GameState, playerId: string): void {
  const player = getCurrentPlayer(state);
  if (player.id !== playerId) throw new Error('Not your turn');
  if (state.phase !== 'roll') throw new Error('Can only use Jail card at start of turn');
  if (!player.inJail) throw new Error('Player is not in Jail');
  if (player.getOutOfJailCards.length === 0) {
    throw new Error('No Get Out of Jail Free cards');
  }

  const deckType = player.getOutOfJailCards.pop()!;
  const sourceCard =
    deckType === 'chance'
      ? CHANCE_CARDS.find((c) => c.action.kind === 'get_out_of_jail_free')!
      : COMMUNITY_CHEST_CARDS.find((c) => c.action.kind === 'get_out_of_jail_free')!;
  if (deckType === 'chance') state.chanceDeck.push(sourceCard);
  else state.communityChestDeck.push(sourceCard);

  player.inJail = false;
  player.jailTurns = 0;
  addLog(state, 'jail', `${player.name} used a Get Out of Jail Free card!`);
}

export function rollDice(
  state: GameState,
  playerId: string,
  rng: RngFn = Math.random
): [number, number] {
  if (checkTimeLimitEnd(state)) {
    throw new Error('Time limit reached; game has ended');
  }
  const player = getCurrentPlayer(state);
  if (player.id !== playerId) throw new Error('Not your turn');

  if (state.phase === 'utility_card_roll') {
    if (!state.pendingUtilityCard || state.pendingUtilityCard.playerId !== playerId) {
      throw new Error('Not waiting on your utility roll');
    }
    const dice = rollTwoDice(rng);
    state.lastDice = dice;
    const total = dice[0] + dice[1];
    const spaceIdx = state.pendingUtilityCard.propertyIndex;
    const prop = state.properties[spaceIdx];
    const space = BOARD_SPACES[spaceIdx];
    state.pendingUtilityCard = null;
    addLog(
      state,
      'roll',
      `${player.name} rolled ${dice[0]} + ${dice[1]} = ${total} for ${space.name}.`
    );
    if (prop.ownerId && prop.ownerId !== player.id && !prop.mortgaged) {
      chargePlayer(
        state,
        player,
        prop.ownerId,
        total * 10,
        `Chance Utility Rent (10x ${total}) at ${space.name}`
      );
    } else {
      state.phase = 'turn_end';
    }
    return dice;
  }

  if (state.phase !== 'roll') throw new Error('Cannot roll dice right now');

  const dice = rollTwoDice(rng);
  state.lastDice = dice;
  const [d1, d2] = dice;
  const total = d1 + d2;
  const isDouble = d1 === d2;

  if (player.inJail) {
    player.jailTurns += 1;
    if (isDouble) {
      player.inJail = false;
      player.jailTurns = 0;
      player.doublesCount = 0;
      state.turnEndNextAction = 'next_player'; // No extra roll after rolling doubles out of Jail
      addLog(
        state,
        'jail',
        `${player.name} rolled doubles (${d1}+${d2}=${total}) and escaped Jail!`
      );
      movePlayerForward(state, player, total);
      resolveSpace(state, player, total, rng);
      return dice;
    }

    if (player.jailTurns >= 3) {
      addLog(
        state,
        'jail',
        `${player.name} rolled ${d1}+${d2}=${total} (3rd Jail turn) and must pay $${JAIL_FINE} to exit Jail.`
      );
      player.inJail = false;
      player.jailTurns = 0;
      state.turnEndNextAction = 'next_player';
      if (player.cash >= JAIL_FINE) {
        player.cash -= JAIL_FINE;
        movePlayerForward(state, player, total);
        resolveSpace(state, player, total, rng);
      } else {
        // Still exits jail after 3rd turn and moves, then owes the $50 fine
        movePlayerForward(state, player, total);
        if (player.cash >= JAIL_FINE) {
          player.cash -= JAIL_FINE;
          resolveSpace(state, player, total, rng);
        } else {
          chargePlayer(state, player, null, JAIL_FINE, 'Mandatory 3rd-turn Jail fine');
        }
      }
      return dice;
    }

    addLog(
      state,
      'jail',
      `${player.name} rolled ${d1}+${d2} in Jail (attempt ${player.jailTurns}/3) and stays in Jail.`
    );
    state.turnEndNextAction = 'next_player';
    state.phase = 'turn_end';
    return dice;
  }

  if (isDouble) {
    player.doublesCount += 1;
    if (player.doublesCount >= 3) {
      addLog(
        state,
        'jail',
        `${player.name} rolled doubles (${d1}+${d2}) 3 times in a row and goes straight to Jail!`
      );
      sendToJail(state, player);
      state.phase = 'turn_end';
      return dice;
    }
    state.turnEndNextAction = 'roll_again';
  } else {
    player.doublesCount = 0;
    state.turnEndNextAction = 'next_player';
  }

  addLog(
    state,
    'roll',
    `${player.name} rolled ${d1} + ${d2} = ${total}${isDouble ? ' (Doubles!)' : ''}.`
  );
  movePlayerForward(state, player, total);
  resolveSpace(state, player, total, rng);
  return dice;
}

export function buyProperty(state: GameState, playerId: string): void {
  const player = getCurrentPlayer(state);
  if (player.id !== playerId) throw new Error('Not your turn');
  if (state.phase !== 'buy_decision') throw new Error('No property to buy');

  const space = BOARD_SPACES[player.position];
  const prop = state.properties[player.position];
  if (!prop || prop.ownerId !== null) throw new Error('Property is already owned');
  const price = space.price ?? 0;
  if (player.cash < price) throw new Error('Insufficient cash to buy property');

  player.cash -= price;
  prop.ownerId = player.id;
  addLog(state, 'property', `${player.name} bought ${space.name} for $${price}.`);
  state.phase = 'turn_end';
}

export function declineProperty(state: GameState, playerId: string): void {
  const player = getCurrentPlayer(state);
  if (player.id !== playerId) throw new Error('Not your turn');
  if (state.phase !== 'buy_decision') throw new Error('No property decision pending');

  startAuction(state, player.position, 'declined', []);
}

function startAuction(
  state: GameState,
  propertyIndex: number,
  reason: 'declined' | 'bankruptcy',
  queuedPropertyIndices: number[]
): void {
  const active = getActivePlayers(state);
  if (active.length === 0) {
    state.phase = 'game_over';
    return;
  }

  // Order bidders starting with current player
  const startIdx = state.currentPlayerIndex;
  const orderedIds: string[] = [];
  for (let i = 0; i < state.players.length; i++) {
    const p = state.players[(startIdx + i) % state.players.length];
    if (!p.bankrupt) orderedIds.push(p.id);
  }

  const space = BOARD_SPACES[propertyIndex];
  state.auction = {
    propertyIndex,
    reason,
    highestBid: 0,
    highestBidderId: null,
    activeBidderIds: orderedIds,
    passedPlayerIds: [],
    currentBidderIndex: 0,
    queuedPropertyIndices,
  };
  state.phase = 'auction';
  addLog(state, 'property', `Auction started for ${space.name} (listed at $${space.price}).`);
}

function advanceAuctionBidderOrFinish(state: GameState): void {
  const auction = state.auction;
  if (!auction) return;

  const remaining = auction.activeBidderIds.filter(
    (id) => !auction.passedPlayerIds.includes(id)
  );

  // If 1 bidder remains and someone has bid, that bidder wins!
  if (remaining.length === 1 && auction.highestBidderId === remaining[0]) {
    finalizeAuctionWin(state);
    return;
  }

  // If everyone passed with 0 bid, property stays unowned
  if (remaining.length === 0) {
    const space = BOARD_SPACES[auction.propertyIndex];
    addLog(state, 'property', `No bids placed for ${space.name}; it remains with the Bank.`);
    proceedAfterAuction(state);
    return;
  }

  // Move to next non-passed bidder
  const total = auction.activeBidderIds.length;
  for (let step = 1; step <= total; step++) {
    const nextIdx = (auction.currentBidderIndex + step) % total;
    const candidateId = auction.activeBidderIds[nextIdx];
    if (!auction.passedPlayerIds.includes(candidateId)) {
      auction.currentBidderIndex = nextIdx;
      return;
    }
  }
}

function finalizeAuctionWin(state: GameState): void {
  const auction = state.auction;
  if (!auction || !auction.highestBidderId) return;

  const winner = getPlayer(state, auction.highestBidderId);
  const space = BOARD_SPACES[auction.propertyIndex];
  const prop = state.properties[auction.propertyIndex];

  winner.cash -= auction.highestBid;
  prop.ownerId = winner.id;
  prop.mortgaged = false;
  prop.houses = 0;

  addLog(
    state,
    'property',
    `${winner.name} won the auction for ${space.name} at $${auction.highestBid}!`
  );
  proceedAfterAuction(state);
}

function proceedAfterAuction(state: GameState): void {
  const auction = state.auction;
  if (!auction) return;

  const nextProp = auction.queuedPropertyIndices.shift();
  if (nextProp !== undefined) {
    startAuction(state, nextProp, auction.reason, auction.queuedPropertyIndices);
    return;
  }

  const wasBankruptcy = auction.reason === 'bankruptcy';
  state.auction = null;

  if (wasBankruptcy) {
    if (getCurrentPlayer(state).bankrupt) {
      advanceToNextPlayer(state);
    } else {
      state.phase = 'roll';
    }
  } else {
    state.phase = 'turn_end';
  }
}

export function placeBid(
  state: GameState,
  playerId: string,
  amount: number
): void {
  if (state.phase !== 'auction' || !state.auction) {
    throw new Error('No active auction');
  }
  const auction = state.auction;
  const currentBidderId = auction.activeBidderIds[auction.currentBidderIndex];
  if (currentBidderId !== playerId) throw new Error('Not your turn to bid');

  const player = getPlayer(state, playerId);
  const minBid = Math.max(1, auction.highestBid + 1);
  if (!Number.isInteger(amount) || amount < minBid) {
    throw new Error(`Bid must be at least $${minBid}`);
  }
  if (amount > player.cash) {
    throw new Error('Cannot bid more cash than you have');
  }

  auction.highestBid = amount;
  auction.highestBidderId = playerId;
  addLog(
    state,
    'property',
    `${player.name} bid $${amount} for ${BOARD_SPACES[auction.propertyIndex].name}.`
  );
  advanceAuctionBidderOrFinish(state);
}

export function passAuction(state: GameState, playerId: string): void {
  if (state.phase !== 'auction' || !state.auction) {
    throw new Error('No active auction');
  }
  const auction = state.auction;
  const currentBidderId = auction.activeBidderIds[auction.currentBidderIndex];
  if (currentBidderId !== playerId) throw new Error('Not your turn in auction');

  if (!auction.passedPlayerIds.includes(playerId)) {
    auction.passedPlayerIds.push(playerId);
  }
  const player = getPlayer(state, playerId);
  addLog(state, 'info', `${player.name} passed in the auction.`);
  advanceAuctionBidderOrFinish(state);
}

export function buildHouse(
  state: GameState,
  playerId: string,
  spaceIndex: number
): void {
  if (state.phase === 'lobby' || state.phase === 'auction' || state.phase === 'game_over') {
    throw new Error('Cannot build during this phase');
  }
  const player = getPlayer(state, playerId);
  if (player.bankrupt) throw new Error('Bankrupt players cannot build');

  const space = BOARD_SPACES[spaceIndex];
  if (space.type !== 'property' || !space.colorGroup || !space.houseCost) {
    throw new Error('Can only build on colored property sites');
  }

  const prop = state.properties[spaceIndex];
  if (prop.ownerId !== playerId) throw new Error('You do not own this property');
  if (!ownsFullColorGroup(state, playerId, space.colorGroup)) {
    throw new Error('You must own the complete color group to build');
  }
  if (groupHasAnyMortgaged(state, space.colorGroup)) {
    throw new Error('Cannot build while any property in this color group is mortgaged');
  }
  if (prop.houses >= 5) throw new Error('Already has a Hotel');

  const groupIndices = COLOR_GROUP_INDICES[space.colorGroup];
  const minHouses = Math.min(...groupIndices.map((idx) => state.properties[idx].houses));
  if (prop.houses > minHouses) {
    throw new Error('Must build evenly across the color group');
  }

  if (player.cash < space.houseCost) {
    throw new Error(`Need $${space.houseCost} to build`);
  }

  const neededForHotel = getHousesNeededForHotel(state.mode);
  if (prop.houses < neededForHotel) {
    if (state.bankHouses < 1) {
      throw new Error('Building shortage: no Houses left in the Bank');
    }
    player.cash -= space.houseCost;
    prop.houses += 1;
    state.bankHouses -= 1;
    addLog(
      state,
      'property',
      `${player.name} built house #${prop.houses} on ${space.name} ($${space.houseCost}).`
    );
  } else {
    // Upgrade to Hotel
    if (state.bankHotels < 1) {
      throw new Error('Building shortage: no Hotels left in the Bank');
    }
    player.cash -= space.houseCost;
    prop.houses = 5;
    state.bankHotels -= 1;
    state.bankHouses += neededForHotel;
    addLog(
      state,
      'property',
      `${player.name} built a Hotel on ${space.name} ($${space.houseCost}).`
    );
  }
}

export function sellHouse(
  state: GameState,
  playerId: string,
  spaceIndex: number
): void {
  if (state.phase === 'lobby' || state.phase === 'auction' || state.phase === 'game_over') {
    throw new Error('Cannot sell buildings during this phase');
  }
  const player = getPlayer(state, playerId);
  const space = BOARD_SPACES[spaceIndex];
  if (space.type !== 'property' || !space.colorGroup || !space.houseCost) {
    throw new Error('Invalid property');
  }
  const prop = state.properties[spaceIndex];
  if (prop.ownerId !== playerId) throw new Error('You do not own this property');
  if (prop.houses <= 0) throw new Error('No buildings to sell');

  const housesPerHotel = getHousesNeededForHotel(state.mode);
  const effectiveLevel = (h: number) => (h === 5 ? housesPerHotel + 1 : h);
  const groupIndices = COLOR_GROUP_INDICES[space.colorGroup];
  const maxLevel = Math.max(
    ...groupIndices.map((idx) => effectiveLevel(state.properties[idx].houses))
  );
  if (effectiveLevel(prop.houses) < maxLevel) {
    throw new Error('Must sell buildings evenly across the color group');
  }

  const refund = Math.floor(space.houseCost / 2);

  if (prop.houses === 5) {
    if (state.bankHouses < housesPerHotel) {
      throw new Error(
        `Not enough Houses in Bank to break Hotel down (need ${housesPerHotel}, Bank has ${state.bankHouses}). Use "Sell All Group Buildings" instead.`
      );
    }
    prop.houses = housesPerHotel;
    state.bankHotels += 1;
    state.bankHouses -= housesPerHotel;
    player.cash += refund;
    addLog(
      state,
      'property',
      `${player.name} sold Hotel on ${space.name} for $${refund} (replaced with ${housesPerHotel} houses).`
    );
  } else {
    prop.houses -= 1;
    state.bankHouses += 1;
    player.cash += refund;
    addLog(
      state,
      'property',
      `${player.name} sold a house on ${space.name} for $${refund}.`
    );
  }
}

export function sellAllBuildingsInGroup(
  state: GameState,
  playerId: string,
  colorGroup: ColorGroup
): void {
  if (state.phase === 'lobby' || state.phase === 'auction' || state.phase === 'game_over') {
    throw new Error('Cannot sell buildings during this phase');
  }
  const player = getPlayer(state, playerId);
  const indices = COLOR_GROUP_INDICES[colorGroup];
  const housesPerHotel = getHousesNeededForHotel(state.mode);
  let totalRefund = 0;

  for (const idx of indices) {
    const prop = state.properties[idx];
    if (prop.ownerId !== playerId || prop.houses === 0) continue;
    const space = BOARD_SPACES[idx];
    const halfCost = Math.floor((space.houseCost ?? 0) / 2);
    if (prop.houses === 5) {
      totalRefund += halfCost * (housesPerHotel + 1);
      state.bankHotels += 1;
    } else {
      totalRefund += halfCost * prop.houses;
      state.bankHouses += prop.houses;
    }
    prop.houses = 0;
  }

  if (totalRefund === 0) throw new Error('No buildings in this group');
  player.cash += totalRefund;
  addLog(
    state,
    'property',
    `${player.name} sold all buildings in the ${colorGroup} group for $${totalRefund}.`
  );
}

export function mortgageProperty(
  state: GameState,
  playerId: string,
  spaceIndex: number
): void {
  if (state.phase === 'lobby' || state.phase === 'auction' || state.phase === 'game_over') {
    throw new Error('Cannot mortgage during this phase');
  }
  const player = getPlayer(state, playerId);
  const space = BOARD_SPACES[spaceIndex];
  const prop = state.properties[spaceIndex];
  if (!prop || prop.ownerId !== playerId) throw new Error('You do not own this property');
  if (prop.mortgaged) throw new Error('Property is already mortgaged');
  if (space.colorGroup && groupHasAnyBuildings(state, space.colorGroup)) {
    throw new Error('Sell all buildings in this color group before mortgaging');
  }

  const mortgageValue = space.mortgage ?? Math.floor((space.price ?? 0) / 2);
  prop.mortgaged = true;
  player.cash += mortgageValue;
  addLog(
    state,
    'property',
    `${player.name} mortgaged ${space.name} for $${mortgageValue}.`
  );
}

export function getUnmortgageCost(spaceIndex: number): number {
  const space = BOARD_SPACES[spaceIndex];
  const mortgageValue = space.mortgage ?? Math.floor((space.price ?? 0) / 2);
  return mortgageValue + Math.ceil(mortgageValue / 10);
}

export function unmortgageProperty(
  state: GameState,
  playerId: string,
  spaceIndex: number
): void {
  if (state.phase === 'lobby' || state.phase === 'auction' || state.phase === 'game_over') {
    throw new Error('Cannot unmortgage during this phase');
  }
  const player = getPlayer(state, playerId);
  const space = BOARD_SPACES[spaceIndex];
  const prop = state.properties[spaceIndex];
  if (!prop || prop.ownerId !== playerId) throw new Error('You do not own this property');
  if (!prop.mortgaged) throw new Error('Property is not mortgaged');

  const cost = getUnmortgageCost(spaceIndex);
  if (player.cash < cost) {
    throw new Error(`Need $${cost} to unmortgage (includes 10% interest)`);
  }
  player.cash -= cost;
  prop.mortgaged = false;
  addLog(
    state,
    'property',
    `${player.name} unmortgaged ${space.name} for $${cost}.`
  );
}

export function proposeTrade(
  state: GameState,
  fromPlayerId: string,
  toPlayerId: string,
  offerCash: number,
  requestCash: number,
  offerPropertyIndices: number[],
  requestPropertyIndices: number[],
  offerJailCards: number,
  requestJailCards: number
) {
  if (state.phase === 'lobby' || state.phase === 'game_over') {
    throw new Error('Trading not available right now');
  }
  if (fromPlayerId === toPlayerId) throw new Error('Cannot trade with yourself');

  const from = getPlayer(state, fromPlayerId);
  const to = getPlayer(state, toPlayerId);
  if (from.bankrupt || to.bankrupt) throw new Error('Cannot trade with bankrupt player');

  if (offerCash < 0 || requestCash < 0 || offerJailCards < 0 || requestJailCards < 0) {
    throw new Error('Negative trade values are invalid');
  }
  if (offerCash > from.cash) throw new Error('You do not have enough cash');
  if (offerJailCards > from.getOutOfJailCards.length) {
    throw new Error('You do not have enough Get Out of Jail Free cards');
  }
  if (requestJailCards > to.getOutOfJailCards.length) {
    throw new Error(`${to.name} does not have enough Get Out of Jail Free cards`);
  }

  for (const idx of offerPropertyIndices) {
    const prop = state.properties[idx];
    const space = BOARD_SPACES[idx];
    if (!prop || prop.ownerId !== fromPlayerId) {
      throw new Error(`You do not own ${space?.name ?? idx}`);
    }
    if (space.colorGroup && groupHasAnyBuildings(state, space.colorGroup)) {
      throw new Error(`Must sell all buildings in ${space.colorGroup} before trading ${space.name}`);
    }
  }

  for (const idx of requestPropertyIndices) {
    const prop = state.properties[idx];
    const space = BOARD_SPACES[idx];
    if (!prop || prop.ownerId !== toPlayerId) {
      throw new Error(`${to.name} does not own ${space?.name ?? idx}`);
    }
    if (space.colorGroup && groupHasAnyBuildings(state, space.colorGroup)) {
      throw new Error(`${to.name} must sell buildings in ${space.colorGroup} before trading ${space.name}`);
    }
  }

  const offer = {
    id: nextId('trade'),
    fromPlayerId,
    toPlayerId,
    offerCash,
    requestCash,
    offerPropertyIndices: [...new Set(offerPropertyIndices)],
    requestPropertyIndices: [...new Set(requestPropertyIndices)],
    offerJailCards,
    requestJailCards,
    status: 'pending' as const,
  };
  state.pendingTrades.push(offer);
  addLog(state, 'trade', `${from.name} proposed a trade to ${to.name}.`);
  return offer;
}

export function respondTrade(
  state: GameState,
  tradeId: string,
  responderId: string,
  decision: 'accept' | 'decline' | 'cancel'
): void {
  const trade = state.pendingTrades.find((t) => t.id === tradeId && t.status === 'pending');
  if (!trade) throw new Error('Pending trade not found');

  if (decision === 'cancel') {
    if (trade.fromPlayerId !== responderId) throw new Error('Only proposer can cancel');
    trade.status = 'cancelled';
    addLog(state, 'trade', 'Trade offer was cancelled.');
    return;
  }

  if (trade.toPlayerId !== responderId) throw new Error('Only recipient can respond');
  if (decision === 'decline') {
    trade.status = 'declined';
    const to = getPlayer(state, trade.toPlayerId);
    addLog(state, 'trade', `${to.name} declined the trade offer.`);
    return;
  }

  const from = getPlayer(state, trade.fromPlayerId);
  const to = getPlayer(state, trade.toPlayerId);

  if (from.cash < trade.offerCash) throw new Error(`${from.name} lacks cash`);
  if (to.cash < trade.requestCash) throw new Error(`${to.name} lacks cash`);
  if (from.getOutOfJailCards.length < trade.offerJailCards) {
    throw new Error(`${from.name} lacks Get Out of Jail Free cards`);
  }
  if (to.getOutOfJailCards.length < trade.requestJailCards) {
    throw new Error(`${to.name} lacks Get Out of Jail Free cards`);
  }
  for (const idx of trade.offerPropertyIndices) {
    if (state.properties[idx]?.ownerId !== from.id) throw new Error('Offered property no longer owned');
  }
  for (const idx of trade.requestPropertyIndices) {
    if (state.properties[idx]?.ownerId !== to.id) throw new Error('Requested property no longer owned');
  }

  from.cash -= trade.offerCash;
  from.cash += trade.requestCash;
  to.cash -= trade.requestCash;
  to.cash += trade.offerCash;

  for (let i = 0; i < trade.offerJailCards; i++) {
    const c = from.getOutOfJailCards.pop()!;
    to.getOutOfJailCards.push(c);
  }
  for (let i = 0; i < trade.requestJailCards; i++) {
    const c = to.getOutOfJailCards.pop()!;
    from.getOutOfJailCards.push(c);
  }

  const toMortgaged: number[] = [];
  for (const idx of trade.offerPropertyIndices) {
    state.properties[idx].ownerId = to.id;
    if (state.properties[idx].mortgaged) toMortgaged.push(idx);
  }
  const fromMortgaged: number[] = [];
  for (const idx of trade.requestPropertyIndices) {
    state.properties[idx].ownerId = from.id;
    if (state.properties[idx].mortgaged) fromMortgaged.push(idx);
  }

  // Rulebook p.6: acquiring mortgaged property incurs immediate 10% fee
  if (toMortgaged.length > 0) {
    for (const idx of toMortgaged) {
      const fee = Math.ceil((BOARD_SPACES[idx].mortgage ?? 0) / 10);
      to.cash = Math.max(0, to.cash - fee);
    }
    state.pendingMortgageTransfers.push({
      playerId: to.id,
      propertyIndices: toMortgaged,
      fromReason: 'trade',
    });
  }
  if (fromMortgaged.length > 0) {
    for (const idx of fromMortgaged) {
      const fee = Math.ceil((BOARD_SPACES[idx].mortgage ?? 0) / 10);
      from.cash = Math.max(0, from.cash - fee);
    }
    state.pendingMortgageTransfers.push({
      playerId: from.id,
      propertyIndices: fromMortgaged,
      fromReason: 'trade',
    });
  }

  trade.status = 'accepted';
  addLog(state, 'trade', `${from.name} and ${to.name} completed a trade!`);
}

export function resolveMortgageTransfer(
  state: GameState,
  playerId: string,
  spaceIndex: number,
  action: 'unmortgage_now' | 'keep_mortgaged'
): void {
  const transferIdx = state.pendingMortgageTransfers.findIndex(
    (t) => t.playerId === playerId && t.propertyIndices.includes(spaceIndex)
  );
  if (transferIdx === -1) throw new Error('No pending mortgaged property choice');

  const transfer = state.pendingMortgageTransfers[transferIdx];
  const player = getPlayer(state, playerId);
  const space = BOARD_SPACES[spaceIndex];
  const prop = state.properties[spaceIndex];

  if (action === 'unmortgage_now') {
    // 10% was already paid on transfer; now pay mortgage principal
    const principal = space.mortgage ?? Math.floor((space.price ?? 0) / 2);
    if (player.cash < principal) {
      throw new Error(`Need $${principal} to lift mortgage now`);
    }
    player.cash -= principal;
    prop.mortgaged = false;
    addLog(
      state,
      'property',
      `${player.name} paid $${principal} to immediately unmortgage ${space.name}.`
    );
  } else {
    addLog(
      state,
      'property',
      `${player.name} kept ${space.name} mortgaged (paid 10% transfer fee).`
    );
  }

  transfer.propertyIndices = transfer.propertyIndices.filter((i) => i !== spaceIndex);
  if (transfer.propertyIndices.length === 0) {
    state.pendingMortgageTransfers.splice(transferIdx, 1);
  }
}

export function resolveDebt(state: GameState, playerId: string): void {
  if (state.phase !== 'debt_resolution' || !state.debt) {
    throw new Error('No active debt to pay');
  }
  const debt = state.debt;
  if (debt.debtorId !== playerId) throw new Error('Not your debt');
  const debtor = getPlayer(state, debtorIdFromDebt(debt));
  if (debtor.cash < debt.amount) {
    throw new Error(`Still need $${debt.amount - debtor.cash} more to pay debt`);
  }

  state.debt = null;
  chargePlayer(state, debtor, debt.creditorId, debt.amount, debt.reason);
}

function debtorIdFromDebt(debt: { debtorId: string }): string {
  return debt.debtorId;
}

export function declareBankruptcy(state: GameState, playerId: string): void {
  if (state.phase !== 'debt_resolution' || !state.debt) {
    throw new Error('Can only declare bankruptcy during debt resolution');
  }
  const debt = state.debt;
  if (debt.debtorId !== playerId) throw new Error('Not your debt');

  const debtor = getPlayer(state, playerId);
  const housesPerHotel = getHousesNeededForHotel(state.mode);
  debtor.bankrupt = true;
  state.bankruptCount += 1;
  state.debt = null;

  // Cancel any pending trades involving bankrupt player
  for (const t of state.pendingTrades) {
    if (t.status === 'pending' && (t.fromPlayerId === debtor.id || t.toPlayerId === debtor.id)) {
      t.status = 'cancelled';
    }
  }

  const ownedIndices = Object.values(state.properties)
    .filter((p) => p.ownerId === debtor.id)
    .map((p) => p.spaceIndex);

  // Convert buildings to Bank at 50% (Rulebook p.6)
  for (const idx of ownedIndices) {
    const prop = state.properties[idx];
    const space = BOARD_SPACES[idx];
    if (prop.houses > 0 && space.houseCost) {
      const half = Math.floor(space.houseCost / 2);
      if (prop.houses === 5) {
        debtor.cash += half * (housesPerHotel + 1);
        state.bankHotels += 1;
      } else {
        debtor.cash += half * prop.houses;
        state.bankHouses += prop.houses;
      }
      prop.houses = 0;
    }
  }

  if (debt.creditorId && debt.creditorId !== '__EACH_PLAYER__') {
    const creditor = getPlayer(state, debt.creditorId);
    const cashTransferred = Math.max(0, debtor.cash);
    creditor.cash += cashTransferred;
    debtor.cash = 0;

    while (debtor.getOutOfJailCards.length > 0) {
      creditor.getOutOfJailCards.push(debtor.getOutOfJailCards.pop()!);
    }

    const mortgagedTransferred: number[] = [];
    for (const idx of ownedIndices) {
      const prop = state.properties[idx];
      prop.ownerId = creditor.id;
      if (prop.mortgaged) {
        mortgagedTransferred.push(idx);
        const fee = Math.ceil((BOARD_SPACES[idx].mortgage ?? 0) / 10);
        creditor.cash = Math.max(0, creditor.cash - fee);
      }
    }

    if (mortgagedTransferred.length > 0) {
      state.pendingMortgageTransfers.push({
        playerId: creditor.id,
        propertyIndices: mortgagedTransferred,
        fromReason: 'bankruptcy',
      });
    }

    addLog(
      state,
      'alert',
      `${debtor.name} declared BANKRUPTCY to ${creditor.name}! All assets ($${cashTransferred}, ${ownedIndices.length} properties) transferred.`
    );

    if (checkEndConditionsAfterBankruptcy(state)) return;
    advanceToNextPlayer(state);
  } else {
    // Bankrupt to Bank (or multiple players): Bank takes cash, returns GOOJF cards, auctions properties
    if (debt.creditorId === '__EACH_PLAYER__' && debtor.cash > 0) {
      const others = getActivePlayers(state);
      const share = Math.floor(debtor.cash / Math.max(1, others.length));
      for (const o of others) o.cash += share;
    }
    debtor.cash = 0;
    while (debtor.getOutOfJailCards.length > 0) {
      const deckType = debtor.getOutOfJailCards.pop()!;
      const card =
        deckType === 'chance'
          ? CHANCE_CARDS.find((c) => c.action.kind === 'get_out_of_jail_free')!
          : COMMUNITY_CHEST_CARDS.find((c) => c.action.kind === 'get_out_of_jail_free')!;
      if (deckType === 'chance') state.chanceDeck.push(card);
      else state.communityChestDeck.push(card);
    }

    for (const idx of ownedIndices) {
      state.properties[idx].ownerId = null;
      state.properties[idx].mortgaged = false;
      state.properties[idx].houses = 0;
    }

    addLog(
      state,
      'alert',
      `${debtor.name} declared BANKRUPTCY to the Bank!${ownedIndices.length > 0 ? ' Properties will be auctioned.' : ''}`
    );

    if (checkEndConditionsAfterBankruptcy(state)) return;

    if (ownedIndices.length > 0) {
      const first = ownedIndices[0];
      const rest = ownedIndices.slice(1);
      startAuction(state, first, 'bankruptcy', rest);
    } else {
      advanceToNextPlayer(state);
    }
  }
}

function checkEndConditionsAfterBankruptcy(state: GameState): boolean {
  const active = getActivePlayers(state);
  if (active.length <= 1) {
    const winner = active[0];
    state.winnerId = winner?.id ?? null;
    state.winReason = 'Last non-bankrupt player standing!';
    state.standings = winner ? [calculatePlayerNetWorth(state, winner)] : [];
    state.phase = 'game_over';
    if (winner) {
      addLog(state, 'alert', `GAME OVER — ${winner.name} wins the game!`);
    }
    return true;
  }

  if (state.mode === 'short' && state.bankruptCount >= 2) {
    endGameByNetWorth(state, 'Short Game ended on 2nd bankruptcy!');
    return true;
  }

  return false;
}

export function endTurn(state: GameState, playerId: string): void {
  if (checkTimeLimitEnd(state)) return;
  const player = getCurrentPlayer(state);
  if (player.id !== playerId) throw new Error('Not your turn');
  if (state.phase !== 'turn_end') throw new Error('Cannot end turn right now');

  if (state.turnEndNextAction === 'roll_again' && !player.inJail && !player.bankrupt) {
    state.phase = 'roll';
    addLog(state, 'info', `${player.name} gets another roll for rolling doubles!`);
    return;
  }

  advanceToNextPlayer(state);
}

function advanceToNextPlayer(state: GameState): void {
  const total = state.players.length;
  for (let i = 1; i <= total; i++) {
    const idx = (state.currentPlayerIndex + i) % total;
    if (!state.players[idx].bankrupt) {
      state.currentPlayerIndex = idx;
      state.players[idx].doublesCount = 0;
      state.phase = 'roll';
      state.turnEndNextAction = 'next_player';
      addLog(state, 'info', `It is now ${state.players[idx].name}'s turn.`);
      return;
    }
  }
  state.phase = 'game_over';
}
