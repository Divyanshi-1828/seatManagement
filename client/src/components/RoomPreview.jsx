import React from "react";
// Removed html2pdf from here, as it's no longer needed in this component.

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

export default function RoomPreview({ room, allotments, invigilatorName, shift, getStudentCounts }) {
  // const previewRef = useRef(); // previewRef is no longer needed here

  function buildSeatMap(room) {
    const rows = Number(room.rows);
    const cols = Number(room.cols);
    const map = {};
    allotments.filter(a => String(a.room._id) === String(room._id)).forEach(a => {
      map[`${a.row},${a.col}`] = a;
    });
    return { rows, cols, map };
  }

  const map = buildSeatMap(room);
  const counts = getStudentCounts(room, allotments);

  // downloadPreviewPDF function is removed from here.

  return (
    <div id="movieRoomPreview" className="bg-white rounded-lg p-6 max-w-6xl w-full">
      <div className="flex items-center justify-between">
        <h3 className="text-lg font-bold">{room.name} — {shift === 1 ? '10:00-13:00' : '14:00-17:00'}</h3>
      </div>
      <div className="mt-4 bg-red-100 p-4 rounded">
        <div className="flex items-center justify-between mb-4">
          <div>
            <div className="text-sm font-bold text-red-700">EXAM HALL</div>
            <div className="text-xs text-gray-700">{room.name}</div>
            <div className="text-xs text-gray-700">Invigilator: {invigilatorName}</div>
          </div>
          <div className="text-right">
            <div className="text-sm font-semibold">{shift === 1 ? '10:00 - 13:00' : '14:00 - 17:00'}</div>
            <div className="text-xs text-black">Shift</div>
          </div>
        </div>

        <div className="mb-4">
          <h4 className="text-sm font-bold mb-1">Student Counts</h4>
          <div className="flex flex-wrap gap-2">
            {Object.entries(counts).map(([key, value]) => {
              const [dept, sem] = key.split(' - ');
              return (
                <div key={key} className={`flex items-center text-xs p-1 rounded ${getDeptColor(dept, sem)}`}>
                  {key}: {value}
                </div>
              );
            })}
          </div>
        </div>

        <div className="overflow-auto">
          <div className="inline-grid mx-auto" style={{ gridTemplateColumns: `repeat(${map.cols}, 44px)`, columnGap: 48, rowGap: 12 }}>
            {Array.from({ length: map.rows }).flatMap((_, ri) =>
              Array.from({ length: map.cols }).map((__, ci) => {
                const r = ri + 1; const c = ci + 1; const key = `${r},${c}`;
                const a = map.map[key];
                const seatCode = a?.seatCode || getSeatLabel(ri, c);
                const roll = a?.student?.roll;
                return (
                  <div
                    key={key}
                    title={a ? `${a.student.name} — ${a.student.dept} — sem ${a.student.sem}` : 'Empty'}
                    className={`w-24 h-18 border-2 border-gray-900 rounded flex flex-col items-center justify-center text-xs ${
                      a ? getDeptColor(a.student.dept, a.student.sem) : 'bg-gray-50'
                    } border`}
                  >
                    <div className="text-xs font-semibold text-red-700">{seatCode}</div>
                    <div className="text-[10px]">{roll ? `(${roll})` : '-'}</div>
                    {a && (
                      <div className="text-[8px] leading-tight">
                        <div>{a.student.name}</div>
                        <div>{a.student.dept} - {a.student.sem}</div>
                      </div>
                    )}
                  </div>
                );
              })
            )}
          </div>
        </div>

        <div className="mt-4 flex items-center justify-between">
          <div className="text-xs text-gray-700">Format: Roomno.-A1-StudentRollno(xxxxxx)</div>
          {/* Download PDF button is removed from here */}
        </div>
      </div>
    </div>
  );
}