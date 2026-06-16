const { db } = require('../config/database');
const dayjs = require('dayjs');
const {
  WORK_ORDER_STATUS,
  generateBillNo,
  updateWorkOrderActualHours
} = require('../utils/helpers');

class BillService {
  static getAll(params = {}) {
    const {
      page = 1,
      pageSize = 20,
      keyword = '',
      status,
      customer_id,
      start_date,
      end_date
    } = params;
    const offset = (page - 1) * pageSize;
    
    const conditions = [];
    const queryParams = [];
    
    if (keyword) {
      conditions.push('(b.bill_no LIKE ? OR wo.order_no LIKE ?)');
      queryParams.push(`%${keyword}%`, `%${keyword}%`);
    }
    if (status) {
      conditions.push('b.status = ?');
      queryParams.push(status);
    }
    if (customer_id) {
      conditions.push('b.customer_id = ?');
      queryParams.push(customer_id);
    }
    if (start_date) {
      conditions.push('DATE(b.created_at) >= ?');
      queryParams.push(start_date);
    }
    if (end_date) {
      conditions.push('DATE(b.created_at) <= ?');
      queryParams.push(end_date);
    }
    
    const whereClause = conditions.length > 0 ? 'WHERE ' + conditions.join(' AND ') : '';

    const list = db.prepare(`
      SELECT b.*,
        c.name as customer_name,
        tt.name as test_type_name,
        wo.order_no,
        wo.title as work_order_title
      FROM bills b
      JOIN customers c ON c.id = b.customer_id
      JOIN test_types tt ON tt.id = b.test_type_id
      JOIN work_orders wo ON wo.id = b.work_order_id
      ${whereClause}
      ORDER BY b.created_at DESC
      LIMIT ? OFFSET ?
    `).all(...queryParams, pageSize, offset);

    const total = db.prepare(`
      SELECT COUNT(*) as count FROM bills b
      ${whereClause}
    `).get(...queryParams);

    const summary = db.prepare(`
      SELECT
        COUNT(*) as total_count,
        COALESCE(SUM(total_amount), 0) as total_amount,
        COALESCE(SUM(CASE WHEN status = 'settled' THEN total_amount ELSE 0 END), 0) as settled_amount,
        COALESCE(SUM(CASE WHEN status = 'unsettled' THEN total_amount ELSE 0 END), 0) as unsettled_amount
      FROM bills b
      ${whereClause}
    `).get(...queryParams);

    return {
      list,
      total: total.count,
      page: parseInt(page),
      pageSize: parseInt(pageSize),
      summary
    };
  }

  static getById(id) {
    return db.prepare(`
      SELECT b.*,
        c.name as customer_name,
        c.contact_person,
        c.phone,
        c.address,
        tt.name as test_type_name,
        tt.code as test_type_code,
        wo.order_no,
        wo.title as work_order_title,
        wo.actual_hours,
        wo.report_no,
        wo.report_date
      FROM bills b
      JOIN customers c ON c.id = b.customer_id
      JOIN test_types tt ON tt.id = b.test_type_id
      JOIN work_orders wo ON wo.id = b.work_order_id
      WHERE b.id = ?
    `).get(id);
  }

  static generateFromWorkOrder(workOrderId, data = {}) {
    const order = db.prepare(`
      SELECT wo.*, tt.hourly_rate
      FROM work_orders wo
      JOIN test_types tt ON tt.id = wo.test_type_id
      WHERE wo.id = ?
    `).get(workOrderId);

    if (!order) throw new Error('工单不存在');

    const validStatuses = [WORK_ORDER_STATUS.PENDING_REPORT, WORK_ORDER_STATUS.COMPLETED];
    if (!validStatuses.includes(order.status)) {
      throw new Error('只有待出具报告或已完成状态的工单可以生成账单');
    }

    const existingBill = db.prepare('SELECT * FROM bills WHERE work_order_id = ?').get(workOrderId);
    if (existingBill) {
      throw new Error('该工单已生成账单，请勿重复生成');
    }

    const totalHours = updateWorkOrderActualHours(workOrderId);
    if (totalHours <= 0) {
      throw new Error('该工单暂无有效的服务时长记录');
    }

    const totalAmount = Math.round(totalHours * order.hourly_rate * 100) / 100;
    const billNo = data.bill_no || generateBillNo();
    const issuedDate = data.issued_date || dayjs().format('YYYY-MM-DD');
    const dueDate = data.due_date || dayjs().add(30, 'day').format('YYYY-MM-DD');

    const transaction = db.transaction(() => {
      const result = db.prepare(`
        INSERT INTO bills (
          bill_no, work_order_id, customer_id, test_type_id,
          total_hours, hourly_rate, total_amount, status,
          issued_date, due_date, remarks
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
      `).run(
        billNo,
        workOrderId,
        order.customer_id,
        order.test_type_id,
        totalHours,
        order.hourly_rate,
        totalAmount,
        'unsettled',
        issuedDate,
        dueDate,
        data.remarks || null
      );

      db.prepare(`
        UPDATE work_orders SET
          billed_at = CURRENT_TIMESTAMP,
          updated_at = CURRENT_TIMESTAMP
        WHERE id = ?
      `).run(workOrderId);

      return result.lastInsertRowid;
    });

    const billId = transaction();
    return this.getById(billId);
  }

