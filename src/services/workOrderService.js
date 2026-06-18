const { db } = require("../config/database");
const dayjs = require("dayjs");
const EquipmentService = require("./equipmentService");
const InspectorService = require("./inspectorService");
const {
  WORK_ORDER_STATUS,
  STATUS_LABELS,
  generateOrderNo,
  generateReportNo,
  isValidStatusTransition,
  updateWorkOrderActualHours,
} = require("../utils/helpers");

class WorkOrderService {
  static getAll(params = {}) {
    const {
      page = 1,
      pageSize = 20,
      keyword = "",
      status,
      customer_id,
      test_type_id,
      inspector_id,
      start_date,
      end_date,
    } = params;
    const offset = (page - 1) * pageSize;

    const conditions = [];
    const queryParams = [];

    if (keyword) {
      conditions.push("(wo.order_no LIKE ? OR wo.title LIKE ?)");
      queryParams.push(`%${keyword}%`, `%${keyword}%`);
    }
    if (status) {
      conditions.push("wo.status = ?");
      queryParams.push(status);
    }
    if (customer_id) {
      conditions.push("wo.customer_id = ?");
      queryParams.push(customer_id);
    }
    if (test_type_id) {
      conditions.push("wo.test_type_id = ?");
      queryParams.push(test_type_id);
    }
    if (inspector_id) {
      conditions.push(
        "wo.id IN (SELECT work_order_id FROM work_order_assignments WHERE inspector_id = ?)",
      );
      queryParams.push(inspector_id);
    }
    if (start_date) {
      conditions.push("DATE(wo.created_at) >= ?");
      queryParams.push(start_date);
    }
    if (end_date) {
      conditions.push("DATE(wo.created_at) <= ?");
      queryParams.push(end_date);
    }

    const whereClause =
      conditions.length > 0 ? "WHERE " + conditions.join(" AND ") : "";

    const list = db
      .prepare(
        `
      SELECT wo.*,
        c.name as customer_name,
        tt.name as test_type_name,
        tt.hourly_rate,
        tt.code as test_type_code
      FROM work_orders wo
      JOIN customers c ON c.id = wo.customer_id
      JOIN test_types tt ON tt.id = wo.test_type_id
      ${whereClause}
      ORDER BY wo.created_at DESC
      LIMIT ? OFFSET ?
    `,
      )
      .all(...queryParams, pageSize, offset);

    const total = db
      .prepare(
        `
      SELECT COUNT(*) as count FROM work_orders wo
      ${whereClause.replace(/wo\./g, "")}
    `,
      )
      .get(...queryParams);

    return {
      list: list.map((item) => ({
        ...item,
        status_label: STATUS_LABELS[item.status] || item.status,
      })),
      total: total.count,
      page: parseInt(page),
      pageSize: parseInt(pageSize),
    };
  }

  static getById(id) {
    const order = db
      .prepare(
        `
      SELECT wo.*,
        c.name as customer_name,
        c.contact_person as customer_contact,
        c.phone as customer_phone,
        tt.name as test_type_name,
        tt.hourly_rate,
        tt.unit,
        tt.code as test_type_code
      FROM work_orders wo
      JOIN customers c ON c.id = wo.customer_id
      JOIN test_types tt ON tt.id = wo.test_type_id
      WHERE wo.id = ?
    `,
      )
      .get(id);

    if (!order) return null;

    const assignments = db
      .prepare(
        `
      SELECT
        a.id,
        a.inspector_id,
        a.equipment_id,
        a.planned_start_date,
        a.planned_end_date,
        i.name as inspector_name,
        i.employee_no,
        e.name as equipment_name,
        e.model as equipment_model,
        a.assigned_at
      FROM work_order_assignments a
      LEFT JOIN inspectors i ON i.id = a.inspector_id
      LEFT JOIN equipment e ON e.id = a.equipment_id
      WHERE a.work_order_id = ?
    `,
      )
      .all(id);

    const timeClocks = db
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
      .all(id);

    const bill = db
      .prepare("SELECT * FROM bills WHERE work_order_id = ?")
      .get(id);

    return {
      ...order,
      status_label: STATUS_LABELS[order.status] || order.status,
      assignments,
      time_clocks: timeClocks,
      bill,
    };
  }

