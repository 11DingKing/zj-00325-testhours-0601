const { db } = require("../config/database");
const dayjs = require("dayjs");
const { generateStatementNo, STATUS_LABELS } = require("../utils/helpers");

class MonthlyStatementService {
  static getAll(params = {}) {
    const {
      page = 1,
      pageSize = 20,
      keyword = "",
      status,
      customer_id,
      period_month,
    } = params;
    const offset = (page - 1) * pageSize;

    const conditions = [];
    const queryParams = [];

    if (keyword) {
      conditions.push(
        "(ms.statement_no LIKE ? OR c.name LIKE ?)",
      );
      queryParams.push(`%${keyword}%`, `%${keyword}%`);
    }
    if (status) {
      conditions.push("ms.status = ?");
      queryParams.push(status);
    }
    if (customer_id) {
      conditions.push("ms.customer_id = ?");
      queryParams.push(customer_id);
    }
    if (period_month) {
      conditions.push("ms.period_month = ?");
      queryParams.push(period_month);
    }

    const whereClause =
      conditions.length > 0 ? "WHERE " + conditions.join(" AND ") : "";

    const list = db
      .prepare(
        `
      SELECT ms.*,
        c.name as customer_name,
        c.contact_person,
        c.phone
      FROM monthly_statements ms
      JOIN customers c ON c.id = ms.customer_id
      ${whereClause}
      ORDER BY ms.period_month DESC, ms.created_at DESC
      LIMIT ? OFFSET ?
    `,
      )
      .all(...queryParams, pageSize, offset);

    const total = db
      .prepare(
        `
      SELECT COUNT(*) as count FROM monthly_statements ms
      JOIN customers c ON c.id = ms.customer_id
      ${whereClause}
    `,
      )
      .get(...queryParams);

    const summary = db
      .prepare(
        `
      SELECT
        COUNT(*) as total_count,
        COALESCE(SUM(total_receivable), 0) as total_receivable,
        COALESCE(SUM(total_paid), 0) as total_paid,
        COALESCE(SUM(total_unpaid), 0) as total_unpaid,
        COALESCE(SUM(total_service_hours), 0) as total_service_hours,
        COALESCE(SUM(total_equipment_hours), 0) as total_equipment_hours
      FROM monthly_statements ms
      ${whereClause}
    `,
      )
      .get(...queryParams);

    return {
      list,
      total: total.count,
      page: parseInt(page),
      pageSize: parseInt(pageSize),
      summary,
    };
  }

  static getById(id) {
    const statement = db
      .prepare(
        `
      SELECT ms.*,
        c.name as customer_name,
        c.contact_person,
        c.phone,
        c.address,
        c.industry
      FROM monthly_statements ms
      JOIN customers c ON c.id = ms.customer_id
      WHERE ms.id = ?
    `,
      )
      .get(id);

    if (!statement) return null;

    const items = db
      .prepare(
        `
      SELECT * FROM monthly_statement_items
      WHERE statement_id = ?
      ORDER BY order_no ASC
    `,
      )
      .all(id);

    return {
      ...statement,
      items,
    };
  }

