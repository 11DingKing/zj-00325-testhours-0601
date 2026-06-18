const dayjs = require("dayjs");
const { db } = require("../config/database");

const WORK_ORDER_STATUS = {
  PENDING_ASSIGNMENT: "pending_assignment",
  IN_PROGRESS: "in_progress",
  PENDING_REPORT: "pending_report",
  COMPLETED: "completed",
  SETTLED: "settled",
};

const STATUS_LABELS = {
  pending_assignment: "待派工",
  in_progress: "检测中",
  pending_report: "待出具报告",
  completed: "已完成",
  settled: "已结算",
};

function generateOrderNo() {
  const date = dayjs().format("YYYYMMDD");
  const prefix = `WO${date}`;
  const result = db
    .prepare("SELECT COUNT(*) as count FROM work_orders WHERE order_no LIKE ?")
    .get(`${prefix}%`);
  const seq = String(result.count + 1).padStart(4, "0");
  return `${prefix}${seq}`;
}

function generateBillNo() {
  const date = dayjs().format("YYYYMMDD");
  const prefix = `BL${date}`;
  const result = db
    .prepare("SELECT COUNT(*) as count FROM bills WHERE bill_no LIKE ?")
    .get(`${prefix}%`);
  const seq = String(result.count + 1).padStart(4, "0");
  return `${prefix}${seq}`;
}

function generateReportNo() {
  const date = dayjs().format("YYYYMM");
  const prefix = `RPT${date}`;
  const result = db
    .prepare("SELECT COUNT(*) as count FROM work_orders WHERE report_no LIKE ?")
    .get(`${prefix}%`);
  const seq = String(result.count + 1).padStart(4, "0");
  return `${prefix}${seq}`;
}

function generateStatementNo() {
  const date = dayjs().format("YYYYMM");
  const prefix = `ST${date}`;
  const result = db
    .prepare(
      "SELECT COUNT(*) as count FROM monthly_statements WHERE statement_no LIKE ?",
    )
    .get(`${prefix}%`);
  const seq = String(result.count + 1).padStart(4, "0");
  return `${prefix}${seq}`;
}

function calculateDurationHours(clockIn, clockOut) {
  const start = dayjs(clockIn);
  const end = dayjs(clockOut);
  const diffMinutes = end.diff(start, "minute");
  return Math.round((diffMinutes / 60) * 100) / 100;
}

function calculateMergedDurationHours(intervals) {
  if (!intervals || intervals.length === 0) return 0;

  const validIntervals = intervals
    .filter((i) => i.start && i.end)
    .map((i) => ({
      start: dayjs(i.start).valueOf(),
      end: dayjs(i.end).valueOf(),
    }))
    .filter((i) => i.end > i.start)
    .sort((a, b) => a.start - b.start);

  if (validIntervals.length === 0) return 0;

  const merged = [validIntervals[0]];
  for (let i = 1; i < validIntervals.length; i++) {
    const last = merged[merged.length - 1];
    const current = validIntervals[i];
    if (current.start <= last.end) {
      last.end = Math.max(last.end, current.end);
    } else {
      merged.push(current);
    }
  }

  const totalMinutes = merged.reduce((sum, interval) => {
    return sum + (interval.end - interval.start) / (1000 * 60);
  }, 0);

  return Math.round((totalMinutes / 60) * 100) / 100;
}

function updateWorkOrderActualHours(workOrderId) {
  const clocks = db
    .prepare(
      `
    SELECT clock_in, clock_out
    FROM time_clocks
    WHERE work_order_id = ? AND clock_out IS NOT NULL
  `,
    )
    .all(workOrderId);

  const intervals = clocks.map((c) => ({
    start: c.clock_in,
    end: c.clock_out,
  }));
  const totalHours = calculateMergedDurationHours(intervals);

  db.prepare(
    "UPDATE work_orders SET actual_hours = ?, updated_at = CURRENT_TIMESTAMP WHERE id = ?",
  ).run(totalHours, workOrderId);

  return totalHours;
}

