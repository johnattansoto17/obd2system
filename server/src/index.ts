import { resolve } from 'node:path';
import { createObdVpsServer } from './app';
import { AuthRepository } from './authRepository';
import { SqliteScanRepository } from './sqliteRepository';
import { VehicleInfoService } from './vehicleInfoService';

const port = Number(process.env.PORT ?? 4000);
const host = process.env.HOST ?? '0.0.0.0';
const legacyJsonPath = resolve(process.env.LEGACY_JSON_FILE ?? './data/scans.json');
const dbFilePath = resolve(
  process.env.SQLITE_DB_PATH ??
    (process.env.DATA_FILE && /\.(db|sqlite|sqlite3)$/i.test(process.env.DATA_FILE)
      ? process.env.DATA_FILE
      : './data/obdsystem.db')
);
const webDistDir = process.env.WEB_DIST_DIR
  ? resolve(process.env.WEB_DIST_DIR)
  : resolve('./dist-web');
const apiKey = process.env.API_KEY?.trim() || null;
const allowPublicRegister = process.env.ALLOW_PUBLIC_REGISTER === 'true';
const corsOrigin = process.env.CORS_ORIGIN?.trim() || '*';

const repository = new SqliteScanRepository({ dbFilePath });
const authRepository = new AuthRepository(dbFilePath);
const vehicleInfoService = new VehicleInfoService({ dbFilePath });

async function start(): Promise<void> {
  const migrated = await repository.migrateFromJsonIfNeeded(legacyJsonPath);
  if (migrated > 0) {
    console.log(`[OBDSystem VPS] Migrados ${migrated} escaneos desde ${legacyJsonPath}`);
  }

  const server = createObdVpsServer({
    repository,
    authRepository,
    vehicleInfoService,
    allowPublicRegister,
    webDistDir,
    apiKey,
    corsOrigin,
  });

  server.listen(port, host, () => {
    console.log(`[OBDSystem VPS] Escuchando en http://${host}:${port}`);
    console.log(`[OBDSystem VPS] Base de datos SQLite (WAL): ${dbFilePath}`);
    console.log(`[OBDSystem VPS] Bundle Web estático: ${webDistDir}`);
    console.log(
      `[OBDSystem VPS] Usuarios registrados: ${authRepository.countUsers()} | API_KEY: ${apiKey ? 'ACTIVA' : 'desactivada'}`
    );
  });

  const shutdown = () => {
    console.log('[OBDSystem VPS] Cerrando servidor...');
    server.close(() => {
      vehicleInfoService.close();
      authRepository.close();
      repository.close();
      process.exit(0);
    });
  };

  process.on('SIGINT', shutdown);
  process.on('SIGTERM', shutdown);
}

start().catch((error) => {
  console.error('[OBDSystem VPS] Error al iniciar:', error);
  process.exit(1);
});
