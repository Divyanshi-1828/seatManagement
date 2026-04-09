import React, { useEffect, useState, useRef } from "react";
import html2pdf from "html2pdf.js";
import Invigilators from "./components/Invigilators";
import Layout from "./components/Layout";
import Register from "./components/Register";
import RoomPreview from "./components/RoomPreview";
import DutyChart from "./components/DutyChart";

const API = import.meta.env.VITE_API || "http://localhost:4000";

function authHeader(token) {
  return token ? { Authorization: `Bearer ${token}` } : {};
}

function prettySeatLabel(roomName, seatCode, roll) {
  return `${roomName}.-${seatCode}-StudentRollno(${roll})`;
}

function getSeatLabel(rowIndex, colIndex) {
  let n = rowIndex + 1; // 1-based row
  let s = "";
  while (n > 0) {
    const rem = (n - 1) % 26;
    s = String.fromCharCode(65 + rem) + s;
    n = Math.floor((n - 1) / 26);
  }
  return `${s}${colIndex}`;
}

function useAuth() {
  const [token, setToken] = useState(localStorage.getItem("token"));
  useEffect(() => {
    if (token) localStorage.setItem("token", token);
    else localStorage.removeItem("token");
  }, [token]);
  const login = (t) => setToken(t);
  const logout = () => setToken("");
  return { token, login, logout };
}

function getDeptColor(dept, sem) {
  const colors = [
    "bg-red-200", "bg-yellow-200", "bg-green-200", "bg-blue-200",
    "bg-indigo-200", "bg-purple-200", "bg-pink-200", "bg-red-300",
    "bg-yellow-300", "bg-green-300", "bg-blue-300", "bg-indigo-300",
    "bg-purple-300", "bg-pink-300",
  ];
  if (!dept || !sem) return "";
  const str = `${dept}-${sem}`;
  const hash = str.split("").reduce((acc, char) => acc + char.charCodeAt(0), 0);
  return colors[hash % colors.length];
}

function FilterControls({ allotments, onFilterChange }) {
  const depts = [...new Set(allotments.map(a => a.student.dept))];
  const sems = [...new Set(allotments.map(a => a.student.sem))];
  const [selectedDepts, setSelectedDepts] = useState(depts);
  const [selectedSems, setSelectedSems] = useState(sems);

  useEffect(() => {
    setSelectedDepts(depts);
    setSelectedSems(sems);
  }, [allotments]);

  useEffect(() => {
    onFilterChange({ depts: selectedDepts, sems: selectedSems });
  }, [selectedDepts, selectedSems]);

  const handleDeptChange = (dept) => {
    setSelectedDepts(prev =>
      prev.includes(dept) ? prev.filter(d => d !== dept) : [...prev, dept]
    );
  };

  const handleSemChange = (sem) => {
    setSelectedSems(prev =>
      prev.includes(sem) ? prev.filter(s => s !== sem) : [...prev, sem]
    );
  };

  return (
    <div className="space-y-2">
      <div>
        <h4 className="font-semibold">Filter by Department</h4>
        <div className="flex flex-wrap gap-2 mt-1">
          {depts.map(dept => (
            <label key={dept} className="flex items-center gap-1">
              <input
                type="checkbox"
                checked={selectedDepts.includes(dept)}
                onChange={() => handleDeptChange(dept)}
              />
              {dept}
            </label>
          ))}
        </div>
      </div>
      <div>
        <h4 className="font-semibold">Filter by Semester</h4>
        <div className="flex flex-wrap gap-2 mt-1">
          {sems.map(sem => (
            <label key={sem} className="flex items-center gap-1">
              <input
                type="checkbox"
                checked={selectedSems.includes(sem)}
                onChange={() => handleSemChange(sem)}
              />
              {sem}
            </label>
          ))}
        </div>
      </div>
    </div>
  );
}

function CheckboxGroup({ options, selected, onChange, label }) {
  const toggle = (opt) => {
    if (selected.includes(opt)) onChange(selected.filter(o => o !== opt));
    else onChange([...selected, opt]);
  };
  const selectAll = () => onChange(options);
  const selectNone = () => onChange([]);
  
  return (
    <div className="mt-2">
      <div className="flex justify-between items-center">
        <div className="text-sm font-semibold">{label}</div>
        <div className="text-xs space-x-1">
          <button onClick={selectAll} className="text-blue-600 hover:underline">All</button>
          <button onClick={selectNone} className="text-blue-600 hover:underline">None</button>
        </div>
      </div>
      <div className="flex flex-wrap gap-2 mt-1 max-h-32 overflow-y-auto border p-2 rounded bg-gray-50">
        {options.map(o => (
          <label key={o} className="flex items-center gap-1 text-xs cursor-pointer">
            <input type="checkbox" checked={selected.includes(o)} onChange={() => toggle(o)} />
            {o}
          </label>
        ))}
      </div>
    </div>
  );
}

