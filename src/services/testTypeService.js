const { db } = require('../config/database');

class TestTypeService {
  static getAll(params = {}) {
    const { page = 1, pageSize = 50, keyword = '' } = params;
    const offset = (page - 1) * pageSize;
    
    let whereClause = '';
    const queryParams = [];
    
    if (keyword) {
      whereClause = 'WHERE name LIKE ? OR code LIKE ?';
      queryParams.push(`%${keyword}%`, `%${keyword}%`);
    }

    const list = db.prepare(`
      SELECT tt.*,
        (SELECT COUNT(*) FROM work_orders WHERE test_type_id = tt.id) as order_count,
        (SELECT COALESCE(SUM(actual_hours), 0) FROM work_orders WHERE test_type_id = tt.id) as total_hours
      FROM test_types tt
      ${whereClause}
      ORDER BY tt.created_at DESC
      LIMIT ? OFFSET ?
    `).all(...queryParams, pageSize, offset);

    const total = db.prepare(`SELECT COUNT(*) as count FROM test_types ${whereClause}`).get(...queryParams);

    return {
      list,
      total: total.count,
      page: parseInt(page),
      pageSize: parseInt(pageSize)
    };
  }

  static getAllSimple() {
    return db.prepare('SELECT id, name, code, hourly_rate, unit FROM test_types ORDER BY name').all();
  }

  static getById(id) {
    return db.prepare('SELECT * FROM test_types WHERE id = ?').get(id);
  }

  static create(data) {
    const result = db.prepare(`
      INSERT INTO test_types (name, code, hourly_rate, unit, description)
      VALUES (?, ?, ?, ?, ?)
    `).run(
      data.name,
      data.code || null,
      data.hourly_rate,
      data.unit || '小时',
      data.description || null
    );
    return this.getById(result.lastInsertRowid);
  }

  static update(id, data) {
    db.prepare(`
      UPDATE test_types SET
        name = COALESCE(?, name),
        code = COALESCE(?, code),
        hourly_rate = COALESCE(?, hourly_rate),
        unit = COALESCE(?, unit),
        description = COALESCE(?, description)
      WHERE id = ?
    `).run(
      data.name ?? null,
      data.code ?? null,
      data.hourly_rate ?? null,
      data.unit ?? null,
      data.description ?? null,
      id
    );
    return this.getById(id);
  }

  static delete(id) {
    const hasOrders = db.prepare('SELECT COUNT(*) as count FROM work_orders WHERE test_type_id = ?').get(id).count > 0;
    if (hasOrders) {
      throw new Error('该检测项目存在关联工单，无法删除');
    }
    return db.prepare('DELETE FROM test_types WHERE id = ?').run(id);
  }
}

module.exports = TestTypeService;
