import { useEffect, useMemo, useRef, useState, type FormEvent } from 'react'
import { useLocation, useNavigate } from 'react-router-dom'
import EmojiPicker, { type EmojiClickData } from 'emoji-picker-react'
import { io, type Socket } from 'socket.io-client'

type ChatMessage = {
  id: string
  user: string
  to: string
  text: string
  tone: 'default' | 'happy' | 'sad' | 'angry'
  status: 'sent' | 'delivered'
  timestamp: number
}

type RoomMessage = {
  id: string
  roomId: string
  user: string
  text: string
  tone: 'default' | 'happy' | 'sad' | 'angry'
  timestamp: number
}

type RoomInfo = {
  id: string
  name: string
}

type TypingEvent = {
  from: string
  isTyping: boolean
}

const API_URL = 'http://localhost:3000'
const SOCKET_URL = API_URL

const formatTime = (timestamp: number) =>
  new Date(timestamp).toLocaleTimeString('es-ES', {
    hour: '2-digit',
    minute: '2-digit',
  })

type ThemeData = {
  _id: string
  name: string
  colors: Record<string, string>
  bgGradient: string
  order: number
  creator: string | null
}

const LS_TOKEN = 'chatapp_token'
const LS_ALIASES = 'chat_aliases'
const LS_THEME = 'chatapp_theme'

const loadLocal = <T,>(key: string, fallback: T): T => {
  try {
    const raw = localStorage.getItem(key)
    return raw ? (JSON.parse(raw) as T) : fallback
  } catch {
    return fallback
  }
}

const AuthPage = ({
  onAuth,
}: {
  onAuth: (token: string, username: string) => void
}) => {
  const [mode, setMode] = useState<'login' | 'register'>('login')
  const [username, setUsername] = useState('')
  const [password, setPassword] = useState('')
  const [error, setError] = useState('')
  const [loading, setLoading] = useState(false)

  const handleSubmit = async (event: FormEvent) => {
    event.preventDefault()
    setError('')
    setLoading(true)

    try {
      const res = await fetch(`${API_URL}/auth/${mode}`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ username: username.trim(), password }),
      })

      const data = await res.json()

      if (!res.ok) {
        setError(data.error ?? 'Error desconocido.')
        return
      }

      localStorage.setItem(LS_TOKEN, data.token)
      onAuth(data.token, data.username)
    } catch {
      setError('No se pudo conectar con el servidor.')
    } finally {
      setLoading(false)
    }
  }

  return (
    <div className="page auth-page">
      <div className="auth-card">
        <h1>ChatApp</h1>
        <p className="auth-subtitle">
          {mode === 'login'
            ? 'Inicia sesion para continuar.'
            : 'Crea una cuenta para empezar.'}
        </p>

        <form onSubmit={handleSubmit} className="auth-form">
          <label className="field">
            Usuario
            <input
              value={username}
              onChange={(e) => setUsername(e.target.value)}
              placeholder="Tu nombre de usuario"
              maxLength={24}
              required
              autoFocus
            />
          </label>
          <label className="field">
            Contrasena
            <input
              type="password"
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              placeholder="Minimo 4 caracteres"
              minLength={4}
              required
            />
          </label>

          {error && <p className="auth-error">{error}</p>}

          <button type="submit" disabled={loading || !username.trim() || password.length < 4}>
            {loading ? 'Cargando...' : mode === 'login' ? 'Entrar' : 'Crear cuenta'}
          </button>
        </form>

        <p className="auth-switch">
          {mode === 'login' ? (
            <>
              No tienes cuenta?{' '}
              <button type="button" className="link" onClick={() => { setMode('register'); setError('') }}>
                Registrate
              </button>
            </>
          ) : (
            <>
              Ya tienes cuenta?{' '}
              <button type="button" className="link" onClick={() => { setMode('login'); setError('') }}>
                Inicia sesion
              </button>
            </>
          )}
        </p>
      </div>
    </div>
  )
}

