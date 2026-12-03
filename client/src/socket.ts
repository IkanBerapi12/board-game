import { Peer, DataConnection } from 'peerjs';
import {
  acceptListingBid,
  addPlayer,
  buildHouse,
  buyProperty,
  cancelTradeListing,
  checkTimeLimitEnd,
  counterTrade,
  createInitialGameState,
  createTradeListing,
  declareBankruptcy,
  declineProperty,
  endTurn,
  mortgageProperty,
  passAuction,
  payJailFine,
  placeBid,
  proposeTrade,
  removePlayerFromLobby,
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
  setGameSettings,
  startGame,
  submitListingBid,
  surrenderPlayer,
  unmortgageProperty,
  useJailCard,
} from '@shared/engine/gameEngine';
import { stepBot } from '@shared/engine/botAi';
import { ColorGroup, GameMode, GameState, TokenId } from '@shared/types';

export interface ActionAck {
  ok: boolean;
  error?: string;
  [key: string]: unknown;
}

const ROOM_PREFIX = 'monopoly-v1-';
const HOST_BACKUP_KEY = 'monopoly_host_backup_v1';
const BOT_NAMES = ['Bot Juragan', 'Bot Sultan', 'Bot Taipan', 'Bot Bos', 'Bot Cuan', 'Bot Mint', 'Bot Brankas'];

const ICE_CONFIG: RTCConfiguration = {
  iceServers: [
    { urls: 'stun:stun.l.google.com:19302' },
    { urls: 'stun:stun1.l.google.com:19302' },
    { urls: 'stun:stun.cloudflare.com:3478' },
    {
      urls: 'turn:openrelay.metered.ca:80',
      username: 'openrelayproject',
      credential: 'openrelayproject',
    },
    {
      urls: 'turn:openrelay.metered.ca:443',
      username: 'openrelayproject',
      credential: 'openrelayproject',
    },
  ],
};

function generateRoomCode(): string {
  const chars = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  let code = '';
  for (let i = 0; i < 5; i++) {
    code += chars[Math.floor(Math.random() * chars.length)];
  }
  return code;
}

function setUrlRoom(roomId: string | null) {
  try {
    const url = new URL(window.location.href);
    if (roomId) url.searchParams.set('room', roomId);
    else url.searchParams.delete('room');
    window.history.replaceState({}, '', url.toString());
  } catch {
    // ignore in non-browser contexts
  }
}

type StateListener = (state: GameState) => void;

class PeerTransport {
  private listeners = new Set<StateListener>();
  private peer: Peer | null = null;
  private isHost = false;
  private hostState: GameState | null = null;
  private hostPlayerId: string | null = null;
  private guestConnections = new Map<string, DataConnection>();
  private connToPlayerId = new Map<string, string>();
  private hostConn: DataConnection | null = null;
  private pendingRequests = new Map<
    string,
    { resolve: (res: ActionAck) => void; reject: (err: Error) => void; timer: number }
  >();
  private botTimer: number | null = null;
  private timeLimitTimer: number | null = null;
  private reqSeq = 0;

  on(event: 'game:state', cb: StateListener) {
    if (event === 'game:state') this.listeners.add(cb);
  }

  off(event: 'game:state', cb: StateListener) {
    if (event === 'game:state') this.listeners.delete(cb);
  }

  private emitLocalState(state: GameState) {
    const cloned = structuredClone(state);
    for (const cb of this.listeners) {
      cb(cloned);
    }
  }

  private broadcastHostState() {
    if (!this.hostState) return;
    try {
      sessionStorage.setItem(HOST_BACKUP_KEY, JSON.stringify(this.hostState));
    } catch {
      // ignore quota errors
    }
    for (const conn of this.guestConnections.values()) {
      if (conn.open) {
        try {
          conn.send({ type: 'state', state: this.hostState });
        } catch {
          // ignore closed peer
        }
      }
    }
    this.emitLocalState(this.hostState);
    this.ensureTimeLimitTimer();
    this.scheduleBotIfNeeded();
  }

  private ensureTimeLimitTimer() {
    if (this.timeLimitTimer !== null) {
      window.clearTimeout(this.timeLimitTimer);
      this.timeLimitTimer = null;
    }
    const state = this.hostState;
    if (
      state &&
      state.mode === 'time_limit' &&
      state.endsAt !== null &&
      state.phase !== 'game_over' &&
      state.phase !== 'lobby'
    ) {
      const delay = Math.max(100, state.endsAt - Date.now());
      this.timeLimitTimer = window.setTimeout(() => {
        this.timeLimitTimer = null;
        if (this.hostState && checkTimeLimitEnd(this.hostState)) {
          this.broadcastHostState();
        }
      }, delay);
    }
  }

