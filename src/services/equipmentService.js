const { db } = require('../config/database');
const dayjs = require('dayjs');

class EquipmentService {
  static getAll(params = {}) {
    const { page = 1, pageSize = 20, keyword = '', status, category } = params;
    const offset = (page - 1) * pageSize;
    
    const conditions = [];
    const queryParams = [];
    
    if (keyword) {
      conditions.push('(name LIKE ? OR model LIKE ? OR serial_no LIKE ?)');
      queryParams.push(`%${keyword}%`, `%${keyword}%`, `%${keyword}%`);
    }
    if (status) {
      conditions.push('status = ?');
      queryParams.push(status);
    }
    if (category) {
      conditions.push('category = ?');
      queryParams.push(category);
    }
    
    const whereClause = conditions.length > 0 ? 'WHERE ' + conditions.join(' AND ') : '';

    const list = db.prepare(`
      SELECT e.*,
        (SELECT COUNT(DISTINCT work_order_id) FROM work_order_assignments WHERE equipment_id = e.id) as order_count,
        (SELECT COALESCE(SUM(duration_hours), 0) FROM time_clocks WHERE equipment_id = e.id) as usage_hours
      FROM equipment e
      ${whereClause}
      ORDER BY e.created_at DESC
      LIMIT ? OFFSET ?
    `).all(...queryParams, pageSize, offset);

    const total = db.prepare(`SELECT COUNT(*) as count FROM equipment ${whereClause}`).get(...queryParams);

    return {
      list,
      total: total.count,
      page: parseInt(page),
      pageSize: parseInt(pageSize)
    };
  }

  static getById(id) {
    return db.prepare('SELECT * FROM equipment WHERE id = ?').get(id);
  }

  static create(data) {
    const result = db.prepare(`
      INSERT INTO equipment (name, model, serial_no, category, status, last_calibration_date)
      VALUES (?, ?, ?, ?, ?, ?)
    `).run(
      data.name,
      data.model || null,
      data.serial_no || null,
      data.category || null,
      data.status || 'available',
      data.last_calibration_date || null
    );
    return this.getById(result.lastInsertRowid);
  }

  static update(id, data) {
    db.prepare(`
      UPDATE equipment SET
        name = COALESCE(?, name),
        model = COALESCE(?, model),
        serial_no = COALESCE(?, serial_no),
        category = COALESCE(?, category),
        status = COALESCE(?, status),
        last_calibration_date = COALESCE(?, last_calibration_date)
      WHERE id = ?
    `).run(
      data.name ?? null,
      data.model ?? null,
      data.serial_no ?? null,
      data.category ?? null,
      data.status ?? null,
      data.last_calibration_date ?? null,
      id
    );
    return this.getById(id);
  }

  static delete(id) {
    return db.prepare('DELETE FROM equipment WHERE id = ?').run(id);
  }

  static getCategories() {
    const result = db.prepare('SELECT DISTINCT category FROM equipment WHERE category IS NOT NULL').all();
    return result.map(r => r.category);
  }

  static getSchedule(params = {}) {
    const {
      start_date,
      end_date,
      equipment_id,
      category
    } = params;

    const conditions = [];
    const queryParams = [];

    if (equipment_id) {
      conditions.push('e.id = ?');
      queryParams.push(equipment_id);
    }
    if (category) {
      conditions.push('e.category = ?');
      queryParams.push(category);
    }

    const whereClause = conditions.length > 0 ? 'WHERE ' + conditions.join(' AND ') : '';

    const equipmentList = db.prepare(`
      SELECT e.* FROM equipment e
      ${whereClause}
      ORDER BY e.category, e.name
    `).all(...queryParams);

    let scheduleStart = start_date;
    let scheduleEnd = end_date;

    if (!scheduleStart) {
      scheduleStart = dayjs().startOf('month').format('YYYY-MM-DD HH:mm:ss');
    }
    if (!scheduleEnd) {
      scheduleEnd = dayjs().endOf('month').format('YYYY-MM-DD HH:mm:ss');
    }

    const result = [];

    for (const equip of equipmentList) {
      const assignments = db.prepare(`
        SELECT
          a.id as assignment_id,
          a.work_order_id,
          a.planned_start_date,
          a.planned_end_date,
          wo.order_no,
          wo.title,
          wo.status,
          wo.priority,
          c.name as customer_name,
          tt.name as test_type_name,
          i.name as inspector_name
        FROM work_order_assignments a
        JOIN work_orders wo ON wo.id = a.work_order_id
        JOIN customers c ON c.id = wo.customer_id
        JOIN test_types tt ON tt.id = wo.test_type_id
        LEFT JOIN inspectors i ON i.id = a.inspector_id
        WHERE a.equipment_id = ?
          AND a.planned_start_date IS NOT NULL
          AND a.planned_end_date IS NOT NULL
          AND (
            (a.planned_start_date <= ? AND a.planned_end_date >= ?)
            OR (a.planned_start_date BETWEEN ? AND ?)
            OR (a.planned_end_date BETWEEN ? AND ?)
          )
          AND wo.status NOT IN ('completed', 'settled')
        ORDER BY a.planned_start_date ASC
      `).all(
        equip.id,
        scheduleEnd,
        scheduleStart,
        scheduleStart,
        scheduleEnd,
        scheduleStart,
        scheduleEnd
      );

      const timeClocks = db.prepare(`
        SELECT
          tc.id,
          tc.work_order_id,
          tc.clock_in,
          tc.clock_out,
          tc.duration_hours,
          wo.order_no,
          wo.title,
          c.name as customer_name,
          i.name as inspector_name
        FROM time_clocks tc
        JOIN work_orders wo ON wo.id = tc.work_order_id
        JOIN customers c ON c.id = wo.customer_id
        LEFT JOIN inspectors i ON i.id = tc.inspector_id
        WHERE tc.equipment_id = ?
          AND tc.clock_out IS NOT NULL
          AND DATE(tc.clock_in) >= DATE(?)
          AND DATE(tc.clock_in) <= DATE(?)
        ORDER BY tc.clock_in ASC
      `).all(equip.id, scheduleStart, scheduleEnd);

      result.push({
        ...equip,
        scheduled_assignments: assignments,
        actual_usage: timeClocks
      });
    }

    return {
      schedule_start: scheduleStart,
      schedule_end: scheduleEnd,
      equipment_schedules: result
    };
  }

  static checkConflict(equipmentId, plannedStart, plannedEnd, excludeWorkOrderId = null) {
    if (!equipmentId || !plannedStart || !plannedEnd) {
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
      WHERE a.equipment_id = ?
        AND a.planned_start_date IS NOT NULL
        AND a.planned_end_date IS NOT NULL
        AND wo.status NOT IN ('completed', 'settled')
        AND a.planned_start_date < ?
        AND a.planned_end_date > ?
    `;

    const params = [equipmentId, plannedEnd, plannedStart];

    if (excludeWorkOrderId) {
      sql += ' AND a.work_order_id != ?';
      params.push(excludeWorkOrderId);
    }

    const conflicts = db.prepare(sql).all(...params);

    return {
      has_conflict: conflicts.length > 0,
      conflicts: conflicts
    };
  }
}

module.exports = EquipmentService;
