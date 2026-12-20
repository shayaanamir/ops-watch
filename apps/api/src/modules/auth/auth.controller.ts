import type { AuthResponse } from '@opswatch/shared';
import type { Request, RequestHandler, Response } from 'express';
import { currentUser } from '../../middleware/authenticate';
import { disconnectUser } from '../../realtime/emitter';
import { toAuthUser } from '../users/user.model';
import { getUser } from '../users/users.service';
import * as authService from './auth.service';
import { clearRefreshCookieOptions, REFRESH_COOKIE, refreshCookieOptions } from './tokens';

function clientInfo(req: Request): authService.ClientInfo {
  return { userAgent: req.get('user-agent')?.slice(0, 300), ip: req.ip };
}

function sendSession(res: Response, session: authService.Session, status = 200): void {
  res.cookie(REFRESH_COOKIE, session.refreshToken, refreshCookieOptions());
  const body: AuthResponse = { accessToken: session.accessToken, user: toAuthUser(session.user) };
  res.status(status).json(body);
}

function refreshCookie(req: Request): string | undefined {
  const value: unknown = req.cookies?.[REFRESH_COOKIE];
  return typeof value === 'string' ? value : undefined;
}

export const register: RequestHandler = async (req, res) => {
  sendSession(res, await authService.register(req.body, clientInfo(req)), 201);
};

export const login: RequestHandler = async (req, res) => {
  sendSession(res, await authService.login(req.body, clientInfo(req)));
};

export const refresh: RequestHandler = async (req, res) => {
  try {
    sendSession(res, await authService.refresh(refreshCookie(req), clientInfo(req)));
  } catch (err) {
    // A refused cookie is useless; remove it so the browser stops sending it.
    res.clearCookie(REFRESH_COOKIE, clearRefreshCookieOptions());
    throw err;
  }
};

export const logout: RequestHandler = async (req, res) => {
  const userId = await authService.logout(refreshCookie(req));
  // Sockets authenticated with this user's access token would otherwise stay open until
  // it expires. Other tabs of the same user are closed too; they reconnect if still signed in.
  if (userId) disconnectUser(userId);
  res.clearCookie(REFRESH_COOKIE, clearRefreshCookieOptions());
  res.status(204).end();
};

export const me: RequestHandler = async (req, res) => {
  res.json({ user: toAuthUser(await getUser(currentUser(req).id)) });
};
