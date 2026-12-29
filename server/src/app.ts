import { createServer } from 'node:http';
import type { IncomingMessage, Server, ServerResponse } from 'node:http';
import { readFile, stat } from 'node:fs/promises';
import { extname, join, normalize, resolve } from 'node:path';
import type {
  AddMaintenanceActionInput,
  ScanHistoryEntry,
  ScanHistoryFilter,
} from '../../src/services/ScanHistoryService';
import {
  formatReportAsHtml,
  formatReportAsText,
} from '../../src/services/WorkshopReportService';
import type { UrgencyLevel } from '../../src/types/obd';
import type { AuthRepository, PublicUser } from './authRepository';
import type { ScanRepository } from './repository';
import type { VehicleInfoService } from './vehicleInfoService';

export interface ObdServerOptions {
  repository: ScanRepository;
  /** Repositorio SQLite opcional de usuarios y sesiones */
  authRepository?: AuthRepository | null;
  /** Servicio opcional de decodificación VIN + Recalls NHTSA con caché SQLite */
  vehicleInfoService?: VehicleInfoService | null;
  /** Permite registro público cuando ya existe al menos un usuario (por defecto false) */
  allowPublicRegister?: boolean;
  /** Carpeta con el build estático de Expo Web (`npx expo export --platform web`) */
  webDistDir?: string | null;
  /** Clave API opcional para proteger escritura/lectura en `/api/*` */
  apiKey?: string | null;
  /** Origen CORS permitido (por defecto `*`) */
  corsOrigin?: string;
}

const SESSION_COOKIE_NAME = 'obd_session';

const MIME_TYPES: Record<string, string> = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'application/javascript; charset=utf-8',
  '.mjs': 'application/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.ico': 'image/x-icon',
  '.woff': 'font/woff',
  '.woff2': 'font/woff2',
  '.ttf': 'font/ttf',
  '.map': 'application/json; charset=utf-8',
};

const MAX_BODY_BYTES = 1_048_576; // 1 MB

/**
 * Crea el servidor HTTP de OBDSYSTEM para VPS:
 * - API REST (`/api/health`, `/api/scans`, `/api/scans/:id`, `/api/scans/:id/actions`, `/api/reports/:id`)
 * - Vista pública compartible de Reporte de Taller (`/r/:id`)
 * - Hosting estático del build Expo Web (`dist-web/`) con fallback SPA
 */
export function createObdVpsServer(options: ObdServerOptions): Server {
  const { repository, authRepository, vehicleInfoService, webDistDir, apiKey } = options;
  const allowPublicRegister = Boolean(options.allowPublicRegister);
  const corsOrigin = options.corsOrigin ?? '*';
  const resolvedWebDir = webDistDir ? resolve(webDistDir) : null;

  return createServer(async (req, res) => {
    try {
      applyCorsHeaders(res, corsOrigin);

      if (req.method === 'OPTIONS') {
        res.writeHead(204);
        res.end();
        return;
      }

      const url = new URL(req.url ?? '/', `http://${req.headers.host ?? 'localhost'}`);
      const pathname = decodeURIComponent(url.pathname);

      // 1. Healthcheck público para Docker / Caddy / Nginx
      if (pathname === '/api/health' && req.method === 'GET') {
        sendJson(res, 200, {
          status: 'ok',
          service: 'obdsystem-vps',
          timestamp: Date.now(),
        });
        return;
      }

      // 2. Reporte público compartible para mecánicos / clientes: GET /r/:id
      const publicReportMatch = pathname.match(/^\/r\/([^/]+)$/);
      if (publicReportMatch && req.method === 'GET') {
        const entryId = publicReportMatch[1]!;
        const found = await repository.getById(entryId);
        if (!found) {
          sendHtml(
            res,
            404,
            '<!DOCTYPE html><html lang="es"><body style="font-family:sans-serif;padding:24px;"><h2>Reporte no encontrado</h2><p>El enlace solicitado no existe o fue eliminado.</p></body></html>'
          );
          return;
        }

        const format = url.searchParams.get('format');
        if (format === 'text') {
          res.writeHead(200, { 'Content-Type': 'text/plain; charset=utf-8' });
          res.end(formatReportAsText(found.entry, found.previousEntry));
          return;
        }

        sendHtml(res, 200, formatReportAsHtml(found.entry, found.previousEntry));
        return;
      }

      // 2.5. Endpoints de autenticación `/api/auth/*`
      if (pathname.startsWith('/api/auth/')) {
        await handleAuthRequest(req, res, pathname, authRepository ?? null, allowPublicRegister);
        return;
      }

      // 3. Rutas protegidas `/api/*`
      if (pathname.startsWith('/api/')) {
        const sessionUser = resolveSessionUser(req, authRepository ?? null);
        const hasUsers = authRepository ? authRepository.countUsers() > 0 : false;
        if (!isAuthorized(req, apiKey, sessionUser, hasUsers)) {
          sendJson(res, 401, {
            error: 'No autorizado. Inicia sesión o verifica el encabezado x-api-key.',
          });
          return;
        }

        if (req.method === 'GET' && pathname.startsWith('/api/vehicle/vin/')) {
          if (!vehicleInfoService) {
            sendJson(res, 503, { error: 'Decodificador VIN no habilitado en este servidor.' });
            return;
          }
          const vinParam = decodeURIComponent(pathname.slice('/api/vehicle/vin/'.length));
          try {
            const info = await vehicleInfoService.lookupVin(vinParam);
            sendJson(res, 200, info);
          } catch (err) {
            const msg = err instanceof Error ? err.message : 'Error al decodificar VIN.';
            sendJson(res, msg.includes('17 caracteres') ? 400 : 502, { error: msg });
          }
          return;
        }

        await handleApiRequest(req, res, pathname, url, repository);
        return;
      }

      // 4. Archivos estáticos de Expo Web (`dist-web/`) + fallback SPA
      if (resolvedWebDir) {
        const served = await tryServeStaticWeb(res, resolvedWebDir, pathname);
        if (served) return;
      }

      sendJson(res, 404, { error: 'Ruta no encontrada.' });
    } catch (err) {
      const message = err instanceof Error ? err.message : 'Error interno del servidor';
      const statusCode = message.includes('JSON inválido') || message.includes('excede el límite') ? 400 : 500;
      sendJson(res, statusCode, { error: message });
    }
  });
}

