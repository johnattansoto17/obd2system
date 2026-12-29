import assert from 'node:assert/strict';
import { mkdtemp, rm } from 'node:fs/promises';
import type { AddressInfo } from 'node:net';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import test from 'node:test';
import { createObdVpsServer } from '../server/src/app';
import { AuthRepository } from '../server/src/authRepository';
import { SqliteScanRepository } from '../server/src/sqliteRepository';
import { CloudSyncService } from '../src/services/CloudSyncService';

test('AuthRepository + VPS: registro inicial admin, bloqueo registro público, login Bearer/cookie y logout', async () => {
  const dir = await mkdtemp(join(tmpdir(), 'obd-auth-test-'));
  const dbPath = join(dir, 'obdsystem.db');
  const repository = new SqliteScanRepository({ dbFilePath: dbPath });
  const authRepository = new AuthRepository(dbPath);
  const server = createObdVpsServer({
    repository,
    authRepository,
    apiKey: 'secret-api-key-test',
    allowPublicRegister: false,
  });

  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
  const { port } = server.address() as AddressInfo;
  const baseUrl = `http://127.0.0.1:${port}`;

  try {
    // 1. Estado inicial: sin usuarios
    const st0 = await fetch(`${baseUrl}/api/auth/status`).then((r) => r.json() as Promise<{ hasUsers: boolean; authenticated: boolean }>);
    assert.equal(st0.hasUsers, false);
    assert.equal(st0.authenticated, false);

    // Sin sesión ni API key -> 401
    const unauth = await fetch(`${baseUrl}/api/scans`);
    assert.equal(unauth.status, 401);

    // 2. Primer registro crea admin y devuelve token + cookie HttpOnly
    const regResp = await fetch(`${baseUrl}/api/auth/register`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        name: 'Admin Prueba',
        email: 'admin@obdsystem.test',
        password: 'password123',
      }),
    });
    assert.equal(regResp.status, 201);
    const setCookie = regResp.headers.get('set-cookie') ?? '';
    assert.ok(setCookie.includes('obd_session='));
    assert.ok(setCookie.includes('HttpOnly'));
    const regBody = (await regResp.json()) as { token: string; user: { role: string } };
    assert.equal(regBody.user.role, 'admin');

    // 3. Segundo registro público es rechazado (403)
    const reg2 = await fetch(`${baseUrl}/api/auth/register`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        name: 'Intruso',
        email: 'intruso@obdsystem.test',
        password: 'password123',
      }),
    });
    assert.equal(reg2.status, 403);

    // 4. Login con contraseña incorrecta -> 401
    const badLogin = await fetch(`${baseUrl}/api/auth/login`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ email: 'admin@obdsystem.test', password: 'wrong' }),
    });
    assert.equal(badLogin.status, 401);

    // 5. Login vía CloudSyncService -> accede a /api/scans con Bearer token sin exponer API_KEY
    const client = new CloudSyncService({ baseUrl });
    const session = await client.login('admin@obdsystem.test', 'password123');
    assert.equal(session.user.email, 'admin@obdsystem.test');

    const scans = await client.fetchScans();
    assert.deepEqual(scans, []);

    // 6. Acceso también funciona con cookie HttpOnly
    const cookieVal = setCookie.split(';')[0] ?? '';
    const byCookie = await fetch(`${baseUrl}/api/scans`, {
      headers: { Cookie: cookieVal },
    });
    assert.equal(byCookie.status, 200);

    // 7. Coexistencia con x-api-key
    const byApiKey = await fetch(`${baseUrl}/api/scans`, {
      headers: { 'x-api-key': 'secret-api-key-test' },
    });
    assert.equal(byApiKey.status, 200);

    // 8. Logout invalida sesión
    await client.logout();
    const afterLogout = await fetch(`${baseUrl}/api/scans`, {
      headers: { Authorization: `Bearer ${session.token}` },
    });
    assert.equal(afterLogout.status, 401);
  } finally {
    await new Promise<void>((resolve) => server.close(() => resolve()));
    authRepository.close();
    repository.close();
    await rm(dir, { recursive: true, force: true });
  }
});
