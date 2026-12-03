export type GameMode = 'standard' | 'short' | 'time_limit';

export type ColorGroup =
  | 'brown'
  | 'light_blue'
  | 'pink'
  | 'orange'
  | 'red'
  | 'yellow'
  | 'green'
  | 'dark_blue';

export type SpaceType =
  | 'go'
  | 'property'
  | 'railroad'
  | 'utility'
  | 'tax'
  | 'chance'
  | 'community_chest'
  | 'jail'
  | 'free_parking'
  | 'go_to_jail';

export interface BoardSpace {
  index: number;
  name: string;
  type: SpaceType;
  colorGroup?: ColorGroup;
  price?: number;
  houseCost?: number;
  rents?: [number, number, number, number, number, number]; // base, 1h, 2h, 3h, 4h, hotel
  railroadRents?: [number, number, number, number]; // 1, 2, 3, 4 railroads
  mortgage?: number;
  taxAmount?: number;
}

export type CardDeckType = 'chance' | 'community_chest';

export type CardAction =
  | { kind: 'move_to'; targetIndex: number; collectGo: boolean }
  | { kind: 'move_back'; spaces: number }
  | { kind: 'move_nearest'; targetType: 'railroad' | 'utility'; multiplier: number }
  | { kind: 'go_to_jail' }
  | { kind: 'get_out_of_jail_free' }
  | { kind: 'bank_delta'; amount: number }
  | { kind: 'repairs'; perHouse: number; perHotel: number }
  | { kind: 'each_player'; amount: number }; // positive = collect from each, negative = pay each

export interface GameCard {
  id: string;
  deck: CardDeckType;
  title: string;
  description: string;
  action: CardAction;
}

export type TokenId =
  | 'car'
  | 'hat'
  | 'ship'
  | 'dog'
  | 'boot'
  | 'thimble'
  | 'wheelbarrow'
  | 'cat';

export interface TokenInfo {
  id: TokenId;
  name: string;
  emoji: string;
  color: string;
}

export interface PlayerState {
  id: string;
  name: string;
  token: TokenId;
  color: string;
  isBot: boolean;
  connected: boolean;
  cash: number;
  position: number;
  inJail: boolean;
  jailTurns: number;
  getOutOfJailCards: CardDeckType[];
  bankrupt: boolean;
  doublesCount: number;
}

export interface PropertyState {
  spaceIndex: number;
  ownerId: string | null;
  houses: number; // 0..4, 5 = hotel (or 3 houses then 5 = hotel in short mode; we store 5 for hotel!)
  mortgaged: boolean;
}

export type TurnPhase =
  | 'lobby'
  | 'roll'
  | 'buy_decision'
  | 'auction'
  | 'utility_card_roll'
  | 'debt_resolution'
  | 'turn_end'
  | 'game_over';

export interface AuctionState {
  propertyIndex: number;
  reason: 'declined' | 'bankruptcy' | 'surrender';
  /** Minimum first bid ($1 for declined, 50% of official price for bankruptcy/surrender) */
  startingBid: number;
  /** Creditor receiving auction proceeds up to remaining unpaid debt */
  proceedsCreditorId?: string | null;
  remainingDebtToCreditor?: number;
  /** Phase to return to after auction finishes when current player is not bankrupt */
  resumePhaseAfterAuction?: TurnPhase;
  highestBid: number;
  highestBidderId: string | null;
  activeBidderIds: string[];
  passedPlayerIds: string[];
  currentBidderIndex: number;
  /** Remaining properties to auction if bankrupted/surrendered */
  queuedPropertyIndices: number[];
  /** Dedicated per-region auction chat & event log */
  messages: TradeChatMessage[];
}

export interface DebtState {
  debtorId: string;
  creditorId: string | null; // null = Bank
  amount: number;
  reason: string;
  resumePhaseAfterPay: 'turn_end' | 'roll_again' | 'buy_decision';
}

export interface TradeChatMessage {
  id: string;
  senderId: string;
  senderName: string;
  kind: 'chat' | 'proposal' | 'system';
  text: string;
  createdAt: number;
}

export interface TradeOffer {
  id: string;
  fromPlayerId: string;
  toPlayerId: string;
  partyAId: string;
  partyBId: string;
  awaitingPlayerId: string;
  offerCash: number;
  requestCash: number;
  offerPropertyIndices: number[];
  requestPropertyIndices: number[];
  offerJailCards: number;
  requestJailCards: number;
  messages: TradeChatMessage[];
  status: 'negotiating' | 'accepted' | 'declined' | 'cancelled';
}

export interface TradeListingBid {
  id: string;
  bidderId: string;
  bidderName: string;
  offerCash: number;
  offerPropertyIndices: number[];
  offerJailCards: number;
  createdAt: number;
}

export interface TradeListing {
  id: string;
  sellerId: string;
  sellerName: string;
  offerCash: number;
  propertyIndices: number[];
  askingNote?: string;
  bids: TradeListingBid[];
  messages: TradeChatMessage[];
  status: 'open' | 'completed' | 'cancelled';
  acceptedBidId: string | null;
}

export interface PendingMortgageTransfer {
  playerId: string;
  propertyIndices: number[];
  fromReason: 'trade' | 'bankruptcy';
}

export interface DrawnCardSnapshot {
  card: GameCard;
  playerId: string;
  playerName: string;
  timestamp: number;
}

export interface GameLogEntry {
  id: string;
  timestamp: number;
  type: 'info' | 'roll' | 'money' | 'property' | 'card' | 'jail' | 'trade' | 'alert';
  message: string;
}

export interface PlayerNetWorth {
  playerId: string;
  name: string;
  total: number;
  cash: number;
  propertyValue: number;
  buildingsValue: number;
}

export interface GameState {
  roomId: string;
  hostId: string;
  mode: GameMode;
  timeLimitMinutes: number;
  startedAt: number | null;
  endsAt: number | null;
  phase: TurnPhase;
  players: PlayerState[];
  currentPlayerIndex: number;
  properties: Record<number, PropertyState>;
  bankHouses: number;
  bankHotels: number;
  chanceDeck: GameCard[];
  communityChestDeck: GameCard[];
  lastDice: [number, number] | null;
  lastCardDrawn: DrawnCardSnapshot | null;
  auction: AuctionState | null;
  debt: DebtState | null;
  pendingUtilityCard: {
    playerId: string;
    propertyIndex: number;
  } | null;
  pendingMortgageTransfers: PendingMortgageTransfer[];
  pendingTrades: TradeOffer[];
  tradeListings: TradeListing[];
  turnEndNextAction: 'next_player' | 'roll_again';
  bankruptCount: number;
  winnerId: string | null;
  winReason: string | null;
  standings: PlayerNetWorth[] | null;
  logs: GameLogEntry[];
  globalChat: TradeChatMessage[];
}