  private scheduleBotIfNeeded() {
    if (this.botTimer !== null) {
      window.clearTimeout(this.botTimer);
      this.botTimer = null;
    }
    const state = this.hostState;
    if (!state || state.phase === 'lobby' || state.phase === 'game_over') return;

    this.botTimer = window.setTimeout(() => {
      this.botTimer = null;
      if (!this.hostState) return;
      try {
        if (stepBot(this.hostState)) {
          this.broadcastHostState();
        }
      } catch (err) {
        console.error('Bot step error:', err);
      }
    }, 650);
  }

  destroy() {
    if (this.botTimer !== null) {
      window.clearTimeout(this.botTimer);
      this.botTimer = null;
    }
    if (this.timeLimitTimer !== null) {
      window.clearTimeout(this.timeLimitTimer);
      this.timeLimitTimer = null;
    }
    for (const req of this.pendingRequests.values()) {
      window.clearTimeout(req.timer);
      req.reject(new Error('Connection closed'));
    }
    this.pendingRequests.clear();

    for (const conn of this.guestConnections.values()) {
      try {
        conn.close();
      } catch {}
    }
    this.guestConnections.clear();
    this.connToPlayerId.clear();

    if (this.hostConn) {
      try {
        this.hostConn.close();
      } catch {}
      this.hostConn = null;
    }
    if (this.peer) {
      try {
        this.peer.destroy();
      } catch {}
      this.peer = null;
    }
    this.isHost = false;
    this.hostState = null;
    this.hostPlayerId = null;
  }

  leaveSession() {
    this.destroy();
    sessionStorage.removeItem(HOST_BACKUP_KEY);
    setUrlRoom(null);
  }

