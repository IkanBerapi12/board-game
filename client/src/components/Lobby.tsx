import React, { useState } from 'react';
import { Copy, Check, Bot, Play, Users, Trash2, MessageCircle } from 'lucide-react';
import { TOKENS } from '@shared/board';
import { GameMode, GameState, TokenId } from '@shared/types';
import { emitAction } from '../socket';
import { GlobalChatBox } from './GlobalChatBox';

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
  const [mode, setMode] = useState<GameMode>('standard');
  const [timeLimitMinutes, setTimeLimitMinutes] = useState(30);
  const [busy, setBusy] = useState(false);
  const [copied, setCopied] = useState(false);

  const handleCreate = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!name.trim()) return onError('Masukkan namamu terlebih dahulu');
    setBusy(true);
    try {
      const res = await emitAction<{
        ok: boolean;
        roomId: string;
        playerId: string;
        state: GameState;
      }>('room:create', {
        playerName: name.trim(),
        mode,
        timeLimitMinutes,
      });
      onSessionReady(res.roomId, res.playerId, res.state);
    } catch (err) {
      onError(err instanceof Error ? err.message : 'Gagal membuat room');
    } finally {
      setBusy(false);
    }
  };

  const handleJoin = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!name.trim()) return onError('Masukkan namamu terlebih dahulu');
    if (!joinCode.trim()) return onError('Masukkan kode room');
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
      });
      onSessionReady(res.roomId, res.playerId, res.state);
    } catch (err) {
      onError(err instanceof Error ? err.message : 'Gagal bergabung ke room');
    } finally {
      setBusy(false);
    }
  };

  const copyInvite = () => {
    if (!gameState) return;
    const url = `${window.location.origin}${window.location.pathname}?room=${gameState.roomId}`;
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
              <h2 style={{ margin: 0 }}>
                Kode Room:{' '}
                <span style={{ color: '#38bdf8', letterSpacing: 2 }}>{gameState.roomId}</span>
              </h2>
              <p style={{ margin: '4px 0 0', color: '#94a3b8', fontSize: '0.88rem' }}>
                Bagikan kode atau link undangan ini agar teman bisa bergabung lewat browser.
              </p>
            </div>
            <button className="btn btn-ghost" onClick={copyInvite}>
              {copied ? <Check size={16} /> : <Copy size={16} />}
              {copied ? 'Link Disalin!' : 'Salin Link Undangan'}
            </button>
          </div>

          <hr style={{ borderColor: '#233252', margin: '18px 0' }} />

          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 10 }}>
            <h3 style={{ margin: 0, display: 'flex', alignItems: 'center', gap: 8 }}>
              <Users size={18} /> Pemain ({gameState.players.length}/8)
            </h3>
            {isHost && (
              <button
                className="btn btn-ghost btn-sm"
                disabled={gameState.players.length >= 8}
                onClick={() => emitAction('room:add_bot', { roomId: gameState.roomId }).catch((e) => onError(e.message))}
              >
                <Bot size={15} /> Tambah AI Bot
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
                        {p.name} {p.id === playerId && <span style={{ color: '#38bdf8' }}>(Kamu)</span>}
                      </div>
                      <div style={{ fontSize: '0.75rem', color: '#94a3b8' }}>
                        {token?.name} • {p.id === gameState.hostId ? 'Host' : p.isBot ? 'AI Bot' : 'Pemain'}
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
            <label>Pilih Bidakmu (eksklusif per pemain)</label>
            <div className="token-grid">
              {TOKENS.map((t) => {
                const usedBy = gameState.players.find((p) => p.token === t.id);
                const isMine = usedBy?.id === playerId;
                const isTaken = Boolean(usedBy && !isMine);
                return (
                  <button
                    key={t.id}
                    type="button"
                    disabled={isTaken}
                    className={`token-chip ${isMine ? 'selected' : ''} ${isTaken ? 'taken' : ''}`}
                    onClick={() => {
                      if (!isMine && !isTaken) {
                        emitAction('room:select_token', {
                          roomId: gameState.roomId,
                          token: t.id,
                        }).catch((err) => onError(err.message));
                      }
                    }}
                  >
                    <span style={{ fontSize: '1.35rem' }}>{t.emoji}</span>
                    <span style={{ fontWeight: 700 }}>{t.name}</span>
                    <span
                      style={{
                        fontSize: '0.66rem',
                        color: isMine ? '#38bdf8' : isTaken ? '#94a3b8' : '#4ade80',
                      }}
                    >
                      {isMine ? 'Dipilih' : isTaken ? usedBy!.name : 'Tersedia'}
                    </span>
                  </button>
                );
              })}
            </div>
          </div>

          <div className="form-group">
            <label>Mode Peraturan Permainan</label>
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
              <option value="standard">Standar Klasik (Pemain terakhir bertahan menang)</option>
              <option value="short">Permainan Singkat (2 properti awal, 3 rumah/hotel, berakhir saat bangkrut ke-2)</option>
              <option value="time_limit">Batas Waktu (2 properti awal, pemain terkaya saat waktu habis menang)</option>
            </select>
          </div>

          {gameState.mode === 'time_limit' && (
            <div className="form-group">
              <label>Durasi Waktu (Menit)</label>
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
              <Play size={18} /> Mulai Permainan ({gameState.players.length}/8 Pemain)
            </button>
          ) : (
            <p style={{ textAlign: 'center', color: '#94a3b8', margin: 0 }}>
              Menunggu host memulai permainan...
            </p>
          )}

          <hr style={{ borderColor: '#233252', margin: '18px 0 14px' }} />
          <div>
            <h3 style={{ margin: '0 0 8px', fontSize: '0.95rem', display: 'flex', alignItems: 'center', gap: 6 }}>
              <MessageCircle size={16} color="#38bdf8" /> Room Chat Global
            </h3>
            <GlobalChatBox
              gameState={gameState}
              myPlayerId={playerId}
              onError={onError}
              height={145}
            />
          </div>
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
        <h1>Game Papan Jual-Beli Properti Multiplayer</h1>
        <p style={{ color: '#94a3b8', maxWidth: 640, margin: '0 auto' }}>
          Main Monopoly klasik 2–8 pemain secara online dengan lelang terbuka, trade antar pemain, sistem gadai, 32 rumah &amp; 12 hotel, kartu Kesempatan &amp; Dana Umum, serta AI bot opsional.
        </p>
      </div>

      <div className="panel-card" style={{ marginBottom: 20 }}>
        <div className="form-group" style={{ marginBottom: 0 }}>
          <label>Nama Pemain</label>
          <input
            className="input"
            placeholder="cth. Alex"
            maxLength={24}
            value={name}
            onChange={(e) => setName(e.target.value)}
          />
        </div>
      </div>

      <div className="lobby-grid">
        <form className="panel-card" onSubmit={handleCreate}>
          <h2>Buat Room Baru</h2>
          <div className="form-group">
            <label>Mode Permainan</label>
            <select
              className="select"
              value={mode}
              onChange={(e) => setMode(e.target.value as GameMode)}
            >
              <option value="standard">Aturan Standar (Klasik)</option>
              <option value="short">Permainan Singkat (Cepat)</option>
              <option value="time_limit">Mode Batas Waktu</option>
            </select>
          </div>
          {mode === 'time_limit' && (
            <div className="form-group">
              <label>Durasi (menit)</label>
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
            Buat Room &amp; Dapatkan Kode
          </button>
        </form>

        <form className="panel-card" onSubmit={handleJoin}>
          <h2>Gabung ke Room</h2>
          <div className="form-group">
            <label>Kode Room</label>
            <input
              className="input"
              placeholder="cth. AB12C"
              value={joinCode}
              onChange={(e) => setJoinCode(e.target.value.toUpperCase())}
              style={{ textTransform: 'uppercase', letterSpacing: 2, fontWeight: 700 }}
            />
          </div>
          <button className="btn btn-success" type="submit" disabled={busy} style={{ width: '100%' }}>
            Gabung Room
          </button>
        </form>
      </div>
    </div>
  );
};
