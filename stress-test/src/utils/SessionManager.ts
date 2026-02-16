import { v4 as uuidv4 } from 'uuid';

export interface SessionData {
  sessionId: string;
  userId: string;
  createdAt: Date;
  expiresAt: Date;
  ipAddress?: string;
  userAgent?: string;
  data?: Record<string, any>;
}

export class SessionManager {
  private static sessions: Map<string, SessionData> = new Map();
  private static userSessions: Map<string, Set<string>> = new Map();
  private static readonly SESSION_DURATION = 7 * 24 * 60 * 60 * 1000; // 7 days

  static createSession(
    userId: string,
    ipAddress?: string,
    userAgent?: string,
    data?: Record<string, any>
  ): SessionData {
    const sessionId = uuidv4();
    const now = new Date();
    const expiresAt = new Date(now.getTime() + SessionManager.SESSION_DURATION);

    const sessionData: SessionData = {
      sessionId,
      userId,
      createdAt: now,
      expiresAt,
      ipAddress,
      userAgent,
      data,
    };

    SessionManager.sessions.set(sessionId, sessionData);

    if (!SessionManager.userSessions.has(userId)) {
      SessionManager.userSessions.set(userId, new Set());
    }
    SessionManager.userSessions.get(userId)!.add(sessionId);

    return sessionData;
  }

  static getSession(sessionId: string): SessionData | null {
    const session = SessionManager.sessions.get(sessionId);
    if (!session) {
      return null;
    }

    if (session.expiresAt < new Date()) {
      SessionManager.deleteSession(sessionId);
      return null;
    }

    return session;
  }

  static updateSession(sessionId: string, data: Partial<SessionData>): boolean {
    const session = SessionManager.sessions.get(sessionId);
    if (!session) {
      return false;
    }

    SessionManager.sessions.set(sessionId, { ...session, ...data });
    return true;
  }

  static deleteSession(sessionId: string): boolean {
    const session = SessionManager.sessions.get(sessionId);
    if (!session) {
      return false;
    }

    SessionManager.sessions.delete(sessionId);

    const userSessions = SessionManager.userSessions.get(session.userId);
    if (userSessions) {
      userSessions.delete(sessionId);
      if (userSessions.size === 0) {
        SessionManager.userSessions.delete(session.userId);
      }
    }

    return true;
  }

  static deleteAllUserSessions(userId: string): number {
    const userSessions = SessionManager.userSessions.get(userId);
    if (!userSessions) {
      return 0;
    }

    let deleted = 0;
    for (const sessionId of userSessions) {
      if (SessionManager.deleteSession(sessionId)) {
        deleted++;
      }
    }

    return deleted;
  }

  static getUserSessions(userId: string): SessionData[] {
    const userSessionIds = SessionManager.userSessions.get(userId);
    if (!userSessionIds) {
      return [];
    }

    const sessions: SessionData[] = [];
    for (const sessionId of userSessionIds) {
      const session = SessionManager.getSession(sessionId);
      if (session) {
        sessions.push(session);
      }
    }

    return sessions;
  }

  static cleanExpiredSessions(): number {
    const now = new Date();
    let cleaned = 0;

    for (const [sessionId, session] of SessionManager.sessions.entries()) {
      if (session.expiresAt < now) {
        if (SessionManager.deleteSession(sessionId)) {
          cleaned++;
        }
      }
    }

    return cleaned;
  }

  static getActiveSessionCount(): number {
    return SessionManager.sessions.size;
  }

  static getActiveUserCount(): number {
    return SessionManager.userSessions.size;
  }
}
