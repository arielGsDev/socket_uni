import http from 'http'
import express from 'express'
import cors from 'cors'
import { Server } from 'socket.io'

type ChatMessage = {
  id: string
  user: string
  to: string
  text: string
  timestamp: number
}

const app = express()
const server = http.createServer(app)
const io = new Server(server, {
  cors: {
    origin: ['http://localhost:5173', 'http://localhost:5174'],
    methods: ['GET', 'POST'],
  },
})

const PORT = Number(process.env.PORT ?? 3000)
const MAX_HISTORY = Number(process.env.MAX_HISTORY ?? 100)

const usersBySocket = new Map<string, string>()
const socketsByUser = new Map<string, string>()
const historyByPair = new Map<string, ChatMessage[]>()

const getPairKey = (userA: string, userB: string) =>
  [userA, userB].sort((a, b) => a.localeCompare(b)).join('::')

app.get('/health', (_req, res) => {
  res.json({ ok: true })
})

io.on('connection', (socket) => {
  socket.on('user:join', (payload: { username: string }) => {
    const username = payload?.username?.trim()
    if (!username) {
      return
    }

    if (socketsByUser.has(username)) {
      socket.emit('chat:error', { message: 'Nombre en uso.' })
      return
    }

    usersBySocket.set(socket.id, username)
    socketsByUser.set(username, socket.id)
    io.emit('user:list', Array.from(socketsByUser.keys()))
  })

  socket.on('chat:open', (payload: { with: string }) => {
    const user = usersBySocket.get(socket.id)
    const peer = payload?.with?.trim()

    if (!user || !peer) {
      return
    }

    const pairKey = getPairKey(user, peer)
    const history = historyByPair.get(pairKey) ?? []
    socket.emit('chat:history', { with: peer, messages: history })
  })

  socket.on('chat:private', (payload: { to: string; text: string }) => {
    const user = usersBySocket.get(socket.id)
    const text = payload?.text?.trim()
    const to = payload?.to?.trim()
    const recipientSocket = to ? socketsByUser.get(to) : undefined

    if (!user || !text || !to || !recipientSocket) {
      socket.emit('chat:error', { message: 'Usuario no disponible.' })
      return
    }

    const message: ChatMessage = {
      id: `${Date.now()}-${Math.random().toString(16).slice(2)}`,
      user,
      to,
      text,
      timestamp: Date.now(),
    }

    const pairKey = getPairKey(user, to)
    const history = historyByPair.get(pairKey) ?? []
    history.push(message)
    if (history.length > MAX_HISTORY) {
      history.splice(0, history.length - MAX_HISTORY)
    }
    historyByPair.set(pairKey, history)

    socket.emit('chat:private', message)
    io.to(recipientSocket).emit('chat:private', message)
  })

  const disconnectUser = () => {
    const username = usersBySocket.get(socket.id)
    if (!username) return

    usersBySocket.delete(socket.id)
    socketsByUser.delete(username)
    io.emit('user:list', Array.from(socketsByUser.keys()))
  }

  socket.on('user:disconnect', () => {
    disconnectUser()
    socket.disconnect(true)
  })

  socket.on('disconnect', () => {
    disconnectUser()
  })
})

server.listen(PORT, () => {
  console.log(`Socket server running on http://localhost:${PORT}`)
})