export default function App() {
  const { token, login, logout } = useAuth();
  const [loginForm, setLoginForm] = useState({ username: "", password: "" });
  const [showRegister, setShowRegister] = useState(false);
  const [csvText, setCsvText] = useState("");
  const [rooms, setRooms] = useState([]);
  const [allotments, setAllotments] = useState([]);
  const [shift, setShift] = useState(1);
  const [seed, setSeed] = useState(1);
  
  // NEW STATE (Restored)
  const [date, setDate] = useState(new Date().toISOString().split('T')[0]);
  const [time, setTime] = useState("10:00");
  const [meta, setMeta] = useState({ depts: [], sems: [] });

  const [selectedDept, setSelectedDept] = useState('');
  const [selectedSem, setSelectedSem] = useState('');
  const [deptSemCombinations, setDeptSemCombinations] = useState([]);
  const [schedules, setSchedules] = useState([]);

  const [loading, setLoading] = useState(false);
  const [movieRoomPreview, setMovieRoomPreview] = useState(null);
  const [filters, setFilters] = useState(null);
  const [invigAssignments, setInvigAssignments] = useState([]);
  const [distributors, setDistributors] = useState([]);

  async function fetchMeta() {
    try {
      const r = await fetch(`${API}/students/meta`, { headers: { ...authHeader(token) } });
      const j = await r.json();
      if (j.depts) {
        setMeta(j);
      }
    } catch (e) { console.error(e); }
  }
  useEffect(() => { if (token) fetchMeta(); }, [token]);

  async function fetchSchedules() {
    try {
      const r = await fetch(`${API}/schedules`, { headers: { ...authHeader(token) } });
      const j = await r.json();
      if (Array.isArray(j)) setSchedules(j);
    } catch (e) { console.error(e); }
  }
  useEffect(() => { if (token) fetchSchedules(); }, [token]);
  
  // New functions for combination management
  const addDeptSemCombination = () => {
    if (selectedDept && selectedSem) {
      const newCombination = { dept: selectedDept, sem: Number(selectedSem) };
      // Prevent duplicates
      if (!deptSemCombinations.some(c => c.dept === newCombination.dept && c.sem === newCombination.sem)) {
        setDeptSemCombinations((prev) => [...prev, newCombination]);
        setSelectedDept(''); // Reset dropdowns after adding
        setSelectedSem('');
      } else {
        alert('This combination already exists.');
      }
    }
  };

  const removeDeptSemCombination = (index) => {
    setDeptSemCombinations((prev) => prev.filter((_, i) => i !== index));
  };

  // fetch invigilators
  const [invigilators, setInvigilators] = useState([]);
  async function fetchInvigilators() {
    const r = await fetch(`${API}/invigilators`, { headers: { ...authHeader(token) } });
    const j = await r.json();
    setInvigilators(j || []);
  }
  useEffect(() => { if (token) fetchInvigilators(); }, [token]);

  // add invigilator
  async function addInvigilator(invigilator) {
    const res = await fetch(`${API}/invigilators`, { method: "POST", headers: { ...authHeader(token), "Content-Type": "application/json" }, body: JSON.stringify(invigilator) });
    const j = await res.json();
    if (j._id) fetchInvigilators();
    else alert(j.error || "Error");
  }

  // assign invigilators
  async function assignInvigilators(invigilatorsPerRoom, distributorsCount, targetSchedules) {
    if (targetSchedules.length === 0) {
      alert("No schedules provided for assignment.");
      return;
    }

    if (!confirm(`Assign invigilators for ${targetSchedules.length} schedules?`)) return;

    let totalAssigned = 0;
    let errors = [];

    setLoading(true);
    
    for (const sched of targetSchedules) {
      try {
        // Filter rooms based on roomIds specified in the current schedule
        const roomsToAssign = rooms.filter(r => sched.roomIds.includes(r._id));
        
        if (roomsToAssign.length === 0) {
            errors.push(`${sched.date} (Shift ${sched.shift}): No rooms selected for this schedule.`);
            continue;
        }

        // 1. Fetch allotments for this specific schedule to determine student counts per room
        const allotRes = await fetch(`${API}/allotments?shift=${sched.shift}&date=${sched.date}`, { headers: { ...authHeader(token) } });
        const allotData = await allotRes.json();
        const currentAllotments = Array.isArray(allotData) ? allotData : [];

        // 2. Prepare assignments
        const shuffledInvigilators = [...invigilators].sort(() => 0.5 - Math.random());
        const assignments = [];
        let invigilatorIndex = 0;

        for (const room of roomsToAssign) {
          // Calculate student count for this specific schedule/room
          const studentCount = currentAllotments.filter(a => String(a.room._id || a.room) === String(room._id)).length;
          
          let targetCount = 0;
          if (studentCount > 0) {
              targetCount = (studentCount < 20) ? 1 : invigilatorsPerRoom;
          }

          const roomInvigilators = [];
          for (let i = 0; i < targetCount; i++) {
            if (invigilatorIndex < shuffledInvigilators.length) {
              roomInvigilators.push(shuffledInvigilators[invigilatorIndex]);
              invigilatorIndex++;
            }
          }
          assignments.push({ room: room._id, invigilators: roomInvigilators.map(inv => inv._id) });
        }

        const assignedDistributors = shuffledInvigilators.slice(invigilatorIndex, invigilatorIndex + distributorsCount);

        // 3. Send to backend
        const res = await fetch(`${API}/assign-invigilators`, {
          method: "POST",
          headers: { ...authHeader(token), "Content-Type": "application/json" },
          body: JSON.stringify({ 
              shift: sched.shift, 
              date: sched.date, 
              time: sched.time || time, // use schedule-specific time if available, else global
              assignments, 
              distributors: assignedDistributors.map(d => d._id) 
          }),
        });

        const j = await res.json();
        if (j.ok) {
            totalAssigned += j.assigned;
        } else {
            errors.push(`${sched.date} (Shift ${sched.shift}): ${j.error}`);
        }
      } catch (e) {
        console.error(e);
        errors.push(`${sched.date} (Shift ${sched.shift}): ${e.message}`);
      }
    }
    
    setLoading(false);

    let msg = `Assignment Process Completed.\nTotal Assignments Created: ${totalAssigned}`;
    if (errors.length > 0) {
        msg += `\n\nErrors encountered for some schedules:\n${errors.join('\n')}`;
    }
    alert(msg);
    
    fetchInvigAssignments();
  }


  async function fetchInvigAssignments() {
    try {
      const r = await fetch(`${API}/invigilator-assignments?shift=${shift}&date=${date}`, { headers: { ...authHeader(token) } });
      const j = await r.json();
      if (Array.isArray(j)) {
        setInvigAssignments(j.filter(a => a.role !== 'distributor'));
        setDistributors(j.filter(a => a.role === 'distributor').map(a => a.invigilator));
      }
    } catch (e) {
      console.error(e);
    }
  }


  useEffect(() => {
    if (token) {
      fetchRooms();
      fetchAllotments();
      fetchInvigAssignments();
    }
  }, [token, shift, date]);

  async function doLogin() {
    try {
      const res = await fetch(`${API}/auth/login`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(loginForm),
      });
      const j = await res.json();
      if (j.token) {
        login(j.token);
      } else {
        alert(j.error || "Login failed");
      }
    } catch (e) {
      alert("Login error: " + e.message);
    }
  }

  async function doRegister(formData) {
    try {
      const res = await fetch(`${API}/auth/register`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(formData),
      });
      const j = await res.json();
      if (j.ok) {
        alert("Registration successful! Please login.");
        setShowRegister(false);
      } else {
        alert(j.error || "Registration failed");
      }
    } catch (e) {
      alert("Registration error: " + e.message);
    }
  }

  async function fetchRooms() {
    try {
      const r = await fetch(`${API}/rooms`, { headers: { ...authHeader(token) } });
      const j = await r.json();
      if (Array.isArray(j)) setRooms(j);
    } catch (e) {
      console.error(e);
    }
  }

  async function fetchAllotments() {
    try {
      const r = await fetch(`${API}/allotments?shift=${shift}&date=${date}`, { headers: { ...authHeader(token) } });
      const j = await r.json();
      if (Array.isArray(j)) setAllotments(j);
    } catch (e) {
      console.error(e);
    }
  }

  async function importCSV() {
    if (!csvText.trim()) return alert("Paste CSV in the box first (roll,name,dept,sem per line)");
    setLoading(true);
    try {
      const res = await fetch(`${API}/students/import-csv`, {
        method: "POST",
        headers: { ...authHeader(token), "Content-Type": "application/json" },
        body: JSON.stringify({ csv: csvText }),
      });
      const j = await res.json();
      if (j.ok) {
        alert("CSV imported");
        setCsvText("");
        fetchAllotments();
        fetchMeta(); // Update meta in case of new depts/sems
      } else {
        alert(j.error || "Import error");
      }
    } catch (e) {
      alert("Import failed: " + e.message);
    } finally {
      setLoading(false);
    }
  }

  async function addRoom() {
    const name = prompt("Room name (e.g., A1)");
    if (!name) return;
    const rows = Number(prompt("Rows (number)", "10"));
    const cols = Number(prompt("Cols (number)", "10"));
    if (!rows || !cols) return alert("Invalid rows/cols");
    try {
      const res = await fetch(`${API}/rooms`, {
        method: "POST",
        headers: { ...authHeader(token), "Content-Type": "application/json" },
        body: JSON.stringify({ name, rows, cols }),
      });
      const j = await res.json();
      if (j._id) {
        setRooms((r) => [...r, j]);
      } else alert(j.error || "Error adding room");
    } catch (e) {
      alert(e.message);
    }
  }

  async function generate() {
    if (!confirm(`Generate allotments for ${date} Shift ${shift}? This will replace previous allotments for this slot.`)) return;
    setLoading(true);
    try {
      const res = await fetch(`${API}/generate`, {
        method: "POST",
        headers: { ...authHeader(token), "Content-Type": "application/json" },
        body: JSON.stringify({ shift, seed, date, time, deptSemCombinations }),
      });
      const j = await res.json();
      if (j.ok) {
        alert(`Generated ${j.count} assignments. Not placed: ${j.notPlaced?.length || 0}`);
        fetchAllotments();
        fetchSchedules();
      } else alert(j.error || "Generate failed");
    } catch (e) {
      alert(e.message);
    } finally { setLoading(false); }
  }

  function gridForRoom(room) {
    const map = {};
    allotments.filter(a => String(a.room._id) === String(room._id)).forEach(a => {
      map[`${a.row},${a.col}`] = a;
    });
    return { rows: room.rows, cols: room.cols, map };
  }

  async function downloadCSV() {
    try {
      const res = await fetch(`${API}/export/csv?shift=${shift}&date=${date}`, { headers: { ...authHeader(token) } });
      const blob = await res.blob();
      const url = URL.createObjectURL(blob);
      const a = document.createElement("a");
      a.href = url; a.download = `allot_shift${shift}.csv`; a.click();
    } catch (e) { alert(e.message); }
  }

  async function downloadRoomGrid(roomId, format = "csv") {
    try {
      const invigilatorName = invigAssignments.find(a => a.room._id === roomId)?.invigilator.name || "Not Assigned";
      const res = await fetch(`${API}/allotments?shift=${shift}&roomId=${roomId}&date=${date}`, { headers: { ...authHeader(token) } });
      const data = await res.json();
      const a = document.createElement("a");
      if (format === "json") {
        const dataWithInvigilator = {
          invigilator: invigilatorName,
          allotments: data
        };
        const blob = new Blob([JSON.stringify(dataWithInvigilator, null, 2)], { type: "application/json" });
        const url = URL.createObjectURL(blob);
        a.href = url; a.download = `room_${roomId}_shift${shift}.json`; a.click();
        return;
      }
      const rows = [["roll", "name", "dept", "sem", "room", "row", "col", "seatCode", "seatLabel", "invigilator"]];
      data.forEach(d => {
        rows.push([d.student.roll, d.student.name, d.student.dept, d.student.sem, d.room.name, d.row, d.col, d.seatCode, d.seatLabel, invigilatorName]);
      });
      const csv = rows.map(r => r.map(v => `"${String(v).replace(/"/g, '""')}"`).join(",")).join("\n");
      const blob = new Blob([csv], { type: "text/csv" });
      const url = URL.createObjectURL(blob);
      a.href = url; a.download = `room_${roomId}_shift${shift}.csv`; a.click();
    } catch (e) {
      alert("Download failed: " + e.message);
    }
  }

  function buildSeatMap(room) {
    const rows = Number(room.rows);
    const cols = Number(room.cols);
    const map = {};
    allotments.filter(a => String(a.room._id) === String(room._id)).forEach(a => {
      map[`${a.row},${a.col}`] = a;
    });
    return { rows, cols, map };
  }

  function openMoviePreview(room) {
    setMovieRoomPreview(room);
  }

  function getStudentCounts(room, allotments) {
    const counts = {};
    allotments.filter(a => String(a.room._id) === String(room._id)).forEach(a => {
      const key = `${a.student.dept} - ${a.student.sem}`;
      counts[key] = (counts[key] || 0) + 1;
    });
    return counts;
  }

  async function downloadRoomPDF(room) {
    const element = document.createElement('div');
    const invigilatorName = invigAssignments.find(a => a.room._id === room._id)?.invigilator.name || "Not Assigned";
    
    const map = gridForRoom(room);
    const counts = getStudentCounts(room, allotments);
    
    let gridHtml = '';
    Array.from({ length: map.rows }).flatMap((_, ri) =>
      Array.from({ length: map.cols }).map((__, ci) => {
        const r = ri + 1; const c = ci + 1; const key = `${r},${c}`;
        const a = map.map[key];
        const seatCode = a?.seatCode || getSeatLabel(ri, c);
        const roll = a?.student?.roll;
        const deptColorClass = a ? getDeptColor(a.student.dept, a.student.sem) : 'bg-gray-50';
        
        const bgColor = deptColorClass.replace('bg-red-200', '#fecaca')
                                      .replace('bg-yellow-200', '#fef08a')
                                      .replace('bg-green-200', '#d9f991')
                                      .replace('bg-blue-200', '#bfdbfe')
                                      .replace('bg-indigo-200', '#c7d2fe')
                                      .replace('bg-purple-200', '#e9d5ff')
                                      .replace('bg-pink-200', '#fbcfe8')
                                      .replace('bg-red-300', '#fca5a5')
                                      .replace('bg-yellow-300', '#fde047')
                                      .replace('bg-green-300', '#a3e635')
                                      .replace('bg-blue-300', '#93c5fd')
                                      .replace('bg-indigo-300', '#a5b4fc')
                                      .replace('bg-purple-300', '#d8b4fe')
                                      .replace('bg-pink-300', '#f9a8d4')
                                      .replace('bg-gray-50', '#f9fafb');

        gridHtml += `
          <div style="width: 72px; height: 54px; border: 1px solid #374151; border-radius: 4px; display: flex; flex-direction: column; align-items: center; justify-content: center; font-size: 10px; text-align: center; padding: 2px; background-color: ${bgColor};">
            <div style="font-weight: 600; color: #dc2626; font-size: 10px;">${seatCode}</div>
            <div style="font-size: 8px;">${roll ? `(${roll})` : '-'}</div>
            ${a ? `
              <div style="font-size: 6px; line-height: 1;">
                <div>${a.student.name}</div>
                <div>${a.student.dept} - ${a.student.sem}</div>
              </div>
            ` : ''}
          </div>
        `;
      })
    );
    
    let countsHtml = '<div style="display: flex; flex-wrap: wrap; gap: 8px;">';
    for (const [key, value] of Object.entries(counts)) {
      const [dept, sem] = key.split(' - ');
      const deptColorClass = getDeptColor(dept, sem);
      const bgColor = deptColorClass.replace('bg-red-200', '#fecaca')
                                      .replace('bg-yellow-200', '#fef08a')
                                      .replace('bg-green-200', '#d9f991')
                                      .replace('bg-blue-200', '#bfdbfe')
                                      .replace('bg-indigo-200', '#c7d2fe')
                                      .replace('bg-purple-200', '#e9d5ff')
                                      .replace('bg-pink-200', '#fbcfe8')
                                      .replace('bg-red-300', '#fca5a5')
                                      .replace('bg-yellow-300', '#fde047')
                                      .replace('bg-green-300', '#a3e635')
                                      .replace('bg-blue-300', '#93c5fd')
                                      .replace('bg-indigo-300', '#a5b4fc')
                                      .replace('bg-purple-300', '#d8b4fe')
                                      .replace('bg-pink-300', '#f9a8d4')
                                      .replace('bg-gray-50', '#f9fafb');
      countsHtml += `<div style="display: flex; align-items: center; font-size: 10px; padding: 4px; border-radius: 4px; background-color: ${bgColor};">${key}: ${value}</div>`;
    }
    countsHtml += '</div>';

    element.innerHTML = `
      <div style="background-color: white; padding: 16px; border-radius: 8px; max-width: 100%; width: 100%;">
        <div style="display: flex; justify-content: space-between; align-items: center; margin-bottom: 12px;">
          <h3 style="font-size: 16px; font-weight: bold;">${room.name} — ${shift === 1 ? '10:00-13:00' : '14:00-17:00'}</h3>
        </div>
        <div style="margin-top: 12px; background-color: #fee2e2; padding: 12px; border-radius: 8px;">
          <div style="display: flex; justify-content: space-between; align-items: center; margin-bottom: 12px;">
            <div>
              <div style="font-size: 12px; font-weight: bold; color: #dc2626;">EXAM HALL</div>
              <div style="font-size: 10px; color: #4b5563;">${room.name}</div>
              <div style="font-size: 10px; color: #4b5563;">Invigilator: ${invigilatorName}</div>
            </div>
            <div style="text-align: right;">
              <div style="font-size: 12px; font-weight: 600;">${shift === 1 ? '10:00 - 13:00' : '14:00 - 17:00'}</div>
              <div style="font-size: 10px; color: black;">Shift</div>
            </div>
          </div>

          <div style="margin-bottom: 12px;">
            <h4 style="font-size: 12px; font-weight: bold; margin-bottom: 4px;">Student Counts</h4>
            ${countsHtml}
          </div>

          <div style="overflow: auto;">
            <div style="display: grid; margin: 0 auto; grid-template-columns: repeat(${map.cols}, 72px); column-gap: 8px; row-gap: 8px;">
              ${gridHtml}
            </div>
          </div>

          <div style="margin-top: 12px; display: flex; justify-content: space-between; align-items: center;">
            <div style="font-size: 10px; color: #4b5563;">Format: Roomno.-A1-StudentRollno(xxxxxx)</div>
          </div>
        </div>
      </div>
    `;

    try {
      const opt = {
        margin: 0.5,
        filename: `room_${room.name}_shift${shift}.pdf`,
        image: { type: 'jpeg', quality: 0.98 },
        html2canvas: { scale: 1.5 },
        jsPDF: { unit: 'in', format: 'a3', orientation: 'landscape' }
      };
      await html2pdf().set(opt).from(element).save();
    } catch (error) {
      console.error("Error downloading PDF:", error);
      alert("Error downloading PDF. Please check the console for details.");
    }
  }

  useEffect(() => {
    if (token) {
      fetchRooms();
      fetchAllotments();
      fetchInvigAssignments();
    }
  }, [token, shift, date]);

  const isLoggedIn = Boolean(token);

  if (!isLoggedIn) {
    return (
      <div className="min-h-screen bg-white flex items-center justify-center">
        <main className="max-w-xl mx-auto">
          {showRegister ? (
            <Register onRegister={doRegister} onToggle={() => setShowRegister(false)} />
          ) : (
            <div className="bg-white shadow rounded-lg p-6">
              <h2 className="text-lg font-semibold mb-4 text-black">Admin Login</h2>
              <div className="flex gap-3">
                <input className="flex-1 border rounded px-3 py-2 text-black" placeholder="username" value={loginForm.username} onChange={e => setLoginForm({ ...loginForm, username: e.target.value })} />
                <input className="flex-1 border rounded px-3 py-2 text-black" placeholder="password" type="password" value={loginForm.password} onChange={e => setLoginForm({ ...loginForm, password: e.target.value })} />
                <button onClick={doLogin} className="bg-red-700 text-white px-4 py-2 rounded">Login</button>
              </div>
              <p className="text-sm text-center mt-4 text-black">
                Don't have an account?{' '}
                <button onClick={() => setShowRegister(true)} className="text-red-700 hover:underline">
                  Register
                </button>
              </p>
            </div>
          )}
        </main>
      </div>
    );
  }

  return (
    <Layout logout={logout}>
      <div id="Students">
        <section className="bg-white shadow rounded-lg p-6">
          <h3 className="text-md font-semibold text-red-700">1) Import students (CSV)</h3>
          <p className="text-sm text-black mt-2">Paste CSV (roll,name,dept,sem per line) — no header needed.</p>
          <textarea className="w-full h-40 mt-3 border rounded p-3 font-mono text-sm" value={csvText} onChange={e => setCsvText(e.target.value)} placeholder="233001,Student_001_CS_S1,CS,1