  static generateMonthlyStatement(customerId, periodMonth, data = {}) {
    const customer = db
      .prepare("SELECT * FROM customers WHERE id = ?")
      .get(customerId);
    if (!customer) throw new Error("客户不存在");

    let targetMonth = periodMonth;
    if (!targetMonth) {
      targetMonth = dayjs().subtract(1, "month").format("YYYY-MM");
    }

    const existing = db
      .prepare(
        "SELECT * FROM monthly_statements WHERE customer_id = ? AND period_month = ?",
      )
      .get(customerId, targetMonth);
    if (existing && !data.regenerate) {
      throw new Error(`该客户${targetMonth}月度对账单已存在，可使用regenerate参数重新生成`);
    }

    const monthStart = dayjs(targetMonth + "-01").format("YYYY-MM-DD");
    const monthEnd = dayjs(targetMonth + "-01").endOf("month").format("YYYY-MM-DD 23:59:59");

    const orderData = db
      .prepare(
        `
      SELECT
        wo.id as work_order_id,
        wo.order_no,
        wo.title,
        wo.status as work_order_status,
        wo.actual_hours,
        tt.name as test_type_name,
        tt.hourly_rate,
        b.total_amount as bill_total_amount,
        b.status as bill_status,
        COALESCE(b.total_amount, 0) as receivable_amount,
        CASE WHEN b.status = 'settled' THEN COALESCE(b.total_amount, 0) ELSE 0 END as paid_amount,
        CASE WHEN b.status = 'settled' THEN 0 ELSE COALESCE(b.total_amount, 0) END as unpaid_amount,
        (
          SELECT COALESCE(SUM(tc.duration_hours), 0)
          FROM time_clocks tc
          WHERE tc.work_order_id = wo.id
            AND tc.equipment_id IS NOT NULL
            AND DATE(tc.clock_in) >= ?
            AND DATE(tc.clock_in) <= ?
        ) as equipment_hours
      FROM work_orders wo
      JOIN test_types tt ON tt.id = wo.test_type_id
      LEFT JOIN bills b ON b.work_order_id = wo.id
      WHERE wo.customer_id = ?
        AND DATE(wo.created_at) >= ?
        AND DATE(wo.created_at) <= ?
      ORDER BY wo.order_no ASC
    `,
      )
      .all(monthStart, monthEnd, customerId, monthStart, monthEnd);

    if (orderData.length === 0) {
      throw new Error(`该客户${targetMonth}月无工单记录`);
    }

    const totalOrders = orderData.length;
    const totalServiceHours = orderData.reduce(
      (sum, o) => sum + (parseFloat(o.actual_hours) || 0),
      0,
    );
    const totalEquipmentHours = orderData.reduce(
      (sum, o) => sum + (parseFloat(o.equipment_hours) || 0),
      0,
    );
    const totalReceivable = orderData.reduce(
      (sum, o) => sum + (parseFloat(o.receivable_amount) || 0),
      0,
    );
    const totalPaid = orderData.reduce(
      (sum, o) => sum + (parseFloat(o.paid_amount) || 0),
      0,
    );
    const totalUnpaid = orderData.reduce(
      (sum, o) => sum + (parseFloat(o.unpaid_amount) || 0),
      0,
    );

    const statementNo = existing?.statement_no || data.statement_no || generateStatementNo();
    const issuedDate = data.issued_date || dayjs().format("YYYY-MM-DD");
    const dueDate = data.due_date || dayjs().add(15, "day").format("YYYY-MM-DD");

    const transaction = db.transaction(() => {
      if (existing) {
        db.prepare("DELETE FROM monthly_statement_items WHERE statement_id = ?").run(existing.id);
        db.prepare("DELETE FROM monthly_statements WHERE id = ?").run(existing.id);
      }

      const result = db
        .prepare(
          `
        INSERT INTO monthly_statements (
          statement_no, customer_id, period_month,
          total_orders, total_service_hours, total_equipment_hours,
          total_receivable, total_paid, total_unpaid,
          status, issued_date, due_date, remarks
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
      `,
        )
        .run(
          statementNo,
          customerId,
          targetMonth,
          totalOrders,
          Math.round(totalServiceHours * 100) / 100,
          Math.round(totalEquipmentHours * 100) / 100,
          Math.round(totalReceivable * 100) / 100,
          Math.round(totalPaid * 100) / 100,
          Math.round(totalUnpaid * 100) / 100,
          "issued",
          issuedDate,
          dueDate,
          data.remarks || null,
        );

      const statementId = result.lastInsertRowid;

      const insertItem = db.prepare(`
        INSERT INTO monthly_statement_items (
          statement_id, work_order_id, order_no, title,
          test_type_name, service_hours, equipment_hours,
          hourly_rate, receivable_amount, paid_amount,
          work_order_status, bill_status
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
      `);

      for (const order of orderData) {
        insertItem.run(
          statementId,
          order.work_order_id,
          order.order_no,
          order.title,
          order.test_type_name,
          Math.round((parseFloat(order.actual_hours) || 0) * 100) / 100,
          Math.round((parseFloat(order.equipment_hours) || 0) * 100) / 100,
          parseFloat(order.hourly_rate) || 0,
          Math.round((parseFloat(order.receivable_amount) || 0) * 100) / 100,
          Math.round((parseFloat(order.paid_amount) || 0) * 100) / 100,
          STATUS_LABELS[order.work_order_status] || order.work_order_status,
          order.bill_status === "settled" ? "已结算" : order.bill_status === "unsettled" ? "未结算" : "未出账",
        );
      }

      return statementId;
    });

    const id = transaction();
    return this.getById(id);
  }