async function handleApiRequest(
  req: IncomingMessage,
  res: ServerResponse,
  pathname: string,
  url: URL,
  repository: ScanRepository
): Promise<void> {
  // GET /api/scans
  if (pathname === '/api/scans' && req.method === 'GET') {
    const urgencyParam = url.searchParams.get('urgency');
    const validUrgency: UrgencyLevel | undefined =
      urgencyParam === 'verde' || urgencyParam === 'amarillo' || urgencyParam === 'rojo'
        ? urgencyParam
        : undefined;

    const filter: ScanHistoryFilter = {
      vin: url.searchParams.get('vin') ?? undefined,
      dtcCode: url.searchParams.get('dtcCode') ?? undefined,
      urgency: validUrgency,
    };

    const entries = await repository.list(filter);
    sendJson(res, 200, { entries, total: entries.length });
    return;
  }

  // POST /api/scans
  if (pathname === '/api/scans' && req.method === 'POST') {
    const body = (await readJsonBody(req)) as Partial<ScanHistoryEntry>;
    if (!body || typeof body !== 'object' || !body.telemetrySnapshot) {
      sendJson(res, 400, {
        error: 'Cuerpo inválido: se requiere un objeto ScanHistoryEntry con telemetrySnapshot.',
      });
      return;
    }

    const saved = await repository.upsert(body as ScanHistoryEntry);
    sendJson(res, 201, {
      entry: saved,
      sharePath: `/r/${encodeURIComponent(saved.id)}`,
    });
    return;
  }

  // POST /api/scans/:id/actions
  const actionMatch = pathname.match(/^\/api\/scans\/([^/]+)\/actions$/);
  if (actionMatch && req.method === 'POST') {
    const entryId = actionMatch[1]!;
    const body = (await readJsonBody(req)) as Partial<AddMaintenanceActionInput>;

    if (
      !body?.type ||
      !['inspeccionado', 'limpiado', 'reemplazado'].includes(body.type) ||
      typeof body.componente !== 'string'
    ) {
      sendJson(res, 400, {
        error:
          'Acción inválida: se requiere type ("inspeccionado" | "limpiado" | "reemplazado") y componente.',
      });
      return;
    }

    const updated = await repository.addMaintenanceAction(entryId, {
      type: body.type,
      componente: body.componente,
      zona: body.zona,
      findingId: body.findingId,
      nota: body.nota ?? '',
      date: body.date,
    });

    if (!updated) {
      sendJson(res, 404, { error: `Escaneo "${entryId}" no encontrado.` });
      return;
    }

    sendJson(res, 200, { entry: updated });
    return;
  }

  // GET /api/scans/:id  |  DELETE /api/scans/:id
  const scanMatch = pathname.match(/^\/api\/scans\/([^/]+)$/);
  if (scanMatch) {
    const entryId = scanMatch[1]!;

    if (req.method === 'GET') {
      const found = await repository.getById(entryId);
      if (!found) {
        sendJson(res, 404, { error: `Escaneo "${entryId}" no encontrado.` });
        return;
      }
      sendJson(res, 200, {
        entry: found.entry,
        previousEntry: found.previousEntry,
        comparison: found.comparison,
        sharePath: `/r/${encodeURIComponent(found.entry.id)}`,
      });
      return;
    }

    if (req.method === 'DELETE') {
      const removed = await repository.remove(entryId);
      if (!removed) {
        sendJson(res, 404, { error: `Escaneo "${entryId}" no encontrado.` });
        return;
      }
      sendJson(res, 200, { deleted: true, id: entryId });
      return;
    }
  }

  // GET /api/reports/:id (devuelve texto plano + HTML + comparativa)
  const reportMatch = pathname.match(/^\/api\/reports\/([^/]+)$/);
  if (reportMatch && req.method === 'GET') {
    const entryId = reportMatch[1]!;
    const found = await repository.getById(entryId);
    if (!found) {
      sendJson(res, 404, { error: `Escaneo "${entryId}" no encontrado.` });
      return;
    }

    sendJson(res, 200, {
      entryId: found.entry.id,
      sharePath: `/r/${encodeURIComponent(found.entry.id)}`,
      text: formatReportAsText(found.entry, found.previousEntry),
      comparison: found.comparison,
    });
    return;
  }

  sendJson(res, 404, { error: `Endpoint API no encontrado: ${req.method} ${pathname}` });
}

