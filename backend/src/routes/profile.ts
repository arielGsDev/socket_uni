import { Router, type Request, type Response } from 'express'
import jwt from 'jsonwebtoken'
import { User } from '../models/User'

const JWT_SECRET = process.env.JWT_SECRET ?? 'chatapp_secret_change_in_prod'

const router = Router()

function getUser(req: Request, res: Response) {
  const auth = req.headers.authorization
  if (!auth?.startsWith('Bearer ')) {
    res.status(401).json({ error: 'Token requerido.' })
    return null
  }
  try {
    const token = auth.slice(7)
    const decoded = jwt.verify(token, JWT_SECRET) as { username: string }
    return decoded.username
  } catch {
    res.status(401).json({ error: 'Token invalido.' })
    return null
  }
}

router.get('/', async (req: Request, res: Response) => {
  const username = getUser(req, res)
  if (!username) return

  try {
    const user = await User.findOne({ username }).lean()
    if (!user) {
      res.status(404).json({ error: 'Usuario no encontrado.' })
      return
    }

    res.json({
      username: user.username,
      displayName: user.displayName ?? '',
      bio: user.bio ?? '',
      avatar: user.avatar ?? '',
      createdAt: user.createdAt,
    })
  } catch {
    res.status(500).json({ error: 'Error al obtener perfil.' })
  }
})

router.put('/', async (req: Request, res: Response) => {
  const username = getUser(req, res)
  if (!username) return

  try {
    const { displayName, bio, avatar } = req.body

    if (avatar && typeof avatar === 'string' && avatar.length > 5 * 1024 * 1024) {
      res.status(400).json({ error: 'La imagen no puede exceder 5 MB.' })
      return
    }

    const update: Record<string, string> = {}
    if (typeof displayName === 'string') update.displayName = displayName
    if (typeof bio === 'string') update.bio = bio
    if (typeof avatar === 'string') update.avatar = avatar

    const user = await User.findOneAndUpdate(
      { username },
      { $set: update },
      { new: true }
    ).lean()

    if (!user) {
      res.status(404).json({ error: 'Usuario no encontrado.' })
      return
    }

    res.json({
      username: user.username,
      displayName: user.displayName ?? '',
      bio: user.bio ?? '',
      avatar: user.avatar ?? '',
      createdAt: user.createdAt,
    })
  } catch {
    res.status(500).json({ error: 'Error al actualizar perfil.' })
  }
})

export default router
