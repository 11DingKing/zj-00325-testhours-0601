const { db } = require("../config/database");
const dayjs = require("dayjs");
const {
  WORK_ORDER_STATUS,
  calculateDurationHours,
  updateWorkOrderActualHours,
  checkInspectorConflict,
  checkEquipmentConflict,
} = require("../utils/helpers");

class TimeClockService {
  static clockIn(data) {
    const order = db
      .prepare("SELECT * FROM work_orders WHERE id = ?")
      .get(data.work_order_id);
    if (!order) throw new Error("工单不存在");

    if (
      order.status !== WORK_ORDER_STATUS.IN_PROGRESS &&
      order.status !== WORK_ORDER_STATUS.PENDING_ASSIGNMENT
    ) {
      throw new Error("只有待派工或检测中的工单可以打卡");
    }

    const activeClock = db
      .prepare(
        `
      SELECT * FROM time_clocks
      WHERE inspector_id = ? AND work_order_id = ? AND clock_out IS NULL
    `,
      )
      .get(data.inspector_id, data.work_order_id);

    if (activeClock) {
      throw new Error("该检测员在此工单中已有未完成的打卡记录，请先打卡结束");
    }

    const clockInTime = data.clock_in || dayjs().format("YYYY-MM-DD HH:mm:ss");

    const inspectorConflict = checkInspectorConflict(
      data.inspector_id,
      clockInTime,
      null,
      data.work_order_id,
    );
    if (inspectorConflict.has_conflict) {
      const details = inspectorConflict.conflicts
        .map(
          (c) =>
            `【${c.order_no}】${c.title} (${c.customer_name}, ${c.clock_in}${c.clock_out ? " ~ " + c.clock_out : " 进行中"})`,
        )
        .join("; ");
      throw new Error(`检测员时段冲突: ${details}`);
    }

    if (data.equipment_id) {
      const equipmentConflict = checkEquipmentConflict(
        data.equipment_id,
        clockInTime,
        null,
        data.work_order_id,
      );
      if (equipmentConflict.has_conflict) {
        const details = equipmentConflict.conflicts
          .map(
            (c) =>
              `【${c.order_no}】${c.title} (${c.customer_name}, ${c.inspector_name || "未知检测员"}, ${c.clock_in}${c.clock_out ? " ~ " + c.clock_out : " 进行中"})`,
          )
          .join("; ");
        const equip = db
          .prepare("SELECT * FROM equipment WHERE id = ?")
          .get(data.equipment_id);
        throw new Error(
          `设备【${equip ? equip.name : data.equipment_id}】时段冲突: ${details}`,
        );
      }
    }

    const transaction = db.transaction(() => {
      const result = db
        .prepare(
          `
        INSERT INTO time_clocks (work_order_id, inspector_id, equipment_id, clock_in, notes)
        VALUES (?, ?, ?, ?, ?)
      `,
        )
        .run(
          data.work_order_id,
          data.inspector_id,
          data.equipment_id || null,
          clockInTime,
          data.notes || null,
        );

      if (order.status === WORK_ORDER_STATUS.PENDING_ASSIGNMENT) {
        db.prepare(
          `
          UPDATE work_orders SET
            status = ?,
            assigned_at = CURRENT_TIMESTAMP,
            started_at = ?,
            updated_at = CURRENT_TIMESTAMP
          WHERE id = ?
        `,
        ).run(WORK_ORDER_STATUS.IN_PROGRESS, clockInTime, data.work_order_id);
      }

      return result.lastInsertRowid;
    });

    const clockId = transaction();
    return this.getById(clockId);
  }

