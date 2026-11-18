# Comanda

Sistema **cerrado** de pedidos para un restaurante: los meseros toman el pedido desde el celular, la cocina lo ve en una pantalla y cada mesa muestra su cuenta.

- **App del mesero** (PWA instalable en Android e iPhone): ve las 10 mesas, las suyas destacadas; agrega platillos con notas; marca entregado; cierra la cuenta.
- **Pantalla de cocina/barra**: pedidos por mesa, del más antiguo al más nuevo, con filtro cocina/barra; marca *Preparar* y *Listo*.
- **Administración**: alta/baja de personal con PIN, número de mesas y asignación (botón «Repartir»: 10 mesas y 4 meseros → 3, 3, 2, 2).
- **Sin conexión**: si se cae el wifi, el pedido queda en el celular y se envía solo al volver. Reintentar no duplica nada.

## Cómo funciona

```
celular (PWA React) ──HTTPS──▶ Worker de Cloudflare ──▶ D1 (SQLite)
        ▲  consulta cada 3 s  (/api/state?since=rev)
```

- `src/` app React + Tailwind. `worker/` API. `shared/` lógica y tipos compartidos. `migrations/` esquema D1.
- El **menú** vive en `content/menu.json` (se edita con Pages CMS, `.pages.yml`) y se valida con Zod en cada build.
- Roles: `admin`, `waiter` (mesero), `kitchen` (cocina). Entran con **nombre + PIN** (4 a 6 dígitos).

## Probar en tu computadora

```bash
npm install
cp .dev.vars.example .dev.vars   # cambia SESSION_SECRET
npm run build                    # genera dist/
npm run db:local                 # crea la base de datos local
npm run dev:api                  # Worker + app en http://localhost:8787
```

La primera vez, la pantalla de inicio pide crear al administrador. Después agrega meseros y cocina desde **Admin**.

Pruebas: `npm test` (lógica), `npm run typecheck`, y con `dev:api` corriendo en **base de datos vacía**: `npm run e2e` (API completa).

## Publicar en Cloudflare

Ver [`docs/despliegue.md`](docs/despliegue.md).

## Límites conocidos (versión 0.1)

- Un solo restaurante por despliegue. No hay historial ni reportes de ventas: al cerrar la cuenta los artículos se marcan cerrados pero la app no los muestra.
- Los precios los manda el celular desde el menú; el servidor no los vuelve a validar. Es aceptable en un sistema cerrado con personal de confianza.
- PIN corto: se limita a 5 intentos fallidos por usuario cada 10 min (y 30 por IP, porque el wifi del restaurante comparte IP). No sustituye a una red privada.
- Actualización por consulta cada 3 s, no en tiempo real instantáneo.
- Cambiar el menú requiere un nuevo despliegue (Cloudflare lo hace solo al guardar en Pages CMS).