  static create(data) {
    const orderNo = data.order_no || generateOrderNo();

    const stmt = db.prepare(`
      INSERT INTO work_orders (
        order_no, customer_id, test_type_id, title, description,
        planned_hours, planned_start_date, planned_end_date,
        priority, contact_person, contact_phone,
        location, created_by
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    `);

    const result = stmt.run(
      orderNo,
      data.customer_id,
      data.test_type_id,
      data.title,
      data.description || null,
      data.planned_hours || null,
      data.planned_start_date || null,
      data.planned_end_date || null,
      data.priority || "normal",
      data.contact_person || null,
      data.contact_phone || null,
      data.location || null,
      data.created_by || null,
    );

    return this.getById(result.lastInsertRowid);
  }

  static assign(id, data) {
    const order = db.prepare("SELECT * FROM work_orders WHERE id = ?").get(id);
    if (!order) throw new Error("工单不存在");

    const assignmentsToInsert = [];

    if (data.assignments && Array.isArray(data.assignments)) {
      for (const a of data.assignments) {
        if (a.inspector_id || a.equipment_id) {
          assignmentsToInsert.push({
            inspector_id: a.inspector_id || null,
            equipment_id: a.equipment_id || null,
            planned_start_date:
              a.planned_start_date ||
              data.planned_start_date ||
              order.planned_start_date,
            planned_end_date:
              a.planned_end_date ||
              data.planned_end_date ||
              order.planned_end_date,
          });
        }
      }
    }

    if (data.inspector_ids && Array.isArray(data.inspector_ids)) {
      for (const inspectorId of data.inspector_ids) {
        if (inspectorId) {
          assignmentsToInsert.push({
            inspector_id: inspectorId,
            equipment_id: null,
            planned_start_date:
              data.planned_start_date || order.planned_start_date,
            planned_end_date: data.planned_end_date || order.planned_end_date,
          });
        }
      }
    }

    if (data.equipment_ids && Array.isArray(data.equipment_ids)) {
      for (const equipmentId of data.equipment_ids) {
        if (equipmentId) {
          assignmentsToInsert.push({
            inspector_id: null,
            equipment_id: equipmentId,
            planned_start_date:
              data.planned_start_date || order.planned_start_date,
            planned_end_date: data.planned_end_date || order.planned_end_date,
          });
        }
      }
    }

    if (assignmentsToInsert.length === 0) {
      throw new Error("请至少选择一名检测员或一台设备");
    }

    const conflictErrors = [];
    for (const a of assignmentsToInsert) {
      if (a.inspector_id && a.planned_start_date && a.planned_end_date) {
        const conflict = InspectorService.checkConflict(
          a.inspector_id,
          a.planned_start_date,
          a.planned_end_date,
          id,
        );
        if (conflict.has_conflict) {
          const insp = db
            .prepare("SELECT * FROM inspectors WHERE id = ?")
            .get(a.inspector_id);
          const conflictDetails = conflict.conflicts
            .map(
              (c) =>
                `【${c.order_no}】${c.title} (${c.customer_name}, ${c.planned_start_date} ~ ${c.planned_end_date})`,
            )
            .join("; ");
          conflictErrors.push(
            `检测员【${insp ? insp.name : a.inspector_id}】时段冲突: ${conflictDetails}`,
          );
        }
      }
      if (a.equipment_id && a.planned_start_date && a.planned_end_date) {
        const conflict = EquipmentService.checkConflict(
          a.equipment_id,
          a.planned_start_date,
          a.planned_end_date,
          id,
        );
        if (conflict.has_conflict) {
          const equip = db
            .prepare("SELECT * FROM equipment WHERE id = ?")
            .get(a.equipment_id);
          const conflictDetails = conflict.conflicts
            .map(
              (c) =>
                `【${c.order_no}】${c.title} (${c.customer_name}, ${c.planned_start_date} ~ ${c.planned_end_date})`,
            )
            .join("; ");
          conflictErrors.push(
            `设备【${equip ? equip.name : a.equipment_id}】时段冲突: ${conflictDetails}`,
          );
        }
      }
    }
    if (conflictErrors.length > 0) {
      throw new Error(conflictErrors.join("; "));
    }

    const transaction = db.transaction(() => {
      db.prepare(
        "DELETE FROM work_order_assignments WHERE work_order_id = ?",
      ).run(id);

      const insertStmt = db.prepare(`
        INSERT INTO work_order_assignments (
          work_order_id, inspector_id, equipment_id,
          planned_start_date, planned_end_date
        ) VALUES (?, ?, ?, ?, ?)
      `);

      for (const a of assignmentsToInsert) {
        insertStmt.run(
          id,
          a.inspector_id,
          a.equipment_id,
          a.planned_start_date || null,
          a.planned_end_date || null,
        );
      }

      const updateFields = [];
      const updateValues = [];

      if (data.planned_start_date !== undefined) {
        updateFields.push("planned_start_date = ?");
        updateValues.push(data.planned_start_date || null);
      }
      if (data.planned_end_date !== undefined) {
        updateFields.push("planned_end_date = ?");
        updateValues.push(data.planned_end_date || null);
      }

      if (order.status === WORK_ORDER_STATUS.PENDING_ASSIGNMENT) {
        updateFields.push("status = ?");
        updateValues.push(WORK_ORDER_STATUS.IN_PROGRESS);
        updateFields.push("assigned_at = CURRENT_TIMESTAMP");
      }
      updateFields.push("updated_at = CURRENT_TIMESTAMP");
      updateValues.push(id);

      if (updateFields.length > 0) {
        db.prepare(
          `UPDATE work_orders SET ${updateFields.join(", ")} WHERE id = ?`,
        ).run(...updateValues);
      }
    });

    transaction();
    return this.getById(id);
  }

