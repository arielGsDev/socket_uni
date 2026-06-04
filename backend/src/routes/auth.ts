import { Router, type Request, type Response } from 'express'
import jwt from 'jsonwebtoken'
import { User } from '../models/User'

const JWT_SECRET = process.env.JWT_SECRET ?? 'chatapp_secret_change_in_prod'

const router = Router()

router.post('/register', async (req: Request, res: Response) => {
  try {
    const { username, password } = req.body

    if (!username || !password) {
      res.status(400).json({ error: 'Username y password requeridos.' })
      return
    }

    if (username.trim().length < 2 || password.length < 4) {
      res
        .status(400)
        .json({ error: 'Minimo 2 caracteres para username y 4 para password.' })
      return
    }

    const existing = await User.findOne({ username: username.trim() })
    if (existing) {
      res.status(409).json({ error: 'El usuario ya existe.' })
      return
    }

    const user = await User.create({ username: username.trim(), password })
    const token = jwt.sign({ username: user.username }, JWT_SECRET, {
      expiresIn: '7d',
    })

    res.status(201).json({ token, username: user.username })
  } catch (err) {
    console.error('Register error:', err)
    res.status(500).json({ error: 'Error interno del servidor.' })
  }
})

router.post('/login', async (req: Request, res: Response) => {
  try {
    const { username, password } = req.body

    if (!username || !password) {
      res.status(400).json({ error: 'Username y password requeridos.' })
      return
    }

    const user = await User.findOne({ username: username.trim() })
    if (!user) {
      res.status(401).json({ error: 'Credenciales invalidas.' })
      return
    }

    const valid = await user.comparePassword(password)
    if (!valid) {
      res.status(401).json({ error: 'Credenciales invalidas.' })
      return
    }

    const token = jwt.sign({ username: user.username }, JWT_SECRET, {
      expiresIn: '7d',
    })

    res.json({ token, username: user.username })
  } catch (err) {
    console.error('Login error:', err)
    res.status(500).json({ error: 'Error interno del servidor.' })
  }
})

router.get('/verify', async (req: Request, res: Response) => {
  try {
    const auth = req.headers.authorization
    if (!auth?.startsWith('Bearer ')) {
      res.status(401).json({ error: 'Token requerido.' })
      return
    }

    const token = auth.slice(7)
    const decoded = jwt.verify(token, JWT_SECRET) as { username: string }
    const user = await User.findOne({ username: decoded.username })
    if (!user) {
      res.status(401).json({ error: 'Usuario no encontrado.' })
      return
    }

    res.json({ username: user.username })
  } catch {
    res.status(401).json({ error: 'Token invalido.' })
  }
})

export default router
