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
} from '../board.js';
import { CHANCE_CARDS, COMMUNITY_CHEST_CARDS } from '../cards.js';
import {
  AuctionState,
  ColorGroup,
  GameCard,
  GameLogEntry,
  GameMode,
  GameState,
  PlayerNetWorth,
  PlayerState,
  PropertyState,
  TokenId,
  TradeChatMessage,
  TurnPhase,
} from '../types.js';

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
    tradeListings: [],
    turnEndNextAction: 'next_player',
    bankruptCount: 0,
    winnerId: null,
    winReason: null,
    standings: null,
    logs: [],
    globalChat: [
      {
        id: 'gmsg_welcome',
        senderId: 'system',
        senderName: 'Sistem',
        kind: 'system',
        text: 'Room Chat Global aktif! Ngobrol santai bersama seluruh pemain sepanjang permainan.',
        createdAt: Date.now(),
      },
    ],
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
    throw new Error('Tidak dapat bergabung setelah permainan dimulai');
  }
  if (state.players.length >= 8) {
    throw new Error('Room penuh (maksimal 8 pemain)');
  }
  const trimmed = name.trim();
  if (!trimmed) {
    throw new Error('Nama pemain wajib diisi');
  }

  const usedTokens = new Set(state.players.map((p) => p.token));
  let chosenToken = token;
  if (!chosenToken || usedTokens.has(chosenToken)) {
    const available = TOKENS.find((t) => !usedTokens.has(t.id));
    if (!available) throw new Error('Tidak ada bidak yang tersisa');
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
  addLog(state, 'info', `${player.name} (${tokenInfo.emoji} ${tokenInfo.name}) bergabung ke room.`);
  return player;
}

export function selectPlayerToken(
  state: GameState,
  playerId: string,
  token: TokenId
): void {
  if (state.phase !== 'lobby') {
    throw new Error('Bidak hanya dapat diubah di dalam lobby sebelum permainan dimulai');
  }
  const player = getPlayer(state, playerId);
  const tokenInfo = TOKENS.find((t) => t.id === token);
  if (!tokenInfo) {
    throw new Error('Bidak tidak valid');
  }
  const takenBy = state.players.find((p) => p.id !== playerId && p.token === token);
  if (takenBy) {
    throw new Error(`Bidak ${tokenInfo.name} sudah dipakai oleh ${takenBy.name}`);
  }
  player.token = tokenInfo.id;
  player.color = tokenInfo.color;
}

export function removePlayerFromLobby(state: GameState, playerId: string): void {
  if (state.phase !== 'lobby') {
    throw new Error('Hanya bisa menghapus pemain saat di lobby');
  }
  const idx = state.players.findIndex((p) => p.id === playerId);
  if (idx === -1) return;
  const [removed] = state.players.splice(idx, 1);
  addLog(state, 'info', `${removed.name} keluar dari room.`);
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
  if (state.phase !== 'lobby') throw new Error('Pengaturan hanya dapat diubah di lobby');
  if (state.hostId !== playerId) throw new Error('Hanya host yang dapat mengubah pengaturan');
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
  if (state.phase !== 'lobby') throw new Error('Permainan sudah dimulai');
  if (state.hostId !== requesterId) throw new Error('Hanya host yang dapat memulai permainan');
  if (state.players.length < 2) throw new Error('Minimal 2 pemain untuk memulai');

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
    `Undian giliran awal: ${openingRolls
      .map((r) => `${r.player.name} melempar ${r.total}`)
      .join(', ')}. ${state.players[0].name} jalan duluan!`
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
          `${player.name} mendapat ${space.name} dan membayar $${price} (setup ${state.mode === 'short' ? 'Permainan Singkat' : 'Batas Waktu'}).`
        );
      }
    }
  }

  state.startedAt = Date.now();
  if (state.mode === 'time_limit') {
    state.endsAt = state.startedAt + state.timeLimitMinutes * 60_000;
    addLog(state, 'info', `Mode Batas Waktu dimulai (${state.timeLimitMinutes} menit).`);
  } else if (state.mode === 'short') {
    addLog(state, 'info', 'Mode Permainan Singkat dimulai (3 rumah untuk hotel; selesai pada bangkrut ke-2).');
  } else {
    addLog(state, 'info', 'Permainan Monopoly Standar dimulai!');
  }

  state.phase = 'roll';
}

export function getActivePlayers(state: GameState): PlayerState[] {
  return state.players.filter((p) => !p.bankrupt);
}

export function getPlayer(state: GameState, playerId: string): PlayerState {
  const p = state.players.find((pl) => pl.id === playerId);
  if (!p) throw new Error('Pemain tidak ditemukan');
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
    endGameByNetWorth(state, 'Waktu habis! Pemain terkaya menang.');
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
      `PERMAINAN SELESAI — ${reason} ${standings[0].name} menang dengan total kekayaan $${standings[0].total}!`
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
    addLog(state, 'money', `${player.name} melewati/berhenti di GO dan menerima $${GO_SALARY}.`);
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
    addLog(state, 'money', `${player.name} melewati/berhenti di GO dan menerima $${GO_SALARY}.`);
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
      addLog(state, 'money', `${debtor.name} membayar $${perPlayer} ke setiap pemain (${reason}).`);
    } else if (creditorId) {
      const creditor = getPlayer(state, creditorId);
      creditor.cash += amount;
      addLog(state, 'money', `${debtor.name} membayar $${amount} kepada ${creditor.name} (${reason}).`);
    } else {
      addLog(state, 'money', `${debtor.name} membayar $${amount} ke Bank (${reason}).`);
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
      `${debtor.name} berutang $${amount} (${reason}) dan harus mengumpulkan $${amount - debtor.cash} lagi atau menyatakan bangkrut.`
    );
  }
}

