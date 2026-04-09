// index.js
import express from "express";
import bodyParser from "body-parser";
import mongoose from "mongoose";
import cors from "cors";
import bcrypt from "bcrypt";
import jwt from "jsonwebtoken";
import dotenv from "dotenv";
import fs from "fs";
import PDFDocument from "pdfkit";
import { parse } from "csv-parse/sync";

import User from "./models/User.js";
import Student from "./models/Student.js";
import Room from "./models/Room.js";
import Allotment from "./models/Allotment.js";
import Invigilator from "./models/Invigilator.js";
import InvigAssignment from "./models/InvigAssignment.js";
import { generateAllotments, seatCodeFrom } from "./services/seatGenerator.js";

dotenv.config();
//latest commit from ritesh onn 09/04/2026
const app = express();
app.use(cors({
  origin: "http://localhost:5173",
  methods: ["GET", "POST", "PUT", "DELETE"],
  credentials: true
}));
// Add specific frontend url in cors


app.use(bodyParser.json({ limit: "10mb" }));

const PORT = process.env.PORT || 4000;
const MONGO_URI = process.env.MONGO_URI || "mongodb://localhost:27017/examseat";
const JWT_SECRET = process.env.JWT_SECRET || "devsecret";

// Connect DB
mongoose.connect(MONGO_URI, { autoIndex: true }).then(() => console.log("Mongo connected")).catch(err => { console.error(err); process.exit(1); });

/* -------------------------
   Auth helpers
   ------------------------- */
function authMiddleware(req, res, next) {
  const h = req.headers["authorization"];
  if (!h) return res.status(401).json({ error: "Missing auth header" });
  const token = h.split(" ")[1];
  try {
    const p = jwt.verify(token, JWT_SECRET);
    req.user = p;
    return next();
  } catch (e) {
    return res.status(401).json({ error: "Invalid token" });
  }
}

/* -------------------------
   Auth endpoints
   ------------------------- */
// POST /auth/setup { username, password }  -> create admin (run once)
// POST /auth/login { username, password } -> get token
app.post("/auth/setup", async (req, res) => {
  const { username, password } = req.body;
  if (!username || !password) return res.status(400).json({ error: "username+password required" });
  const exists = await User.findOne({ username });
  if (exists) return res.status(400).json({ error: "user exists" });
  const hash = await bcrypt.hash(password, 10);
  const u = new User({ username, passwordHash: hash });
  await u.save();
  res.json({ ok: true });
});

app.post("/auth/login", async (req, res) => {
  const { username, password } = req.body;
  if (!username || !password) return res.status(400).json({ error: "username+password" });
  const u = await User.findOne({ username });
  if (!u) return res.status(401).json({ error: "invalid" });
  const ok = await bcrypt.compare(password, u.passwordHash);
  if (!ok) return res.status(401).json({ error: "invalid" });
  const token = jwt.sign({ id: u._id, username: u.username }, JWT_SECRET, { expiresIn: "6h" });
  res.json({ token });
});

app.post("/auth/register", async (req, res) => {
  const { username, password } = req.body;
  if (!username || !password) {
    return res.status(400).json({ error: "Username and password are required" });     
  }
 
  try {
    const userExists = await User.findOne({ username });
    if (userExists) {
      return res.status(400).json({ error: "Username already exists" });
    }
    const passwordHash = await bcrypt.hash(password, 10);
    const user = new User({ username, passwordHash });
    await user.save();
    res.status(201).json({ ok: true, message: "User registered successfully" });      
  } catch (error) {
    res.status(500).json({ error: "Server error" });
  }
});


/* -------------------------
   Students endpoints
   ------------------------- */
/**
 * POST /students/import-csv
 * body: { csv: string } - CSV lines "roll,name,dept,sem"
 */
