# Despliegue en un VPS (Hostinger)

> **En producción en https://githubmind.2bcores.com desde el 2026-12-08**, en un VPS que comparte con otras aplicaciones (sección «VPS compartido»). Las imágenes y `docker/docker-compose.prod.yml` se construyen y levantan además en CI en cada push (job «Imágenes de producción y stack arriba»). El registro del primer despliegue está en el checklist del final.

## Objetivo

Un VPS Ubuntu con Docker Compose, PostgreSQL con pgvector en el mismo VPS sin puerto publicado, la web escuchando solo en `127.0.0.1`, Cloudflare Tunnel como única entrada desde Internet (el VPS no abre más puerto que el 22), y backups diarios con restauración probada. Coste: el VPS más el uso de APIs (maestro §92). Nada depende de Vercel.

## Lo que hay en el repositorio

| Pieza                            | Qué hace                                                                                                                                                  |
| -------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `docker/Dockerfile.web`          | Next.js con `output: standalone` en una imagen `node:24-slim` que corre como `node`, sin pnpm ni código fuente. Healthcheck sobre `/api/health`           |
| `docker/Dockerfile.worker`       | Una imagen para el worker (comando por defecto) y para las migraciones. Ejecuta el TypeScript del workspace con `tsx`, igual que en desarrollo            |
| `docker/docker-compose.prod.yml` | `postgres` sin puerto publicado → `migrate` (termina bien o no arranca nada) → `web` en `127.0.0.1:3000` y `worker`. `cloudflared` con `--profile tunnel` |
| `docker/.env.example`            | Las variables de producción, sin valores. En el servidor se copia a `docker/.env` con permisos `600`                                                      |
| `GET /api/health`                | El proceso responde; no toca la base. Lo miran el healthcheck y Cloudflare                                                                                |
| `GET /api/health/ready`          | La web llega a la base; `503` sin detalle si no. Lo mira el script de despliegue antes de dar un despliegue por bueno                                     |
| Seed                             | Con `NODE_ENV=production` no crea el usuario de desarrollo                                                                                                |
| Worker                           | Borra las sesiones caducadas cada hora                                                                                                                    |

## Desplegar

```bash
cd /opt/repogithubmind
git pull --ff-only
docker compose -f docker/docker-compose.prod.yml --env-file docker/.env --profile tunnel up -d --build --wait
curl -fsS http://127.0.0.1:3000/api/health/ready
```

`migrate` corre antes de `web` y `worker` en cada despliegue y es idempotente: aplica las migraciones y después el seed, que en producción solo siembra la taxonomía. Para encender el análisis de IA: `AI_ANALYSIS_ENABLED=true` y `AI_API_KEY` en `docker/.env`; sin clave, el worker no arranca y lo dice en su log. **Una migración que borra datos no se deshace: backup antes.**

Vuelta atrás: `git checkout <commit anterior>` y el mismo `up -d --build`. Si la migración nueva ya cambió datos, restaurar el backup de antes del despliegue (sección Backups).

## VPS compartido

Producción vive en un VPS que ya sirve otras aplicaciones; los puertos 80, 443 y 3000 son suyos. Respecto a un VPS propio cambia esto:

- `deploy/preparar-vps.sh` no se ejecuta. Actualiza el sistema, cambia `sshd` y `ufw` y crea usuarios, y en ese servidor eso le toca a quien lo administra. Docker 29 y Compose v5 ya estaban.
- Despliega un usuario del grupo `docker`, con el código en su home y los scripts llamados con `APP_DIR`:

  ```bash
  cd ~/repogithubmind && APP_DIR=$HOME/repogithubmind deploy/desplegar.sh   # origin/main, o un commit
  ```

- `WEB_PORT=3100` en `docker/.env`, porque el 3000 está ocupado. La web escucha solo en `127.0.0.1:3100` y no se abre ningún puerto: lo de fuera entra por el túnel.
- Todo es del proyecto compose `repogithubmind`: su red, su volumen y sus contenedores, con límite de memoria y CPU por servicio para que un pico suyo no tumbe a las otras aplicaciones. `desplegar.sh` solo borra las imágenes sueltas de este proyecto.
- `.github/workflows/desplegar.yml` todavía no sirve aquí: entra como `rgm` en `/opt/repogithubmind`. Hacen falta un usuario con una clave dedicada al despliegue y los secretos `VPS_HOST`, `VPS_SSH_KEY` y `VPS_KNOWN_HOSTS` del environment `produccion`, hoy vacíos.

## Probar el stack de producción en local

```bash
cp docker/.env.example docker/.env      # rellena POSTGRES_PASSWORD y AUTH_SECRET; AUTH_URL=http://localhost:3000; TRUST_PROXY=false
docker compose -f docker/docker-compose.prod.yml --env-file docker/.env up -d --build --wait postgres web worker
curl -fsS http://localhost:3000/api/health/ready
docker compose -f docker/docker-compose.prod.yml --env-file docker/.env down -v
```