  static settle(id, data = {}) {
    const bill = db.prepare('SELECT * FROM bills WHERE id = ?').get(id);
    if (!bill) throw new Error('账单不存在');
    if (bill.status === 'settled') throw new Error('账单已结算');

    const paidDate = data.paid_date || dayjs().format('YYYY-MM-DD');

    const transaction = db.transaction(() => {
      db.prepare(`
        UPDATE bills SET
          status = 'settled',
          paid_date = ?,
          remarks = COALESCE(?, remarks),
          updated_at = CURRENT_TIMESTAMP
        WHERE id = ?
      `).run(paidDate, data.remarks ?? null, id);

      const order = db.prepare('SELECT status FROM work_orders WHERE id = ?').get(bill.work_order_id);
      if (order && order.status === WORK_ORDER_STATUS.COMPLETED) {
        db.prepare(`
          UPDATE work_orders SET
            status = ?,
            settled_at = CURRENT_TIMESTAMP,
            updated_at = CURRENT_TIMESTAMP
          WHERE id = ?
        `).run(WORK_ORDER_STATUS.SETTLED, bill.work_order_id);
      }
    });

    transaction();
    return this.getById(id);
  }

  static update(id, data) {
    db.prepare(`
      UPDATE bills SET
        due_date = COALESCE(?, due_date),
        remarks = COALESCE(?, remarks)
      WHERE id = ?
    `).run(
      data.due_date ?? null,
      data.remarks ?? null,
      id
    );
    return this.getById(id);
  }

  static delete(id) {
    const bill = db.prepare('SELECT * FROM bills WHERE id = ?').get(id);
    if (!bill) throw new Error('账单不存在');
    if (bill.status === 'settled') throw new Error('已结算的账单无法删除');

    const transaction = db.transaction(() => {
      db.prepare('DELETE FROM bills WHERE id = ?').run(id);
      db.prepare(`
        UPDATE work_orders SET
          billed_at = NULL,
          status = CASE WHEN status = 'settled' THEN 'completed' ELSE status END,
          settled_at = CASE WHEN status = 'settled' THEN NULL ELSE settled_at END,
          updated_at = CURRENT_TIMESTAMP
        WHERE id = ?
      `).run(bill.work_order_id);
    });

    transaction();
    return { success: true };
  }

  static getSummary(customerId = null) {
    const conditions = [];
    const params = [];
    if (customerId) {
      conditions.push('customer_id = ?');
      params.push(customerId);
    }
    const whereClause = conditions.length > 0 ? 'WHERE ' + conditions.join(' AND ') : '';

    return db.prepare(`
      SELECT
        COUNT(*) as total_bills,
        COALESCE(SUM(total_hours), 0) as total_hours,
        COALESCE(SUM(total_amount), 0) as total_amount,
        COALESCE(SUM(CASE WHEN status = 'settled' THEN total_amount ELSE 0 END), 0) as paid_amount,
        COALESCE(SUM(CASE WHEN status = 'unsettled' THEN total_amount ELSE 0 END), 0) as unpaid_amount,
        COUNT(CASE WHEN status = 'settled' THEN 1 END) as settled_count,
        COUNT(CASE WHEN status = 'unsettled' THEN 1 END) as unsettled_count
      FROM bills
      ${whereClause}
    `).get(...params);
  }
}

module.exports = BillService;
