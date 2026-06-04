import 'dotenv/config'
import http from 'http'
import express from 'express'
import cors from 'cors'
import { Server } from 'socket.io'
import jwt from 'jsonwebtoken'
import mongoose from 'mongoose'
import { connectDB } from './db'
import { Message } from './models/Message'
import { Room } from './models/Room'
import { RoomMessage as RoomMessageModel } from './models/RoomMessage'
import authRoutes from './routes/auth'
import themesRoutes from './routes/themes'
import profileRoutes from './routes/profile'
import { Theme } from './models/Theme'
import { themeSeeds } from './seedThemes'

const JWT_SECRET = process.env.JWT_SECRET ?? 'chatapp_secret_change_in_prod'

const app = express()
app.use(cors({ origin: ['http://localhost:5173', 'http://localhost:5174'] }))
app.use(express.json())
app.use('/auth', authRoutes)
app.use('/themes', themesRoutes)
app.use('/profile', profileRoutes)

const server = http.createServer(app)
const io = new Server(server, {
  cors: {
    origin: ['http://localhost:5173', 'http://localhost:5174'],
    methods: ['GET', 'POST'],
  },
})

io.use((socket, next) => {
  const token = socket.handshake.auth?.token
  if (!token) {
    return next(new Error('Token requerido.'))
  }

  try {
    const decoded = jwt.verify(token, JWT_SECRET) as { username: string }
    ;(socket as any).data.user = decoded.username
    next()
  } catch {
    next(new Error('Token invalido.'))
  }
})

const PORT = Number(process.env.PORT ?? 3000)
const MAX_HISTORY = Number(process.env.MAX_HISTORY ?? 100)
const usersBySocket = new Map<string, string>()
const socketsByUser = new Map<string, string>()

const getPairKey = (userA: string, userB: string) =>
  [userA, userB].sort((a, b) => a.localeCompare(b)).join('::')

app.get('/health', (_req, res) => {
  res.json({ ok: true })
})