  private executeHostAction(
    playerId: string,
    event: string,
    payload: Record<string, unknown>
  ): ActionAck {
    const state = this.hostState;
    if (!state) throw new Error('Room not active');

    switch (event) {
      case 'room:add_bot': {
        if (state.hostId !== playerId) throw new Error('Hanya host yang bisa menambah bot');
        const botId = `bot_${Math.random().toString(36).slice(2, 8)}`;
        const usedNames = new Set(state.players.map((p) => p.name));
        const botName =
          BOT_NAMES.find((n) => !usedNames.has(n)) ?? `Bot ${state.players.length + 1}`;
        addPlayer(state, botId, botName, undefined, true);
        break;
      }
      case 'room:remove_player': {
        const targetId = String(payload.targetPlayerId ?? '');
        if (playerId !== state.hostId && playerId !== targetId) {
          throw new Error('Hanya host yang bisa mengeluarkan pemain lain');
        }
        removePlayerFromLobby(state, targetId);
        break;
      }
      case 'room:settings':
        setGameSettings(
          state,
          playerId,
          payload.mode as GameMode,
          payload.timeLimitMinutes as number | undefined
        );
        break;
      case 'room:select_token':
        selectPlayerToken(state, playerId, payload.token as TokenId);
        break;
      case 'game:start':
        startGame(state, playerId);
        break;
      case 'game:roll':
        rollDice(state, playerId);
        break;
      case 'game:pay_jail_fine':
        payJailFine(state, playerId);
        break;
      case 'game:use_jail_card':
        useJailCard(state, playerId);
        break;
      case 'game:buy':
        buyProperty(state, playerId);
        break;
      case 'game:decline':
        declineProperty(state, playerId);
        break;
      case 'game:bid':
        placeBid(state, playerId, Number(payload.amount));
        break;
      case 'game:pass_auction':
        passAuction(state, playerId);
        break;
      case 'game:auction_chat':
        sendAuctionChat(state, playerId, String(payload.text ?? ''));
        break;
      case 'game:global_chat':
        sendGlobalChat(state, playerId, String(payload.text ?? ''));
        break;
      case 'game:build':
        buildHouse(state, playerId, Number(payload.spaceIndex));
        break;
      case 'game:sell_house':
        sellHouse(state, playerId, Number(payload.spaceIndex));
        break;
      case 'game:sell_group_buildings':
        sellAllBuildingsInGroup(state, playerId, payload.colorGroup as ColorGroup);
        break;
      case 'game:mortgage':
        mortgageProperty(state, playerId, Number(payload.spaceIndex));
        break;
      case 'game:unmortgage':
        unmortgageProperty(state, playerId, Number(payload.spaceIndex));
        break;
      case 'game:propose_trade':
        proposeTrade(
          state,
          playerId,
          String(payload.toPlayerId),
          Number(payload.offerCash ?? 0),
          Number(payload.requestCash ?? 0),
          (payload.offerPropertyIndices as number[]) ?? [],
          (payload.requestPropertyIndices as number[]) ?? [],
          Number(payload.offerJailCards ?? 0),
          Number(payload.requestJailCards ?? 0),
          payload.initialNote ? String(payload.initialNote) : undefined
        );
        break;
      case 'game:counter_trade':
        counterTrade(
          state,
          String(payload.tradeId),
          playerId,
          Number(payload.offerCash ?? 0),
          Number(payload.requestCash ?? 0),
          (payload.offerPropertyIndices as number[]) ?? [],
          (payload.requestPropertyIndices as number[]) ?? [],
          Number(payload.offerJailCards ?? 0),
          Number(payload.requestJailCards ?? 0),
          payload.note ? String(payload.note) : undefined
        );
        break;
      case 'game:trade_chat':
        sendTradeChat(
          state,
          String(payload.tradeId),
          playerId,
          String(payload.text ?? '')
        );
        break;
      case 'game:create_listing':
        createTradeListing(
          state,
          playerId,
          (payload.propertyIndices as number[]) ?? [],
          payload.askingNote ? String(payload.askingNote) : undefined,
          Number(payload.offerCash ?? 0)
        );
        break;
      case 'game:bid_listing':
        submitListingBid(
          state,
          String(payload.listingId),
          playerId,
          Number(payload.offerCash ?? 0),
          (payload.offerPropertyIndices as number[]) ?? [],
          Number(payload.offerJailCards ?? 0),
          payload.note ? String(payload.note) : undefined
        );
        break;
      case 'game:listing_chat':
        sendListingChat(
          state,
          String(payload.listingId),
          playerId,
          String(payload.text ?? '')
        );
        break;
      case 'game:accept_listing_bid':
        acceptListingBid(
          state,
          String(payload.listingId),
          playerId,
          String(payload.bidId)
        );
        break;
      case 'game:cancel_listing':
        cancelTradeListing(state, String(payload.listingId), playerId);
        break;
      case 'game:respond_trade':
        respondTrade(
          state,
          String(payload.tradeId),
          playerId,
          payload.decision as 'accept' | 'decline' | 'cancel'
        );
        break;
      case 'game:resolve_mortgage_transfer':
        resolveMortgageTransfer(
          state,
          playerId,
          Number(payload.spaceIndex),
          payload.action as 'unmortgage_now' | 'keep_mortgaged'
        );
        break;
      case 'game:resolve_debt':
        resolveDebt(state, playerId);
        break;
      case 'game:bankrupt':
        declareBankruptcy(state, playerId);
        break;
      case 'game:surrender':
        surrenderPlayer(state, playerId);
        break;
      case 'game:end_turn':
        endTurn(state, playerId);
        break;
      default:
        throw new Error(`Unknown action: ${event}`);
    }

    this.broadcastHostState();
    return { ok: true };
  }

