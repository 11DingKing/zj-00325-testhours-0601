const { db } = require('../config/database');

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
}

module.exports = EquipmentService;
