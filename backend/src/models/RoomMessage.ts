import mongoose, { Schema, type Document } from 'mongoose'

export interface IRoomMessage extends Document {
  roomId: string
  user: string
  text: string
  tone: 'default' | 'happy' | 'sad' | 'angry'
  timestamp: Date
}

const RoomMessageSchema = new Schema<IRoomMessage>(
  {
    roomId: { type: String, required: true, index: true },
    user: { type: String, required: true },
    text: { type: String, required: true },
    tone: {
      type: String,
      enum: ['default', 'happy', 'sad', 'angry'],
      default: 'default',
    },
    timestamp: { type: Date, default: Date.now },
  },
  { timestamps: false }
)

RoomMessageSchema.index({ roomId: 1, timestamp: -1 })

export const RoomMessage = mongoose.model<IRoomMessage>(
  'RoomMessage',
  RoomMessageSchema
)
