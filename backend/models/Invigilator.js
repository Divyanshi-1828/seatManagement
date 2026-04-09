// models/Invigilator.js
import mongoose from "mongoose";

const invigSchema = new mongoose.Schema({
  name: { type: String, required: true },
  empId: { type: String, unique: true, required: true },
  dept: String,
  phone: String,
  email: String
}, { timestamps: true });

export default mongoose.model("Invigilator", invigSchema);