  static updateStatus(id, newStatus, data = {}) {
    const order = db.prepare("SELECT * FROM work_orders WHERE id = ?").get(id);
    if (!order) throw new Error("工单不存在");

    if (!isValidStatusTransition(order.status, newStatus)) {
      throw new Error(
        `无法从状态【${STATUS_LABELS[order.status]}】变更为【${STATUS_LABELS[newStatus]}】`,
      );
    }

    const updates = { status: newStatus };

    if (newStatus === WORK_ORDER_STATUS.IN_PROGRESS && !order.started_at) {
      updates.started_at = dayjs().format("YYYY-MM-DD HH:mm:ss");
    }
    if (newStatus === WORK_ORDER_STATUS.PENDING_REPORT) {
      updates.completed_at = dayjs().format("YYYY-MM-DD HH:mm:ss");
      const totalHours = updateWorkOrderActualHours(id);
    }
    if (newStatus === WORK_ORDER_STATUS.COMPLETED) {
      updates.report_no = data.report_no || generateReportNo();
      updates.report_date = data.report_date || dayjs().format("YYYY-MM-DD");
    }

    const fields = Object.keys(updates)
      .map((k) => `${k} = ?`)
      .join(", ");
    const values = [...Object.values(updates), id];

    db.prepare(
      `
      UPDATE work_orders SET ${fields}, updated_at = CURRENT_TIMESTAMP WHERE id = ?
    `,
    ).run(...values);

    return this.getById(id);
  }

  static update(id, data) {
    db.prepare(
      `
      UPDATE work_orders SET
        title = COALESCE(?, title),
        description = COALESCE(?, description),
        planned_hours = COALESCE(?, planned_hours),
        planned_start_date = COALESCE(?, planned_start_date),
        planned_end_date = COALESCE(?, planned_end_date),
        priority = COALESCE(?, priority),
        contact_person = COALESCE(?, contact_person),
        contact_phone = COALESCE(?, contact_phone),
        location = COALESCE(?, location),
        updated_at = CURRENT_TIMESTAMP
      WHERE id = ?
    `,
    ).run(
      data.title ?? null,
      data.description ?? null,
      data.planned_hours ?? null,
      data.planned_start_date ?? null,
      data.planned_end_date ?? null,
      data.priority ?? null,
      data.contact_person ?? null,
      data.contact_phone ?? null,
      data.location ?? null,
      id,
    );
    return this.getById(id);
  }

  static delete(id) {
    const order = this.getById(id);
    if (!order) throw new Error("工单不存在");
    if (order.status !== WORK_ORDER_STATUS.PENDING_ASSIGNMENT) {
      throw new Error("仅待派工状态的工单可删除");
    }
    return db.prepare("DELETE FROM work_orders WHERE id = ?").run(id);
  }

  static getStatusCounts() {
    const rows = db
      .prepare(
        `
      SELECT status, COUNT(*) as count FROM work_orders GROUP BY status
    `,
      )
      .all();
    const result = {};
    for (const key of Object.keys(STATUS_LABELS)) {
      result[key] = 0;
    }
    for (const row of rows) {
      result[row.status] = row.count;
    }
    return result;
  }
}

module.exports = WorkOrderService;
