# Guía de Despliegue: VPS (Docker + Caddy/Nginx) + App Nativa Móvil (EAS Build)

## 1. Arquitectura de producción
- **App Móvil Nativa (Android APK / iOS EAS)**: se conecta directamente al escáner físico **ELM327 WiFi (`192.168.0.10:35000`)** o **Bluetooth BLE**, diagnostica offline y sincroniza escaneos/bitácoras con tu VPS.
- **VPS (Docker + Caddy)**:
  - Sirve el portal **Expo Web** (Modo Demo, Mapa SVG, Gráficas y consulta de reportes).
  - Expone la **API REST** (`/api/health`, `/api/scans`, `/api/scans/:id/actions`, `/api/reports/:id`) con volumen persistente `/data/scans.json`.
  - Genera **enlaces públicos compartibles para taller** (`https://tu-dominio.com/r/<scanId>`).

---

## 2. Subir y levantar en tu VPS (Ubuntu / Debian)

### Paso A: Instalar Docker en la VPS (si aún no está instalado)
```bash
curl -fsSL https://get.docker.com | sh
sudo usermod -aG docker $USER
```

### Paso B: Subir el proyecto a la VPS
Desde tu PC (con Git o `scp`/`rsync`):
```bash
# Opción Git:
git clone <TU_REPO> obdsystem
cd obdsystem

# O copiar por SCP desde Windows PowerShell:
# scp -r C:\Users\JS\Desktop\OBDSYSTEM usuario@TU_IP_VPS:~/obdsystem
```

### Paso C: Configurar `.env` y arrancar
```bash
cp .env.example .env
nano .env
```
- Si tienes dominio apuntando (registro A) a la IP de la VPS:
  - `OBD_DOMAIN=obd.tu-dominio.com` (Caddy tramita certificado HTTPS Let's Encrypt automáticamente).
- Si pruebas solo con la IP de la VPS:
  - `OBD_DOMAIN=:80`

Levantar la pila:
```bash
docker compose up -d --build
```

Verificar estado y healthcheck:
```bash
docker compose ps
curl http://localhost/api/health
```
*(Si tu VPS ya usa Nginx en los puertos 80/443, publica `127.0.0.1:4000:4000` en `obdsystem`, omite el servicio `caddy` y usa [`deploy/nginx.conf`](./nginx.conf).)*

---

## 3. Compilar la App Nativa para Escáner Físico ELM327 (EAS Build)

1. Actualiza `EXPO_PUBLIC_API_URL` en `eas.json` con la URL pública de tu VPS (ej. `https://obd.tu-dominio.com`) y, si definiste `API_KEY`, agrega `EXPO_PUBLIC_API_KEY`.
2. Inicia sesión y vincula el proyecto en Expo EAS (solo la primera vez):
   ```powershell
   npx eas-cli login
   npx eas-cli init
   ```
3. Generar **APK instalable para Android** (listo para ELM327 WiFi TCP y BLE):
   ```powershell
   npm run eas:apk
   ```
4. Generar build interno para **iOS** (requiere cuenta Apple Developer para instalar en iPhone físico):
   ```powershell
   npm run eas:ios
   ```
