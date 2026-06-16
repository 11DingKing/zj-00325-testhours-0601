const { db } = require('../config/database');

class CustomerService {
  static getAll(params = {}) {
    const { page = 1, pageSize = 20, keyword = '' } = params;
    const offset = (page - 1) * pageSize;
    
    let whereClause = '';
    const queryParams = [];
    
    if (keyword) {
      whereClause = 'WHERE name LIKE ? OR contact_person LIKE ?';
      queryParams.push(`%${keyword}%`, `%${keyword}%`);
    }

    const list = db.prepare(`
      SELECT c.*,
        (SELECT COUNT(*) FROM work_orders WHERE customer_id = c.id) as order_count,
        (SELECT COALESCE(SUM(actual_hours), 0) FROM work_orders WHERE customer_id = c.id) as total_hours,
        (SELECT COALESCE(SUM(total_amount), 0) FROM bills WHERE customer_id = c.id AND status = 'settled') as total_paid
      FROM customers c
      ${whereClause}
      ORDER BY c.created_at DESC
      LIMIT ? OFFSET ?
    `).all(...queryParams, pageSize, offset);

    const total = db.prepare(`SELECT COUNT(*) as count FROM customers ${whereClause}`).get(...queryParams);

    return {
      list: list.map(item => ({
        ...item,
        order_count: item.order_count || 0,
        total_hours: item.total_hours || 0,
        total_paid: item.total_paid || 0
      })),
      total: total.count,
      page: parseInt(page),
      pageSize: parseInt(pageSize)
    };
  }

  static getById(id) {
    return db.prepare('SELECT * FROM customers WHERE id = ?').get(id);
  }

  static create(data) {
    const result = db.prepare(`
      INSERT INTO customers (name, contact_person, phone, address, industry)
      VALUES (?, ?, ?, ?, ?)
    `).run(
      data.name,
      data.contact_person || null,
      data.phone || null,
      data.address || null,
      data.industry || null
    );
    return this.getById(result.lastInsertRowid);
  }

  static update(id, data) {
    db.prepare(`
      UPDATE customers SET
        name = COALESCE(?, name),
        contact_person = COALESCE(?, contact_person),
        phone = COALESCE(?, phone),
        address = COALESCE(?, address),
        industry = COALESCE(?, industry),
        updated_at = CURRENT_TIMESTAMP
      WHERE id = ?
    `).run(
      data.name ?? null,
      data.contact_person ?? null,
      data.phone ?? null,
      data.address ?? null,
      data.industry ?? null,
      id
    );
    return this.getById(id);
  }

  static delete(id) {
    const hasOrders = db.prepare('SELECT COUNT(*) as count FROM work_orders WHERE customer_id = ?').get(id).count > 0;
    if (hasOrders) {
      throw new Error('该客户存在关联工单，无法删除');
    }
    return db.prepare('DELETE FROM customers WHERE id = ?').run(id);
  }

  static getStatistics(customerId) {
    const workOrders = db.prepare(`
      SELECT
        COUNT(*) as total_orders,
        COUNT(CASE WHEN status = 'completed' THEN 1 END) as completed_orders,
        COUNT(CASE WHEN status = 'settled' THEN 1 END) as settled_orders,
        COALESCE(SUM(actual_hours), 0) as total_service_hours
      FROM work_orders
      WHERE customer_id = ?
    `).get(customerId);

    const billing = db.prepare(`
      SELECT
        COUNT(*) as total_bills,
        COALESCE(SUM(total_amount), 0) as total_amount,
        COALESCE(SUM(CASE WHEN status = 'settled' THEN total_amount ELSE 0 END), 0) as paid_amount
      FROM bills
      WHERE customer_id = ?
    `).get(customerId);

    const byTestType = db.prepare(`
      SELECT
        tt.id,
        tt.name,
        COUNT(wo.id) as order_count,
        COALESCE(SUM(wo.actual_hours), 0) as service_hours,
        COALESCE(SUM(b.total_amount), 0) as receivable_amount
      FROM test_types tt
      LEFT JOIN work_orders wo ON wo.test_type_id = tt.id AND wo.customer_id = ?
      LEFT JOIN bills b ON b.work_order_id = wo.id
      GROUP BY tt.id, tt.name
      ORDER BY service_hours DESC
    `).all(customerId);

    return {
      customer: this.getById(customerId),
      overview: {
        total_orders: workOrders.total_orders || 0,
        completed_orders: workOrders.completed_orders || 0,
        settled_orders: workOrders.settled_orders || 0,
        total_service_hours: workOrders.total_service_hours || 0,
        total_bills: billing.total_bills || 0,
        total_amount: billing.total_amount || 0,
        paid_amount: billing.paid_amount || 0,
        unpaid_amount: (billing.total_amount || 0) - (billing.paid_amount || 0)
      },
      by_test_type: byTestType
    };
  }
}

module.exports = CustomerService;