function drawCard(
  state: GameState,
  deckType: 'chance' | 'community_chest'
): GameCard {
  const deck = deckType === 'chance' ? state.chanceDeck : state.communityChestDeck;
  if (deck.length === 0) {
    throw new Error(`Dek ${deckType === 'chance' ? 'Kesempatan' : 'Dana Umum'} kosong`);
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
      addLog(state, 'jail', `${player.name} masuk petak Masuk Penjara!`);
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
        addLog(state, 'info', `${player.name} berhenti di properti miliknya sendiri (${space.name}).`);
        state.phase = 'turn_end';
        return;
      }
      if (prop.mortgaged) {
        addLog(
          state,
          'info',
          `${player.name} berhenti di ${space.name} yang sedang digadai (bebas sewa).`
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
      chargePlayer(state, player, owner.id, rent, `Sewa di ${space.name}`);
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
      const deckLabel = space.type === 'chance' ? 'Kesempatan' : 'Dana Umum';
      addLog(state, 'card', `${player.name} mengambil kartu ${deckLabel}: "${card.title}" — ${card.description}`);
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
        `${player.name} mundur ${action.spaces} petak ke ${BOARD_SPACES[player.position].name}.`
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
          `${player.name} harus melempar dadu untuk membayar 10× angka dadu di ${targetSpace.name}.`
        );
      }
      return;
    }

    case 'go_to_jail': {
      sendToJail(state, player);
      addLog(state, 'jail', `${player.name} langsung dikirim ke Penjara!`);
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
        addLog(state, 'money', `${player.name} menerima $${action.amount} (${card.title}).`);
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
        addLog(state, 'info', `${player.name} tidak memiliki bangunan untuk diperbaiki ($0).`);
        state.phase = 'turn_end';
      } else {
        chargePlayer(
          state,
          player,
          null,
          total,
          `${card.title} (${houses} rumah, ${hotels} hotel)`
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
          `${player.name} mengumpulkan $${collected} ($${action.amount} dari tiap pemain) untuk ${card.title}.`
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
  if (player.id !== playerId) throw new Error('Bukan giliranmu');
  if (state.phase !== 'roll') throw new Error('Denda Penjara hanya bisa dibayar di awal giliran');
  if (!player.inJail) throw new Error('Pemain tidak sedang di Penjara');
  if (player.cash < JAIL_FINE) throw new Error('Uang tidak cukup untuk membayar denda $50');

  player.cash -= JAIL_FINE;
  player.inJail = false;
  player.jailTurns = 0;
  addLog(state, 'jail', `${player.name} membayar denda $${JAIL_FINE} dan keluar dari Penjara.`);
}

export function useJailCard(state: GameState, playerId: string): void {
  const player = getCurrentPlayer(state);
  if (player.id !== playerId) throw new Error('Bukan giliranmu');
  if (state.phase !== 'roll') throw new Error('Kartu Bebas Penjara hanya bisa dipakai di awal giliran');
  if (!player.inJail) throw new Error('Pemain tidak sedang di Penjara');
  if (player.getOutOfJailCards.length === 0) {
    throw new Error('Tidak punya Kartu Bebas Penjara');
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
  addLog(state, 'jail', `${player.name} menggunakan Kartu Bebas Penjara!`);
}

export function rollDice(
  state: GameState,
  playerId: string,
  rng: RngFn = Math.random
): [number, number] {
  if (checkTimeLimitEnd(state)) {
    throw new Error('Batas waktu habis; permainan telah berakhir');
  }
  const player = getCurrentPlayer(state);
  if (player.id !== playerId) throw new Error('Bukan giliranmu');

  if (state.phase === 'utility_card_roll') {
    if (!state.pendingUtilityCard || state.pendingUtilityCard.playerId !== playerId) {
      throw new Error('Tidak sedang menunggu lemparan dadu utilitasmu');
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
      `${player.name} melempar ${dice[0]} + ${dice[1]} = ${total} untuk ${space.name}.`
    );
    if (prop.ownerId && prop.ownerId !== player.id && !prop.mortgaged) {
      chargePlayer(
        state,
        player,
        prop.ownerId,
        total * 10,
        `Sewa Utilitas Kartu Kesempatan (10× ${total}) di ${space.name}`
      );
    } else {
      state.phase = 'turn_end';
    }
    return dice;
  }

  if (state.phase !== 'roll') throw new Error('Tidak bisa melempar dadu saat ini');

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
        `${player.name} melempar kembar (${d1}+${d2}=${total}) dan bebas dari Penjara!`
      );
      movePlayerForward(state, player, total);
      resolveSpace(state, player, total, rng);
      return dice;
    }

    if (player.jailTurns >= 3) {
      addLog(
        state,
        'jail',
        `${player.name} melempar ${d1}+${d2}=${total} (giliran Penjara ke-3) dan wajib membayar $${JAIL_FINE} untuk keluar.`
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
          chargePlayer(state, player, null, JAIL_FINE, 'Denda wajib Penjara giliran ke-3');
        }
      }
      return dice;
    }

    addLog(
      state,
      'jail',
      `${player.name} melempar ${d1}+${d2} di Penjara (percobaan ${player.jailTurns}/3) dan tetap di Penjara.`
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
        `${player.name} melempar kembar (${d1}+${d2}) 3 kali berturut-turut dan langsung masuk Penjara!`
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
    `${player.name} melempar ${d1} + ${d2} = ${total}${isDouble ? ' (Kembar!)' : ''}.`
  );
  movePlayerForward(state, player, total);
  resolveSpace(state, player, total, rng);
  return dice;
}

export function buyProperty(state: GameState, playerId: string): void {
  const player = getCurrentPlayer(state);
  if (player.id !== playerId) throw new Error('Bukan giliranmu');
  if (state.phase !== 'buy_decision') throw new Error('Tidak ada properti untuk dibeli');

  const space = BOARD_SPACES[player.position];
  const prop = state.properties[player.position];
  if (!prop || prop.ownerId !== null) throw new Error('Properti sudah dimiliki pemain lain');
  const price = space.price ?? 0;
  if (player.cash < price) throw new Error('Uang tunai tidak cukup untuk membeli properti');

  player.cash -= price;
  prop.ownerId = player.id;
  addLog(state, 'property', `${player.name} membeli ${space.name} seharga $${price}.`);
  state.phase = 'turn_end';
}

export function declineProperty(state: GameState, playerId: string): void {
  const player = getCurrentPlayer(state);
  if (player.id !== playerId) throw new Error('Bukan giliranmu');
  if (state.phase !== 'buy_decision') throw new Error('Tidak ada keputusan pembelian properti');

  startAuction(state, player.position, 'declined', []);
}

export function getAuctionMinBid(auction: AuctionState): number {
  return auction.highestBid > 0
    ? auction.highestBid + 1
    : Math.max(1, auction.startingBid);
}

interface StartAuctionOptions {
  proceedsCreditorId?: string | null;
  remainingDebtToCreditor?: number;
  resumePhaseAfterAuction?: TurnPhase;
}

function startAuction(
  state: GameState,
  propertyIndex: number,
  reason: 'declined' | 'bankruptcy' | 'surrender',
  queuedPropertyIndices: number[],
  options: StartAuctionOptions = {}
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
  const isBankLiquidation = reason === 'bankruptcy' || reason === 'surrender';
  const startingBid = isBankLiquidation
    ? Math.max(1, space.mortgage ?? Math.floor((space.price ?? 0) / 2))
    : 1;

  const openingText = isBankLiquidation
    ? `Lelang aset ${space.name} dibuka mulai $${startingBid} (50% harga resmi). Penawaran tertinggi menang setelah lawan klik Lewati.`
    : `Lelang ${space.name} dibuka mulai $${startingBid}. Silakan ajukan tawaran atau klik Lewati.`;

  state.auction = {
    propertyIndex,
    reason,
    startingBid,
    proceedsCreditorId: options.proceedsCreditorId ?? null,
    remainingDebtToCreditor: options.remainingDebtToCreditor ?? 0,
    resumePhaseAfterAuction: options.resumePhaseAfterAuction,
    highestBid: 0,
    highestBidderId: null,
    activeBidderIds: orderedIds,
    passedPlayerIds: [],
    currentBidderIndex: 0,
    queuedPropertyIndices,
    messages: [
      {
        id: nextId('amsg'),
        senderId: 'bank',
        senderName: 'Bank',
        kind: 'system',
        text: openingText,
        createdAt: Date.now(),
      },
    ],
  };
  state.phase = 'auction';
  addLog(
    state,
    'property',
    `Lelang dimulai untuk ${space.name} (harga resmi $${space.price}, buka $${startingBid}).`
  );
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
    addLog(state, 'property', `Tidak ada penawaran untuk ${space.name}; tetap dimiliki Bank.`);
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

  if (auction.proceedsCreditorId && (auction.remainingDebtToCreditor ?? 0) > 0) {
    const creditor = state.players.find(
      (p) => p.id === auction.proceedsCreditorId && !p.bankrupt
    );
    if (creditor) {
      const toCreditor = Math.min(auction.highestBid, auction.remainingDebtToCreditor!);
      creditor.cash += toCreditor;
      auction.remainingDebtToCreditor = (auction.remainingDebtToCreditor ?? 0) - toCreditor;
      addLog(
        state,
        'money',
        `${creditor.name} menerima $${toCreditor} dari hasil lelang ${space.name} untuk melunasi utang sewa.`
      );
    }
  }

  addLog(
    state,
    'property',
    `${winner.name} memenangkan lelang ${space.name} sebesar $${auction.highestBid}!`
  );
  proceedAfterAuction(state);
}

