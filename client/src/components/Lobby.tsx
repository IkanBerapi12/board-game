import React, { useState } from 'react';
import { Copy, Check, Bot, Play, Users, Trash2 } from 'lucide-react';
import { TOKENS } from '@shared/board';
import { GameMode, GameState, TokenId } from '@shared/types';
import { emitAction } from '../socket';

interface LobbyProps {
  gameState: GameState | null;
  playerId: string | null;
  initialRoomCode: string;
  onSessionReady: (roomId: string, playerId: string, state: GameState) => void;
  onError: (msg: string) => void;
}

export const Lobby: React.FC<LobbyProps> = ({
  gameState,
  playerId,
  initialRoomCode,
  onSessionReady,
  onError,
}) => {
  const [name, setName] = useState('');
  const [joinCode, setJoinCode] = useState(initialRoomCode);
  const [selectedToken, setSelectedToken] = useState<TokenId>('car');
  const [mode, setMode] = useState<GameMode>('standard');
  const [timeLimitMinutes, setTimeLimitMinutes] = useState(30);
  const [busy, setBusy] = useState(false);
  const [copied, setCopied] = useState(false);

  const handleCreate = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!name.trim()) return onError('Enter your name first');
    setBusy(true);
    try {
      const res = await emitAction<{
        ok: boolean;
        roomId: string;
        playerId: string;
        state: GameState;
      }>('room:create', {
        playerName: name.trim(),
        token: selectedToken,
        mode,
        timeLimitMinutes,
      });
      onSessionReady(res.roomId, res.playerId, res.state);
    } catch (err) {
      onError(err instanceof Error ? err.message : 'Failed to create room');
    } finally {
      setBusy(false);
    }
  };

  const handleJoin = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!name.trim()) return onError('Enter your name first');
    if (!joinCode.trim()) return onError('Enter a room code');
    setBusy(true);
    try {
      const res = await emitAction<{
        ok: boolean;
        roomId: string;
        playerId: string;
        state: GameState;
      }>('room:join', {
        roomId: joinCode.trim().toUpperCase(),
        playerName: name.trim(),
        token: selectedToken,
      });
      onSessionReady(res.roomId, res.playerId, res.state);
    } catch (err) {
      onError(err instanceof Error ? err.message : 'Failed to join room');
    } finally {
      setBusy(false);
    }
  };

  const copyInvite = () => {
    if (!gameState) return;
    const url = `${window.location.origin}?room=${gameState.roomId}`;
    navigator.clipboard.writeText(url).then(() => {
      setCopied(true);
      setTimeout(() => setCopied(false), 1800);
    });
  };

  if (gameState && gameState.phase === 'lobby') {
    const isHost = gameState.hostId === playerId;
    return (
      <div className="lobby-wrap">
        <div className="panel-card" style={{ maxWidth: 680, margin: '0 auto' }}>
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: 12 }}>
            <div>
              <h2 style={{ margin: 0 }}>Room Code: <span style={{ color: '#38bdf8', letterSpacing: 2 }}>{gameState.roomId}</span></h2>
              <p style={{ margin: '4px 0 0', color: '#94a3b8', fontSize: '0.88rem' }}>
                Share this code or invite link so friends can join on any browser.
              </p>
            </div>
            <button className="btn btn-ghost" onClick={copyInvite}>
              {copied ? <Check size={16} /> : <Copy size={16} />}
              {copied ? 'Link Copied!' : 'Copy Invite Link'}
            </button>
          </div>

          <hr style={{ borderColor: '#233252', margin: '18px 0' }} />

          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 10 }}>
            <h3 style={{ margin: 0, display: 'flex', alignItems: 'center', gap: 8 }}>
              <Users size={18} /> Players ({gameState.players.length}/8)
            </h3>
            {isHost && (
              <button
                className="btn btn-ghost btn-sm"
                disabled={gameState.players.length >= 8}
                onClick={() => emitAction('room:add_bot', { roomId: gameState.roomId }).catch((e) => onError(e.message))}
              >
                <Bot size={15} /> Add AI Bot
              </button>
            )}
          </div>

          <div style={{ display: 'grid', gap: 8, marginBottom: 18 }}>
            {gameState.players.map((p) => {
              const token = TOKENS.find((t) => t.id === p.token);
              return (
                <div key={p.id} className="player-row" style={{ marginBottom: 0 }}>
                  <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
                    <span
                      style={{
                        width: 32,
                        height: 32,
                        borderRadius: '50%',
                        background: p.color,
                        display: 'inline-flex',
                        alignItems: 'center',
                        justifyContent: 'center',
                        fontSize: '1.1rem',
                      }}
                    >
                      {token?.emoji}
                    </span>
                    <div>
                      <div style={{ fontWeight: 700 }}>
                        {p.name} {p.id === playerId && <span style={{ color: '#38bdf8' }}>(You)</span>}
                      </div>
                      <div style={{ fontSize: '0.75rem', color: '#94a3b8' }}>
                        {token?.name} • {p.id === gameState.hostId ? 'Host' : p.isBot ? 'AI Bot' : 'Player'}
                      </div>
                    </div>
                  </div>
                  {isHost && p.id !== playerId && (
                    <button
                      className="btn btn-ghost btn-sm"
                      onClick={() =>
                        emitAction('room:remove_player', {
                          roomId: gameState.roomId,
                          targetPlayerId: p.id,
                        }).catch((e) => onError(e.message))
                      }
                    >
                      <Trash2 size={14} />
                    </button>
                  )}
                </div>
              );
            })}
          </div>

          <div className="form-group">
            <label>Game Ruleset</label>
            <select
              className="select"
              disabled={!isHost}
              value={gameState.mode}
              onChange={(e) =>
                emitAction('room:settings', {
                  roomId: gameState.roomId,
                  mode: e.target.value,
                  timeLimitMinutes: gameState.timeLimitMinutes,
                }).catch((err) => onError(err.message))
              }
            >
              <option value="standard">Standard Monopoly (Last player standing wins)</option>
              <option value="short">Short Game (2 deeds dealt at start, 3 houses/hotel, ends on 2nd bankruptcy)</option>
              <option value="time_limit">Time Limit Game (2 deeds dealt at start, richest player at timer end wins)</option>
            </select>
          </div>

          {gameState.mode === 'time_limit' && (
            <div className="form-group">
              <label>Time Limit (Minutes)</label>
              <input
                type="number"
                className="input"
                min={5}
                max={180}
                disabled={!isHost}
                value={gameState.timeLimitMinutes}
                onChange={(e) =>
                  emitAction('room:settings', {
                    roomId: gameState.roomId,
                    mode: gameState.mode,
                    timeLimitMinutes: Number(e.target.value),
                  }).catch((err) => onError(err.message))
                }
              />
            </div>
          )}

          {isHost ? (
            <button
              className="btn btn-success"
              style={{ width: '100%', padding: '12px 16px', fontSize: '1rem' }}
              disabled={gameState.players.length < 2}
              onClick={() =>
                emitAction('game:start', { roomId: gameState.roomId }).catch((e) => onError(e.message))
              }
            >
              <Play size={18} /> Start Game ({gameState.players.length}/8 Players)
            </button>
          ) : (
            <p style={{ textAlign: 'center', color: '#94a3b8', margin: 0 }}>
              Waiting for the host to start the game...
            </p>
          )}
        </div>
      </div>
    );
  }

  return (
    <div className="lobby-wrap">
      <div className="lobby-hero">
        <div className="brand-logo" style={{ display: 'inline-block', fontSize: '2rem', marginBottom: 10 }}>
          MONOPOLY
        </div>
        <h1>Multiplayer Property Trading Game</h1>
        <p style={{ color: '#94a3b8', maxWidth: 640, margin: '0 auto' }}>
          Play classic 2–8 player Monopoly online with live auctions, trading, mortgages, 32 houses &amp; 12 hotels, Chance &amp; Community Chest decks, and optional AI bots.
        </p>
      </div>

      <div className="panel-card" style={{ marginBottom: 20 }}>
        <div className="form-group">
          <label>Your Player Name</label>
          <input
            className="input"
            placeholder="e.g. Zhafran"
            maxLength={24}
            value={name}
            onChange={(e) => setName(e.target.value)}
          />
        </div>

        <div className="form-group" style={{ marginBottom: 0 }}>
          <label>Choose Your Playing Token</label>
          <div className="token-grid">
            {TOKENS.map((t) => (
              <button
                key={t.id}
                type="button"
                className={`token-chip ${selectedToken === t.id ? 'selected' : ''}`}
                onClick={() => setSelectedToken(t.id)}
              >
                <span style={{ fontSize: '1.35rem' }}>{t.emoji}</span>
                <span>{t.name}</span>
              </button>
            ))}
          </div>
        </div>
      </div>

      <div className="lobby-grid">
        <form className="panel-card" onSubmit={handleCreate}>
          <h2>Create New Room</h2>
          <div className="form-group">
            <label>Game Mode</label>
            <select
              className="select"
              value={mode}
              onChange={(e) => setMode(e.target.value as GameMode)}
            >
              <option value="standard">Standard Rules (Classic)</option>
              <option value="short">Short Game (Fast Rules)</option>
              <option value="time_limit">Time Limit Game</option>
            </select>
          </div>
          {mode === 'time_limit' && (
            <div className="form-group">
              <label>Duration (minutes)</label>
              <input
                type="number"
                className="input"
                min={5}
                max={180}
                value={timeLimitMinutes}
                onChange={(e) => setTimeLimitMinutes(Number(e.target.value))}
              />
            </div>
          )}
          <button className="btn btn-primary" type="submit" disabled={busy} style={{ width: '100%' }}>
            Create Room &amp; Get Code
          </button>
        </form>

        <form className="panel-card" onSubmit={handleJoin}>
          <h2>Join Existing Room</h2>
          <div className="form-group">
            <label>Room Code</label>
            <input
              className="input"
              placeholder="e.g. AB12C"
              value={joinCode}
              onChange={(e) => setJoinCode(e.target.value.toUpperCase())}
              style={{ textTransform: 'uppercase', letterSpacing: 2, fontWeight: 700 }}
            />
          </div>
          <button className="btn btn-success" type="submit" disabled={busy} style={{ width: '100%' }}>
            Join Room
          </button>
        </form>
      </div>
    </div>
  );
};
