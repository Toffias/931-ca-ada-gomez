# Deploy al VPS (Hostinger)

Mismo pipeline que DS Design / APZ: **CI** (`.github/workflows/ci-tests.yml`: typecheck, tests, migraciones y
build contra un Postgres efímero) y, si pasa en `master`, **Deploy** (`.github/workflows/deploy.yml`): SSH al VPS,
`git reset` al commit validado y `scripts/deploy/actualizar.sh` (install, migraciones con `scripts/migrar.sh`, build, `pm2 reload`).
Al final verifica el SHA desplegado.

| Item | Valor |
|---|---|
| VPS | `82.29.59.19` (`srv1589149.hstgr.cloud`, KVM 1: 1 vCPU / 4 GB, compartido) |
| Carpeta | `/var/www/ca931` (`.env` y `media/` viven sólo ahí, git no los toca) |
| PM2 | `ca931`, puerto **3004** (3000–3003, 3010, 3020–3022 y 3030 son de las otras apps) |
| Dominio | `https://ca931.apzsoftware.online` (DNS en GoDaddy, SSL con certbot) |
| Base | PostgreSQL local, base y usuario `ca931` |
| nginx | `/etc/nginx/sites-available/ca931` (`client_max_body_size 200M` para videos y `.glb`) |

## Contenido: snapshot

El contenido no viaja con el código. Para dejar el servidor igual que el local:

```bash
bash scripts/deploy/subir-snapshot.sh          # sólo si la base del servidor está vacía
bash scripts/deploy/subir-snapshot.sh fresh    # reemplaza el contenido del servidor (no los usuarios)
```

Exporta la base local + archivos a `snapshot/` (`pnpm exportar:snapshot`, fuera de git), los sube y corre
`pnpm seed:snapshot` en el VPS. Los ids cambian y las relaciones se reasignan solas; los archivos quedan byte a
byte iguales (incluidos los tamaños `tarjeta` y `grande`). No viajan usuarios ni consultas: el admin se crea desde
`SEED_ADMIN_*` del `.env` del servidor. **`fresh` pisa lo que se haya editado en el admin de producción.**

## Reglas

- En el VPS todo corre con `NODE_ENV=production`: Payload no hace *push* del schema, sólo migraciones. Nunca correr
  `pnpm dev` ni scripts de Payload en modo dev contra la base de producción.
- Después de tocar colecciones/globals: `pnpm payload migrate:create <nombre>` (con `DATABASE_URL=postgres://…`;
  no hace falta que la base exista) y commitear `src/migrations/`.
- Migraciones siempre con `bash scripts/migrar.sh`, no con `pnpm payload migrate` a secas: a veces el binario de
  Payload sale con código 0 sin migrar nada (se vio en el CI) y el script lo detecta, reintenta y si no, corta.
- Variables nuevas: agregarlas a mano en `/var/www/ca931/.env`. Las `NEXT_PUBLIC_*` necesitan build.
- La Google Maps Embed key está restringida por dominio: sumar `ca931.apzsoftware.online` en Google Cloud.

## Seguridad del login (límites por IP y 2FA)

Ver `src/lib/seguridad/` y las variables `SEGURIDAD_*` de `.env.example` (todas opcionales).

- **nginx tiene que pasar la IP real**, si no el límite por IP no ve a nadie (sin IP todo queda exento). En el
  `location /` de `/etc/nginx/sites-available/ca931`:
  ```nginx
  proxy_set_header X-Real-IP $remote_addr;
  proxy_set_header X-Forwarded-For $proxy_add_x_forwarded_for;
  ```
  La app lee sólo `X-Real-IP` (`SEGURIDAD_CABECERA_IP=x-real-ip`). Si nginx no la pisa, el cliente la puede inventar:
  verificarlo con `grep -n X-Real-IP /etc/nginx/sites-available/ca931` antes de desplegar.
- Una IP que pasa un tope queda bloqueada 60 min (403 a todo pedido sin sesión) y queda en los logs:
  `pm2 logs ca931 | grep ip_bloqueada`. Un deploy (`pm2 reload`) borra contadores y bloqueos.
- Para apagarlo de emergencia: `SEGURIDAD_ACTIVA=false` en el `.env` y `pm2 reload ca931`. IPs fijas que no se
  limitan (la oficina): `SEGURIDAD_IPS_EXENTAS`.
- **2FA obligatorio** para todos los usuarios del admin (todos son administradores). El primer ingreso después del
  deploy lleva a *Seguridad* a configurarlo (app TOTP o código por mail). Con código por mail hace falta
  `RESEND_API_KEY`: sin ella el código no se imprime en la consola, a propósito.
- Alguien perdió el celular o la casilla: en el VPS, `pnpm seguridad:quitar-2fa <email>` (le cierra las sesiones y
  al volver a entrar lo configura de nuevo).

## Secrets de GitHub

| Secret | Valor |
|---|---|
| `VPS_HOST` | `82.29.59.19` |
| `VPS_SSH_KEY` | clave privada cuya pública está en `/root/.ssh/authorized_keys` del VPS (la misma que usa DS Design) |

El VPS clona con una deploy key propia (`/root/.ssh/ca931_gh`, host `github.com-ca931` en
`/root/.ssh/config`), agregada como *Deploy key* de sólo lectura en el repo.

Rollback: `git reset --hard <sha>` en el VPS y `bash scripts/deploy/actualizar.sh`, o re-correr el deploy de un
commit anterior desde Actions.