function proceedAfterAuction(state: GameState): void {
  const auction = state.auction;
  if (!auction) return;

  const nextProp = auction.queuedPropertyIndices.shift();
  if (nextProp !== undefined) {
    startAuction(state, nextProp, auction.reason, auction.queuedPropertyIndices, {
      proceedsCreditorId: auction.proceedsCreditorId,
      remainingDebtToCreditor: auction.remainingDebtToCreditor,
      resumePhaseAfterAuction: auction.resumePhaseAfterAuction,
    });
    return;
  }

  const wasLiquidation = auction.reason === 'bankruptcy' || auction.reason === 'surrender';
  const resumePhase = auction.resumePhaseAfterAuction;
  state.auction = null;

  if (wasLiquidation) {
    if (getCurrentPlayer(state).bankrupt) {
      advanceToNextPlayer(state);
    } else {
      state.phase = resumePhase ?? 'roll';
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
    throw new Error('Tidak ada lelang yang aktif');
  }
  const auction = state.auction;
  const currentBidderId = auction.activeBidderIds[auction.currentBidderIndex];
  if (currentBidderId !== playerId) throw new Error('Bukan giliranmu menawar');

  const player = getPlayer(state, playerId);
  const minBid = getAuctionMinBid(auction);
  if (!Number.isInteger(amount) || amount < minBid) {
    throw new Error(`Tawaran minimal $${minBid}`);
  }
  if (amount > player.cash) {
    throw new Error('Tidak bisa menawar melebihi uang tunai yang kamu miliki');
  }

  auction.highestBid = amount;
  auction.highestBidderId = playerId;
  const space = BOARD_SPACES[auction.propertyIndex];
  auction.messages.push({
    id: nextId('amsg'),
    senderId: player.id,
    senderName: player.name,
    kind: 'system',
    text: `${player.name} menawar $${amount} untuk ${space.name}.`,
    createdAt: Date.now(),
  });
  if (auction.messages.length > 80) {
    auction.messages.splice(0, auction.messages.length - 80);
  }
  addLog(
    state,
    'property',
    `${player.name} menawar $${amount} untuk ${space.name}.`
  );
  advanceAuctionBidderOrFinish(state);
}

export function passAuction(state: GameState, playerId: string): void {
  if (state.phase !== 'auction' || !state.auction) {
    throw new Error('Tidak ada lelang yang aktif');
  }
  const auction = state.auction;
  const currentBidderId = auction.activeBidderIds[auction.currentBidderIndex];
  if (currentBidderId !== playerId) throw new Error('Bukan giliranmu di lelang');

  if (!auction.passedPlayerIds.includes(playerId)) {
    auction.passedPlayerIds.push(playerId);
  }
  const player = getPlayer(state, playerId);
  auction.messages.push({
    id: nextId('amsg'),
    senderId: player.id,
    senderName: player.name,
    kind: 'system',
    text: `${player.name} memilih Lewati (mundur dari lelang ini).`,
    createdAt: Date.now(),
  });
  if (auction.messages.length > 80) {
    auction.messages.splice(0, auction.messages.length - 80);
  }
  addLog(state, 'info', `${player.name} melewati (pass) lelang.`);
  advanceAuctionBidderOrFinish(state);
}

export function sendAuctionChat(
  state: GameState,
  playerId: string,
  text: string
): void {
  if (state.phase !== 'auction' || !state.auction) {
    throw new Error('Tidak ada lelang yang aktif');
  }
  const player = getPlayer(state, playerId);
  if (player.bankrupt) {
    throw new Error('Pemain yang sudah bangkrut tidak dapat mengirim chat lelang');
  }
  const clean = text.trim().slice(0, 240);
  if (!clean) throw new Error('Pesan tidak boleh kosong');

  state.auction.messages.push({
    id: nextId('amsg'),
    senderId: player.id,
    senderName: player.name,
    kind: 'chat',
    text: clean,
    createdAt: Date.now(),
  });
  if (state.auction.messages.length > 80) {
    state.auction.messages.splice(0, state.auction.messages.length - 80);
  }
}

export function sendGlobalChat(
  state: GameState,
  playerId: string,
  text: string
): void {
  const player = getPlayer(state, playerId);
  const clean = text.trim().slice(0, 240);
  if (!clean) throw new Error('Pesan tidak boleh kosong');

  if (!state.globalChat) state.globalChat = [];
  state.globalChat.push({
    id: nextId('gmsg'),
    senderId: player.id,
    senderName: player.name,
    kind: 'chat',
    text: clean,
    createdAt: Date.now(),
  });
  if (state.globalChat.length > 100) {
    state.globalChat.splice(0, state.globalChat.length - 100);
  }
}

export function buildHouse(
  state: GameState,
  playerId: string,
  spaceIndex: number
): void {
  if (state.phase === 'lobby' || state.phase === 'auction' || state.phase === 'game_over') {
    throw new Error('Tidak bisa membangun pada fase ini');
  }
  const player = getPlayer(state, playerId);
  if (player.bankrupt) throw new Error('Pemain bangkrut tidak bisa membangun');

  const space = BOARD_SPACES[spaceIndex];
  if (space.type !== 'property' || !space.colorGroup || !space.houseCost) {
    throw new Error('Hanya bisa membangun di properti berwarna');
  }

  const prop = state.properties[spaceIndex];
  if (prop.ownerId !== playerId) throw new Error('Kamu bukan pemilik properti ini');
  if (!ownsFullColorGroup(state, playerId, space.colorGroup)) {
    throw new Error('Harus memiliki seluruh grup warna untuk membangun');
  }
  if (groupHasAnyMortgaged(state, space.colorGroup)) {
    throw new Error('Tidak bisa membangun jika ada properti segrup yang sedang digadai');
  }
  if (prop.houses >= 5) throw new Error('Sudah memiliki Hotel');

  const groupIndices = COLOR_GROUP_INDICES[space.colorGroup];
  const minHouses = Math.min(...groupIndices.map((idx) => state.properties[idx].houses));
  if (prop.houses > minHouses) {
    throw new Error('Pembangunan harus merata di seluruh grup warna');
  }

  if (player.cash < space.houseCost) {
    throw new Error(`Butuh $${space.houseCost} untuk membangun`);
  }

  const neededForHotel = getHousesNeededForHotel(state.mode);
  if (prop.houses < neededForHotel) {
    if (state.bankHouses < 1) {
      throw new Error('Stok habis: Rumah di Bank sudah habis');
    }
    player.cash -= space.houseCost;
    prop.houses += 1;
    state.bankHouses -= 1;
    addLog(
      state,
      'property',
      `${player.name} membangun rumah #${prop.houses} di ${space.name} ($${space.houseCost}).`
    );
  } else {
    // Upgrade to Hotel
    if (state.bankHotels < 1) {
      throw new Error('Stok habis: Hotel di Bank sudah habis');
    }
    player.cash -= space.houseCost;
    prop.houses = 5;
    state.bankHotels -= 1;
    state.bankHouses += neededForHotel;
    addLog(
      state,
      'property',
      `${player.name} membangun Hotel di ${space.name} ($${space.houseCost}).`
    );
  }
}

export function sellHouse(
  state: GameState,
  playerId: string,
  spaceIndex: number
): void {
  if (state.phase === 'lobby' || state.phase === 'auction' || state.phase === 'game_over') {
    throw new Error('Tidak bisa menjual bangunan pada fase ini');
  }
  const player = getPlayer(state, playerId);
  const space = BOARD_SPACES[spaceIndex];
  if (space.type !== 'property' || !space.colorGroup || !space.houseCost) {
    throw new Error('Properti tidak valid');
  }
  const prop = state.properties[spaceIndex];
  if (prop.ownerId !== playerId) throw new Error('Kamu bukan pemilik properti ini');
  if (prop.houses <= 0) throw new Error('Tidak ada bangunan untuk dijual');

  const housesPerHotel = getHousesNeededForHotel(state.mode);
  const effectiveLevel = (h: number) => (h === 5 ? housesPerHotel + 1 : h);
  const groupIndices = COLOR_GROUP_INDICES[space.colorGroup];
  const maxLevel = Math.max(
    ...groupIndices.map((idx) => effectiveLevel(state.properties[idx].houses))
  );
  if (effectiveLevel(prop.houses) < maxLevel) {
    throw new Error('Penjualan bangunan harus merata di seluruh grup warna');
  }

  const refund = Math.floor(space.houseCost / 2);

  if (prop.houses === 5) {
    if (state.bankHouses < housesPerHotel) {
      throw new Error(
        `Rumah di Bank tidak cukup untuk memecah Hotel (butuh ${housesPerHotel}, tersisa ${state.bankHouses}). Gunakan "Jual Semua Bangunan Grup".`
      );
    }
    prop.houses = housesPerHotel;
    state.bankHotels += 1;
    state.bankHouses -= housesPerHotel;
    player.cash += refund;
    addLog(
      state,
      'property',
      `${player.name} menjual Hotel di ${space.name} seharga $${refund} (ditukar ${housesPerHotel} rumah).`
    );
  } else {
    prop.houses -= 1;
    state.bankHouses += 1;
    player.cash += refund;
    addLog(
      state,
      'property',
      `${player.name} menjual 1 rumah di ${space.name} seharga $${refund}.`
    );
  }
}

export function sellAllBuildingsInGroup(
  state: GameState,
  playerId: string,
  colorGroup: ColorGroup
): void {
  if (state.phase === 'lobby' || state.phase === 'auction' || state.phase === 'game_over') {
    throw new Error('Tidak bisa menjual bangunan pada fase ini');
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

  if (totalRefund === 0) throw new Error('Tidak ada bangunan di grup ini');
  player.cash += totalRefund;
  addLog(
    state,
    'property',
    `${player.name} menjual semua bangunan di grup ${colorGroup} seharga $${totalRefund}.`
  );
}

export function mortgageProperty(
  state: GameState,
  playerId: string,
  spaceIndex: number
): void {
  if (state.phase === 'lobby' || state.phase === 'auction' || state.phase === 'game_over') {
    throw new Error('Tidak bisa menggadai pada fase ini');
  }
  const player = getPlayer(state, playerId);
  const space = BOARD_SPACES[spaceIndex];
  const prop = state.properties[spaceIndex];
  if (!prop || prop.ownerId !== playerId) throw new Error('Kamu bukan pemilik properti ini');
  if (prop.mortgaged) throw new Error('Properti sudah digadai');
  if (space.colorGroup && groupHasAnyBuildings(state, space.colorGroup)) {
    throw new Error('Jual semua bangunan di grup warna ini sebelum menggadai');
  }

  const mortgageValue = space.mortgage ?? Math.floor((space.price ?? 0) / 2);
  prop.mortgaged = true;
  player.cash += mortgageValue;
  addLog(
    state,
    'property',
    `${player.name} menggadaikan ${space.name} seharga $${mortgageValue}.`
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
    throw new Error('Tidak bisa menebus gadai pada fase ini');
  }
  const player = getPlayer(state, playerId);
  const space = BOARD_SPACES[spaceIndex];
  const prop = state.properties[spaceIndex];
  if (!prop || prop.ownerId !== playerId) throw new Error('Kamu bukan pemilik properti ini');
  if (!prop.mortgaged) throw new Error('Properti tidak sedang digadai');

  const cost = getUnmortgageCost(spaceIndex);
  if (player.cash < cost) {
    throw new Error(`Butuh $${cost} untuk menebus gadai (termasuk bunga 10%)`);
  }
  player.cash -= cost;
  prop.mortgaged = false;
  addLog(
    state,
    'property',
    `${player.name} menebus gadai ${space.name} seharga $${cost}.`
  );
}

function validateTradeTerms(
  state: GameState,
  partyA: PlayerState,
  partyB: PlayerState,
  aCash: number,
  bCash: number,
  aProps: number[],
  bProps: number[],
  aJail: number,
  bJail: number
): void {
  if (aCash < 0 || bCash < 0 || aJail < 0 || bJail < 0) {
    throw new Error('Nilai trade negatif tidak valid');
  }
  if (aCash > partyA.cash) throw new Error(`Uang tunai ${partyA.name} tidak cukup`);
  if (bCash > partyB.cash) throw new Error(`Uang tunai ${partyB.name} tidak cukup`);
  if (aJail > partyA.getOutOfJailCards.length) {
    throw new Error(`Kartu Bebas Penjara ${partyA.name} tidak cukup`);
  }
  if (bJail > partyB.getOutOfJailCards.length) {
    throw new Error(`Kartu Bebas Penjara ${partyB.name} tidak cukup`);
  }

  for (const idx of aProps) {
    const prop = state.properties[idx];
    const space = BOARD_SPACES[idx];
    if (!prop || prop.ownerId !== partyA.id) {
      throw new Error(`${partyA.name} tidak memiliki ${space?.name ?? idx}`);
    }
    if (space.colorGroup && groupHasAnyBuildings(state, space.colorGroup)) {
      throw new Error(`Jual semua bangunan di grup ${space.colorGroup} sebelum trade ${space.name}`);
    }
  }

  for (const idx of bProps) {
    const prop = state.properties[idx];
    const space = BOARD_SPACES[idx];
    if (!prop || prop.ownerId !== partyB.id) {
      throw new Error(`${partyB.name} tidak memiliki ${space?.name ?? idx}`);
    }
    if (space.colorGroup && groupHasAnyBuildings(state, space.colorGroup)) {
      throw new Error(`${partyB.name} harus menjual bangunan di grup ${space.colorGroup} sebelum trade ${space.name}`);
    }
  }
}

function formatTradeSide(cash: number, props: number[], jailCards: number): string {
  const parts: string[] = [];
  if (cash > 0) parts.push(`$${cash}`);
  for (const idx of props) parts.push(BOARD_SPACES[idx]?.name ?? `#${idx}`);
  if (jailCards > 0) parts.push(`${jailCards} Kartu Bebas Penjara`);
  return parts.length > 0 ? parts.join(' + ') : 'Tidak ada';
}

function buildProposalText(
  partyA: PlayerState,
  partyB: PlayerState,
  aCash: number,
  bCash: number,
  aProps: number[],
  bProps: number[],
  aJail: number,
  bJail: number
): string {
  return `${partyA.name}: ${formatTradeSide(aCash, aProps, aJail)}  ⇄  ${partyB.name}: ${formatTradeSide(bCash, bProps, bJail)}`;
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
  requestJailCards: number,
  initialNote?: string
) {
  if (state.phase === 'lobby' || state.phase === 'game_over') {
    throw new Error('Trade tidak tersedia saat ini');
  }
  if (fromPlayerId === toPlayerId) throw new Error('Tidak bisa trade dengan diri sendiri');

  const existingOpen = state.pendingTrades.find(
    (t) =>
      t.status === 'negotiating' &&
      ((t.partyAId === fromPlayerId && t.partyBId === toPlayerId) ||
        (t.partyAId === toPlayerId && t.partyBId === fromPlayerId))
  );
  if (existingOpen) {
    throw new Error('Sudah ada ruang negosiasi aktif dengan pemain ini');
  }

  const from = getPlayer(state, fromPlayerId);
  const to = getPlayer(state, toPlayerId);
  if (from.bankrupt || to.bankrupt) throw new Error('Tidak bisa trade dengan pemain bangkrut');

  const uniqueAProps = [...new Set(offerPropertyIndices)];
  const uniqueBProps = [...new Set(requestPropertyIndices)];

  validateTradeTerms(
    state,
    from,
    to,
    offerCash,
    requestCash,
    uniqueAProps,
    uniqueBProps,
    offerJailCards,
    requestJailCards
  );

  const now = Date.now();
  const messages: TradeChatMessage[] = [
    {
      id: nextId('tmsg'),
      senderId: from.id,
      senderName: from.name,
      kind: 'proposal',
      text: buildProposalText(
        from,
        to,
        offerCash,
        requestCash,
        uniqueAProps,
        uniqueBProps,
        offerJailCards,
        requestJailCards
      ),
      createdAt: now,
    },
  ];
  const note = initialNote?.trim();
  if (note) {
    messages.push({
      id: nextId('tmsg'),
      senderId: from.id,
      senderName: from.name,
      kind: 'chat',
      text: note.slice(0, 240),
      createdAt: now + 1,
    });
  }

  const offer = {
    id: nextId('trade'),
    fromPlayerId,
    toPlayerId,
    partyAId: fromPlayerId,
    partyBId: toPlayerId,
    awaitingPlayerId: toPlayerId,
    offerCash,
    requestCash,
    offerPropertyIndices: uniqueAProps,
    requestPropertyIndices: uniqueBProps,
    offerJailCards,
    requestJailCards,
    messages,
    status: 'negotiating' as const,
  };
  state.pendingTrades.push(offer);
  addLog(state, 'trade', `${from.name} membuka ruang negosiasi trade dengan ${to.name}.`);
  return offer;
}

export function counterTrade(
  state: GameState,
  tradeId: string,
  senderId: string,
  offerCash: number,
  requestCash: number,
  offerPropertyIndices: number[],
  requestPropertyIndices: number[],
  offerJailCards: number,
  requestJailCards: number,
  note?: string
): void {
  const trade = state.pendingTrades.find(
    (t) => t.id === tradeId && t.status === 'negotiating'
  );
  if (!trade) throw new Error('Ruang negosiasi trade tidak ditemukan');
  if (senderId !== trade.partyAId && senderId !== trade.partyBId) {
    throw new Error('Kamu bukan peserta negosiasi ini');
  }

  const partyA = getPlayer(state, trade.partyAId);
  const partyB = getPlayer(state, trade.partyBId);
  const sender = senderId === partyA.id ? partyA : partyB;
  const other = senderId === partyA.id ? partyB : partyA;

  const uniqueAProps = [...new Set(offerPropertyIndices)];
  const uniqueBProps = [...new Set(requestPropertyIndices)];

  validateTradeTerms(
    state,
    partyA,
    partyB,
    offerCash,
    requestCash,
    uniqueAProps,
    uniqueBProps,
    offerJailCards,
    requestJailCards
  );

  trade.offerCash = offerCash;
  trade.requestCash = requestCash;
  trade.offerPropertyIndices = uniqueAProps;
  trade.requestPropertyIndices = uniqueBProps;
  trade.offerJailCards = offerJailCards;
  trade.requestJailCards = requestJailCards;
  trade.awaitingPlayerId = other.id;

  const now = Date.now();
  trade.messages.push({
    id: nextId('tmsg'),
    senderId: sender.id,
    senderName: sender.name,
    kind: 'proposal',
    text: buildProposalText(
      partyA,
      partyB,
      offerCash,
      requestCash,
      uniqueAProps,
      uniqueBProps,
      offerJailCards,
      requestJailCards
    ),
    createdAt: now,
  });

  const cleanNote = note?.trim();
  if (cleanNote) {
    trade.messages.push({
      id: nextId('tmsg'),
      senderId: sender.id,
      senderName: sender.name,
      kind: 'chat',
      text: cleanNote.slice(0, 240),
      createdAt: now + 1,
    });
  }

  if (trade.messages.length > 80) {
    trade.messages.splice(0, trade.messages.length - 80);
  }
  addLog(state, 'trade', `${sender.name} mengirim tawaran balik kepada ${other.name}.`);
}

export function sendTradeChat(
  state: GameState,
  tradeId: string,
  senderId: string,
  text: string
): void {
  const trade = state.pendingTrades.find(
    (t) => t.id === tradeId && t.status === 'negotiating'
  );
  if (!trade) throw new Error('Ruang negosiasi trade tidak ditemukan');
  if (senderId !== trade.partyAId && senderId !== trade.partyBId) {
    throw new Error('Kamu bukan peserta negosiasi ini');
  }
  const clean = text.trim().slice(0, 240);
  if (!clean) throw new Error('Pesan tidak boleh kosong');

  const sender = getPlayer(state, senderId);
  trade.messages.push({
    id: nextId('tmsg'),
    senderId: sender.id,
    senderName: sender.name,
    kind: 'chat',
    text: clean,
    createdAt: Date.now(),
  });
  if (trade.messages.length > 80) {
    trade.messages.splice(0, trade.messages.length - 80);
  }
}

export function respondTrade(
  state: GameState,
  tradeId: string,
  responderId: string,
  decision: 'accept' | 'decline' | 'cancel'
): void {
  const trade = state.pendingTrades.find(
    (t) => t.id === tradeId && t.status === 'negotiating'
  );
  if (!trade) throw new Error('Ruang negosiasi trade tidak ditemukan');

  if (responderId !== trade.partyAId && responderId !== trade.partyBId) {
    throw new Error('Kamu bukan peserta negosiasi ini');
  }

  const responder = getPlayer(state, responderId);

  if (decision === 'cancel' || decision === 'decline') {
    trade.status = decision === 'cancel' ? 'cancelled' : 'declined';
    trade.messages.push({
      id: nextId('tmsg'),
      senderId: responder.id,
      senderName: responder.name,
      kind: 'system',
      text: `${responder.name} menolak/mengakhiri negosiasi trade.`,
      createdAt: Date.now(),
    });
    addLog(state, 'trade', `${responder.name} menolak penawaran trade.`);
    return;
  }

  if (trade.awaitingPlayerId !== responderId) {
    throw new Error('Menunggu tanggapan pihak lawan untuk tawaran terbaru');
  }

  const from = getPlayer(state, trade.partyAId);
  const to = getPlayer(state, trade.partyBId);

  executeAssetSwap(
    state,
    from,
    to,
    trade.offerCash,
    trade.requestCash,
    trade.offerPropertyIndices,
    trade.requestPropertyIndices,
    trade.offerJailCards,
    trade.requestJailCards
  );

  trade.status = 'accepted';
  trade.messages.push({
    id: nextId('tmsg'),
    senderId: responder.id,
    senderName: responder.name,
    kind: 'system',
    text: `Kesepakatan tercapai! ${from.name} dan ${to.name} resmi bertukar aset.`,
    createdAt: Date.now(),
  });
  addLog(state, 'trade', `${from.name} dan ${to.name} menyepakati transaksi trade!`);
}

function executeAssetSwap(
  state: GameState,
  partyA: PlayerState,
  partyB: PlayerState,
  aCash: number,
  bCash: number,
  aProps: number[],
  bProps: number[],
  aJail: number,
  bJail: number
): void {
  validateTradeTerms(state, partyA, partyB, aCash, bCash, aProps, bProps, aJail, bJail);

  partyA.cash -= aCash;
  partyA.cash += bCash;
  partyB.cash -= bCash;
  partyB.cash += aCash;

  for (let i = 0; i < aJail; i++) {
    partyB.getOutOfJailCards.push(partyA.getOutOfJailCards.pop()!);
  }
  for (let i = 0; i < bJail; i++) {
    partyA.getOutOfJailCards.push(partyB.getOutOfJailCards.pop()!);
  }

  const toBMortgaged: number[] = [];
  for (const idx of aProps) {
    state.properties[idx].ownerId = partyB.id;
    if (state.properties[idx].mortgaged) toBMortgaged.push(idx);
  }
  const toAMortgaged: number[] = [];
  for (const idx of bProps) {
    state.properties[idx].ownerId = partyA.id;
    if (state.properties[idx].mortgaged) toAMortgaged.push(idx);
  }

  // Rulebook p.6: acquiring mortgaged property incurs immediate 10% fee
  if (toBMortgaged.length > 0) {
    for (const idx of toBMortgaged) {
      const fee = Math.ceil((BOARD_SPACES[idx].mortgage ?? 0) / 10);
      partyB.cash = Math.max(0, partyB.cash - fee);
    }
    state.pendingMortgageTransfers.push({
      playerId: partyB.id,
      propertyIndices: toBMortgaged,
      fromReason: 'trade',
    });
  }
  if (toAMortgaged.length > 0) {
    for (const idx of toAMortgaged) {
      const fee = Math.ceil((BOARD_SPACES[idx].mortgage ?? 0) / 10);
      partyA.cash = Math.max(0, partyA.cash - fee);
    }
    state.pendingMortgageTransfers.push({
      playerId: partyA.id,
      propertyIndices: toAMortgaged,
      fromReason: 'trade',
    });
  }
}

export function createTradeListing(
  state: GameState,
  sellerId: string,
  propertyIndices: number[],
  askingNote?: string,
  offerCash = 0
) {
  if (state.phase === 'lobby' || state.phase === 'game_over') {
    throw new Error('Bursa tukar tidak tersedia saat ini');
  }
  const seller = getPlayer(state, sellerId);
  if (seller.bankrupt) throw new Error('Pemain bangkrut tidak dapat membuka bursa');

  const uniqueProps = [...new Set(propertyIndices)];
  const cleanCash = Math.max(0, Math.floor(offerCash));
  if (uniqueProps.length === 0 && cleanCash <= 0) {
    throw new Error('Tawarkan minimal 1 daerah/properti atau uang tunai di bursa');
  }
  if (cleanCash > seller.cash) {
    throw new Error(`Uang tunai ${seller.name} tidak cukup`);
  }

  for (const idx of uniqueProps) {
    const prop = state.properties[idx];
    const space = BOARD_SPACES[idx];
    if (!prop || prop.ownerId !== sellerId) {
      throw new Error(`Kamu tidak memiliki ${space?.name ?? idx}`);
    }
    if (space.colorGroup && groupHasAnyBuildings(state, space.colorGroup)) {
      throw new Error(`Jual semua bangunan di grup ${space.colorGroup} sebelum menawarkan ${space.name}`);
    }
    const alreadyListed = state.tradeListings.some(
      (l) => l.status === 'open' && l.sellerId === sellerId && l.propertyIndices.includes(idx)
    );
    if (alreadyListed) {
      throw new Error(`${space.name} sudah terdaftar di bursa lelang tukar yang aktif`);
    }
  }

  const offerSummary = formatTradeSide(cleanCash, uniqueProps, 0);
  const now = Date.now();
  const messages: TradeChatMessage[] = [
    {
      id: nextId('lmsg'),
      senderId: seller.id,
      senderName: seller.name,
      kind: 'proposal',
      text: `${seller.name} membuka Bursa Lelang Tukar dengan menawarkan: ${offerSummary}`,
      createdAt: now,
    },
  ];
  const note = askingNote?.trim();
  if (note) {
    messages.push({
      id: nextId('lmsg'),
      senderId: seller.id,
      senderName: seller.name,
      kind: 'chat',
      text: note.slice(0, 240),
      createdAt: now + 1,
    });
  }

  const listing = {
    id: nextId('list'),
    sellerId: seller.id,
    sellerName: seller.name,
    offerCash: cleanCash,
    propertyIndices: uniqueProps,
    askingNote: note || undefined,
    bids: [],
    messages,
    status: 'open' as const,
    acceptedBidId: null,
  };
  state.tradeListings.push(listing);
  addLog(state, 'trade', `${seller.name} menawarkan ${offerSummary} di Bursa Lelang Tukar.`);
  return listing;
}

export function submitListingBid(
  state: GameState,
  listingId: string,
  bidderId: string,
  offerCash: number,
  offerPropertyIndices: number[],
  offerJailCards: number,
  note?: string
): void {
  const listing = state.tradeListings.find((l) => l.id === listingId && l.status === 'open');
  if (!listing) throw new Error('Bursa lelang tukar tidak ditemukan atau sudah ditutup');
  if (listing.sellerId === bidderId) {
    throw new Error('Penjual tidak bisa menawar daerahnya sendiri');
  }

  const seller = getPlayer(state, listing.sellerId);
  const bidder = getPlayer(state, bidderId);
  if (bidder.bankrupt) throw new Error('Pemain bangkrut tidak dapat menawar');

  const uniqueProps = [...new Set(offerPropertyIndices)];
  if (offerCash <= 0 && uniqueProps.length === 0 && offerJailCards <= 0) {
    throw new Error('Tawaran tidak boleh kosong (tawarkan uang, properti, atau kartu)');
  }

  validateTradeTerms(
    state,
    seller,
    bidder,
    listing.offerCash ?? 0,
    offerCash,
    listing.propertyIndices,
    uniqueProps,
    0,
    offerJailCards
  );

  const now = Date.now();
  const existingIdx = listing.bids.findIndex((b) => b.bidderId === bidderId);
  const bid = {
    id: existingIdx >= 0 ? listing.bids[existingIdx].id : nextId('lbid'),
    bidderId: bidder.id,
    bidderName: bidder.name,
    offerCash,
    offerPropertyIndices: uniqueProps,
    offerJailCards,
    createdAt: now,
  };
  if (existingIdx >= 0) {
    listing.bids[existingIdx] = bid;
  } else {
    listing.bids.push(bid);
  }

  listing.messages.push({
    id: nextId('lmsg'),
    senderId: bidder.id,
    senderName: bidder.name,
    kind: 'proposal',
    text: `${bidder.name} menawar: ${formatTradeSide(offerCash, uniqueProps, offerJailCards)}`,
    createdAt: now,
  });

  const cleanNote = note?.trim();
  if (cleanNote) {
    listing.messages.push({
      id: nextId('lmsg'),
      senderId: bidder.id,
      senderName: bidder.name,
      kind: 'chat',
      text: cleanNote.slice(0, 240),
      createdAt: now + 1,
    });
  }
  if (listing.messages.length > 100) {
    listing.messages.splice(0, listing.messages.length - 100);
  }

  addLog(
    state,
    'trade',
    `${bidder.name} mengajukan tawaran (${formatTradeSide(offerCash, uniqueProps, offerJailCards)}) di bursa ${seller.name}.`
  );
}

export function sendListingChat(
  state: GameState,
  listingId: string,
  senderId: string,
  text: string
): void {
  const listing = state.tradeListings.find((l) => l.id === listingId && l.status === 'open');
  if (!listing) throw new Error('Bursa lelang tukar tidak ditemukan atau sudah ditutup');
  const sender = getPlayer(state, senderId);
  if (sender.bankrupt) throw new Error('Pemain bangkrut tidak dapat mengirim chat');
  const clean = text.trim().slice(0, 240);
  if (!clean) throw new Error('Pesan tidak boleh kosong');

  listing.messages.push({
    id: nextId('lmsg'),
    senderId: sender.id,
    senderName: sender.name,
    kind: 'chat',
    text: clean,
    createdAt: Date.now(),
  });
  if (listing.messages.length > 100) {
    listing.messages.splice(0, listing.messages.length - 100);
  }
}

export function acceptListingBid(
  state: GameState,
  listingId: string,
  sellerId: string,
  bidId: string
): void {
  const listing = state.tradeListings.find((l) => l.id === listingId && l.status === 'open');
  if (!listing) throw new Error('Bursa lelang tukar tidak ditemukan atau sudah ditutup');
  if (listing.sellerId !== sellerId) {
    throw new Error('Hanya penjual yang dapat memilih dan menyetujui tawaran');
  }

  const bid = listing.bids.find((b) => b.id === bidId);
  if (!bid) throw new Error('Tawaran pembeli tidak ditemukan');

  const seller = getPlayer(state, listing.sellerId);
  const bidder = getPlayer(state, bid.bidderId);
  if (bidder.bankrupt) throw new Error('Pembeli sudah bangkrut');

  executeAssetSwap(
    state,
    seller,
    bidder,
    listing.offerCash ?? 0,
    bid.offerCash,
    listing.propertyIndices,
    bid.offerPropertyIndices,
    0,
    bid.offerJailCards
  );

  listing.status = 'completed';
  listing.acceptedBidId = bid.id;
  listing.messages.push({
    id: nextId('lmsg'),
    senderId: seller.id,
    senderName: seller.name,
    kind: 'system',
    text: `Kesepakatan tercapai! ${seller.name} menerima tawaran ${bidder.name} (${formatTradeSide(bid.offerCash, bid.offerPropertyIndices, bid.offerJailCards)}).`,
    createdAt: Date.now(),
  });

  // Tutup/bersihkan bursa terbuka lain yang propertinya baru saja berpindah tangan
  const tradedSet = new Set([...listing.propertyIndices, ...bid.offerPropertyIndices]);
  for (const other of state.tradeListings) {
    if (other.id === listing.id || other.status !== 'open') continue;
    if (other.propertyIndices.some((idx) => tradedSet.has(idx))) {
      other.status = 'cancelled';
    } else {
      other.bids = other.bids.filter(
        (b) => !b.offerPropertyIndices.some((idx) => tradedSet.has(idx))
      );
    }
  }

  addLog(
    state,
    'trade',
    `${seller.name} menyepakati tawaran ${bidder.name} di Bursa Lelang Tukar!`
  );
}

export function cancelTradeListing(
  state: GameState,
  listingId: string,
  sellerId: string
): void {
  const listing = state.tradeListings.find((l) => l.id === listingId && l.status === 'open');
  if (!listing) throw new Error('Bursa lelang tukar tidak ditemukan');
  if (listing.sellerId !== sellerId) {
    throw new Error('Hanya penjual yang dapat menutup bursa ini');
  }
  listing.status = 'cancelled';
  listing.messages.push({
    id: nextId('lmsg'),
    senderId: sellerId,
    senderName: listing.sellerName,
    kind: 'system',
    text: `${listing.sellerName} menutup bursa lelang tukar.`,
    createdAt: Date.now(),
  });
  addLog(state, 'trade', `${listing.sellerName} menutup bursa lelang tukarnya.`);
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
  if (transferIdx === -1) throw new Error('Tidak ada pilihan properti tergadai yang tertunda');

  const transfer = state.pendingMortgageTransfers[transferIdx];
  const player = getPlayer(state, playerId);
  const space = BOARD_SPACES[spaceIndex];
  const prop = state.properties[spaceIndex];

  if (action === 'unmortgage_now') {
    // 10% was already paid on transfer; now pay mortgage principal
    const principal = space.mortgage ?? Math.floor((space.price ?? 0) / 2);
    if (player.cash < principal) {
      throw new Error(`Butuh $${principal} untuk menebus gadai sekarang`);
    }
    player.cash -= principal;
    prop.mortgaged = false;
    addLog(
      state,
      'property',
      `${player.name} membayar $${principal} untuk langsung menebus gadai ${space.name}.`
    );
  } else {
    addLog(
      state,
      'property',
      `${player.name} membiarkan ${space.name} tetap digadai (biaya transfer 10% telah dibayar).`
    );
  }

  transfer.propertyIndices = transfer.propertyIndices.filter((i) => i !== spaceIndex);
  if (transfer.propertyIndices.length === 0) {
    state.pendingMortgageTransfers.splice(transferIdx, 1);
  }
}

export function resolveDebt(state: GameState, playerId: string): void {
  if (state.phase !== 'debt_resolution' || !state.debt) {
    throw new Error('Tidak ada utang aktif yang perlu dibayar');
  }
  const debt = state.debt;
  if (debt.debtorId !== playerId) throw new Error('Bukan utangmu');
  const debtor = getPlayer(state, debtorIdFromDebt(debt));
  if (debtor.cash < debt.amount) {
    throw new Error(`Masih butuh $${debt.amount - debtor.cash} lagi untuk melunasi utang`);
  }

  state.debt = null;
  chargePlayer(state, debtor, debt.creditorId, debt.amount, debt.reason);
}

function debtorIdFromDebt(debt: { debtorId: string }): string {
  return debt.debtorId;
}

function liquidatePlayerForBankAuction(state: GameState, player: PlayerState): number[] {
  const housesPerHotel = getHousesNeededForHotel(state.mode);

  for (const t of state.pendingTrades) {
    if (t.status === 'negotiating' && (t.partyAId === player.id || t.partyBId === player.id)) {
      t.status = 'cancelled';
    }
  }
  for (const l of state.tradeListings) {
    if (l.status === 'open') {
      if (l.sellerId === player.id) {
        l.status = 'cancelled';
      } else {
        l.bids = l.bids.filter((b) => b.bidderId !== player.id);
      }
    }
  }

  const ownedIndices = Object.values(state.properties)
    .filter((p) => p.ownerId === player.id)
    .map((p) => p.spaceIndex);

  // Convert buildings to Bank at 50% (Rulebook p.6)
  for (const idx of ownedIndices) {
    const prop = state.properties[idx];
    const space = BOARD_SPACES[idx];
    if (prop.houses > 0 && space.houseCost) {
      const half = Math.floor(space.houseCost / 2);
      if (prop.houses === 5) {
        player.cash += half * (housesPerHotel + 1);
        state.bankHotels += 1;
      } else {
        player.cash += half * prop.houses;
        state.bankHouses += prop.houses;
      }
      prop.houses = 0;
    }
  }

  // Return GOOJF cards to their decks
  while (player.getOutOfJailCards.length > 0) {
    const deckType = player.getOutOfJailCards.pop()!;
    const card =
      deckType === 'chance'
        ? CHANCE_CARDS.find((c) => c.action.kind === 'get_out_of_jail_free')!
        : COMMUNITY_CHEST_CARDS.find((c) => c.action.kind === 'get_out_of_jail_free')!;
    if (deckType === 'chance') state.chanceDeck.push(card);
    else state.communityChestDeck.push(card);
  }

  // Clear ownership so all properties enter Bank Auction cleanly
  for (const idx of ownedIndices) {
    state.properties[idx].ownerId = null;
    state.properties[idx].mortgaged = false;
    state.properties[idx].houses = 0;
  }

  return ownedIndices;
}

export function declareBankruptcy(state: GameState, playerId: string): void {
  if (state.phase !== 'debt_resolution' || !state.debt) {
    throw new Error('Hanya bisa menyatakan bangkrut saat penyelesaian utang');
  }
  const debt = state.debt;
  if (debt.debtorId !== playerId) throw new Error('Bukan utangmu');

  const debtor = getPlayer(state, playerId);
  debtor.bankrupt = true;
  state.bankruptCount += 1;
  state.debt = null;

  const ownedIndices = liquidatePlayerForBankAuction(state, debtor);

  if (debt.creditorId && debt.creditorId !== '__EACH_PLAYER__') {
    const creditor = getPlayer(state, debt.creditorId);
    const cashAvailable = Math.max(0, debtor.cash);
    const cashPaidToCreditor = Math.min(cashAvailable, debt.amount);
    creditor.cash += cashPaidToCreditor;
    const remainingDebt = Math.max(0, debt.amount - cashPaidToCreditor);
    debtor.cash = 0;

    addLog(
      state,
      'alert',
      `${debtor.name} menyatakan BANGKRUT kepada ${creditor.name}! Membayar $${cashPaidToCreditor} tunai${
        ownedIndices.length > 0
          ? `, dan ${ownedIndices.length} properti dilelang Bank (mulai 50%) untuk melunasi sisa utang.`
          : '.'
      }`
    );

    if (checkEndConditionsAfterBankruptcy(state)) return;

    if (ownedIndices.length > 0) {
      const first = ownedIndices[0];
      const rest = ownedIndices.slice(1);
      startAuction(state, first, 'bankruptcy', rest, {
        proceedsCreditorId: creditor.id,
        remainingDebtToCreditor: remainingDebt,
        resumePhaseAfterAuction: 'roll',
      });
    } else {
      advanceToNextPlayer(state);
    }
  } else {
    // Bankrupt to Bank (or multiple players): Bank takes cash and auctions properties at 50%
    if (debt.creditorId === '__EACH_PLAYER__' && debtor.cash > 0) {
      const others = getActivePlayers(state);
      const share = Math.floor(debtor.cash / Math.max(1, others.length));
      for (const o of others) o.cash += share;
    }
    debtor.cash = 0;

    addLog(
      state,
      'alert',
      `${debtor.name} menyatakan BANGKRUT kepada Bank!${
        ownedIndices.length > 0 ? ' Properti akan dilelang mulai 50%.' : ''
      }`
    );

    if (checkEndConditionsAfterBankruptcy(state)) return;

    if (ownedIndices.length > 0) {
      const first = ownedIndices[0];
      const rest = ownedIndices.slice(1);
      startAuction(state, first, 'bankruptcy', rest, { resumePhaseAfterAuction: 'roll' });
    } else {
      advanceToNextPlayer(state);
    }
  }
}

export function surrenderPlayer(state: GameState, playerId: string): void {
  if (state.phase === 'lobby' || state.phase === 'game_over') {
    throw new Error('Tidak bisa menyerah pada fase ini');
  }
  if (state.phase === 'debt_resolution' && state.debt?.debtorId === playerId) {
    declareBankruptcy(state, playerId);
    return;
  }
  if (state.phase === 'debt_resolution') {
    throw new Error('Tunggu penyelesaian utang pemain lain selesai terlebih dahulu');
  }
  if (state.phase === 'auction') {
    throw new Error('Selesaikan lelang yang sedang berjalan terlebih dahulu sebelum menyerah');
  }

  const player = getPlayer(state, playerId);
  if (player.bankrupt) throw new Error('Pemain sudah keluar dari permainan');

  const prevPhase = state.phase;
  const isCurrent = getCurrentPlayer(state).id === player.id;

  player.bankrupt = true;
  state.bankruptCount += 1;
  const ownedIndices = liquidatePlayerForBankAuction(state, player);
  player.cash = 0;

  addLog(
    state,
    'alert',
    `${player.name} memutuskan MENYERAH!${
      ownedIndices.length > 0
        ? ` ${ownedIndices.length} properti dilelang Bank mulai 50%.`
        : ''
    }`
  );

  if (checkEndConditionsAfterBankruptcy(state)) return;

  if (ownedIndices.length > 0) {
    const first = ownedIndices[0];
    const rest = ownedIndices.slice(1);
    startAuction(state, first, 'surrender', rest, {
      resumePhaseAfterAuction: isCurrent ? 'roll' : prevPhase,
    });
  } else if (isCurrent) {
    advanceToNextPlayer(state);
  }
}

function checkEndConditionsAfterBankruptcy(state: GameState): boolean {
  const active = getActivePlayers(state);
  if (active.length <= 1) {
    const winner = active[0];
    state.winnerId = winner?.id ?? null;
    state.winReason = 'Pemain terakhir yang bertahan tidak bangkrut!';
    state.standings = winner ? [calculatePlayerNetWorth(state, winner)] : [];
    state.phase = 'game_over';
    if (winner) {
      addLog(state, 'alert', `PERMAINAN SELESAI — ${winner.name} memenangkan permainan!`);
    }
    return true;
  }

  if (state.mode === 'short' && state.bankruptCount >= 2) {
    endGameByNetWorth(state, 'Permainan Singkat berakhir pada kebangkrutan ke-2!');
    return true;
  }

  return false;
}

export function endTurn(state: GameState, playerId: string): void {
  if (checkTimeLimitEnd(state)) return;
  const player = getCurrentPlayer(state);
  if (player.id !== playerId) throw new Error('Bukan giliranmu');
  if (state.phase !== 'turn_end') throw new Error('Belum bisa mengakhiri giliran saat ini');

  if (state.turnEndNextAction === 'roll_again' && !player.inJail && !player.bankrupt) {
    state.phase = 'roll';
    addLog(state, 'info', `${player.name} mendapat giliran lempar ulang karena dadu kembar!`);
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
      addLog(state, 'info', `Sekarang giliran ${state.players[idx].name}.`);
      return;
    }
  }
  state.phase = 'game_over';
}
