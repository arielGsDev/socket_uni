# Socket chat monolitico

Proyecto monolitico con dos apps separadas: backend en Node.js + Socket.IO y frontend en React + Vite.

## Requisitos

- Node.js 18+

## Backend

```bash
cd backend
npm install
npm run dev
```

Servidor en `http://localhost:3000` con endpoint `GET /health`.

Variables opcionales:

- `PORT`: puerto del servidor (default 3000)
- `MAX_HISTORY`: cantidad maxima de mensajes en memoria (default 100)

## Frontend

```bash
cd frontend
npm install
npm run dev
```

Aplicacion en `http://localhost:5173`.
