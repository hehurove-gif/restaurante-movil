# Despliegue en Cloudflare

Necesitas una cuenta de Cloudflare (el plan gratuito alcanza) y este repo en GitHub.

## 1. Crear la base de datos
```bash
npx wrangler login
npx wrangler d1 create comanda
```
Copia el `database_id` que imprime y pégalo en `wrangler.jsonc` (reemplaza el de ceros). Haz commit.

## 2. Secreto de sesiones
```bash
npx wrangler secret put SESSION_SECRET   # pega un texto largo y aleatorio (32+ caracteres)
```
Cambiarlo cierra todas las sesiones.

## 3. Migraciones
```bash
npx wrangler d1 migrations apply comanda --remote
```
Hazlo una vez, y de nuevo cada vez que se agregue un archivo en `migrations/`.

## 4. Conectar GitHub (despliegue automático)
Cloudflare → Workers & Pages → Create → **Import a repository** → este repo.
- Variable de compilación: `NODE_VERSION=22`
- Build command: `npm run build`
- Deploy command: `npx wrangler deploy`

El `SESSION_SECRET` ya queda guardado en el Worker (paso 2). Si el despliegue nunca terminó de crear el Worker, el paso 2 falla con «worker not found»: haz primero `npx wrangler deploy` una vez desde tu computadora.

## 5. Primer uso
Abre la URL del Worker en el celular. Crea al administrador, agrega meseros y cocina en **Admin** y reparte las mesas. En el celular: menú del navegador → **Instalar app / Agregar a pantalla de inicio**.

## Menú
Edita **Menú del restaurante** en Pages CMS (conectado a este repo). Al guardar, Cloudflare vuelve a publicar. Para marcar algo como agotado, desmarca «Disponible».

## Respaldo
```bash
npx wrangler d1 export comanda --remote --output respaldo.sql
```

## Qué no está verificado aún
El despliegue real en Cloudflare, el CI de GitHub Actions y la instalación como app en un teléfono físico no se probaron desde donde se desarrolló; la API y la app sí se probaron contra D1 local (`wrangler dev`) con un navegador móvil emulado.