function isValidStatusTransition(currentStatus, nextStatus) {
  const transitions = {
    [WORK_ORDER_STATUS.PENDING_ASSIGNMENT]: [WORK_ORDER_STATUS.IN_PROGRESS],
    [WORK_ORDER_STATUS.IN_PROGRESS]: [
      WORK_ORDER_STATUS.PENDING_REPORT,
      WORK_ORDER_STATUS.IN_PROGRESS,
    ],
    [WORK_ORDER_STATUS.PENDING_REPORT]: [WORK_ORDER_STATUS.COMPLETED],
    [WORK_ORDER_STATUS.COMPLETED]: [WORK_ORDER_STATUS.SETTLED],
    [WORK_ORDER_STATUS.SETTLED]: [],
  };
  return transitions[currentStatus]?.includes(nextStatus) || false;
}

function checkInspectorConflict(
  inspectorId,
  startTime,
  endTime,
  excludeWorkOrderId = null,
  excludeClockId = null,
) {
  if (!inspectorId || !startTime) return { has_conflict: false, conflicts: [] };

  let sql = `
    SELECT
      tc.id,
      tc.work_order_id,
      tc.clock_in,
      tc.clock_out,
      wo.order_no,
      wo.title,
      c.name as customer_name
    FROM time_clocks tc
    JOIN work_orders wo ON wo.id = tc.work_order_id
    JOIN customers c ON c.id = wo.customer_id
    WHERE tc.inspector_id = ?
      AND wo.status NOT IN ('completed', 'settled')
      AND (
        (tc.clock_out IS NULL AND tc.clock_in < ?)
        OR (tc.clock_out IS NOT NULL AND tc.clock_in < ? AND tc.clock_out > ?)
      )
  `;

  const params = [
    inspectorId,
    endTime || "9999-12-31 23:59:59",
    endTime || "9999-12-31 23:59:59",
    startTime,
  ];

  if (excludeWorkOrderId) {
    sql += " AND tc.work_order_id != ?";
    params.push(excludeWorkOrderId);
  }
  if (excludeClockId) {
    sql += " AND tc.id != ?";
    params.push(excludeClockId);
  }

  const conflicts = db.prepare(sql).all(...params);
  return { has_conflict: conflicts.length > 0, conflicts };
}

function checkEquipmentConflict(
  equipmentId,
  startTime,
  endTime,
  excludeWorkOrderId = null,
  excludeClockId = null,
) {
  if (!equipmentId || !startTime) return { has_conflict: false, conflicts: [] };

  let sql = `
    SELECT
      tc.id,
      tc.work_order_id,
      tc.clock_in,
      tc.clock_out,
      wo.order_no,
      wo.title,
      c.name as customer_name,
      i.name as inspector_name
    FROM time_clocks tc
    JOIN work_orders wo ON wo.id = tc.work_order_id
    JOIN customers c ON c.id = wo.customer_id
    LEFT JOIN inspectors i ON i.id = tc.inspector_id
    WHERE tc.equipment_id = ?
      AND wo.status NOT IN ('completed', 'settled')
      AND (
        (tc.clock_out IS NULL AND tc.clock_in < ?)
        OR (tc.clock_out IS NOT NULL AND tc.clock_in < ? AND tc.clock_out > ?)
      )
  `;

  const params = [
    equipmentId,
    endTime || "9999-12-31 23:59:59",
    endTime || "9999-12-31 23:59:59",
    startTime,
  ];

  if (excludeWorkOrderId) {
    sql += " AND tc.work_order_id != ?";
    params.push(excludeWorkOrderId);
  }
  if (excludeClockId) {
    sql += " AND tc.id != ?";
    params.push(excludeClockId);
  }

  const conflicts = db.prepare(sql).all(...params);
  return { has_conflict: conflicts.length > 0, conflicts };
}

module.exports = {
  WORK_ORDER_STATUS,
  STATUS_LABELS,
  generateOrderNo,
  generateBillNo,
  generateReportNo,
  generateStatementNo,
  calculateDurationHours,
  calculateMergedDurationHours,
  isValidStatusTransition,
  updateWorkOrderActualHours,
  checkInspectorConflict,
  checkEquipmentConflict,
};
