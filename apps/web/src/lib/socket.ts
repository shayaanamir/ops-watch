import { io, type Socket } from 'socket.io-client';
import { apiClient } from './api';
import { API_URL } from './config';
import { tokenStore } from './tokenStore';

/**
 * Opens the live-updates connection to the API. The access token is read on every
 * (re)connect, so reconnecting after a token refresh uses the new one. If the server
 * refuses the token (it expired while offline), the token is refreshed once and the
 * connection retried; a second refusal gives up until the next sign-in.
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
