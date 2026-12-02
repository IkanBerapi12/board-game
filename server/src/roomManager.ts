import { Server, Socket } from 'socket.io';
import { GameMode, GameState, TokenId } from '../../shared/types.js';
import {
  addPlayer,
  checkTimeLimitEnd,
  createInitialGameState,
  removePlayerFromLobby,
} from '../../shared/engine/gameEngine.js';
import { stepBot } from '../../shared/engine/botAi.js';

export interface RoomRecord {
  state: GameState;
  playerSockets: Map<string, string>; // playerId -> socketId
  socketToPlayer: Map<string, string>; // socketId -> playerId
  botTimer: NodeJS.Timeout | null;
  timeLimitTimer: NodeJS.Timeout | null;
}

const BOT_NAMES = ['Bot Baron', 'Bot Penny', 'Bot Tycoon', 'Bot Duke', 'Bot Mogul', 'Bot Mint', 'Bot Vault'];

export class RoomManager {
  private rooms = new Map<string, RoomRecord>();
  private io: Server;

  constructor(io: Server) {
    this.io = io;
  }

  private generateRoomCode(): string {
    const chars = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
    let code = '';
    for (let attempt = 0; attempt < 20; attempt++) {
      code = '';
      for (let i = 0; i < 5; i++) {
        code += chars[Math.floor(Math.random() * chars.length)];
      }
      if (!this.rooms.has(code)) return code;
    }
    return `M${Date.now().toString(36).slice(-4).toUpperCase()}`;
  }

  getRoom(roomId: string): RoomRecord | undefined {
    return this.rooms.get(roomId.toUpperCase());
  }

  createRoom(
    socket: Socket,
    playerName: string,
    token?: TokenId,
    mode: GameMode = 'standard',
    timeLimitMinutes = 30
  ): { roomId: string; playerId: string; state: GameState } {
    const roomId = this.generateRoomCode();
    const playerId = `p_${Math.random().toString(36).slice(2, 10)}`;
    const state = createInitialGameState(roomId, playerId, mode, timeLimitMinutes);
    addPlayer(state, playerId, playerName, token, false);

    const record: RoomRecord = {
      state,
      playerSockets: new Map([[playerId, socket.id]]),
      socketToPlayer: new Map([[socket.id, playerId]]),
      botTimer: null,
      timeLimitTimer: null,
    };
    this.rooms.set(roomId, record);
    socket.join(roomId);
    return { roomId, playerId, state };
  }

  joinRoom(
    socket: Socket,
    roomId: string,
    playerName: string,
    token?: TokenId
  ): { roomId: string; playerId: string; state: GameState } {
    const code = roomId.trim().toUpperCase();
    const record = this.rooms.get(code);
    if (!record) throw new Error(`Room "${code}" not found`);

    const playerId = `p_${Math.random().toString(36).slice(2, 10)}`;
    addPlayer(record.state, playerId, playerName, token, false);
    record.playerSockets.set(playerId, socket.id);
    record.socketToPlayer.set(socket.id, playerId);
    socket.join(code);
    this.broadcast(code);
    return { roomId: code, playerId, state: record.state };
  }

  rejoinRoom(
    socket: Socket,
    roomId: string,
    playerId: string
  ): { roomId: string; playerId: string; state: GameState } {
    const code = roomId.trim().toUpperCase();
    const record = this.rooms.get(code);
    if (!record) throw new Error(`Room "${code}" not found`);

    const player = record.state.players.find((p) => p.id === playerId && !p.isBot);
    if (!player) throw new Error('Session expired or player not in room');

    player.connected = true;
    record.playerSockets.set(playerId, socket.id);
    record.socketToPlayer.set(socket.id, playerId);
    socket.join(code);
    this.broadcast(code);
    return { roomId: code, playerId, state: record.state };
  }

  addBot(roomId: string, requesterId: string): void {
    const record = this.getRoom(roomId);
    if (!record) throw new Error('Room not found');
    if (record.state.hostId !== requesterId) throw new Error('Only host can add bots');

    const botId = `bot_${Math.random().toString(36).slice(2, 8)}`;
    const usedNames = new Set(record.state.players.map((p) => p.name));
    const botName =
      BOT_NAMES.find((n) => !usedNames.has(n)) ?? `Bot ${record.state.players.length + 1}`;
    addPlayer(record.state, botId, botName, undefined, true);
    this.broadcast(record.state.roomId);
  }

  removePlayer(roomId: string, requesterId: string, targetPlayerId: string): void {
    const record = this.getRoom(roomId);
    if (!record) throw new Error('Room not found');
    if (requesterId !== record.state.hostId && requesterId !== targetPlayerId) {
      throw new Error('Only host can remove other players');
    }
    removePlayerFromLobby(record.state, targetPlayerId);
    const sockId = record.playerSockets.get(targetPlayerId);
    if (sockId) {
      record.playerSockets.delete(targetPlayerId);
      record.socketToPlayer.delete(sockId);
    }
    this.broadcast(record.state.roomId);
  }

  handleDisconnect(socketId: string): void {
    for (const [roomId, record] of this.rooms.entries()) {
      const playerId = record.socketToPlayer.get(socketId);
      if (!playerId) continue;
      record.socketToPlayer.delete(socketId);
      if (record.playerSockets.get(playerId) === socketId) {
        record.playerSockets.delete(playerId);
        const player = record.state.players.find((p) => p.id === playerId);
        if (player) {
          player.connected = false;
          this.broadcast(roomId);
        }
      }
    }
  }

  getPlayerIdForSocket(roomId: string, socketId: string): string {
    const record = this.getRoom(roomId);
    if (!record) throw new Error('Room not found');
    const playerId = record.socketToPlayer.get(socketId);
    if (!playerId) throw new Error('You are not connected to this room');
    return playerId;
  }

  broadcast(roomId: string): void {
    const record = this.getRoom(roomId);
    if (!record) return;

    this.io.to(record.state.roomId).emit('game:state', record.state);
    this.ensureTimeLimitTimer(record);
    this.scheduleBotIfNeeded(record);
  }

  private ensureTimeLimitTimer(record: RoomRecord): void {
    if (
      record.state.mode === 'time_limit' &&
      record.state.endsAt !== null &&
      record.state.phase !== 'game_over' &&
      !record.timeLimitTimer
    ) {
      const delay = Math.max(100, record.state.endsAt - Date.now());
      record.timeLimitTimer = setTimeout(() => {
        record.timeLimitTimer = null;
        if (checkTimeLimitEnd(record.state)) {
          this.broadcast(record.state.roomId);
        }
      }, delay);
    }
  }

  private scheduleBotIfNeeded(record: RoomRecord): void {
    if (record.botTimer) {
      clearTimeout(record.botTimer);
      record.botTimer = null;
    }
    if (record.state.phase === 'lobby' || record.state.phase === 'game_over') return;

    record.botTimer = setTimeout(() => {
      record.botTimer = null;
      try {
        const changed = stepBot(record.state);
        if (changed) {
          this.broadcast(record.state.roomId);
        }
      } catch (err) {
        console.error('Bot step error:', err);
      }
    }, 650);
  }
}