app.post("/students/import-csv", authMiddleware, async (req, res) => {
  try {
    const csvText = req.body.csv;
    if (!csvText) return res.status(400).json({ error: "csv required" });
    // parse sync for simplicity - tolerate header or not
    const records = parse(csvText, { trim: true, skip_empty_lines: true });
    // If first row looks like header, ignore it
    if (records.length === 0) return res.status(400).json({ error: "no rows" });
    const first = records[0];
    if (typeof first[0] === "string" && first[0].toLowerCase().includes("roll")) {
      records.shift();
    }
    const ops = [];
    for (const row of records) {
      const [roll, name, dept, semRaw] = row.map(v => (v || "").toString().trim());
      if (!roll) continue;
      const sem = Number(semRaw) || 1;
      const shift = (sem % 2 === 1) ? 1 : 2;
      ops.push({
        updateOne: {
          filter: { roll },
          update: { $set: { roll, name, dept, sem, shift } },
          upsert: true
        }
      });
    }
    if (ops.length === 0) return res.status(400).json({ error: "no valid rows" });
    const resu = await Student.bulkWrite(ops);
    res.json({ ok: true, upserted: resu.nUpserted || 0 });
  } catch (e) {
    console.error(e);
    res.status(500).json({ error: e.message });
  }
});

app.get("/students/meta", authMiddleware, async (req, res) => {
  try {
    const depts = await Student.distinct("dept");
    const sems = await Student.distinct("sem");
    res.json({ depts: depts.sort(), sems: sems.sort((a,b)=>a-b) });
  } catch (e) {
    res.status(500).json({ error: e.message });
  }
});

app.get("/students", authMiddleware, async (req, res) => {
  const s = await Student.find().lean();
  res.json(s);
});

app.post("/students", authMiddleware, async (req, res) => {
  const { roll, name, dept, sem } = req.body;
  if (!roll || !sem) return res.status(400).json({ error: "roll+sem required" });
  const shift = (Number(sem) % 2 === 1) ? 1 : 2;
  const st = new Student({ roll, name, dept, sem, shift });
  await st.save();
  res.json(st);
});

/* -------------------------
   Rooms endpoints
   ------------------------- */
app.post("/rooms", authMiddleware, async (req, res) => {
  const { name, rows, cols, location } = req.body;
  if (!name || !rows || !cols) return res.status(400).json({ error: "name rows cols required" });
  const rm = new Room({ name, rows, cols, location });
  await rm.save();
  res.json(rm);
});

app.get("/rooms", authMiddleware, async (req, res) => {
  const r = await Room.find().lean();
  res.json(r);
});

/* -------------------------
   Generate allotment
   ------------------------- */
/**
 * POST /generate
 * body: { shift: 1|2, seed: number (opt), date: string, time: string, depts: [], sems: [] }
 * Behavior: deletes existing allotments for shift+date, generates fresh ones and stores them.
 */
app.post("/generate", authMiddleware, async (req, res) => {
  try {
    const shift = Number(req.body.shift) || 1;
    const seed = Number(req.body.seed || 1);
    const { date, time, deptSemCombinations } = req.body;

    if (!date) return res.status(400).json({ error: "Date is required" });
    if (!deptSemCombinations || deptSemCombinations.length === 0) return res.status(400).json({ error: "At least one Department-Semester combination is required" });

    const rooms = await Room.find().lean();
    
    const query = { $or: deptSemCombinations.map(combo => ({ dept: combo.dept, sem: combo.sem })) };
    const students = await Student.find(query).lean();

    // 1. Fetch existing allotments for this Date+Shift
    const existing = await Allotment.find({ shift, date }).populate("student").lean();

    // 2. Filter: Delete matches, Block non-matches
    const toDeleteIds = [];
    const blockers = [];

    for (const a of existing) {
      if (!a.student) continue; // Safety check
      const isTarget = deptSemCombinations.some(combo => 
        combo.dept === a.student.dept && Number(combo.sem) === Number(a.student.sem)
      );

      if (isTarget) {
        toDeleteIds.push(a._id);
      } else {
        blockers.push({
          room: String(a.room._id || a.room), // Handle populated vs unpopulated room just in case, though we usually need ID
          row: a.row,
          col: a.col,
          student: a.student
        });
      }
    }

    // 3. Delete previous for these specific depts/sems
    if (toDeleteIds.length > 0) {
      await Allotment.deleteMany({ _id: { $in: toDeleteIds } });
    }

    // 4. Generate with blockers
    const { allotments, notPlaced } = generateAllotments({ students, rooms, shift, seed, occupied: blockers });

    // persist
    const docs = allotments.map(a => ({
      student: a.student._id,
      room: a.room._id,
      row: a.row,
      col: a.col,
      seatCode: a.seatCode,
      shift: a.shift,
      date,
      time,
      seatLabel: `${a.room.name}.-${a.seatCode}-StudentRollno(${a.student.roll})`
    }));

    if (docs.length) await Allotment.insertMany(docs);

    res.json({ ok: true, count: docs.length, notPlaced });
  } catch (e) {
    console.error(e);
    res.status(500).json({ error: e.message });
  }
});

