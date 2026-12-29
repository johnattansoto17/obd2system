import { resolve } from 'node:path';
import { createObdVpsServer } from './app';
import { FileScanRepository } from './repository';

const port = Number(process.env.PORT ?? 4000);
const host = process.env.HOST ?? '0.0.0.0';
const dataFilePath = resolve(process.env.DATA_FILE ?? './data/scans.json');
const webDistDir = process.env.WEB_DIST_DIR
  ? resolve(process.env.WEB_DIST_DIR)
  : resolve('./dist-web');
const apiKey = process.env.API_KEY?.trim() || null;
const corsOrigin = process.env.CORS_ORIGIN?.trim() || '*';

const repository = new FileScanRepository({ dataFilePath });
const server = createObdVpsServer({
  repository,
  webDistDir,
  apiKey,
  corsOrigin,
});

server.listen(port, host, () => {
  console.log(`[OBDSystem VPS] Escuchando en http://${host}:${port}`);
  console.log(`[OBDSystem VPS] Datos persistentes: ${dataFilePath}`);
  console.log(`[OBDSystem VPS] Bundle Web estático: ${webDistDir}`);
  console.log(
    `[OBDSystem VPS] Autenticación API_KEY: ${apiKey ? 'ACTIVA' : 'desactivada (modo abierto)'}`
  );
});

const shutdown = () => {
  console.log('[OBDSystem VPS] Cerrando servidor...');
  server.close(() => process.exit(0));
};

process.on('SIGINT', shutdown);
process.on('SIGTERM', shutdown);
