# Chat personal con IA

SolidJS + Vite + Tailwind · Hono en Pages Functions · D1 · Workers AI (`@cf/google/gemma-4-26b-a4b-it`)

## Estructura

```
personal-chat/
├── functions/api/[[route]].ts   # backend (Hono)
├── src/
│   ├── App.tsx                  # barra lateral y chat
│   ├── Memories.tsx             # modal de memoria global
│   ├── api.ts                   # cliente HTTP y tipos
│   ├── index.tsx
│   └── index.css
├── index.html
├── schema.sql
├── wrangler.toml
├── vite.config.ts
├── tsconfig.json
└── package.json
```

## Preparación (una vez)

```bash
npm install
```

```bash
npx wrangler login
```

```bash
npm run db:create
```

Copia el `database_id` que imprime en `wrangler.toml`.

## Local

```bash
npm run db:local
```

```bash
npm run preview
```

Abre http://localhost:8788. La base de datos es local, pero Workers AI corre en tu cuenta (consume cuota).

Para recarga en caliente, deja `npm run preview` abierto y en otra terminal:

```bash
npm run dev
```

## Deploy

```bash
npx wrangler pages project create personal-chat --production-branch main
```

```bash
npm run db:remote
```

```bash
npm run deploy
```

## Protege tu chat (recomendado)

La URL `*.pages.dev` es pública: sin contraseña, cualquiera puede leer tus chats y memorias.

```bash
npx wrangler pages secret put APP_PASSWORD
```

```bash
npm run deploy
```

El navegador pedirá usuario `yo` y esa contraseña.
