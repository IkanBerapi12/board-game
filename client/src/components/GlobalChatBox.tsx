import React, { useEffect, useRef, useState } from 'react';
import { Send } from 'lucide-react';
import { GameState } from '@shared/types';
import { emitAction } from '../socket';

interface GlobalChatBoxProps {
  gameState: GameState;
  myPlayerId: string | null;
  onError: (msg: string) => void;
  height?: number;
}

export const GlobalChatBox: React.FC<GlobalChatBoxProps> = ({
  gameState,
  myPlayerId,
  onError,
  height = 175,
}) => {
  const [text, setText] = useState('');
  const endRef = useRef<HTMLDivElement | null>(null);
  const messages = gameState.globalChat ?? [];
  const me = gameState.players.find((p) => p.id === myPlayerId);

  useEffect(() => {
    endRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [messages.length]);

  const send = (e: React.FormEvent) => {
    e.preventDefault();
    const clean = text.trim();
    if (!clean) return;
    emitAction('game:global_chat', { roomId: gameState.roomId, text: clean })
      .then(() => setText(''))
      .catch((err) => onError(err.message));
  };

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
      <div
        style={{
          height,
          overflowY: 'auto',
          display: 'flex',
          flexDirection: 'column',
          gap: 6,
          background: '#0b1222',
          border: '1px solid #1e293b',
          borderRadius: 10,
          padding: 8,
        }}
      >
        {messages.map((msg) => {
          const isSystem = msg.kind === 'system';
          const isMine = msg.senderId === myPlayerId && !isSystem;
          const senderPlayer = !isSystem
            ? gameState.players.find((p) => p.id === msg.senderId)
            : null;
          return (
            <div
              key={msg.id}
              style={{
                alignSelf: isSystem ? 'stretch' : isMine ? 'flex-end' : 'flex-start',
                maxWidth: isSystem ? '100%' : '88%',
                background: isSystem
                  ? 'rgba(56, 189, 248, 0.1)'
                  : isMine
                    ? '#1d4ed8'
                    : '#1e293b',
                border: isSystem ? '1px solid rgba(56, 189, 248, 0.22)' : 'none',
                color: isSystem ? '#bae6fd' : '#f8fafc',
                padding: isSystem ? '5px 8px' : '6px 9px',
                borderRadius: 9,
                fontSize: '0.8rem',
              }}
            >
              {!isSystem && (
                <div
                  style={{
                    fontSize: '0.7rem',
                    color: isMine ? '#bfdbfe' : senderPlayer?.color ?? '#94a3b8',
                    fontWeight: 700,
                    marginBottom: 2,
                  }}
                >
                  {msg.senderName}
                  {senderPlayer?.bankrupt ? ' 💀' : ''}
                </div>
              )}
              <div>{msg.text}</div>
            </div>
          );
        })}
        <div ref={endRef} />
      </div>

      <form onSubmit={send} style={{ display: 'flex', gap: 6 }}>
        <input
          type="text"
          className="input"
          style={{ flex: 1, fontSize: '0.84rem', padding: '7px 10px' }}
          placeholder={me ? 'Ketik pesan ke seluruh pemain...' : 'Bergabung untuk mengirim chat'}
          disabled={!me}
          maxLength={240}
          value={text}
          onChange={(e) => setText(e.target.value)}
        />
        <button
          type="submit"
          className="btn btn-primary btn-sm"
          disabled={!me || !text.trim()}
          aria-label="Kirim chat global"
        >
          <Send size={14} />
        </button>
      </form>
    </div>
  );
};
