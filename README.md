# ChatApp

Proyecto monolitico: backend Node.js + Socket.IO + MongoDB, frontend React + Vite.

## Requisitos

- Node.js 18+
- MongoDB corriendo en `localhost:27017`

## Backend

```bash
cd backend
npm install
npm run dev
```

Servidor en `http://localhost:3000`.

Endpoints HTTP:

- `POST /auth/register` — `{ username, password }` → `{ token, username }`
- `POST /auth/login` — `{ username, password }` → `{ token, username }`
- `GET /auth/verify` — `Authorization: Bearer <token>` → `{ username }`
- `GET /health` — healthcheck

Variables opcionales:

- `PORT`: puerto del servidor (default 3000)
- `MAX_HISTORY`: cantidad maxima de mensajes a cargar (default 100)
- `MONGO_URI`: URI de MongoDB (default `mongodb://localhost:27017/ChatApp`)
- `JWT_SECRET`: secreto para firmar tokens JWT

## Frontend

```bash
cd frontend
npm install
npm run dev
```

Aplicacion en `http://localhost:5173`.

## Funcionalidades

- **Autenticacion**: registro e inicio de sesion con JWT. Token persistido en localStorage.
- **Chat 1 a 1**: selecciona un usuario y chatea en privado.
- **Palomitas**: check gris (enviado) / doble azul (recibido).
- **Escribiendo**: indicador en tiempo real.
- **Selector de tono**: neutro, entusiasta, triste, enojo (colores por intencion).
- **Emoji picker**: selector visual de emojis.
- **Lienzo (Canvas)**: arrastra usuarios al lienzo para organizar conversaciones. Doble click para abrir chat.
- **Alias y grupos**: asigna alias y grupo a cada usuario (persistencia local).
- **Salas/Grupos**: crea o unete a salas de 3+ personas. Cambia entre modo "Usuarios" y "Salas".
- **Persistencia**: mensajes y salas en MongoDB. Alias/grupos/posiciones en localStorage.