async function tryServeStaticWeb(
  res: ServerResponse,
  webDistDir: string,
  pathname: string
): Promise<boolean> {
  const safeRelative = normalize(pathname).replace(/^(\.\.[/\\])+/, '').replace(/^[/\\]+/, '');
  const candidate = resolve(webDistDir, safeRelative || 'index.html');

  // Previene path traversal fuera de dist-web
  if (!candidate.startsWith(webDistDir)) {
    return false;
  }

  const serveFile = async (filePath: string): Promise<boolean> => {
    try {
      const info = await stat(filePath);
      if (!info.isFile()) return false;
      const content = await readFile(filePath);
      const ext = extname(filePath).toLowerCase();
      const contentType = MIME_TYPES[ext] ?? 'application/octet-stream';
      const cacheControl = filePath.includes('_expo')
        ? 'public, max-age=31536000, immutable'
        : 'no-cache';

      res.writeHead(200, {
        'Content-Type': contentType,
        'Cache-Control': cacheControl,
      });
      res.end(content);
      return true;
    } catch {
      return false;
    }
  };

  if (await serveFile(candidate)) {
    return true;
  }

  // Fallback SPA para rutas sin extensión de archivo
  if (!extname(pathname)) {
    return serveFile(join(webDistDir, 'index.html'));
  }

  return false;
}

function isAuthorized(
  req: IncomingMessage,
  expectedApiKey?: string | null,
  sessionUser?: PublicUser | null,
  hasUsers = false
): boolean {
  if (sessionUser) return true;

  if (expectedApiKey) {
    const headerKey = req.headers['x-api-key'];
    if (typeof headerKey === 'string' && headerKey === expectedApiKey) {
      return true;
    }
    const auth = req.headers.authorization;
    if (typeof auth === 'string' && auth === `Bearer ${expectedApiKey}`) {
      return true;
    }
    return false;
  }

  return !hasUsers;
}

function extractSessionToken(req: IncomingMessage): string | null {
  const auth = req.headers.authorization;
  if (typeof auth === 'string' && auth.startsWith('Bearer ')) {
    const bearer = auth.slice(7).trim();
    if (bearer) return bearer;
  }
  const cookieHeader = req.headers.cookie;
  if (typeof cookieHeader === 'string') {
    for (const part of cookieHeader.split(';')) {
      const [rawKey, ...rest] = part.trim().split('=');
      if (rawKey === SESSION_COOKIE_NAME) {
        const val = decodeURIComponent(rest.join('='));
        if (val) return val;
      }
    }
  }
  return null;
}

function resolveSessionUser(
  req: IncomingMessage,
  authRepository: AuthRepository | null
): PublicUser | null {
  if (!authRepository) return null;
  const token = extractSessionToken(req);
  if (!token) return null;
  return authRepository.getUserByToken(token);
}

function setSessionCookie(req: IncomingMessage, res: ServerResponse, token: string): void {
  const isHttps =
    req.headers['x-forwarded-proto'] === 'https' ||
    Boolean((req.socket as { encrypted?: boolean }).encrypted);
  const parts = [
    `${SESSION_COOKIE_NAME}=${encodeURIComponent(token)}`,
    'Path=/',
    'HttpOnly',
    'SameSite=Lax',
    `Max-Age=${30 * 24 * 60 * 60}`,
  ];
  if (isHttps) parts.push('Secure');
  res.setHeader('Set-Cookie', parts.join('; '));
}