const App = () => {
  const [token, setToken] = useState<string | null>(null)
  const [currentUser, setCurrentUser] = useState<string | null>(null)
  const [authLoading, setAuthLoading] = useState(true)

  const [draft, setDraft] = useState('')
  const [connected, setConnected] = useState(false)
  const [users, setUsers] = useState<string[]>([])
  const [messages, setMessages] = useState<ChatMessage[]>([])
  const [activeUser, setActiveUser] = useState<string | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [showEmojiPicker, setShowEmojiPicker] = useState(false)
  const [tone, setTone] = useState<'default' | 'happy' | 'sad' | 'angry'>('default')
  const [typingUsers, setTypingUsers] = useState<Record<string, boolean>>({})
  const [aliases] = useState<Record<string, string>>(loadLocal(LS_ALIASES, {}))
  const [rooms, setRooms] = useState<RoomInfo[]>([])
  const [activeRoom, setActiveRoom] = useState<string | null>(null)
  const [roomMembers, setRoomMembers] = useState<string[]>([])
  const [roomMessages, setRoomMessages] = useState<RoomMessage[]>([])
  const [roomMode, setRoomMode] = useState(false)
  const [newRoomName, setNewRoomName] = useState('')
  const [themesList, setThemesList] = useState<ThemeData[]>([])
  const [selectedTheme, setSelectedTheme] = useState<string | null>(
    localStorage.getItem(LS_THEME)
  )
  const navigate = useNavigate()
  const location = useLocation()
  const [profileDraft, setProfileDraft] = useState({
    displayName: '',
    bio: '',
    avatar: '',
  })
  const [saving, setSaving] = useState(false)
  const [editorName, setEditorName] = useState('')
  const [editorColors, setEditorColors] = useState({
    surface: '#151923',
    surfaceSoft: '#1b2130',
    surfaceStrong: '#0b0d12',
    accent: '#f4a261',
    accentStrong: '#ffce8b',
    muted: '#9aa4b2',
    gradientStart: '#1e2433',
    gradientEnd: '#0f1115',
  })

  const socketRef = useRef<Socket | null>(null)
  const listRef = useRef<HTMLDivElement | null>(null)
  const typingTimeoutRef = useRef<number | null>(null)

  const isInRoom = currentUser ? users.includes(currentUser) : false
  const canSend = draft.trim().length > 0

  // Verify stored token on mount
  useEffect(() => {
    const stored = localStorage.getItem(LS_TOKEN)
    if (!stored) {
      setAuthLoading(false)
      return
    }

    fetch(`${API_URL}/auth/verify`, {
      headers: { Authorization: `Bearer ${stored}` },
    })
      .then((res) => {
        if (!res.ok) throw new Error()
        return res.json()
      })
      .then((data) => {
        setToken(stored)
        setCurrentUser(data.username)
      })
      .catch(() => {
        localStorage.removeItem(LS_TOKEN)
      })
      .finally(() => setAuthLoading(false))
  }, [])

  // Connect socket when token is ready
  useEffect(() => {
    if (!token || !currentUser) return

    const socket = io(SOCKET_URL, {
      autoConnect: true,
      auth: { token },
    })

    socketRef.current = socket

    socket.on('connect', () => {
      setConnected(true)
    })

    socket.on('disconnect', () => {
      setConnected(false)
      setUsers([])
      setActiveUser(null)
      setMessages([])
      setTypingUsers({})
    })

    socket.on('auth:ready', (payload: { username: string }) => {
      setCurrentUser(payload.username)
    })

    socket.on('auth:error', (payload: { message: string }) => {
      setError(payload?.message ?? 'Error de autenticacion.')
      setTimeout(() => setError(null), 3000)
    })

    socket.on('user:list', (payload: string[]) => {
      const list = payload ?? []
      setUsers(list)
    })

    socket.on(
      'chat:history',
      (payload: { with: string; messages: ChatMessage[] }) => {
        if (!payload) return
        setActiveUser(payload.with)
        setMessages(payload.messages ?? [])
        setError(null)
      }
    )

    socket.on('chat:private', (payload: ChatMessage) => {
      if (!payload) return
      setMessages((prev) => [...prev, payload])
      if (payload.to === currentUser) {
        socket.emit('chat:received', { id: payload.id, from: payload.user })
      }
    })

    socket.on('chat:received', (payload: { id: string }) => {
      if (!payload?.id) return
      setMessages((prev) =>
        prev.map((msg) =>
          msg.id === payload.id ? { ...msg, status: 'delivered' } : msg
        )
      )
    })

    socket.on('chat:error', (payload: { message: string }) => {
      if (!payload?.message) return
      setError(payload.message)
      setTimeout(() => setError(null), 3000)
    })

    socket.on('chat:typing', (payload: TypingEvent) => {
      if (!payload?.from) return
      setTypingUsers((prev) => ({ ...prev, [payload.from]: payload.isTyping }))
    })

    socket.on('room:list', (payload: RoomInfo[]) => {
      setRooms(payload ?? [])
    })

    socket.on('room:created', (payload: { roomId: string; name: string }) => {
      if (!payload) return
      setActiveRoom(payload.roomId)
      setRoomMode(true)
      setRoomMessages([])
    })

    socket.on('room:members', (payload: { roomId: string; members: string[] }) => {
      if (!payload) return
      setRoomMembers(payload.members ?? [])
    })

    socket.on('room:history', (payload: { roomId: string; name: string; messages: RoomMessage[] }) => {
      if (!payload) return
      setActiveRoom(payload.roomId)
      setRoomMessages(payload.messages ?? [])
    })

    socket.on('room:message', (payload: RoomMessage) => {
      if (!payload) return
      setRoomMessages((prev) => [...prev, payload])
    })

    return () => {
      socket.disconnect()
      socketRef.current = null
    }
  }, [token, currentUser])

  useEffect(() => {
    if (!listRef.current) return
    listRef.current.scrollTop = listRef.current.scrollHeight
  }, [messages, activeUser, roomMessages, activeRoom])

  useEffect(() => { localStorage.setItem(LS_ALIASES, JSON.stringify(aliases)) }, [aliases])
  useEffect(() => { localStorage.setItem(LS_THEME, selectedTheme ?? '') }, [selectedTheme])

  useEffect(() => {
    if (!token) return
    fetch(`${API_URL}/themes`, {
      headers: { Authorization: `Bearer ${token}` },
    })
      .then((res) => res.json())
      .then((data) => {
        setThemesList(data ?? [])
        if (!selectedTheme && data?.length) {
          setSelectedTheme(data[0]._id)
        }
      })
      .catch(() => {})
  }, [token])

  useEffect(() => {
    const theme = themesList.find((t) => t._id === selectedTheme)
    if (!theme) {
      document.documentElement.style.cssText = ''
      return
    }

    const root = document.documentElement
    for (const [key, val] of Object.entries(theme.colors)) {
      root.style.setProperty(key, val)
    }
    root.style.setProperty('--bg-gradient', theme.bgGradient)
    document.body.style.background = theme.bgGradient
  }, [selectedTheme, themesList])

  function fetchProfile(_username: string) {
    fetch(`${API_URL}/profile`, {
      headers: { Authorization: `Bearer ${token}` },
    })
      .then((res) => res.json())
      .then((data) => {
        if (data?.username) {
          setProfileDraft({
            displayName: data.displayName ?? '',
            bio: data.bio ?? '',
            avatar: data.avatar ?? '',
          })
        }
      })
      .catch(() => {})
  }

  useEffect(() => {
    if (!currentUser) return
    fetchProfile(currentUser)
  }, [currentUser])

  function handleAvatarFile(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0]
    if (!file) return
    if (!['image/jpeg', 'image/png'].includes(file.type)) {
      setError('Solo se permiten archivos JPG o PNG.')
      return
    }
    if (file.size > 2 * 1024 * 1024) {
      setError('La imagen no puede superar los 2 MB.')
      return
    }
    const reader = new FileReader()
    reader.onload = () => {
      setProfileDraft((prev) => ({ ...prev, avatar: reader.result as string }))
    }
    reader.readAsDataURL(file)
  }

  function handleSaveProfile() {
    setSaving(true)
    setError('')
    fetch(`${API_URL}/profile`, {
      method: 'PUT',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${token}`,
      },
      body: JSON.stringify(profileDraft),
    })
      .then(async (res) => {
        if (!res.ok) {
          const err = await res.json()
          throw new Error(err.error ?? 'Error al guardar')
        }
        return res.json()
      })
      .then((data) => {
        setProfileDraft({
          displayName: data.displayName ?? '',
          bio: data.bio ?? '',
          avatar: data.avatar ?? '',
        })
        navigate('/')
      })
      .catch((err) => setError(err.message))
      .finally(() => setSaving(false))
  }

  function hexToRgba(hex: string, alpha: number) {
    const r = Number.parseInt(hex.slice(1, 3), 16)
    const g = Number.parseInt(hex.slice(3, 5), 16)
    const b = Number.parseInt(hex.slice(5, 7), 16)
    return `rgba(${r},${g},${b},${alpha})`
  }

  function buildThemeColors(c: typeof editorColors) {
    return {
      '--surface': c.surface,
      '--surface-soft': c.surfaceSoft,
      '--surface-strong': c.surfaceStrong,
      '--accent': c.accent,
      '--accent-strong': c.accentStrong,
      '--accent-soft': hexToRgba(c.accent, 0.2),
      '--muted': c.muted,
      '--border': 'rgba(255,255,255,0.06)',
      '--shadow': 'rgba(0,0,0,0.5)',
    }
  }

  function handleCreateTheme() {
    if (!editorName.trim()) {
      setError('El nombre del tema es obligatorio.')
      return
    }
    setSaving(true)
    setError('')

    const colors = buildThemeColors(editorColors)
    const bgGradient = `radial-gradient(circle at top, ${editorColors.gradientStart} 0%, ${editorColors.gradientEnd} 55%)`

    fetch(`${API_URL}/themes`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${token}`,
      },
      body: JSON.stringify({ name: editorName.trim(), colors, bgGradient }),
    })
      .then(async (res) => {
        if (!res.ok) {
          const err = await res.json()
          throw new Error(err.error ?? 'Error al crear tema')
        }
        return res.json()
      })
      .then((created) => {
        setEditorName('')
        setEditorColors({
          surface: '#151923',
          surfaceSoft: '#1b2130',
          surfaceStrong: '#0b0d12',
          accent: '#f4a261',
          accentStrong: '#ffce8b',
          muted: '#9aa4b2',
          gradientStart: '#1e2433',
          gradientEnd: '#0f1115',
        })
        setThemesList((prev) => [...prev, created])
        setSelectedTheme(created._id)
        navigate('/')
      })
      .catch((err) => setError(err.message))
      .finally(() => setSaving(false))
  }

  const handleSend = () => {
    if (!socketRef.current || !canSend || !isInRoom || !activeUser) return
    socketRef.current.emit('chat:private', {
      to: activeUser,
      text: draft.trim(),
      tone,
    })
    setDraft('')
    setShowEmojiPicker(false)
  }

  const handleEmojiClick = (emojiData: EmojiClickData) => {
    setDraft((prev) => `${prev}${emojiData.emoji}`)
  }

  const handleRoomCreate = () => {
    if (!socketRef.current || !connected || !isInRoom) return
    const name = newRoomName.trim()
    if (!name) return
    socketRef.current.emit('room:create', { name })
    setNewRoomName('')
  }

  const handleRoomJoin = (roomId: string) => {
    if (!socketRef.current) return
    socketRef.current.emit('room:join', { roomId })
    setActiveRoom(roomId)
    setRoomMessages([])
  }

  const handleRoomLeave = () => {
    if (!socketRef.current || !activeRoom) return
    socketRef.current.emit('room:leave', { roomId: activeRoom })
    setActiveRoom(null)
    setRoomMode(false)
    setRoomMessages([])
    setRoomMembers([])
  }

  const handleRoomSend = () => {
    if (!socketRef.current || !canSend || !isInRoom || !activeRoom) return
    socketRef.current.emit('room:send', {
      roomId: activeRoom,
      text: draft.trim(),
      tone,
    })
    setDraft('')
  }

  const statusLabel = useMemo(() => {
    if (!connected) return 'Offline'
    if (!isInRoom) return 'Conectado'
    return 'En linea'
  }, [connected, isInRoom])

  const displayName = (user: string) => aliases[user]?.trim() || user

  const socketStatus = (user: string) =>
    users.includes(user) ? 'online' : 'offline'

  const handleLogout = () => {
    socketRef.current?.emit('user:disconnect')
    socketRef.current?.disconnect()
    socketRef.current = null
    localStorage.removeItem(LS_TOKEN)
    setToken(null)
    setCurrentUser(null)
    setConnected(false)
    setUsers([])
    setMessages([])
    setRooms([])
    setActiveUser(null)
    setActiveRoom(null)
    setRoomMessages([])
    setRoomMembers([])
    setError(null)
  }

  if (authLoading) {
    return (
      <div className="page auth-page">
        <div className="auth-card">
          <h1>ChatApp</h1>
          <p className="auth-subtitle">Verificando sesion...</p>
        </div>
      </div>
    )
  }

  if (!token || !currentUser) {
    return <AuthPage onAuth={(t, u) => { setToken(t); setCurrentUser(u) }} />
  }

  return (
    <>
      {location.pathname === '/' && (
        <div className="page">
          <header className="hero compact">
            <div>
              <p className="eyebrow">ChatApp</p>
              <h1>ChatApp</h1>
            </div>
            <div className="status-card">
              <button
                type="button"
                className="ghost status-nav-btn"
                onClick={() => {
                  fetchProfile(currentUser!)
                  navigate('/profile')
                }}
              >
                <div className="user-info">
                  <div
                    className="mini-avatar"
                    style={
                      profileDraft.avatar
                        ? { backgroundImage: `url(${profileDraft.avatar})` }
                        : undefined
                    }
                  >
                    {!profileDraft.avatar && (
                      <span className="mini-avatar-letter">
                        {(profileDraft.displayName || currentUser)?.[0]?.toUpperCase() ?? '?'}
                      </span>
                    )}
                  </div>
                  <div>
                    <p className="label">Usuario</p>
                    <p className="value">
                      {profileDraft.displayName || currentUser}
                    </p>
                  </div>
                </div>
              </button>
              <div>
                <p className="label">Estado</p>
                <p className="value">{statusLabel}</p>
              </div>
              <div>
                <p className="label">Usuarios</p>
                <p className="value">{users.length}</p>
              </div>
              <div className="theme-selector">
                <p className="label">Tema</p>
                <select
                  value={selectedTheme ?? ''}
                  onChange={(e) => setSelectedTheme(e.target.value)}
                >
                  {themesList.map((theme) => (
                    <option key={theme._id} value={theme._id}>
                      {theme.name}{theme.creator ? ` (por ${theme.creator})` : ''}
                    </option>
                  ))}
                </select>
              </div>
              <button
                type="button"
                className="ghost"
                onClick={() => navigate('/theme')}
              >
                + Crear tema
              </button>
              <button type="button" className="ghost logout-btn" onClick={handleLogout}>
                Cerrar sesion
              </button>
            </div>
          </header>

          <main className="grid">
            <section className="panel join-panel">
              {error && <span className="error">{error}</span>}

              <div className="mode-toggle">
                <button
                  type="button"
                  className={!roomMode ? 'active' : ''}
                  onClick={() => setRoomMode(false)}
                >
                  Usuarios
                </button>
                <button
                  type="button"
                  className={roomMode ? 'active' : ''}
                  onClick={() => setRoomMode(true)}
                >
                  Salas
                </button>
              </div>

              {roomMode ? (
                <div className="room-section">
                  <div className="room-create">
                    <input
                      value={newRoomName}
                      onChange={(e) => setNewRoomName(e.target.value)}
                      placeholder="Nombre de sala"
                      maxLength={24}
                    />
                    <button type="button" onClick={handleRoomCreate}>
                      Crear
                    </button>
                  </div>
                  {activeRoom && (
                    <div className="active-room-info">
                      <span>
                        Sala activa:{' '}
                        {rooms.find((r) => r.id === activeRoom)?.name ?? activeRoom}
                      </span>
                      <button type="button" className="ghost" onClick={handleRoomLeave}>
                        Salir
                      </button>
                    </div>
                  )}
                  <div className="user-list">
                    <h3>Salas disponibles</h3>
                    {rooms.length === 0 ? (
                      <p className="empty">No hay salas.</p>
                    ) : (
                      <ul>
                        {rooms.map((room) => (
                          <li key={room.id}>
                            <span>{room.name}</span>
                            <button
                              type="button"
                              onClick={() => handleRoomJoin(room.id)}
                              className={activeRoom === room.id ? 'active' : ''}
                            >
                              {activeRoom === room.id ? 'Dentro' : 'Unirse'}
                            </button>
                          </li>
                        ))}
                      </ul>
                    )}
                  </div>
                </div>
              ) : (
                <div className="user-list">
                  <h3>Usuarios conectados</h3>
                  {users.length <= 1 ? (
                    <p className="empty">Esperando usuarios...</p>
                  ) : (
                    <ul>
                      {users
                        .filter((user) => user !== currentUser)
                        .map((user) => (
                          <li key={user}>
                            <button
                              type="button"
                              className={
                                activeUser === user
                                  ? `status-${socketStatus(user)} active`
                                  : `status-${socketStatus(user)}`
                              }
                              onClick={() => {
                                if (!socketRef.current) return
                                setActiveUser(user)
                                setMessages([])
                                socketRef.current.emit('chat:open', { with: user })
                                setRoomMode(false)
                              }}
                            >
                              {displayName(user)}
                              {aliases[user]?.trim() && (
                                <span className="alias-tag">{user}</span>
                              )}
                              {typingUsers[user] && (
                                <span className="typing-dot">...</span>
                              )}
                            </button>
                          </li>
                        ))}
                    </ul>
                  )}
                </div>
              )}
            </section>

            <section className="panel chat-panel">
              {activeUser && !roomMode && (
                <div className="chat-header">
                  <div className="chat-user-info">
                    <span className="chat-username">{displayName(activeUser)}</span>
                    <span className="chat-substatus">{activeUser}</span>
                    {typingUsers[activeUser] && (
                      <span className="typing-indicator">escribiendo...</span>
                    )}
                  </div>
                </div>
              )}
              {activeRoom && roomMode && (
                <div className="chat-header">
                  <div className="chat-user-info">
                    <span className="chat-username">
                      Sala: {rooms.find((r) => r.id === activeRoom)?.name ?? activeRoom}
                    </span>
                    <span className="chat-substatus">
                      Miembros: {roomMembers.join(', ')}
                    </span>
                  </div>
                </div>
              )}

              <div className="messages" ref={listRef}>
                {roomMode && activeRoom
                  ? roomMessages.length === 0 && (
                      <p className="empty">No hay mensajes en la sala.</p>
                    )
                  : !activeUser && <p className="empty">Selecciona un usuario.</p>}

                {roomMode && activeRoom
                  ? roomMessages.map((msg) => (
                      <div
                        key={msg.id}
                        className={`message ${msg.user === currentUser ? 'own' : ''}`}
                      >
                        <div className="message-user">{msg.user}</div>
                        <div className={`message-bubble tone-${msg.tone}`}>{msg.text}</div>
                        <div className="message-time">{formatTime(msg.timestamp)}</div>
                      </div>
                    ))
                  : messages.map((msg) => (
                      <div
                        key={msg.id}
                        className={`message ${msg.user === currentUser ? 'own' : ''}`}
                      >
                        <div className={`message-bubble tone-${msg.tone}`}>{msg.text}</div>
                        <div className="message-meta">
                          <span className="message-time">{formatTime(msg.timestamp)}</span>
                          {msg.user === currentUser && (
                            <span
                              className={`checkmark ${msg.status === 'delivered' ? 'delivered' : ''}`}
                            >
                              {msg.status === 'delivered' ? (
                                <svg width="16" height="12" viewBox="0 0 16 12" fill="none">
                                  <path d="M1 6.5L4.5 10L11 2" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round"/>
                                  <path d="M8 6.5L11.5 10L18 2" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" opacity="0.5"/>
                                </svg>
                              ) : (
                                <svg width="12" height="12" viewBox="0 0 12 12" fill="none">
                                  <path d="M1 5.5L4.5 9L10 2" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round"/>
                                </svg>
                              )}
                            </span>
                          )}
                        </div>
                      </div>
                    ))}
              </div>

              <div className="compose">
                <div className="compose-row">
                  <label className="emoji-trigger">
                    <button
                      type="button"
                      className="emoji-btn"
                      onClick={() => setShowEmojiPicker(!showEmojiPicker)}
                    >
                      😊
                    </button>
                    {showEmojiPicker && (
                      <div className="emoji-picker-wrapper">
                        <EmojiPicker onEmojiClick={handleEmojiClick} />
                      </div>
                    )}
                  </label>
                  <input
                    value={draft}
                    onChange={(event) => {
                      setDraft(event.target.value)
                      if (activeUser && socketRef.current) {
                        socketRef.current.emit('chat:typing', {
                          to: activeUser,
                          isTyping: event.target.value.length > 0,
                        })
                        if (typingTimeoutRef.current) clearTimeout(typingTimeoutRef.current)
                        typingTimeoutRef.current = window.setTimeout(() => {
                          if (activeUser && socketRef.current) {
                            socketRef.current.emit('chat:typing', {
                              to: activeUser,
                              isTyping: false,
                            })
                          }
                        }, 1500)
                      }
                    }}
                    placeholder={
                      roomMode && activeRoom
                        ? 'Escribe un mensaje a la sala...'
                        : 'Escribe un mensaje...'
                    }
                    maxLength={2000}
                    disabled={!isInRoom || !((roomMode && activeRoom) || activeUser)}
                    onKeyDown={(event) => {
                      if (event.key === 'Enter' && !event.shiftKey) {
                        event.preventDefault()
                        if (roomMode && activeRoom) {
                          handleRoomSend()
                        } else {
                          handleSend()
                        }
                      }
                    }}
                  />
                  <label className="tone-label">
                    <select
                      value={tone}
                      onChange={(event) =>
                        setTone(event.target.value as 'default' | 'happy' | 'sad' | 'angry')
                      }
                    >
                      <option value="default">Neutro</option>
                      <option value="happy">Entusiasta</option>
                      <option value="sad">Triste</option>
                      <option value="angry">Enojo</option>
                    </select>
                  </label>
                </div>
                <button
                  type="button"
                  onClick={roomMode && activeRoom ? handleRoomSend : handleSend}
                  disabled={
                    !canSend || !isInRoom || !((roomMode && activeRoom) || activeUser)
                  }
                >
                  Enviar
                </button>
              </div>
            </section>
          </main>
        </div>
      )}

      {location.pathname === '/profile' && (
        <div className="page-full">
          <header className="hero compact page-header">
            <button type="button" className="ghost back-btn" onClick={() => navigate('/')}>
              ← Volver
            </button>
            <h2>Perfil</h2>
          </header>
          <div className="page-content">
            {error && <span className="error">{error}</span>}
            <div className="profile-card">
              <div className="avatar-section">
                <div
                  className="avatar-preview"
                  style={{
                    backgroundImage: profileDraft.avatar
                      ? `url(${profileDraft.avatar})`
                      : undefined,
                  }}
                >
                  {!profileDraft.avatar && (
                    <span className="avatar-placeholder">
                      {(profileDraft.displayName || currentUser)?.[0]?.toUpperCase() ?? '?'}
                    </span>
                  )}
                </div>
                <label className="ghost avatar-upload">
                  Cambiar foto
                  <input
                    type="file"
                    accept="image/jpeg,image/png"
                    onChange={handleAvatarFile}
                  />
                </label>
              </div>

              <label className="field">
                <span>Nombre de usuario</span>
                <input value={currentUser ?? ''} disabled />
              </label>

              <label className="field">
                <span>Nombre para mostrar</span>
                <input
                  value={profileDraft.displayName}
                  onChange={(e) =>
                    setProfileDraft((prev) => ({ ...prev, displayName: e.target.value }))
                  }
                  placeholder="Como quieres que te vean"
                />
              </label>

              <label className="field">
                <span>Bio</span>
                <textarea
                  value={profileDraft.bio}
                  onChange={(e) =>
                    setProfileDraft((prev) => ({ ...prev, bio: e.target.value }))
                  }
                  placeholder="Cuentanos algo sobre ti"
                  rows={3}
                />
              </label>

              <div className="profile-actions">
                <button type="button" className="ghost" onClick={() => navigate('/')}>
                  Cancelar
                </button>
                <button
                  type="button"
                  className="primary"
                  onClick={handleSaveProfile}
                  disabled={saving}
                >
                  {saving ? 'Guardando...' : 'Guardar'}
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      {location.pathname === '/theme' && (
        <div className="page-full">
          <header className="hero compact page-header">
            <button type="button" className="ghost back-btn" onClick={() => navigate('/')}>
              ← Volver
            </button>
            <h2>Crear tema</h2>
          </header>
          <div className="page-content">
            {error && <span className="error">{error}</span>}
            <div className="profile-card theme-editor-card">
              <label className="field">
                <span>Nombre del tema</span>
                <input
                  value={editorName}
                  onChange={(e) => setEditorName(e.target.value)}
                  placeholder="Mi tema personalizado"
                />
              </label>

              <p className="field-label">Colores del tema</p>
              <div className="color-grid">
                <label className="color-field">
                  <span>Surface</span>
                  <input
                    type="color"
                    value={editorColors.surface}
                    onChange={(e) =>
                      setEditorColors((p) => ({ ...p, surface: e.target.value }))
                    }
                  />
                </label>
                <label className="color-field">
                  <span>Surface soft</span>
                  <input
                    type="color"
                    value={editorColors.surfaceSoft}
                    onChange={(e) =>
                      setEditorColors((p) => ({ ...p, surfaceSoft: e.target.value }))
                    }
                  />
                </label>
                <label className="color-field">
                  <span>Surface strong</span>
                  <input
                    type="color"
                    value={editorColors.surfaceStrong}
                    onChange={(e) =>
                      setEditorColors((p) => ({ ...p, surfaceStrong: e.target.value }))
                    }
                  />
                </label>
                <label className="color-field">
                  <span>Accent</span>
                  <input
                    type="color"
                    value={editorColors.accent}
                    onChange={(e) =>
                      setEditorColors((p) => ({ ...p, accent: e.target.value }))
                    }
                  />
                </label>
                <label className="color-field">
                  <span>Accent strong</span>
                  <input
                    type="color"
                    value={editorColors.accentStrong}
                    onChange={(e) =>
                      setEditorColors((p) => ({ ...p, accentStrong: e.target.value }))
                    }
                  />
                </label>
                <label className="color-field">
                  <span>Muted</span>
                  <input
                    type="color"
                    value={editorColors.muted}
                    onChange={(e) =>
                      setEditorColors((p) => ({ ...p, muted: e.target.value }))
                    }
                  />
                </label>
                <label className="color-field">
                  <span>Gradiente inicio</span>
                  <input
                    type="color"
                    value={editorColors.gradientStart}
                    onChange={(e) =>
                      setEditorColors((p) => ({ ...p, gradientStart: e.target.value }))
                    }
                  />
                </label>
                <label className="color-field">
                  <span>Gradiente fin</span>
                  <input
                    type="color"
                    value={editorColors.gradientEnd}
                    onChange={(e) =>
                      setEditorColors((p) => ({ ...p, gradientEnd: e.target.value }))
                    }
                  />
                </label>
              </div>

              <p className="field-label">Vista previa</p>
              <div
                className="theme-preview"
                style={{
                  background: `radial-gradient(circle at top, ${editorColors.gradientStart} 0%, ${editorColors.gradientEnd} 55%)`,
                  border: '1px solid rgba(255,255,255,0.06)',
                }}
              >
                <span
                  className="preview-chip"
                  style={{ background: editorColors.surface, color: editorColors.muted }}
                >
                  Surface
                </span>
                <span
                  className="preview-chip"
                  style={{ background: editorColors.accent, color: '#0f1115' }}
                >
                  Accent
                </span>
                <span
                  className="preview-chip"
                  style={{ background: editorColors.surfaceStrong, color: editorColors.muted }}
                >
                  Strong
                </span>
              </div>

              <div className="profile-actions">
                <button type="button" className="ghost" onClick={() => navigate('/')}>
                  Cancelar
                </button>
                <button
                  type="button"
                  className="primary"
                  onClick={handleCreateTheme}
                  disabled={saving}
                >
                  {saving ? 'Guardando...' : 'Guardar tema'}
                </button>
              </div>
            </div>
          </div>
        </div>
      )}
    </>
  )
}

export default App