/* -------------------------
   Allotments query / export
   ------------------------- */
app.get("/allotments", authMiddleware, async (req, res) => {
  const shift = Number(req.query.shift) || 1;
  const date = req.query.date;
  const roomId = req.query.roomId || null;
  const q = { shift };
  if (date) q.date = date;
  if (roomId) q.room = roomId;
  const data = await Allotment.find(q).populate("student").populate("room").lean();
  res.json(data);
});

app.get("/export/csv", authMiddleware, async (req, res) => {
  const shift = Number(req.query.shift) || 1;
  const date = req.query.date;
  const q = { shift };
  if (date) q.date = date;
  const data = await Allotment.find(q).populate("student").populate("room").lean();
  const rows = [["roll","name","dept","sem","room","row","col","seatCode","shift","date","time","seatLabel"]];
  for (const d of data) {
    rows.push([d.student.roll, d.student.name, d.student.dept, d.student.sem, d.room.name, d.row, d.col, d.seatCode, d.shift, d.date || "", d.time || "", d.seatLabel]);
  }
  const csv = rows.map(r => r.map(v => `"${String(v).replace(/"/g,'""')}"`).join(",")).join("\n");
  res.setHeader("Content-disposition", `attachment; filename=allotment_shift${shift}.csv`);
  res.setHeader("Content-Type", "text/csv");
  res.send(csv);
});

/* -------------------------
   Export PDF (movie-ticket style)
   ------------------------- */
app.get("/export/pdf", authMiddleware, async (req, res) => {
  try {
    const { roomId } = req.query;
    const shift = Number(req.query.shift) || 1;
    const date = req.query.date;
    if (!roomId) return res.status(400).json({ error: "roomId required" });

    const room = await Room.findById(roomId).lean();
    if (!room) return res.status(404).json({ error: "room not found" });

    const q = { room: roomId, shift };
    if (date) q.date = date;
    const data = await Allotment.find(q).populate("student").lean();

    // Build seat map
    const seatMap = {};
    data.forEach(a => { seatMap[`${a.row},${a.col}`] = a; });

    // PDF layout using pdfkit
    const doc = new PDFDocument({ size: "A4", margin: 36 });
    res.setHeader("Content-disposition", `attachment; filename=seating_${room.name}_shift${shift}.pdf`);
    res.setHeader("Content-Type", "application/pdf");
    doc.pipe(res);

    doc.fontSize(14).text(`Room: ${room.name}   Shift: ${shift === 1 ? "10:00-13:00" : "14:00-17:00"}`, { align: "center" });
    doc.moveDown(0.5);

    const pageWidth = doc.page.width - doc.page.margins.left - doc.page.margins.right;
    const seatW = Math.min(60, Math.floor((pageWidth - (room.cols - 1)*8) / room.cols));
    const seatH = 40;
    const startX = doc.page.margins.left;
    let y = doc.y;

    for (let r = 1; r <= room.rows; r++) {
      let x = startX;
      for (let c = 1; c <= room.cols; c++) {
        doc.rect(x, y, seatW, seatH).stroke();
        const key = `${r},${c}`;
        const a = seatMap[key];
        if (a && a.student) {
          const label = `${a.student.roll}`;
          doc.fontSize(8).text(label, x + 4, y + 10, { width: seatW - 8 });
        } else {
          doc.fontSize(8).text("-", x + 4, y + 10);
        }
        x += seatW + 8;
      }
      y += seatH + 10;
      if (y + seatH > doc.page.height - doc.page.margins.bottom) {
        doc.addPage();
        y = doc.page.margins.top;
      }
    }

    doc.end();
  } catch (e) {
    console.error(e);
    res.status(500).json({ error: e.message });
  }
});


/* -------------------------
   invigilators endpoints
   ------------------------- */
// (Similar endpoints for invigilators can be added here)

// Create invigilator
app.post("/invigilators", authMiddleware, async (req, res) => {
  try {
    const { name, empId, dept, phone, email } = req.body;
    if (!name || !empId) return res.status(400).json({ error: "name+empId required" });
    const inv = new Invigilator({ name, empId, dept, phone, email });
    await inv.save();
    res.json(inv);
  } catch (e) {
    if (e.code === 11000) return res.status(400).json({ error: "empId already exists" });
    res.status(500).json({ error: e.message });
  }
});

