// server/models/Request.js
const mongoose = require("mongoose");

const ReplySchema = new mongoose.Schema(
  {
    message: { type: String, required: true },
    createdAt: { type: Date, default: Date.now },
    author: { type: String }, // optional (admin name or system)
  },
  { _id: false }
);

const NoteSchema = new mongoose.Schema(
  {
    note: { type: String, required: true },
    createdAt: { type: Date, default: Date.now },
    author: { type: String },
  },
  { _id: false }
);

const RequestSchema = new mongoose.Schema(
  {
    name: { type: String },
    email: { type: String },
    phone: { type: String },
    type: { type: String, default: "general" },
    message: { type: String },
    status: {
      type: String,
      enum: ["pending", "in-progress", "resolved"],
      default: "pending",
    },
    source: { type: String, default: "web" },
    ip: { type: String },
    replies: { type: [ReplySchema], default: [] },
    notes: { type: [NoteSchema], default: [] },
  },
  { timestamps: true }
);

module.exports = mongoose.model("Request", RequestSchema);