  static clockOut(clockId, data = {}) {
    const clock = db
      .prepare("SELECT * FROM time_clocks WHERE id = ?")
      .get(clockId);
    if (!clock) throw new Error("打卡记录不存在");
    if (clock.clock_out) throw new Error("该打卡记录已结束");

    const clockOutTime =
      data.clock_out || dayjs().format("YYYY-MM-DD HH:mm:ss");
    const duration = calculateDurationHours(clock.clock_in, clockOutTime);

    if (duration <= 0) {
      throw new Error("结束时间必须晚于开始时间");
    }

    db.prepare(
      `
      UPDATE time_clocks SET
        clock_out = ?,
        duration_hours = ?,
        notes = COALESCE(?, notes)
      WHERE id = ?
    `,
    ).run(clockOutTime, duration, data.notes ?? null, clockId);

    updateWorkOrderActualHours(clock.work_order_id);

    return this.getById(clockId);
  }

  static getById(id) {
    return db
      .prepare(
        `
      SELECT tc.*,
        wo.order_no,
        wo.title as work_order_title,
        c.name as customer_name,
        i.name as inspector_name,
        e.name as equipment_name
      FROM time_clocks tc
      JOIN work_orders wo ON wo.id = tc.work_order_id
      JOIN customers c ON c.id = wo.customer_id
      JOIN inspectors i ON i.id = tc.inspector_id
      LEFT JOIN equipment e ON e.id = tc.equipment_id
      WHERE tc.id = ?
    `,
      )
      .get(id);
  }

  static update(id, data) {
    const clock = db.prepare("SELECT * FROM time_clocks WHERE id = ?").get(id);
    if (!clock) throw new Error("打卡记录不存在");

    const clockIn = data.clock_in || clock.clock_in;
    const clockOut =
      data.clock_out !== undefined ? data.clock_out : clock.clock_out;
    let duration = clock.duration_hours;

    if (clockIn && clockOut) {
      duration = calculateDurationHours(clockIn, clockOut);
    }

    const equipmentId =
      data.equipment_id !== undefined ? data.equipment_id : clock.equipment_id;

    const inspectorConflict = checkInspectorConflict(
      clock.inspector_id,
      clockIn,
      clockOut,
      clock.work_order_id,
      id,
    );
    if (inspectorConflict.has_conflict) {
      const details = inspectorConflict.conflicts
        .map(
          (c) =>
            `【${c.order_no}】${c.title} (${c.customer_name}, ${c.clock_in}${c.clock_out ? " ~ " + c.clock_out : " 进行中"})`,
        )
        .join("; ");
      throw new Error(`检测员时段冲突: ${details}`);
    }

    if (equipmentId) {
      const equipmentConflict = checkEquipmentConflict(
        equipmentId,
        clockIn,
        clockOut,
        clock.work_order_id,
        id,
      );
      if (equipmentConflict.has_conflict) {
        const details = equipmentConflict.conflicts
          .map(
            (c) =>
              `【${c.order_no}】${c.title} (${c.customer_name}, ${c.inspector_name || "未知检测员"}, ${c.clock_in}${c.clock_out ? " ~ " + c.clock_out : " 进行中"})`,
          )
          .join("; ");
        const equip = db
          .prepare("SELECT * FROM equipment WHERE id = ?")
          .get(equipmentId);
        throw new Error(
          `设备【${equip ? equip.name : equipmentId}】时段冲突: ${details}`,
        );
      }
    }

    db.prepare(
      `
      UPDATE time_clocks SET
        clock_in = COALESCE(?, clock_in),
        clock_out = ?,
        equipment_id = COALESCE(?, equipment_id),
        duration_hours = ?,
        notes = COALESCE(?, notes)
      WHERE id = ?
    `,
    ).run(
      data.clock_in ?? null,
      data.clock_out !== undefined ? data.clock_out : clockOut,
      data.equipment_id ?? null,
      duration,
      data.notes ?? null,
      id,
    );

    updateWorkOrderActualHours(clock.work_order_id);
    return this.getById(id);
  }