// List invigilators
app.get("/invigilators", authMiddleware, async (req, res) => {
  const list = await Invigilator.find().lean();
  res.json(list);
});

// Assign invigilators automatically to rooms for a shift
// Body: { shift: 1, date, time, assignments: [], distributors: [] }
app.post("/assign-invigilators", async (req, res) => {
  try {
    const { shift, date, time, assignments, distributors } = req.body;

    if (!shift || !date) {
      return res.status(400).json({ error: 'Shift and Date are required.' });
    }

    // 1. Find which rooms actually have students
    const occupiedRoomIds = await Allotment.find({ shift, date }).distinct('room');
    const occupiedSet = new Set(occupiedRoomIds.map(id => String(id)));

    // 2. Clear previous assignments for this Shift+Date
    await InvigAssignment.deleteMany({ shift, date });

    const newAssignments = [];

    // 3. Process Room Assignments (only if room is occupied)
    if (assignments && Array.isArray(assignments)) {
      for (const assignment of assignments) {
        if (!occupiedSet.has(String(assignment.room))) continue; // Skip empty room

        for (const invigilatorId of assignment.invigilators) {
          newAssignments.push({
            shift,
            date,
            time,
            room: assignment.room,
            invigilator: invigilatorId,
            role: 'room'
          });
        }
      }
    }

    // 4. Process Distributors
    if (distributors && Array.isArray(distributors)) {
      for (const distId of distributors) {
        newAssignments.push({
          shift,
          date,
          time,
          room: null,
          invigilator: distId,
          role: 'distributor'
        });
      }
    }

    if (newAssignments.length > 0) {
      await InvigAssignment.insertMany(newAssignments);
    }

    res.json({ ok: true, assigned: newAssignments.length });
  } catch (error) {
    console.error('Error assigning invigilators:', error);
    res.status(500).json({ error: 'Server error' });
  }
});

app.get("/invigilator-assignments", authMiddleware, async (req, res) => {
  try {
    const { shift, date } = req.query;
    const q = { shift };
    if (date) q.date = date;
    
    const assignments = await InvigAssignment.find(q)
      .populate('invigilator')
      .populate('room');
    res.json(assignments);
  } catch (error) {
    console.error('Error fetching assignments:', error);
    res.status(500).json({ error: 'Server error' });
  }
});







app.get("/schedules", authMiddleware, async (req, res) => {
  try {
    // Aggregate to find distinct date/shift pairs
    const schedules = await Allotment.aggregate([
      { $group: { _id: { date: "$date", shift: "$shift", time: "$time" } } },
      { $sort: { "_id.date": 1, "_id.shift": 1 } }
    ]);
    res.json(schedules.map(s => s._id));
  } catch (e) {
    res.status(500).json({ error: e.message });
  }
});

app.get("/export/room-grid", authMiddleware, async (req, res) => {
  const { roomId } = req.query;
  const shift = Number(req.query.shift) || 1;
  const date = req.query.date;
  if (!roomId) return res.status(400).json({ error: "roomId required" });
  const room = await Room.findById(roomId).lean();
  if (!room) return res.status(404).json({ error: "room not found" });
  
  const q = { room: roomId, shift };
  if (date) q.date = date;
  const data = await Allotment.find(q).populate("student").lean();

  // if format=json, return json
  if (req.query.format === "json") {
    return res.json({ room, shift, seats: data });
  }

  // otherwise CSV
  const rows = [["roll","name","dept","sem","room","row","col","seatCode","seatLabel"]];
  data.forEach(d => rows.push([d.student.roll, d.student.name, d.student.dept, d.student.sem, d.room.name, d.row, d.col, d.seatCode, d.seatLabel]));
  const csv = rows.map(r => r.map(v => `"${String(v).replace(/"/g,'""')}"`).join(",")).join("\n");
  res.setHeader("Content-disposition", `attachment; filename=room_${room.name}_shift${shift}.csv`);
  res.setHeader("Content-Type", "text/csv");
  res.send(csv);
});



app.get("/", (req, res) => res.json({ ok: true }));

app.listen(PORT, () => console.log(`Server running on http://localhost:${PORT}`));