233002,Student_002..." />
          <div className="mt-3 flex gap-2">
            <button onClick={importCSV} className="bg-red-700 text-white px-4 py-2 rounded shadow">Import CSV</button>
            <button onClick={() => { setCsvText(''); }} className="border px-4 py-2 rounded">Clear</button>
          </div>
        </section>
      </div>
      <div id="Rooms">
        <section className="bg-white shadow rounded-lg p-6">
          <h3 className="text-md font-semibold text-red-700">2) Rooms</h3>
          <div className="mt-3 grid grid-cols-1 md:grid-cols-3 gap-4">
            {rooms.map(r => {
              const assignment = invigAssignments.find(a => a.room._id === r._id);
              const invigilatorName = assignment ? assignment.invigilator.name : "Not Assigned";
              return (
                <div key={r._id} className="border rounded p-3">
                  <div className="flex items-center justify-between">
                    <div>
                      <div className="font-bold">{r.name}</div>
                      <div className="text-sm text-black">{r.rows} rows × {r.cols} cols</div>
                      <div className="text-sm text-black">Invigilator: {invigilatorName}</div>
                    </div>
                    <div className="flex flex-col gap-2">
                      <button onClick={() => openMoviePreview(r)} className="text-sm border rounded px-2 py-1">Preview</button>
                      <button onClick={() => downloadRoomPDF(r)} className="text-sm border rounded px-2 py-1">Download PDF</button>
                    </div>
                  </div>
                </div>
              );
            })}
            <div className="flex items-center justify-center">
              <button onClick={addRoom} className="w-full bg-red-700 text-white px-4 py-2 rounded">+ Add Room</button>
            </div>
          </div>
        </section>
        {movieRoomPreview && (
          <section className="bg-white shadow rounded-lg p-6 mt-6">
            <RoomPreview
              room={movieRoomPreview}
              allotments={allotments}
              invigilatorName={invigAssignments.find(a => a.room._id === movieRoomPreview._id)?.invigilator.name || "Not Assigned"}
              shift={shift}
              getStudentCounts={getStudentCounts}
            />
          </section>
        )}
      </div>
      <div id="Invigilators">
        <Invigilators
          token={token}
          invigilators={invigilators}
          onAdd={addInvigilator}
          onAssign={assignInvigilators}
          onRefresh={fetchInvigilators}
        />
        {distributors.length > 0 && (
          <section className="bg-white shadow rounded-lg p-6 mt-6">
            <h3 className="text-md font-semibold text-red-700">Distributors</h3>
            <ul className="list-disc pl-5 mt-2">
              {distributors.map((distributor) => (
                <li key={distributor._id} className="mb-1">
                  {distributor.name} ({distributor.empId})
                </li>
              ))}
            </ul>
          </section>
        )}
        <section className="bg-white shadow rounded-lg p-6 mt-6">
          <h3 className="text-md font-semibold text-red-700">Duty Chart</h3>
          <div className="mt-3">
             <DutyChart token={token} />
          </div>
        </section>
      </div>
      <div id="Allotment">
        <section className="bg-white shadow rounded-lg p-6">
          <h3 className="text-md font-semibold text-red-700">3) Generate</h3>
          <div className="mt-3 flex flex-col gap-3">
            <div className="flex flex-wrap items-end gap-3">
                <div className="flex flex-col">
                    <label className="text-sm text-gray-600">Date</label>
                    <input type="date" value={date} onChange={e => setDate(e.target.value)} className="border rounded px-2 py-1" />
                </div>
                <div className="flex flex-col">
                    <label className="text-sm text-gray-600">Time</label>
                    <input type="time" value={time} onChange={e => setTime(e.target.value)} className="border rounded px-2 py-1" />
                </div>
                <div className="flex flex-col">
                    <label className="text-sm text-gray-600">Shift</label>
                    <select value={shift} onChange={e => setShift(Number(e.target.value))} className="border rounded px-2 py-1">
                    <option value={1}>1 — 10:00–13:00</option>
                    <option value={2}>2 — 14:00–17:00</option>
                    </select>
                </div>
                <div className="flex flex-col">
                    <label className="text-sm text-gray-600">Seed</label>
                    <input value={seed} onChange={e => setSeed(Number(e.target.value))} className="border rounded px-2 py-1 w-20" />
                </div>
            </div>

            <div className="flex gap-4 border-t pt-3">
                 <div className="w-full">
                     <h4 className="font-semibold text-sm">Select Department-Semester Combinations</h4>
                     <div className="flex gap-2 mt-2">
                         <select
                             value={selectedDept}
                             onChange={(e) => setSelectedDept(e.target.value)}
                             className="border rounded px-2 py-1 flex-1"
                         >
                             <option value="">Select Department</option>
                             {meta.depts.map((d) => (
                                 <option key={d} value={d}>{d}</option>
                             ))}
                         </select>
                         <select
                             value={selectedSem}
                             onChange={(e) => setSelectedSem(Number(e.target.value))}
                             className="border rounded px-2 py-1 flex-1"
                         >
                             <option value="">Select Semester</option>
                             {meta.sems.map((s) => (
                                 <option key={s} value={s}>{s}</option>
                             ))}
                         </select>
                         <button
                             onClick={addDeptSemCombination}
                             className="bg-blue-600 text-white px-4 py-2 rounded"
                             disabled={!selectedDept || !selectedSem}
                         >
                             Add
                         </button>
                     </div>
                     <div className="mt-3 max-h-40 overflow-y-auto border p-2 rounded bg-gray-50">
                         {deptSemCombinations.length === 0 ? (
                             <p className="text-gray-500 text-sm">No combinations added yet.</p>
                         ) : (
                             <ul className="space-y-1">
                                 {deptSemCombinations.map((combo, index) => (
                                     <li key={`${combo.dept}-${combo.sem}-${index}`} className="flex justify-between items-center bg-white p-2 rounded shadow-sm text-sm">
                                         <span>{combo.dept} - Sem {combo.sem}</span>
                                         <button
                                             onClick={() => removeDeptSemCombination(index)}
                                             className="text-red-500 hover:text-red-700 text-xs px-2 py-1 rounded"
                                         >
                                             Remove
                                         </button>
                                     </li>
                                 ))}
                             </ul>
                         )}
                     </div>
                 </div>
            </div>

            <div className="mt-3 flex gap-3">
                <button onClick={generate} className="bg-red-700 text-white px-4 py-2 rounded">Generate Allotment</button>
                <button onClick={downloadCSV} className="border px-3 py-2 rounded">Download CSV</button>
                <button onClick={() => downloadRoomGrid(rooms[0]?._id, 'csv')} className="text-sm border rounded px-2 py-1">Grid CSV</button>
                <button onClick={() => downloadRoomGrid(rooms[0]?._id, 'json')} className="text-sm border rounded px-2 py-1">Grid JSON</button>
            </div>
          </div>
        </section>

        {schedules.length > 0 && (
          <section className="bg-white shadow rounded-lg p-6 mt-6">
            <h3 className="text-md font-semibold text-red-700">Saved Schedules</h3>
            <div className="flex flex-wrap gap-3 mt-3">
              {schedules.map((s, i) => (
                <button
                  key={i}
                  onClick={() => { setDate(s.date); setShift(s.shift); if(s.time) setTime(s.time); }}
                  className={`px-3 py-2 rounded border text-sm ${date === s.date && shift === s.shift ? 'bg-red-100 border-red-500' : 'bg-gray-50 hover:bg-gray-100'}`}
                >
                  <div className="font-bold">{s.date}</div>
                  <div>Shift {s.shift} {s.time ? `(${s.time})` : ''}</div>
                </button>
              ))}
            </div>
          </section>
        )}

        <section className="bg-white shadow rounded-lg p-6 mt-6">
          <h3 className="text-md font-semibold text-red-700">4) View rooms (grid)</h3>
          <div className="mt-3 space-y-2">
            <FilterControls allotments={allotments} onFilterChange={setFilters} />
          </div>
          <div className="mt-3 space-y-6">
            {rooms.map(room => {
              const g = gridForRoom(room);
              return (
                <div key={room._id} className="">
                  <div className="flex items-center justify-between mb-2">
                    <h4 className="font-bold">
                      {room.name} — {room.rows}×{room.cols}
                      <span className="font-normal text-sm text-gray-600 ml-2">
                        ({invigAssignments.find(a => a.room._id === room._id)?.invigilator.name || "Not Assigned"})
                      </span>
                    </h4>
                    <div className="text-sm text-black">Hover a seat for details</div>
                  </div>
                  <div className="overflow-auto border rounded p-2">
                    <div className="inline-grid" style={{ gridTemplateColumns: `repeat(${g.cols}, 64px)`, gap: 8 }}>
                      {Array.from({ length: g.rows }).flatMap((_, ri) =>
                        Array.from({ length: g.cols }).map((__, ci) => {
                          const row = ri + 1; const col = ci + 1; const key = `${row},${col}`;
                          const entry = g.map[key];
                          const roll = entry?.student?.roll;
                          const seatCode = entry?.seatCode || getSeatLabel(ri, col);
                          const isVisible = !filters || (filters.depts.includes(entry?.student?.dept) && filters.sems.includes(entry?.student?.sem));
                          return (
                            <div
                              key={key}
                              className={`w-16 h-14 border rounded flex items-center justify-center text-xs text-center p-1 ${ 
                                entry && isVisible ? getDeptColor(entry.student.dept, entry.student.sem) : "" 
                              }`}
                              title={entry ? `${entry.student.name} — ${entry.student.dept} — sem ${entry.student.sem}` : 'Empty'}
                            >
                              {isVisible && entry ? (
                                <div>
                                  <div className="font-semibold text-red-700">{roll ? roll : '-'}</div>
                                  <div className="text-[10px] text-black">{roll ? `(${seatCode})` : ''}</div>
                                </div>
                              ) : (
                                <div>-</div>
                              )}
                            </div>
                          );
                        })
                      )}
                    </div>
                  </div>
                </div>
              );
            })}
          </div>
        </section>


      </div>
    </Layout>
  );
}
