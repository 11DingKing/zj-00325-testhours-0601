const { db } = require("../config/database");

class InspectorService {
  static getAll(params = {}) {
    const { page = 1, pageSize = 20, keyword = "", status } = params;
    const offset = (page - 1) * pageSize;

    const conditions = [];
    const queryParams = [];

    if (keyword) {
      conditions.push("(name LIKE ? OR employee_no LIKE ?)");
      queryParams.push(`%${keyword}%`, `%${keyword}%`);
    }
    if (status) {
      conditions.push("status = ?");
      queryParams.push(status);
    }

    const whereClause =
      conditions.length > 0 ? "WHERE " + conditions.join(" AND ") : "";

    const list = db
      .prepare(
        `
      SELECT i.*,
        (SELECT COUNT(DISTINCT work_order_id) FROM work_order_assignments WHERE inspector_id = i.id) as order_count,
        (SELECT COALESCE(SUM(duration_hours), 0) FROM time_clocks WHERE inspector_id = i.id) as total_hours
      FROM inspectors i
      ${whereClause}
      ORDER BY i.created_at DESC
      LIMIT ? OFFSET ?
    `,
      )
      .all(...queryParams, pageSize, offset);

    const total = db
      .prepare(`SELECT COUNT(*) as count FROM inspectors ${whereClause}`)
      .get(...queryParams);

    return {
      list,
      total: total.count,
      page: parseInt(page),
      pageSize: parseInt(pageSize),
    };
  }

  static getById(id) {
    return db.prepare("SELECT * FROM inspectors WHERE id = ?").get(id);
  }

  static create(data) {
    const result = db
      .prepare(
        `
      INSERT INTO inspectors (name, employee_no, phone, certification, status)
      VALUES (?, ?, ?, ?, ?)
    `,
      )
      .run(
        data.name,
        data.employee_no || null,
        data.phone || null,
        data.certification || null,
        data.status || "active",
      );
    return this.getById(result.lastInsertRowid);
  }

  static update(id, data) {
    db.prepare(
      `
      UPDATE inspectors SET
        name = COALESCE(?, name),
        employee_no = COALESCE(?, employee_no),
        phone = COALESCE(?, phone),
        certification = COALESCE(?, certification),
        status = COALESCE(?, status)
      WHERE id = ?
    `,
    ).run(
      data.name ?? null,
      data.employee_no ?? null,
      data.phone ?? null,
      data.certification ?? null,
      data.status ?? null,
      id,
    );
    return this.getById(id);
  }

  static delete(id) {
    return db.prepare("DELETE FROM inspectors WHERE id = ?").run(id);
  }

  static getActiveClocks(inspectorId) {
    return db
      .prepare(
        `
      SELECT tc.*, wo.order_no, wo.title, c.name as customer_name
      FROM time_clocks tc
      JOIN work_orders wo ON wo.id = tc.work_order_id
      JOIN customers c ON c.id = wo.customer_id
      WHERE tc.inspector_id = ? AND tc.clock_out IS NULL
      ORDER BY tc.clock_in DESC
    `,
      )
      .all(inspectorId);
  }

  static checkConflict(
    inspectorId,
    plannedStart,
    plannedEnd,
    excludeWorkOrderId = null,
  ) {
    if (!inspectorId || !plannedStart || !plannedEnd) {
      return { has_conflict: false, conflicts: [] };
    }

    let sql = `
      SELECT
        a.id as assignment_id,
        a.work_order_id,
        a.planned_start_date,
        a.planned_end_date,
        wo.order_no,
        wo.title,
        wo.status,
        c.name as customer_name
      FROM work_order_assignments a
      JOIN work_orders wo ON wo.id = a.work_order_id
      JOIN customers c ON c.id = wo.customer_id
      WHERE a.inspector_id = ?
        AND a.planned_start_date IS NOT NULL
        AND a.planned_end_date IS NOT NULL
        AND wo.status NOT IN ('completed', 'settled')
        AND a.planned_start_date < ?
        AND a.planned_end_date > ?
    `;

    const params = [inspectorId, plannedEnd, plannedStart];

    if (excludeWorkOrderId) {
      sql += " AND a.work_order_id != ?";
      params.push(excludeWorkOrderId);
    }

    const conflicts = db.prepare(sql).all(...params);

    return {
      has_conflict: conflicts.length > 0,
      conflicts: conflicts,
    };
  }
}

module.exports = InspectorService;
