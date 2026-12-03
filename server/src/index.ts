import express from 'express';
import http from 'http';
import path from 'path';
import fs from 'fs';
import { fileURLToPath } from 'url';
import { Server } from 'socket.io';
import {
  acceptListingBid,
  buildHouse,
  buyProperty,
  cancelTradeListing,
  counterTrade,
  createTradeListing,
  declareBankruptcy,
  declineProperty,
  endTurn,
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
  setGameSettings,
  startGame,
  submitListingBid,
  surrenderPlayer,
  unmortgageProperty,
  useJailCard,
} from '../../shared/engine/gameEngine.js';
import { RoomManager } from './roomManager.js';
import { ColorGroup, GameMode, GameState, TokenId } from '../../shared/types.js';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const app = express();
const server = http.createServer(app);
const io = new Server(server, {
  cors: {
    origin: '*',
  },
});

const rooms = new RoomManager(io);

app.get('/api/health', (_req, res) => {
  res.json({ ok: true, time: Date.now() });
});

// Serve built client in production if dist/client exists
const candidateDistPaths = [
  path.resolve(__dirname, '../../dist/client'),
  path.resolve(__dirname, '../../../client'),
  path.resolve(process.cwd(), 'dist/client'),
];
const clientDist = candidateDistPaths.find((p) => fs.existsSync(path.join(p, 'index.html')));
if (clientDist) {
  app.use(express.static(clientDist));
  app.get('*', (_req, res) => {
    res.sendFile(path.join(clientDist, 'index.html'));
  });
}

type AckFn = (res: { ok: boolean; error?: string; [k: string]: unknown }) => void;

function withAction(
  socketId: string,
  roomId: string,
  ack: AckFn | undefined,
  fn: (state: GameState, playerId: string) => void
): void {
  try {
    const record = rooms.getRoom(roomId);
    if (!record) throw new Error('Room not found');
    const playerId = rooms.getPlayerIdForSocket(roomId, socketId);
    fn(record.state, playerId);
    rooms.broadcast(record.state.roomId);
    ack?.({ ok: true });
  } catch (err) {
    ack?.({
      ok: false,
      error: err instanceof Error ? err.message : 'Action failed',
    });
  }
}