io.on('connection', (socket) => {
  const myUsername = (socket as any).data.user as string

  if (socketsByUser.has(myUsername)) {
    socket.emit('auth:error', { message: 'Sesion ya activa en otro lugar.' })
    socket.disconnect(true)
    return
  }

  usersBySocket.set(socket.id, myUsername)
  socketsByUser.set(myUsername, socket.id)
  io.emit('user:list', Array.from(socketsByUser.keys()))
  socket.emit('auth:ready', { username: myUsername })

  socket.on('chat:open', async (payload: { with: string }) => {
    const peer = payload?.with?.trim()
    if (!peer) return

    const pairKey = getPairKey(myUsername, peer)
    const docs = await Message.find({ pairKey })
      .sort({ timestamp: -1 })
      .limit(MAX_HISTORY)
      .lean()

    const messages = docs.reverse().map((doc) => ({
      id: (doc._id as mongoose.Types.ObjectId).toString(),
      user: doc.user,
      to: doc.to,
      text: doc.text,
      tone: doc.tone,
      status: doc.status,
      timestamp: new Date(doc.timestamp).getTime(),
    }))

    socket.emit('chat:history', { with: peer, messages })
  })

  socket.on('chat:private', async (payload: { to: string; text: string; tone?: string }) => {
    const text = payload?.text?.trim()
    const to = payload?.to?.trim()
    const recipientSocket = to ? socketsByUser.get(to) : undefined
    const tone =
      payload?.tone === 'happy' ||
      payload?.tone === 'sad' ||
      payload?.tone === 'angry'
        ? payload.tone
        : 'default'

    if (!text || !to || !recipientSocket) {
      socket.emit('chat:error', { message: 'Usuario no disponible.' })
      return
    }

    const doc = await Message.create({
      user: myUsername,
      to,
      pairKey: getPairKey(myUsername, to),
      text,
      tone,
      status: 'sent',
    })

    const message = {
      id: (doc._id as mongoose.Types.ObjectId).toString(),
      user: doc.user,
      to: doc.to,
      text: doc.text,
      tone: doc.tone,
      status: doc.status,
      timestamp: new Date(doc.timestamp).getTime(),
    }

    socket.emit('chat:private', message)
    io.to(recipientSocket).emit('chat:private', message)
  })

  socket.on('chat:received', async (payload: { id: string; from: string }) => {
    const from = payload?.from?.trim()
    const msgId = payload?.id
    const senderSocket = from ? socketsByUser.get(from) : undefined

    if (!from || !msgId || !senderSocket) return

    try {
      const updated = await Message.findByIdAndUpdate(
        msgId,
        { status: 'delivered' },
        { new: true }
      ).lean()

      if (updated) {
        io.to(senderSocket).emit('chat:received', { id: msgId })
      }
    } catch {
      // Invalid ObjectId
    }
  })

  socket.on('chat:typing', (payload: { to: string; isTyping: boolean }) => {
    const to = payload?.to?.trim()
    const recipientSocket = to ? socketsByUser.get(to) : undefined
    if (!to || !recipientSocket) return

    io.to(recipientSocket).emit('chat:typing', {
      from: myUsername,
      isTyping: Boolean(payload?.isTyping),
    })
  })

  socket.on('room:create', async (payload: { name: string }) => {
    const name = payload?.name?.trim()
    if (!name) return

    const roomId = `room_${Date.now()}`
    await Room.create({ roomId, name, members: [myUsername] })

    socket.emit('room:created', { roomId, name })
    await emitRoomList()
  })

  socket.on('room:join', async (payload: { roomId: string }) => {
    const roomId = payload?.roomId
    if (!roomId) return

    const room = await Room.findOne({ roomId }).lean()
    if (!room) return

    if (!room.members.includes(myUsername)) {
      await Room.updateOne({ roomId }, { $addToSet: { members: myUsername } })
    }

    const updatedRoom = await Room.findOne({ roomId }).lean()
    const members = updatedRoom?.members ?? room.members

    for (const member of members) {
      const memberSocket = socketsByUser.get(member)
      if (memberSocket) {
        io.to(memberSocket).emit('room:members', { roomId, members })
      }
    }
  })

  socket.on('room:leave', async (payload: { roomId: string }) => {
    const roomId = payload?.roomId
    if (!roomId) return

    await Room.updateOne({ roomId }, { $pull: { members: myUsername } })
    const room = await Room.findOne({ roomId }).lean()
    if (!room) return

    for (const member of room.members) {
      const memberSocket = socketsByUser.get(member)
      if (memberSocket) {
        io.to(memberSocket).emit('room:members', { roomId, members: room.members })
      }
    }
  })

  socket.on('room:send', async (payload: { roomId: string; text: string; tone?: string }) => {
    const roomId = payload?.roomId
    const text = payload?.text?.trim()
    const tone =
      payload?.tone === 'happy' ||
      payload?.tone === 'sad' ||
      payload?.tone === 'angry'
        ? payload.tone
        : 'default'

    if (!roomId || !text) return
    const room = await Room.findOne({ roomId }).lean()
    if (!room || !room.members.includes(myUsername)) return

    const doc = await RoomMessageModel.create({ roomId, user: myUsername, text, tone })

    const message = {
      id: (doc._id as mongoose.Types.ObjectId).toString(),
      roomId,
      user: myUsername,
      text,
      tone,
      timestamp: new Date(doc.timestamp).getTime(),
    }

    for (const member of room.members) {
      const memberSocket = socketsByUser.get(member)
      if (memberSocket) {
        io.to(memberSocket).emit('room:message', message)
      }
    }
  })

  socket.on('room:open', async (payload: { roomId: string }) => {
    const roomId = payload?.roomId
    if (!roomId) return

    const [room, docs] = await Promise.all([
      Room.findOne({ roomId }).lean(),
      RoomMessageModel.find({ roomId })
        .sort({ timestamp: -1 })
        .limit(MAX_HISTORY)
        .lean(),
    ])

    const messages = docs.reverse().map((doc) => ({
      id: (doc._id as mongoose.Types.ObjectId).toString(),
      roomId: doc.roomId,
      user: doc.user,
      text: doc.text,
      tone: doc.tone,
      timestamp: new Date(doc.timestamp).getTime(),
    }))

    socket.emit('room:history', {
      roomId,
      name: room?.name ?? '',
      messages,
    })
  })

  socket.on('room:list', async () => {
    await emitRoomList(socket)
  })

  const disconnectUser = async () => {
    const username = usersBySocket.get(socket.id)
    if (!username) return

    const userRooms = await Room.find({ members: username }).lean()
    for (const room of userRooms) {
      const updatedMembers = room.members.filter((m) => m !== username)
      await Room.updateOne({ roomId: room.roomId }, { $pull: { members: username } })

      for (const member of updatedMembers) {
        const memberSocket = socketsByUser.get(member)
        if (memberSocket) {
          io.to(memberSocket).emit('room:members', {
            roomId: room.roomId,
            members: updatedMembers,
          })
        }
      }
    }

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

async function emitRoomList(targetSocket?: any) {
  const rooms = await Room.find().lean()
  const list = rooms.map((r) => ({ id: r.roomId, name: r.name }))
  if (targetSocket) {
    targetSocket.emit('room:list', list)
  } else {
    io.emit('room:list', list)
  }
}

connectDB().then(async () => {
  const count = await Theme.countDocuments()
  if (count === 0) {
    await Theme.insertMany(themeSeeds)
    console.log(`Seeded ${themeSeeds.length} themes`)
  }

  server.listen(PORT, () => {
    console.log(`Socket server running on http://localhost:${PORT}`)
  })
})
