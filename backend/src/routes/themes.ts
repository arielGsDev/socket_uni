import { Router, type Request, type Response } from 'express'
import jwt from 'jsonwebtoken'
import { Theme } from '../models/Theme'

const JWT_SECRET = process.env.JWT_SECRET ?? 'chatapp_secret_change_in_prod'

const router = Router()

function getUsername(req: Request, res: Response): string | null {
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

router.get('/', async (_req: Request, res: Response) => {
  try {
    const themes = await Theme.find().sort({ order: 1 }).lean()
    res.json(themes)
  } catch {
    res.status(500).json({ error: 'Error al obtener temas.' })
  }
})

router.post('/', async (req: Request, res: Response) => {
  const username = getUsername(req, res)
  if (!username) return

  try {
    const { name, colors, bgGradient } = req.body
    if (!name || !colors || !bgGradient) {
      res.status(400).json({ error: 'Faltan campos: name, colors, bgGradient.' })
      return
    }

    const last = await Theme.findOne().sort({ order: -1 }).lean()
    const order = (last?.order ?? -1) + 1

    const theme = await Theme.create({
      name,
      colors,
      bgGradient,
      order,
      creator: username,
    })

    res.status(201).json(theme)
  } catch {
    res.status(500).json({ error: 'Error al crear tema.' })
  }
})

export default router