io.on('connection', (socket) => {
  socket.on(
    'room:create',
    (
      payload: { playerName: string; token?: TokenId; mode?: GameMode; timeLimitMinutes?: number },
      ack?: AckFn
    ) => {
      try {
        const res = rooms.createRoom(
          socket,
          payload.playerName,
          payload.token,
          payload.mode ?? 'standard',
          payload.timeLimitMinutes ?? 30
        );
        ack?.({ ok: true, roomId: res.roomId, playerId: res.playerId, state: res.state });
      } catch (err) {
        ack?.({ ok: false, error: err instanceof Error ? err.message : 'Failed to create room' });
      }
    }
  );

  socket.on(
    'room:join',
    (payload: { roomId: string; playerName: string; token?: TokenId }, ack?: AckFn) => {
      try {
        const res = rooms.joinRoom(socket, payload.roomId, payload.playerName, payload.token);
        ack?.({ ok: true, roomId: res.roomId, playerId: res.playerId, state: res.state });
      } catch (err) {
        ack?.({ ok: false, error: err instanceof Error ? err.message : 'Failed to join room' });
      }
    }
  );

  socket.on(
    'room:rejoin',
    (payload: { roomId: string; playerId: string }, ack?: AckFn) => {
      try {
        const res = rooms.rejoinRoom(socket, payload.roomId, payload.playerId);
        ack?.({ ok: true, roomId: res.roomId, playerId: res.playerId, state: res.state });
      } catch (err) {
        ack?.({ ok: false, error: err instanceof Error ? err.message : 'Failed to rejoin room' });
      }
    }
  );

  socket.on('room:add_bot', (payload: { roomId: string }, ack?: AckFn) => {
    try {
      const playerId = rooms.getPlayerIdForSocket(payload.roomId, socket.id);
      rooms.addBot(payload.roomId, playerId);
      ack?.({ ok: true });
    } catch (err) {
      ack?.({ ok: false, error: err instanceof Error ? err.message : 'Failed to add bot' });
    }
  });

  socket.on(
    'room:remove_player',
    (payload: { roomId: string; targetPlayerId: string }, ack?: AckFn) => {
      try {
        const playerId = rooms.getPlayerIdForSocket(payload.roomId, socket.id);
        rooms.removePlayer(payload.roomId, playerId, payload.targetPlayerId);
        ack?.({ ok: true });
      } catch (err) {
        ack?.({ ok: false, error: err instanceof Error ? err.message : 'Failed to remove player' });
      }
    }
  );

  socket.on(
    'room:settings',
    (payload: { roomId: string; mode: GameMode; timeLimitMinutes?: number }, ack?: AckFn) => {
      withAction(socket.id, payload.roomId, ack, (state, playerId) => {
        setGameSettings(state, playerId, payload.mode, payload.timeLimitMinutes);
      });
    }
  );

  socket.on(
    'room:select_token',
    (payload: { roomId: string; token: TokenId }, ack?: AckFn) => {
      withAction(socket.id, payload.roomId, ack, (state, playerId) => {
        selectPlayerToken(state, playerId, payload.token);
      });
    }
  );

  socket.on('game:start', (payload: { roomId: string }, ack?: AckFn) => {
    withAction(socket.id, payload.roomId, ack, (state, playerId) => {
      startGame(state, playerId);
    });
  });

  socket.on('game:roll', (payload: { roomId: string }, ack?: AckFn) => {
    withAction(socket.id, payload.roomId, ack, (state, playerId) => {
      rollDice(state, playerId);
    });
  });

  socket.on('game:pay_jail_fine', (payload: { roomId: string }, ack?: AckFn) => {
    withAction(socket.id, payload.roomId, ack, (state, playerId) => {
      payJailFine(state, playerId);
    });
  });

  socket.on('game:use_jail_card', (payload: { roomId: string }, ack?: AckFn) => {
    withAction(socket.id, payload.roomId, ack, (state, playerId) => {
      useJailCard(state, playerId);
    });
  });

  socket.on('game:buy', (payload: { roomId: string }, ack?: AckFn) => {
    withAction(socket.id, payload.roomId, ack, (state, playerId) => {
      buyProperty(state, playerId);
    });
  });

  socket.on('game:decline', (payload: { roomId: string }, ack?: AckFn) => {
    withAction(socket.id, payload.roomId, ack, (state, playerId) => {
      declineProperty(state, playerId);
    });
  });

  socket.on('game:bid', (payload: { roomId: string; amount: number }, ack?: AckFn) => {
    withAction(socket.id, payload.roomId, ack, (state, playerId) => {
      placeBid(state, playerId, payload.amount);
    });
  });

  socket.on('game:pass_auction', (payload: { roomId: string }, ack?: AckFn) => {
    withAction(socket.id, payload.roomId, ack, (state, playerId) => {
      passAuction(state, playerId);
    });
  });

  socket.on(
    'game:auction_chat',
    (payload: { roomId: string; text: string }, ack?: AckFn) => {
      withAction(socket.id, payload.roomId, ack, (state, playerId) => {
        sendAuctionChat(state, playerId, payload.text);
      });
    }
  );

  socket.on(
    'game:global_chat',
    (payload: { roomId: string; text: string }, ack?: AckFn) => {
      withAction(socket.id, payload.roomId, ack, (state, playerId) => {
        sendGlobalChat(state, playerId, payload.text);
      });
    }
  );

  socket.on('game:build', (payload: { roomId: string; spaceIndex: number }, ack?: AckFn) => {
    withAction(socket.id, payload.roomId, ack, (state, playerId) => {
      buildHouse(state, playerId, payload.spaceIndex);
    });
  });

  socket.on('game:sell_house', (payload: { roomId: string; spaceIndex: number }, ack?: AckFn) => {
    withAction(socket.id, payload.roomId, ack, (state, playerId) => {
      sellHouse(state, playerId, payload.spaceIndex);
    });
  });

  socket.on(
    'game:sell_group_buildings',
    (payload: { roomId: string; colorGroup: ColorGroup }, ack?: AckFn) => {
      withAction(socket.id, payload.roomId, ack, (state, playerId) => {
        sellAllBuildingsInGroup(state, playerId, payload.colorGroup);
      });
    }
  );

  socket.on('game:mortgage', (payload: { roomId: string; spaceIndex: number }, ack?: AckFn) => {
    withAction(socket.id, payload.roomId, ack, (state, playerId) => {
      mortgageProperty(state, playerId, payload.spaceIndex);
    });
  });

  socket.on('game:unmortgage', (payload: { roomId: string; spaceIndex: number }, ack?: AckFn) => {
    withAction(socket.id, payload.roomId, ack, (state, playerId) => {
      unmortgageProperty(state, playerId, payload.spaceIndex);
    });
  });

  socket.on(
    'game:propose_trade',
    (
      payload: {
        roomId: string;
        toPlayerId: string;
        offerCash: number;
        requestCash: number;
        offerPropertyIndices: number[];
        requestPropertyIndices: number[];
        offerJailCards: number;
        requestJailCards: number;
        initialNote?: string;
      },
      ack?: AckFn
    ) => {
      withAction(socket.id, payload.roomId, ack, (state, playerId) => {
        proposeTrade(
          state,
          playerId,
          payload.toPlayerId,
          payload.offerCash,
          payload.requestCash,
          payload.offerPropertyIndices,
          payload.requestPropertyIndices,
          payload.offerJailCards,
          payload.requestJailCards,
          payload.initialNote
        );
      });
    }
  );

  socket.on(
    'game:counter_trade',
    (
      payload: {
        roomId: string;
        tradeId: string;
        offerCash: number;
        requestCash: number;
        offerPropertyIndices: number[];
        requestPropertyIndices: number[];
        offerJailCards: number;
        requestJailCards: number;
        note?: string;
      },
      ack?: AckFn
    ) => {
      withAction(socket.id, payload.roomId, ack, (state, playerId) => {
        counterTrade(
          state,
          payload.tradeId,
          playerId,
          payload.offerCash,
          payload.requestCash,
          payload.offerPropertyIndices,
          payload.requestPropertyIndices,
          payload.offerJailCards,
          payload.requestJailCards,
          payload.note
        );
      });
    }
  );

  socket.on(
    'game:trade_chat',
    (payload: { roomId: string; tradeId: string; text: string }, ack?: AckFn) => {
      withAction(socket.id, payload.roomId, ack, (state, playerId) => {
        sendTradeChat(state, payload.tradeId, playerId, payload.text);
      });
    }
  );

  socket.on(
    'game:create_listing',
    (
      payload: {
        roomId: string;
        propertyIndices: number[];
        askingNote?: string;
        offerCash?: number;
      },
      ack?: AckFn
    ) => {
      withAction(socket.id, payload.roomId, ack, (state, playerId) => {
        createTradeListing(
          state,
          playerId,
          payload.propertyIndices,
          payload.askingNote,
          payload.offerCash ?? 0
        );
      });
    }
  );

  socket.on(
    'game:bid_listing',
    (
      payload: {
        roomId: string;
        listingId: string;
        offerCash: number;
        offerPropertyIndices: number[];
        offerJailCards: number;
        note?: string;
      },
      ack?: AckFn
    ) => {
      withAction(socket.id, payload.roomId, ack, (state, playerId) => {
        submitListingBid(
          state,
          payload.listingId,
          playerId,
          payload.offerCash,
          payload.offerPropertyIndices,
          payload.offerJailCards,
          payload.note
        );
      });
    }
  );

  socket.on(
    'game:listing_chat',
    (payload: { roomId: string; listingId: string; text: string }, ack?: AckFn) => {
      withAction(socket.id, payload.roomId, ack, (state, playerId) => {
        sendListingChat(state, payload.listingId, playerId, payload.text);
      });
    }
  );

  socket.on(
    'game:accept_listing_bid',
    (payload: { roomId: string; listingId: string; bidId: string }, ack?: AckFn) => {
      withAction(socket.id, payload.roomId, ack, (state, playerId) => {
        acceptListingBid(state, payload.listingId, playerId, payload.bidId);
      });
    }
  );

  socket.on(
    'game:cancel_listing',
    (payload: { roomId: string; listingId: string }, ack?: AckFn) => {
      withAction(socket.id, payload.roomId, ack, (state, playerId) => {
        cancelTradeListing(state, payload.listingId, playerId);
      });
    }
  );

  socket.on(
    'game:respond_trade',
    (
      payload: { roomId: string; tradeId: string; decision: 'accept' | 'decline' | 'cancel' },
      ack?: AckFn
    ) => {
      withAction(socket.id, payload.roomId, ack, (state, playerId) => {
        respondTrade(state, payload.tradeId, playerId, payload.decision);
      });
    }
  );

  socket.on(
    'game:resolve_mortgage_transfer',
    (
      payload: { roomId: string; spaceIndex: number; action: 'unmortgage_now' | 'keep_mortgaged' },
      ack?: AckFn
    ) => {
      withAction(socket.id, payload.roomId, ack, (state, playerId) => {
        resolveMortgageTransfer(state, playerId, payload.spaceIndex, payload.action);
      });
    }
  );

  socket.on('game:resolve_debt', (payload: { roomId: string }, ack?: AckFn) => {
    withAction(socket.id, payload.roomId, ack, (state, playerId) => {
      resolveDebt(state, playerId);
    });
  });

  socket.on('game:bankrupt', (payload: { roomId: string }, ack?: AckFn) => {
    withAction(socket.id, payload.roomId, ack, (state, playerId) => {
      declareBankruptcy(state, playerId);
    });
  });

  socket.on('game:surrender', (payload: { roomId: string }, ack?: AckFn) => {
    withAction(socket.id, payload.roomId, ack, (state, playerId) => {
      surrenderPlayer(state, playerId);
    });
  });

  socket.on('game:end_turn', (payload: { roomId: string }, ack?: AckFn) => {
    withAction(socket.id, payload.roomId, ack, (state, playerId) => {
      endTurn(state, playerId);
    });
  });

  socket.on('disconnect', () => {
    rooms.handleDisconnect(socket.id);
  });
});

const PORT = Number(process.env.PORT ?? 3001);
server.listen(PORT, () => {
  console.log(`Monopoly multiplayer server running on http://localhost:${PORT}`);
});