  private bindGuestConnection(conn: DataConnection) {
    this.guestConnections.set(conn.peer, conn);

    conn.on('data', (raw) => {
      const msg = raw as {
        type?: string;
        reqId?: string;
        event?: string;
        payload?: Record<string, unknown>;
      };
      if (msg?.type !== 'action' || !msg.reqId || !msg.event) return;

      const reply = (res: ActionAck) => {
        try {
          conn.send({ type: 'ack', reqId: msg.reqId, res });
        } catch {}
      };

      try {
        const state = this.hostState;
        if (!state) throw new Error('Room not found');
        const payload = msg.payload ?? {};

        if (msg.event === 'room:join') {
          const guestId = `p_${Math.random().toString(36).slice(2, 10)}`;
          addPlayer(
            state,
            guestId,
            String(payload.playerName ?? ''),
            payload.token as TokenId | undefined,
            false
          );
          this.connToPlayerId.set(conn.peer, guestId);
          reply({
            ok: true,
            roomId: state.roomId,
            playerId: guestId,
            state: structuredClone(state),
          });
          this.broadcastHostState();
          return;
        }

        if (msg.event === 'room:rejoin') {
          const pid = String(payload.playerId ?? '');
          const player = state.players.find((p) => p.id === pid && !p.isBot);
          if (!player) throw new Error('Session expired or player not in room');
          player.connected = true;
          this.connToPlayerId.set(conn.peer, pid);
          reply({
            ok: true,
            roomId: state.roomId,
            playerId: pid,
            state: structuredClone(state),
          });
          this.broadcastHostState();
          return;
        }

        const pid = this.connToPlayerId.get(conn.peer);
        if (!pid) throw new Error('Not joined in this room');
        const res = this.executeHostAction(pid, msg.event, payload);
        reply(res);
      } catch (err) {
        reply({
          ok: false,
          error: err instanceof Error ? err.message : 'Action failed',
        });
      }
    });

    conn.on('close', () => {
      this.guestConnections.delete(conn.peer);
      const pid = this.connToPlayerId.get(conn.peer);
      this.connToPlayerId.delete(conn.peer);
      if (pid && this.hostState) {
        const player = this.hostState.players.find((p) => p.id === pid);
        if (player) {
          player.connected = false;
          this.broadcastHostState();
        }
      }
    });
  }

  private createRoom(payload: Record<string, unknown>): Promise<ActionAck> {
    this.destroy();
    const roomId = generateRoomCode();
    const peerId = `${ROOM_PREFIX}${roomId}`;
    const playerId = `p_${Math.random().toString(36).slice(2, 10)}`;

    return new Promise((resolve, reject) => {
      const peer = new Peer(peerId, { config: ICE_CONFIG });
      this.peer = peer;
      this.isHost = true;
      this.hostPlayerId = playerId;

      const timeout = window.setTimeout(() => {
        this.destroy();
        reject(new Error('Waktu koneksi ke server PeerJS habis. Silakan coba lagi.'));
      }, 15000);

      peer.on('open', () => {
        window.clearTimeout(timeout);
        try {
          const state = createInitialGameState(
            roomId,
            playerId,
            (payload.mode as GameMode) ?? 'standard',
            Number(payload.timeLimitMinutes ?? 30)
          );
          addPlayer(
            state,
            playerId,
            String(payload.playerName ?? ''),
            payload.token as TokenId | undefined,
            false
          );
          this.hostState = state;
          setUrlRoom(roomId);
          this.broadcastHostState();
          resolve({
            ok: true,
            roomId,
            playerId,
            state: structuredClone(state),
          });
        } catch (err) {
          this.destroy();
          reject(err instanceof Error ? err : new Error('Failed to create room'));
        }
      });

      peer.on('connection', (conn) => this.bindGuestConnection(conn));
      peer.on('error', (err) => {
        window.clearTimeout(timeout);
        if (!this.hostState) {
          this.destroy();
          reject(new Error(`PeerJS error: ${err.type || err.message}`));
        }
      });
    });
  }

  private restoreHostRoom(savedState: GameState, playerId: string): Promise<ActionAck> {
    this.destroy();
    const roomId = savedState.roomId;
    const peerId = `${ROOM_PREFIX}${roomId}`;

    return new Promise((resolve, reject) => {
      const peer = new Peer(peerId, { config: ICE_CONFIG });
      this.peer = peer;
      this.isHost = true;
      this.hostPlayerId = playerId;

      const timeout = window.setTimeout(() => {
        this.destroy();
        reject(new Error('Timed out restoring host room'));
      }, 10000);

      peer.on('open', () => {
        window.clearTimeout(timeout);
        this.hostState = savedState;
        const me = savedState.players.find((p) => p.id === playerId);
        if (me) me.connected = true;
        setUrlRoom(roomId);
        this.broadcastHostState();
        resolve({
          ok: true,
          roomId,
          playerId,
          state: structuredClone(savedState),
        });
      });

      peer.on('connection', (conn) => this.bindGuestConnection(conn));
      peer.on('error', (err) => {
        window.clearTimeout(timeout);
        if (!this.hostState) {
          this.destroy();
          reject(new Error(`PeerJS error: ${err.type || err.message}`));
        }
      });
    });
  }

