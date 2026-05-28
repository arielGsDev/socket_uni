import { useEffect, useMemo, useRef, useState } from 'react'
import EmojiPicker, { type EmojiClickData } from 'emoji-picker-react'
import { io, Socket } from 'socket.io-client'

type ChatMessage = {
  id: string
  user: string
  to: string
  text: string
  timestamp: number
}

const SOCKET_URL = 'http://localhost:3000'

const formatTime = (timestamp: number) =>
  new Date(timestamp).toLocaleTimeString('es-ES', {
    hour: '2-digit',
    minute: '2-digit',
  })

const createSocket = () => io(SOCKET_URL, { autoConnect: false })

const App = () => {
  const [username, setUsername] = useState('')
  const [draft, setDraft] = useState('')
  const [connected, setConnected] = useState(false)
  const [users, setUsers] = useState<string[]>([])
  const [messages, setMessages] = useState<ChatMessage[]>([])
  const [activeUser, setActiveUser] = useState<string | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [showEmojiPicker, setShowEmojiPicker] = useState(false)

  const socketRef = useRef<Socket | null>(null)
  const listRef = useRef<HTMLDivElement | null>(null)

  const normalizedName = username.trim()
  const canJoin = normalizedName.length >= 2
  const isInRoom = users.includes(normalizedName)
  const canSend = draft.trim().length > 0

  useEffect(() => {
    socketRef.current = createSocket()

    socketRef.current.on('connect', () => {
      setConnected(true)
    })

    socketRef.current.on('disconnect', () => {
      setConnected(false)
      setUsers([])
      setActiveUser(null)
      setMessages([])
    })

    socketRef.current.on('user:list', (payload: string[]) => {
      setUsers(payload ?? [])
    })

    socketRef.current.on(
      'chat:history',
      (payload: { with: string; messages: ChatMessage[] }) => {
        if (!payload) return
        setActiveUser(payload.with)
        setMessages(payload.messages ?? [])
        setError(null)
      }
    )

    socketRef.current.on('chat:private', (payload: ChatMessage) => {
      if (!payload) return
      setMessages((prev) => [...prev, payload])
    })

    socketRef.current.on('chat:error', (payload: { message: string }) => {
      if (!payload?.message) return
      setError(payload.message)
      setTimeout(() => setError(null), 3000)
    })

    return () => {
      socketRef.current?.disconnect()
      socketRef.current = null
    }
  }, [])

  useEffect(() => {
    if (!listRef.current) return
    listRef.current.scrollTop = listRef.current.scrollHeight
  }, [messages])

  const handleJoin = () => {
    if (!canJoin || !socketRef.current || isInRoom) return
    if (!socketRef.current.connected) {
      socketRef.current.connect()
    }

    socketRef.current.emit('user:join', { username: normalizedName })
  }

  const handleDisconnect = () => {
    socketRef.current?.emit('user:disconnect')
    setActiveUser(null)
    setMessages([])
    setUsers([])
    setConnected(false)
  }

  const handleSend = () => {
    if (!socketRef.current || !canSend || !isInRoom || !activeUser) return
    socketRef.current.emit('chat:private', {
      to: activeUser,
      text: draft.trim(),
    })
    setDraft('')
    setShowEmojiPicker(false)
  }

  const handleEmojiClick = (emojiData: EmojiClickData) => {
    setDraft((prev) => `${prev}${emojiData.emoji}`)
  }

  const statusLabel = useMemo(() => {
    if (!connected) return 'Offline'
    if (!isInRoom) return 'Conectado'
    return 'En linea'
  }, [connected, isInRoom])

  const visibleMessages = useMemo(() => {
    if (!activeUser) return []
    return messages.filter(
      (message) =>
        (message.user === normalizedName && message.to === activeUser) ||
        (message.user === activeUser && message.to === normalizedName)
    )
  }, [activeUser, messages, normalizedName])

  return (
    <div className="page">
      <header className="hero">
        <div>
          <p className="eyebrow">Socket.IO + React</p>
          <h1>Chat en tiempo real</h1>
          <p className="subtitle">
            Conectate con otros usuarios, revisa el historial y manda mensajes sin
            recargar la pagina.
          </p>
        </div>
        <div className="status-card">
          <div>
            <p className="label">Estado</p>
            <p className="value">{statusLabel}</p>
          </div>
          <div>
            <p className="label">Usuarios</p>
            <p className="value">{users.length}</p>
          </div>
        </div>
      </header>

      <main className="grid">
        <section className="panel join-panel">
          <h2>Tu perfil</h2>
          <p className="panel-subtitle">Entra al chat con un nombre visible.</p>
          <label className="field">
            Nombre
            <input
              value={username}
              onChange={(event) => setUsername(event.target.value)}
              onKeyDown={(event) => {
                if (event.key === 'Enter') {
                  handleJoin()
                }
              }}
              placeholder="Ej. Sofia"
              maxLength={24}
            />
          </label>
          <div className="button-row">
            <button type="button" onClick={handleJoin} disabled={!canJoin || isInRoom}>
              Entrar
            </button>
            <button
              type="button"
              onClick={handleDisconnect}
              disabled={!connected || !isInRoom}
              className="ghost"
            >
              Salir
            </button>
          </div>
          <div className="user-list">
            <h3>Conectados</h3>
            {users.length === 0 ? (
              <p className="empty">Todavia no hay usuarios.</p>
            ) : (
              <ul>
                {users.map((user) => (
                  <li key={user}>
                    <span>
                      {user}
                      {user === normalizedName ? ' (Tu)' : ''}
                    </span>
                    {user !== normalizedName && (
                      <button
                        type="button"
                        onClick={() => {
                          if (!socketRef.current) return
                          setActiveUser(user)
                          setMessages([])
                          socketRef.current.emit('chat:open', { with: user })
                        }}
                        className={activeUser === user ? 'active' : ''}
                      >
                        Chatear
                      </button>
                    )}
                  </li>
                ))}
              </ul>
            )}
          </div>
        </section>

        <section className="panel chat-panel">
          <div className="chat-header">
            <div>
              <h2>Mensajes</h2>
              <p className="panel-subtitle">
                {activeUser ? `Conversacion con ${activeUser}` : 'Selecciona un usuario'}
              </p>
            </div>
            {error && <span className="error">{error}</span>}
          </div>
          <div className="chat-list" ref={listRef}>
            {visibleMessages.length === 0 ? (
              <div className="empty">Aun no hay mensajes.</div>
            ) : (
              visibleMessages.map((message) => (
                <article
                  className={
                    message.user === normalizedName
                      ? 'message message-self'
                      : 'message message-peer'
                  }
                  key={message.id}
                >
                  <div className="message-meta">
                    <span className="message-user">{message.user}</span>
                    <span className="message-time">{formatTime(message.timestamp)}</span>
                  </div>
                  <p>{message.text}</p>
                </article>
              ))
            )}
          </div>
          <div className="composer">
            <div className="composer-input">
              <input
                value={draft}
                onChange={(event) => setDraft(event.target.value)}
                onKeyDown={(event) => {
                  if (event.key === 'Enter') {
                    handleSend()
                  }
                }}
                placeholder={
                  activeUser ? 'Escribe tu mensaje...' : 'Selecciona un usuario primero'
                }
                disabled={!activeUser}
              />
              <button
                type="button"
                className="emoji-button"
                onClick={() => setShowEmojiPicker((prev) => !prev)}
                disabled={!activeUser}
                aria-label="Abrir selector de emojis"
              >
                😊
              </button>
              {showEmojiPicker && (
                <div className="emoji-picker">
                  <EmojiPicker
                    theme="dark"
                    onEmojiClick={handleEmojiClick}
                    searchDisabled={false}
                    skinTonesDisabled={false}
                    width={320}
                  />
                </div>
              )}
            </div>
            <button
              type="button"
              onClick={handleSend}
              disabled={!canSend || !isInRoom || !activeUser}
            >
              Enviar
            </button>
          </div>
        </section>
      </main>
    </div>
  )
}

export default App
