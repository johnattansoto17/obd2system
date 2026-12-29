import { randomBytes, scryptSync, timingSafeEqual } from 'node:crypto';
import { mkdirSync } from 'node:fs';
import { dirname } from 'node:path';
import { DatabaseSync } from 'node:sqlite';

export type UserRole = 'admin' | 'taller';

export interface PublicUser {
  id: string;
  email: string;
  name: string;
  role: UserRole;
  createdAt: number;
}

interface UserRow {
  id: string;
  email: string;
  name: string;
  role: UserRole;
  password_hash: string;
  created_at: number;
}

const SESSION_TTL_MS = 30 * 24 * 60 * 60 * 1000; // 30 días

/**
 * Repositorio SQLite de usuarios y sesiones para OBDSYSTEM.
 * Usa `node:crypto` (`scryptSync` + salt aleatorio + `timingSafeEqual`)
 * sin dependencias externas.
 */
export class AuthRepository {
  private readonly db: DatabaseSync;

  constructor(dbFilePath: string) {
    mkdirSync(dirname(dbFilePath), { recursive: true });
    this.db = new DatabaseSync(dbFilePath);
    this.db.exec('PRAGMA journal_mode = WAL;');
    this.db.exec('PRAGMA busy_timeout = 5000;');
    this.db.exec('PRAGMA foreign_keys = ON;');
    this.initSchema();
  }

  public close(): void {
    this.db.close();
  }

  public countUsers(): number {
    const row = this.db.prepare('SELECT COUNT(*) AS total FROM users').get() as
      | { total: number }
      | undefined;
    return Number(row?.total ?? 0);
  }

  public findByEmail(email: string): PublicUser | null {
    const norm = normalizeEmail(email);
    const row = this.db
      .prepare('SELECT id, email, name, role, created_at FROM users WHERE email = ? LIMIT 1')
      .get(norm) as Omit<UserRow, 'password_hash'> | undefined;
    return row ? toPublicUser(row) : null;
  }

  public createUser(input: {
    email: string;
    name: string;
    password: string;
    role?: UserRole;
  }): PublicUser {
    const email = normalizeEmail(input.email);
    const name = input.name.trim();
    const role: UserRole = input.role ?? 'taller';

    if (!email || !email.includes('@')) {
      throw new Error('Ingresa un correo válido.');
    }
    if (name.length < 2) {
      throw new Error('Ingresa un nombre válido (mínimo 2 caracteres).');
    }
    if (input.password.length < 6) {
      throw new Error('La contraseña debe tener al menos 6 caracteres.');
    }

    const existing = this.findByEmail(email);
    if (existing) {
      throw new Error('Ya existe una cuenta registrada con ese correo.');
    }

    const id = `usr_${Date.now()}_${randomBytes(4).toString('hex')}`;
    const createdAt = Date.now();
    const passwordHash = hashPassword(input.password);

    this.db
      .prepare(
        `INSERT INTO users (id, email, name, role, password_hash, created_at)
         VALUES (?, ?, ?, ?, ?, ?)`
      )
      .run(id, email, name, role, passwordHash, createdAt);

    return { id, email, name, role, createdAt };
  }

  public verifyCredentials(email: string, password: string): PublicUser | null {
    const norm = normalizeEmail(email);
    const row = this.db
      .prepare(
        'SELECT id, email, name, role, password_hash, created_at FROM users WHERE email = ? LIMIT 1'
      )
      .get(norm) as UserRow | undefined;
    if (!row) return null;

    if (!verifyPassword(password, row.password_hash)) {
      return null;
    }

    return toPublicUser(row);
  }

  public createSession(userId: string): { token: string; expiresAt: number } {
    const token = randomBytes(32).toString('hex');
    const createdAt = Date.now();
    const expiresAt = createdAt + SESSION_TTL_MS;

    this.db
      .prepare(
        `INSERT INTO sessions (token, user_id, expires_at, created_at)
         VALUES (?, ?, ?, ?)`
      )
      .run(token, userId, expiresAt, createdAt);

    return { token, expiresAt };
  }

  public getUserByToken(token: string): PublicUser | null {
    if (!token) return null;
    const now = Date.now();
    const row = this.db
      .prepare(
        `SELECT u.id, u.email, u.name, u.role, u.created_at, s.expires_at
         FROM sessions s
         INNER JOIN users u ON u.id = s.user_id
         WHERE s.token = ?
         LIMIT 1`
      )
      .get(token) as (Omit<UserRow, 'password_hash'> & { expires_at: number }) | undefined;

    if (!row) return null;
    if (row.expires_at <= now) {
      this.deleteSession(token);
      return null;
    }

    return toPublicUser(row);
  }

  public deleteSession(token: string): void {
    if (!token) return;
    this.db.prepare('DELETE FROM sessions WHERE token = ?').run(token);
  }

  private initSchema(): void {
    this.db.exec(`
      CREATE TABLE IF NOT EXISTS users (
        id TEXT PRIMARY KEY,
        email TEXT UNIQUE NOT NULL,
        name TEXT NOT NULL,
        role TEXT NOT NULL,
        password_hash TEXT NOT NULL,
        created_at INTEGER NOT NULL
      );

      CREATE TABLE IF NOT EXISTS sessions (
        token TEXT PRIMARY KEY,
        user_id TEXT NOT NULL,
        expires_at INTEGER NOT NULL,
        created_at INTEGER NOT NULL,
        FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
      );

      CREATE INDEX IF NOT EXISTS idx_sessions_user ON sessions (user_id);
      CREATE INDEX IF NOT EXISTS idx_sessions_expires ON sessions (expires_at);
    `);
  }
}

function normalizeEmail(raw: string): string {
  return raw.trim().toLowerCase();
}

function hashPassword(password: string): string {
  const salt = randomBytes(16).toString('hex');
  const derived = scryptSync(password, salt, 64).toString('hex');
  return `${salt}:${derived}`;
}

function verifyPassword(password: string, stored: string): boolean {
  const parts = stored.split(':');
  if (parts.length !== 2) return false;
  const [salt, hashHex] = parts;
  if (!salt || !hashHex) return false;

  const derived = scryptSync(password, salt, 64);
  const expected = Buffer.from(hashHex, 'hex');
  if (derived.length !== expected.length) return false;
  return timingSafeEqual(derived, expected);
}

function toPublicUser(row: Omit<UserRow, 'password_hash'>): PublicUser {
  return {
    id: row.id,
    email: row.email,
    name: row.name,
    role: row.role,
    createdAt: row.created_at,
  };
}
