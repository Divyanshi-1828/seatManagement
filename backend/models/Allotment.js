// models/Allotment.js
import mongoose from "mongoose";

const allotSchema = new mongoose.Schema({
  student: { type: mongoose.Schema.Types.ObjectId, ref: "Student", required: true },
  room: { type: mongoose.Schema.Types.ObjectId, ref: "Room", required: true },
  row: Number,
  col: Number,
  seatCode: String, // A1, B3 etc
  shift: Number, // 1 or 2
  date: String, // YYYY-MM-DD
  time: String, // HH:mm
  seatLabel: String // Roomno.-A1-StudentRollno(233143)
}, { timestamps: true });

export default mongoose.model("Allotment", allotSchema);