function clearSessionCookie(res: ServerResponse): void {
  res.setHeader(
    'Set-Cookie',
    `${SESSION_COOKIE_NAME}=; Path=/; HttpOnly; SameSite=Lax; Max-Age=0`
  );
}

async function handleAuthRequest(
  req: IncomingMessage,
  res: ServerResponse,
  pathname: string,
  authRepository: AuthRepository | null,
  allowPublicRegister: boolean
): Promise<void> {
  if (!authRepository) {
    sendJson(res, 503, { error: 'Autenticación no habilitada en este servidor.' });
    return;
  }

  if (req.method === 'GET' && pathname === '/api/auth/status') {
    const user = resolveSessionUser(req, authRepository);
    sendJson(res, 200, {
      hasUsers: authRepository.countUsers() > 0,
      authenticated: Boolean(user),
      user,
    });
    return;
  }

  if (req.method === 'GET' && pathname === '/api/auth/me') {
    const user = resolveSessionUser(req, authRepository);
    if (!user) {
      sendJson(res, 401, { error: 'Sesión no iniciada.' });
      return;
    }
    sendJson(res, 200, { user });
    return;
  }

  if (req.method === 'POST' && pathname === '/api/auth/register') {
    const existingCount = authRepository.countUsers();
    const currentUser = resolveSessionUser(req, authRepository);
    const puedeCrear =
      existingCount === 0 || allowPublicRegister || currentUser?.role === 'admin';

    if (!puedeCrear) {
      sendJson(res, 403, {
        error: 'El registro público está cerrado. Solicita una cuenta al administrador.',
      });
      return;
    }

    const body = (await readJsonBody(req)) as { name?: string; email?: string; password?: string };
    const user = authRepository.createUser({
      name: String(body.name ?? ''),
      email: String(body.email ?? ''),
      password: String(body.password ?? ''),
      role: existingCount === 0 ? 'admin' : 'taller',
    });
    const session = authRepository.createSession(user.id);
    setSessionCookie(req, res, session.token);
    sendJson(res, 201, { token: session.token, user });
    return;
  }

  if (req.method === 'POST' && pathname === '/api/auth/login') {
    const body = (await readJsonBody(req)) as { email?: string; password?: string };
    const user = authRepository.verifyCredentials(
      String(body.email ?? ''),
      String(body.password ?? '')
    );
    if (!user) {
      sendJson(res, 401, { error: 'Correo o contraseña incorrectos.' });
      return;
    }
    const session = authRepository.createSession(user.id);
    setSessionCookie(req, res, session.token);
    sendJson(res, 200, { token: session.token, user });
    return;
  }

  if (req.method === 'POST' && pathname === '/api/auth/logout') {
    const token = extractSessionToken(req);
    if (token) {
      authRepository.deleteSession(token);
    }
    clearSessionCookie(res);
    sendJson(res, 200, { ok: true });
    return;
  }

  sendJson(res, 404, { error: 'Endpoint de autenticación no encontrado.' });
}

function applyCorsHeaders(res: ServerResponse, corsOrigin: string): void {
  res.setHeader('Access-Control-Allow-Origin', corsOrigin);
  res.setHeader('Access-Control-Allow-Methods', 'GET, POST, DELETE, OPTIONS');
  res.setHeader('Access-Control-Allow-Headers', 'Content-Type, Authorization, x-api-key');
  if (corsOrigin !== '*') {
    res.setHeader('Access-Control-Allow-Credentials', 'true');
  }
}

function sendJson(res: ServerResponse, statusCode: number, payload: unknown): void {
  res.writeHead(statusCode, { 'Content-Type': 'application/json; charset=utf-8' });
  res.end(JSON.stringify(payload));
}

function sendHtml(res: ServerResponse, statusCode: number, html: string): void {
  res.writeHead(statusCode, { 'Content-Type': 'text/html; charset=utf-8' });
  res.end(html);
}

async function readJsonBody(req: IncomingMessage): Promise<unknown> {
  const chunks: Buffer[] = [];
  let totalBytes = 0;

  for await (const chunk of req) {
    const buf = typeof chunk === 'string' ? Buffer.from(chunk) : (chunk as Buffer);
    totalBytes += buf.length;
    if (totalBytes > MAX_BODY_BYTES) {
      throw new Error('El cuerpo de la petición excede el límite de 1 MB.');
    }
    chunks.push(buf);
  }

  const raw = Buffer.concat(chunks).toString('utf8').trim();
  if (!raw) return {};

  try {
    return JSON.parse(raw);
  } catch {
    throw new Error('JSON inválido en el cuerpo de la petición.');
  }
}