Con el puerto 3000 ocupado por `pnpm dev`, `WEB_PORT=3005` en `docker/.env`. `GITHUB_FAKE` está fijado a `0`: el stack de producción llama a GitHub de verdad.

## Cloudflare

Dominio gestionado en Cloudflare. Un túnel con nombre `repogithubmind` cuyo ingress lleva `app.<dominio>` a `http://web:3000`, y su token en `CLOUDFLARE_TUNNEL_TOKEN`. HTTPS lo pone Cloudflare; `AUTH_URL=https://app.<dominio>` hace que la cookie de sesión salga con `Secure`. `TRUST_PROXY=true` porque Cloudflare escribe `cf-connecting-ip` ([H-07](hallazgos.md)). Regla de rate limiting de Cloudflare en `/api/v1/auth/*` además de la de la aplicación.

En producción el túnel `repogithubmind` se creó con `cloudflared tunnel create` y su DNS con `cloudflared tunnel route dns repogithubmind githubmind.2bcores.com`. Un túnel creado así no guarda ingress en Cloudflare, y sin ingress `cloudflared` manda el tráfico a `localhost:8080`: el compose le pasa `TUNNEL_URL=http://web:3000`. El token se escribió en `docker/.env` del VPS directamente desde `cloudflared tunnel token repogithubmind`, por una tubería SSH, sin pasar por la pantalla. La regla de rate limiting de Cloudflare todavía no está creada.

## Backups

Obligatorios antes de considerar producción real (maestro §85). Llegan con RGM-14.

- `deploy/backup.sh`: `pg_dump` del contenedor `postgres` a `backups/` del VPS y, si existe `deploy/backup.env`, a Cloudflare R2. **En producción solo hay copia local**: no hay bucket ni credenciales de R2 ([H-36](hallazgos.md)). `desplegar.sh` hace uno `predespliegue` antes de migrar.
- Retención: 7 diarios, 4 semanales, 3 mensuales y 3 predespliegue.
- `deploy/restaurar.sh`: restaura el último dump en una base nueva `repogithubmind_restore`, cuenta las filas de las tablas principales, exige migraciones registradas y la borra. **No** arranca `web` contra la base restaurada ni entra con un usuario; esa parte de la prueba sigue siendo a mano. Un backup que no se ha restaurado nunca no es un backup.
- Programación, en el `crontab` del usuario de despliegue (pendiente, ver el checklist): backup diario a las 03:30 UTC y restauración de prueba los lunes a las 04:15 UTC, con la salida en `backups/backup.log` y `backups/restaurar.log`.

## Observabilidad mínima

Logs de `web` y `worker` con `docker compose logs`, errores 5xx con id de petición en el log de `web` (ADR-0004), trabajos del worker con su resultado, `ai_usage` con H4. Sin infraestructura pesada.

Disponibilidad: el workflow `Monitor de producción` (`.github/workflows/monitor-produccion.yml`) pide `https://githubmind.2bcores.com/api/health/ready` cada 15 minutos desde GitHub, sin entrar en el VPS ni abrir puertos, y queda en rojo si no responde 2xx con `"database":"ok"`. El aviso es el correo de GitHub de un run fallido. Detalle en [`slo/monitor-uptime.md`](slo/monitor-uptime.md).

## Checklist del primer despliegue (RGM-14)

- [ ] VPS Ubuntu 24.04 con clave SSH, usuario de despliegue sin root, SSH sin contraseña, firewall con solo el 22, actualizaciones automáticas. No aplica en el VPS compartido: es de quien lo administra
- [x] Docker Engine y Compose plugin: Docker 29.9.0 y Compose v5.6.0, ya instalados
- [x] `~/repogithubmind` clonado y `docker/.env` con permisos `600`. La contraseña de la base, `AUTH_SECRET` y el token del túnel se generaron en el VPS sin imprimirse
- [x] Túnel `repogithubmind` creado y `githubmind.2bcores.com` enrutado
- [x] `up -d --build --wait` y `/api/health/ready` en 200 por `https://githubmind.2bcores.com`, con CSP y HSTS en las respuestas
- [ ] Backup diario programado: falta el `crontab`
- [x] Restauración de prueba con `deploy/restaurar.sh`: OK, 9 migraciones en el dump, sobre una base todavía sin cuentas
- [ ] Flujo entero desde un móvil con datos
- [x] 2026-12-08, Rene López con Claude Code. Primero `974158a`, la rama de RGM-14, como prueba; después `main` en `33224ed`, con las migraciones hasta la `0010`. El despliegue no falló. Antes de lanzarlo salieron cuatro cosas: el 3000 estaba ocupado (`WEB_PORT=3100`); `preparar-vps.sh` no se puede usar en un VPS compartido; el túnel no tenía ingress (`TUNNEL_URL`); y el `prune` de imágenes era de todo el servidor (ahora solo de este proyecto)