  static generateAllMonthlyStatements(periodMonth, data = {}) {
    let targetMonth = periodMonth;
    if (!targetMonth) {
      targetMonth = dayjs().subtract(1, "month").format("YYYY-MM");
    }

    const customers = db
      .prepare(
        `
      SELECT DISTINCT c.id, c.name
      FROM customers c
      JOIN work_orders wo ON wo.customer_id = c.id
      WHERE DATE(wo.created_at) >= ? AND DATE(wo.created_at) <= ?
    `,
      )
      .all(
        dayjs(targetMonth + "-01").format("YYYY-MM-DD"),
        dayjs(targetMonth + "-01").endOf("month").format("YYYY-MM-DD"),
      );

    const results = [];
    const errors = [];

    for (const customer of customers) {
      try {
        const statement = this.generateMonthlyStatement(
          customer.id,
          targetMonth,
          { ...data, regenerate: !!data.regenerate },
        );
        results.push({
          customer_id: customer.id,
          customer_name: customer.name,
          success: true,
          statement_no: statement.statement_no,
        });
      } catch (err) {
        errors.push({
          customer_id: customer.id,
          customer_name: customer.name,
          success: false,
          error: err.message,
        });
      }
    }

    return {
      period_month: targetMonth,
      total_customers: customers.length,
      success_count: results.length,
      failed_count: errors.length,
      results,
      errors,
    };
  }

  static update(id, data) {
    const statement = db
      .prepare("SELECT * FROM monthly_statements WHERE id = ?")
      .get(id);
    if (!statement) throw new Error("对账单不存在");

    db.prepare(`
      UPDATE monthly_statements SET
        status = COALESCE(?, status),
        issued_date = COALESCE(?, issued_date),
        due_date = COALESCE(?, due_date),
        remarks = COALESCE(?, remarks),
        updated_at = CURRENT_TIMESTAMP
      WHERE id = ?
    `).run(
      data.status ?? null,
      data.issued_date ?? null,
      data.due_date ?? null,
      data.remarks ?? null,
      id,
    );

    return this.getById(id);
  }

  static settle(id, data = {}) {
    const statement = this.getById(id);
    if (!statement) throw new Error("对账单不存在");

    if (statement.status === "settled") throw new Error("对账单已结算");
    if (parseFloat(statement.total_unpaid) > 0 && !data.force_settle) {
      throw new Error(
        `对账单仍有未收款金额: ¥${statement.total_unpaid}，确认结算请传入force_settle=true`,
      );
    }

    db.prepare(`
      UPDATE monthly_statements SET
        status = 'settled',
        remarks = COALESCE(?, remarks),
        updated_at = CURRENT_TIMESTAMP
      WHERE id = ?
    `).run(data.remarks ?? null, id);

    return this.getById(id);
  }

  static delete(id) {
    const statement = db
      .prepare("SELECT * FROM monthly_statements WHERE id = ?")
      .get(id);
    if (!statement) throw new Error("对账单不存在");

    const transaction = db.transaction(() => {
      db.prepare("DELETE FROM monthly_statement_items WHERE statement_id = ?").run(id);
      db.prepare("DELETE FROM monthly_statements WHERE id = ?").run(id);
    });

    transaction();
    return { success: true };
  }

  static getSummary(params = {}) {
    const { customer_id, period_month } = params;
    const conditions = [];
    const queryParams = [];

    if (customer_id) {
      conditions.push("customer_id = ?");
      queryParams.push(customer_id);
    }
    if (period_month) {
      conditions.push("period_month = ?");
      queryParams.push(period_month);
    }

    const whereClause =
      conditions.length > 0 ? "WHERE " + conditions.join(" AND ") : "";

    return db
      .prepare(
        `
      SELECT
        COUNT(*) as total_statements,
        COUNT(DISTINCT customer_id) as customer_count,
        COALESCE(SUM(total_orders), 0) as total_orders,
        COALESCE(SUM(total_service_hours), 0) as total_service_hours,
        COALESCE(SUM(total_equipment_hours), 0) as total_equipment_hours,
        COALESCE(SUM(total_receivable), 0) as total_receivable,
        COALESCE(SUM(total_paid), 0) as total_paid,
        COALESCE(SUM(total_unpaid), 0) as total_unpaid,
        COUNT(CASE WHEN status = 'draft' THEN 1 END) as draft_count,
        COUNT(CASE WHEN status = 'issued' THEN 1 END) as issued_count,
        COUNT(CASE WHEN status = 'settled' THEN 1 END) as settled_count
      FROM monthly_statements
      ${whereClause}
    `,
      )
      .get(...queryParams);
  }
}

module.exports = MonthlyStatementService;
