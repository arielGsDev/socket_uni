import mongoose, { Schema, type Document } from 'mongoose'

export interface IMessage extends Document {
  user: string
  to: string
  pairKey: string
  text: string
  tone: 'default' | 'happy' | 'sad' | 'angry'
  status: 'sent' | 'delivered'
  timestamp: Date
}

const MessageSchema = new Schema<IMessage>(
  {
    user: { type: String, required: true },
    to: { type: String, required: true },
    pairKey: { type: String, required: true, index: true },
    text: { type: String, required: true },
    tone: {
      type: String,
      enum: ['default', 'happy', 'sad', 'angry'],
      default: 'default',
    },
    status: {
      type: String,
      enum: ['sent', 'delivered'],
      default: 'sent',
    },
    timestamp: { type: Date, default: Date.now },
  },
  { timestamps: false }
)

MessageSchema.index({ pairKey: 1, timestamp: -1 })

export const Message = mongoose.model<IMessage>('Message', MessageSchema)
