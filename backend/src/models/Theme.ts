import mongoose, { Schema, type Document } from 'mongoose'

export interface ITheme extends Document {
  name: string
  colors: Record<string, string>
  bgGradient: string
  order: number
  creator: string | null
}

const ThemeSchema = new Schema<ITheme>(
  {
    name: { type: String, required: true },
    colors: { type: Schema.Types.Mixed, required: true },
    bgGradient: { type: String, required: true },
    order: { type: Number, default: 0 },
    creator: { type: String, default: null },
  },
  { timestamps: false }
)

export const Theme = mongoose.model<ITheme>('Theme', ThemeSchema)