  private joinOrRejoinGuest(
    event: 'room:join' | 'room:rejoin',
    payload: Record<string, unknown>
  ): Promise<ActionAck> {
    const roomId = String(payload.roomId ?? '')
      .trim()
      .toUpperCase();
    if (!roomId) return Promise.reject(new Error('Kode room wajib diisi'));

    if (event === 'room:rejoin') {
      try {
        const backupRaw = sessionStorage.getItem(HOST_BACKUP_KEY);
        if (backupRaw) {
          const backup = JSON.parse(backupRaw) as GameState;
          if (backup.roomId === roomId && backup.hostId === payload.playerId) {
            return this.restoreHostRoom(backup, String(payload.playerId));
          }
        }
      } catch {
        // ignore backup error
      }
    }

    this.destroy();
    const hostPeerId = `${ROOM_PREFIX}${roomId}`;

    return new Promise((resolve, reject) => {
      const peer = new Peer({ config: ICE_CONFIG });
      this.peer = peer;
      this.isHost = false;

      const connectTimeout = window.setTimeout(() => {
        this.destroy();
        reject(new Error(`Room "${roomId}" tidak ditemukan. Pastikan host sedang online.`));
      }, 15000);

      peer.on('open', () => {
        const conn = peer.connect(hostPeerId, { reliable: true });
        this.hostConn = conn;

        conn.on('open', () => {
          window.clearTimeout(connectTimeout);
          this.sendGuestAction(event, payload)
            .then((res) => {
              setUrlRoom(roomId);
              resolve(res);
            })
            .catch((err) => {
              this.destroy();
              reject(err);
            });
        });

        conn.on('data', (raw) => {
          const msg = raw as { type?: string; state?: GameState; reqId?: string; res?: ActionAck };
          if (msg?.type === 'state' && msg.state) {
            this.emitLocalState(msg.state);
          } else if (msg?.type === 'ack' && msg.reqId && msg.res) {
            const pending = this.pendingRequests.get(msg.reqId);
            if (pending) {
              window.clearTimeout(pending.timer);
              this.pendingRequests.delete(msg.reqId);
              if (msg.res.ok) pending.resolve(msg.res);
              else pending.reject(new Error(msg.res.error || 'Request failed'));
            }
          }
        });

        conn.on('close', () => {
          for (const req of this.pendingRequests.values()) {
            window.clearTimeout(req.timer);
            req.reject(new Error('Disconnected from host'));
          }
          this.pendingRequests.clear();
        });

        conn.on('error', (err) => {
          window.clearTimeout(connectTimeout);
          reject(new Error(`Connection error: ${err.message}`));
        });
      });

      peer.on('error', (err) => {
        window.clearTimeout(connectTimeout);
        this.destroy();
        reject(new Error(`Room "${roomId}" unreachable (${err.type || err.message})`));
      });
    });
  }

  private sendGuestAction(
    event: string,
    payload: Record<string, unknown>
  ): Promise<ActionAck> {
    if (!this.hostConn || !this.hostConn.open) {
      return Promise.reject(new Error('Not connected to host'));
    }
    this.reqSeq += 1;
    const reqId = `req_${this.reqSeq}`;
    return new Promise((resolve, reject) => {
      const timer = window.setTimeout(() => {
        this.pendingRequests.delete(reqId);
        reject(new Error('Request timed out'));
      }, 12000);
      this.pendingRequests.set(reqId, { resolve, reject, timer });
      this.hostConn!.send({ type: 'action', reqId, event, payload });
    });
  }

  emitAction<T = ActionAck>(
    event: string,
    payload: Record<string, unknown>
  ): Promise<T> {
    if (event === 'room:create') {
      return this.createRoom(payload) as Promise<T>;
    }
    if (event === 'room:join' || event === 'room:rejoin') {
      return this.joinOrRejoinGuest(event, payload) as Promise<T>;
    }
    if (this.isHost) {
      return new Promise((resolve, reject) => {
        try {
          if (!this.hostPlayerId) throw new Error('Host session missing');
          const res = this.executeHostAction(this.hostPlayerId, event, payload);
          resolve(res as T);
        } catch (err) {
          reject(err instanceof Error ? err : new Error('Action failed'));
        }
      });
    }
    return this.sendGuestAction(event, payload) as Promise<T>;
  }
}

export const socket = new PeerTransport();

export function emitAction<T = ActionAck>(
  event: string,
  payload: Record<string, unknown>
): Promise<T> {
  return socket.emitAction<T>(event, payload);
}

export function leaveRoomSession(): void {
  socket.leaveSession();
}