  static delete(id) {
    const clock = db.prepare("SELECT * FROM time_clocks WHERE id = ?").get(id);
    if (!clock) throw new Error("打卡记录不存在");
    const result = db.prepare("DELETE FROM time_clocks WHERE id = ?").run(id);
    updateWorkOrderActualHours(clock.work_order_id);
    return result;
  }

  static getByWorkOrder(workOrderId) {
    return db
      .prepare(
        `
      SELECT tc.*,
        i.name as inspector_name,
        e.name as equipment_name
      FROM time_clocks tc
      LEFT JOIN inspectors i ON i.id = tc.inspector_id
      LEFT JOIN equipment e ON e.id = tc.equipment_id
      WHERE tc.work_order_id = ?
      ORDER BY tc.clock_in DESC
    `,
      )
      .all(workOrderId);
  }

  static getActive(params = {}) {
    const { inspector_id, work_order_id } = params;
    const conditions = ["tc.clock_out IS NULL"];
    const queryParams = [];

    if (inspector_id) {
      conditions.push("tc.inspector_id = ?");
      queryParams.push(inspector_id);
    }
    if (work_order_id) {
      conditions.push("tc.work_order_id = ?");
      queryParams.push(work_order_id);
    }

    return db
      .prepare(
        `
      SELECT tc.*,
        wo.order_no,
        wo.title as work_order_title,
        c.name as customer_name,
        i.name as inspector_name,
        e.name as equipment_name
      FROM time_clocks tc
      JOIN work_orders wo ON wo.id = tc.work_order_id
      JOIN customers c ON c.id = wo.customer_id
      JOIN inspectors i ON i.id = tc.inspector_id
      LEFT JOIN equipment e ON e.id = tc.equipment_id
      WHERE ${conditions.join(" AND ")}
      ORDER BY tc.clock_in DESC
    `,
      )
      .all(...queryParams);
  }

  static getHistory(params = {}) {
    const {
      page = 1,
      pageSize = 50,
      inspector_id,
      work_order_id,
      customer_id,
      start_date,
      end_date,
    } = params;
    const offset = (page - 1) * pageSize;

    const conditions = [];
    const queryParams = [];

    if (inspector_id) {
      conditions.push("tc.inspector_id = ?");
      queryParams.push(inspector_id);
    }
    if (work_order_id) {
      conditions.push("tc.work_order_id = ?");
      queryParams.push(work_order_id);
    }
    if (customer_id) {
      conditions.push("wo.customer_id = ?");
      queryParams.push(customer_id);
    }
    if (start_date) {
      conditions.push("DATE(tc.clock_in) >= ?");
      queryParams.push(start_date);
    }
    if (end_date) {
      conditions.push("DATE(tc.clock_in) <= ?");
      queryParams.push(end_date);
    }

    const whereClause =
      conditions.length > 0 ? "WHERE " + conditions.join(" AND ") : "";

    const list = db
      .prepare(
        `
      SELECT tc.*,
        wo.order_no,
        wo.title as work_order_title,
        c.name as customer_name,
        tt.name as test_type_name,
        i.name as inspector_name,
        e.name as equipment_name
      FROM time_clocks tc
      JOIN work_orders wo ON wo.id = tc.work_order_id
      JOIN customers c ON c.id = wo.customer_id
      JOIN test_types tt ON tt.id = wo.test_type_id
      JOIN inspectors i ON i.id = tc.inspector_id
      LEFT JOIN equipment e ON e.id = tc.equipment_id
      ${whereClause}
      ORDER BY tc.clock_in DESC
      LIMIT ? OFFSET ?
    `,
      )
      .all(...queryParams, pageSize, offset);

    const total = db
      .prepare(
        `
      SELECT COUNT(*) as count FROM time_clocks tc
      JOIN work_orders wo ON wo.id = tc.work_order_id
      ${whereClause}
    `,
      )
      .get(...queryParams);

    return {
      list,
      total: total.count,
      page: parseInt(page),
      pageSize: parseInt(pageSize),
    };
  }
}

module.exports = TimeClockService;
