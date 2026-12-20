import { io, type Socket } from 'socket.io-client';
import { apiClient } from './api';
import { API_URL } from './config';
import { tokenStore } from './tokenStore';

/**
 * Opens the live-updates connection to the API. The access token is read on every
 * (re)connect, so reconnecting after a token refresh uses the new one. If the server
 * refuses the token (it expired while offline), the token is refreshed once and the
 * connection retried; a second refusal gives up until the next sign-in. The same happens
 * when the server closes the connection.
 */
export function createSocket(): Socket {
  const socket = io(API_URL, {
    auth: (cb) => cb({ token: tokenStore.get() }),
    transports: ['websocket', 'polling'],
    autoConnect: false,
  });

  let retriedAuth = false;
  socket.on('connect', () => {
    retriedAuth = false;
  });
  // The server closes a connection when the token that opened it expires, and on logout or
  // deactivation; socket.io never reconnects by itself after that. Refreshing tells the
  // cases apart: it only succeeds while the session is still good.
  socket.on('disconnect', (reason) => {
    if (reason !== 'io server disconnect') return;
    apiClient
      .refreshAccessToken()
      .then(() => socket.connect())
      .catch(() => {
        // Signed out or deactivated: stay disconnected.
      });
  });
  socket.on('connect_error', (err) => {
    // Only auth failures stop socket.io from retrying by itself.
    if (socket.active || err.message !== 'UNAUTHORIZED' || retriedAuth) return;
    retriedAuth = true;
    apiClient
      .refreshAccessToken()
      .then(() => socket.connect())
      .catch(() => {
        // The session is over; the next API call will send the user to sign in.
      });
  });

  socket.connect();
  return socket;
}
