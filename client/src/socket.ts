import { io, Socket } from 'socket.io-client';

export const socket: Socket = io({
  autoConnect: true,
  transports: ['websocket', 'polling'],
});

export interface ActionAck {
  ok: boolean;
  error?: string;
  [key: string]: unknown;
}

export function emitAction<T = ActionAck>(
  event: string,
  payload: Record<string, unknown>
): Promise<T> {
  return new Promise((resolve, reject) => {
    socket.emit(event, payload, (res: ActionAck) => {
      if (!res || !res.ok) {
        reject(new Error(res?.error || 'Request failed'));
      } else {
        resolve(res as T);
      }
    });
  });
}
