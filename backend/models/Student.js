// models/Student.js
import mongoose from "mongoose";

const studentSchema = new mongoose.Schema({
  roll: { type: String, unique: true, required: true }, // six-digit string
  name: { type: String },
  dept: { type: String },
  sem: { type: Number, required: true },
  shift: { type: Number } // computed (1 or 2)
}, { timestamps: true });

export default mongoose.model("Student", studentSchema);
