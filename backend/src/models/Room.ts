import mongoose, { Schema, type Document } from 'mongoose'

export interface IRoom extends Document {
  roomId: string
  name: string
  members: string[]
  createdAt: Date
}

const RoomSchema = new Schema<IRoom>(
  {
    roomId: { type: String, required: true, unique: true, index: true },
    name: { type: String, required: true },
    members: [{ type: String }],
    createdAt: { type: Date, default: Date.now },
  },
  { timestamps: false }
)

export const Room = mongoose.model<IRoom>('Room', RoomSchema)
