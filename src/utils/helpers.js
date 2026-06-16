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

function updateWorkOrderActualHours(workOrderId) {
  const result = db
    .prepare(
      `
    SELECT COALESCE(SUM(duration_hours), 0) as total_hours
    FROM time_clocks
    WHERE work_order_id = ? AND clock_out IS NOT NULL
  `,
    )
    .get(workOrderId);

  db.prepare(
    "UPDATE work_orders SET actual_hours = ?, updated_at = CURRENT_TIMESTAMP WHERE id = ?",
  ).run(result.total_hours, workOrderId);

  return result.total_hours;
}

module.exports = {
  WORK_ORDER_STATUS,
  STATUS_LABELS,
  generateOrderNo,
  generateBillNo,
  generateReportNo,
  generateStatementNo,
  calculateDurationHours,
  isValidStatusTransition,
  updateWorkOrderActualHours,
};
