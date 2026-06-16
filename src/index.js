const express = require("express");
const cors = require("cors");
const { initDatabase } = require("./config/database");
const dayjs = require("dayjs");

const customersRouter = require("./routes/customers");
const inspectorsRouter = require("./routes/inspectors");
const equipmentRouter = require("./routes/equipment");
const testTypesRouter = require("./routes/testTypes");
const workOrdersRouter = require("./routes/workOrders");
const timeClocksRouter = require("./routes/timeClocks");
const billsRouter = require("./routes/bills");
const statisticsRouter = require("./routes/statistics");
const monthlyStatementsRouter = require("./routes/monthlyStatements");

const app = express();
const PORT = process.env.PORT || 3000;

initDatabase();

app.use(cors());
app.use(express.json({ limit: "10mb" }));
app.use(express.urlencoded({ extended: true }));

app.use((req, res, next) => {
  console.log(
    `[${dayjs().format("YYYY-MM-DD HH:mm:ss")}] ${req.method} ${req.path}`,
  );
  next();
});

app.get("/", (req, res) => {
  res.json({
    success: true,
    message: "检测服务工单与时长台账管理系统 API",
    version: "1.1.0",
    timestamp: dayjs().format("YYYY-MM-DD HH:mm:ss"),
    endpoints: {
      customers: "/api/customers",
      inspectors: "/api/inspectors",
      equipment: "/api/equipment",
      equipment_schedule: "/api/equipment/schedule",
      equipment_conflict: "/api/equipment/check-conflict",
      test_types: "/api/test-types",
      work_orders: "/api/work-orders",
      time_clocks: "/api/time-clocks",
      bills: "/api/bills",
      monthly_statements: "/api/monthly-statements",
      statistics_dashboard: "/api/statistics/dashboard",
      statistics_by_customer: "/api/statistics/by-customer",
    },
  });
});

app.use("/api/customers", customersRouter);
app.use("/api/inspectors", inspectorsRouter);
app.use("/api/equipment", equipmentRouter);
app.use("/api/test-types", testTypesRouter);
app.use("/api/work-orders", workOrdersRouter);
app.use("/api/time-clocks", timeClocksRouter);
app.use("/api/bills", billsRouter);
app.use("/api/statistics", statisticsRouter);
app.use("/api/monthly-statements", monthlyStatementsRouter);

app.use((req, res) => {
  res.status(404).json({
    success: false,
    error: "接口不存在",
    path: req.path,
    method: req.method,
  });
});

app.use((err, req, res, next) => {
  console.error("服务器错误:", err);
  res.status(500).json({
    success: false,
    error: err.message || "服务器内部错误",
  });
});

app.listen(PORT, () => {
  console.log("\n================================================");
  console.log("  检测服务工单与时长台账管理系统");
  console.log("  Test Hours Management System");
  console.log("================================================");
  console.log(`  服务启动成功!`);
  console.log(`  服务器地址: http://localhost:${PORT}`);
  console.log(`  API根路径:   http://localhost:${PORT}/api`);
  console.log(`  启动时间:   ${dayjs().format("YYYY-MM-DD HH:mm:ss")}`);
  console.log("================================================\n");
  console.log("主要API接口:");
  console.log(
    `  GET    http://localhost:${PORT}/api/statistics/dashboard       - 仪表盘总览`,
  );
  console.log(
    `  GET    http://localhost:${PORT}/api/equipment/schedule         - 设备排期日历`,
  );
  console.log(
    `  GET    http://localhost:${PORT}/api/equipment/check-conflict   - 设备时段冲突检测`,
  );
  console.log(
    `  GET    http://localhost:${PORT}/api/customers                   - 客户列表`,
  );
  console.log(
    `  GET    http://localhost:${PORT}/api/work-orders                 - 工单列表`,
  );
  console.log(
    `  POST   http://localhost:${PORT}/api/work-orders/:id/assign      - 派工/改派(含冲突检测)`,
  );
  console.log(
    `  GET    http://localhost:${PORT}/api/time-clocks/history         - 打卡记录`,
  );
  console.log(
    `  GET    http://localhost:${PORT}/api/bills                       - 账单列表`,
  );
  console.log(
    `  GET    http://localhost:${PORT}/api/monthly-statements          - 月度对账单列表`,
  );
  console.log(
    `  POST   http://localhost:${PORT}/api/monthly-statements/generate - 生成客户月度对账单`,
  );
  console.log(
    `  GET    http://localhost:${PORT}/api/statistics/by-customer      - 按客户统计`,
  );
  console.log(
    `  GET    http://localhost:${PORT}/api/statistics/by-test-type     - 按检测类型统计`,
  );
  console.log("\n");
});

module.exports = app;
