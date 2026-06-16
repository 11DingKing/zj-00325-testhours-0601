const { db } = require("../config/database");

class StatisticsService {
  static getDashboard() {
    const overview = db
      .prepare(
        `
      SELECT
        (SELECT COUNT(*) FROM customers) as customer_count,
        (SELECT COUNT(*) FROM work_orders) as total_orders,
        (SELECT COUNT(*) FROM work_orders WHERE status = 'in_progress') as in_progress_orders,
        (SELECT COUNT(*) FROM work_orders WHERE status = 'pending_assignment') as pending_orders,
        (SELECT COUNT(*) FROM work_orders WHERE status = 'settled') as settled_orders,
        (SELECT COALESCE(SUM(actual_hours), 0) FROM work_orders) as total_service_hours,
        (SELECT COALESCE(SUM(total_amount), 0) FROM bills WHERE status = 'settled') as total_revenue,
        (SELECT COALESCE(SUM(total_amount), 0) FROM bills WHERE status = 'unsettled') as total_receivable,
        (SELECT COUNT(*) FROM inspectors WHERE status = 'active') as active_inspectors,
        (SELECT COUNT(*) FROM equipment WHERE status = 'available') as available_equipment
    `,
      )
      .get();

    const statusBreakdown = db
      .prepare(
        `
      SELECT status, COUNT(*) as count
      FROM work_orders
      GROUP BY status
      ORDER BY count DESC
    `,
      )
      .all();

    const recentOrders = db
      .prepare(
        `
      SELECT
        wo.id,
        wo.order_no,
        wo.title,
        wo.status,
        wo.actual_hours,
        wo.created_at,
        c.name as customer_name,
        tt.name as test_type_name
      FROM work_orders wo
      JOIN customers c ON c.id = wo.customer_id
      JOIN test_types tt ON tt.id = wo.test_type_id
      ORDER BY wo.created_at DESC
      LIMIT 10
    `,
      )
      .all();

    return {
      overview: {
        customer_count: overview.customer_count || 0,
        total_orders: overview.total_orders || 0,
        in_progress_orders: overview.in_progress_orders || 0,
        pending_orders: overview.pending_orders || 0,
        settled_orders: overview.settled_orders || 0,
        total_service_hours: overview.total_service_hours || 0,
        total_revenue: overview.total_revenue || 0,
        total_receivable: overview.total_receivable || 0,
        active_inspectors: overview.active_inspectors || 0,
        available_equipment: overview.available_equipment || 0,
      },
      status_breakdown: statusBreakdown,
      recent_orders: recentOrders,
    };
  }

  static getByCustomer(params = {}) {
    const { start_date, end_date } = params;
    const conditions = [];
    const queryParams = [];

    if (start_date) {
      conditions.push("DATE(wo.created_at) >= ?");
      queryParams.push(start_date);
    }
    if (end_date) {
      conditions.push("DATE(wo.created_at) <= ?");
      queryParams.push(end_date);
    }

    const dateWhere =
      conditions.length > 0 ? "AND " + conditions.join(" AND ") : "";

    const list = db
      .prepare(
        `
      SELECT
        c.id,
        c.name,
        c.industry,
        COUNT(wo.id) as order_count,
        COUNT(CASE WHEN wo.status = 'completed' THEN 1 END) as completed_count,
        COUNT(CASE WHEN wo.status = 'settled' THEN 1 END) as settled_count,
        COUNT(CASE WHEN wo.status = 'in_progress' THEN 1 END) as in_progress_count,
        COALESCE(SUM(wo.actual_hours), 0) as total_service_hours,
        COALESCE(SUM(b.total_amount), 0) as total_amount,
        COALESCE(SUM(CASE WHEN b.status = 'settled' THEN b.total_amount ELSE 0 END), 0) as paid_amount,
        COALESCE(SUM(CASE WHEN b.status = 'unsettled' THEN b.total_amount ELSE 0 END), 0) as unpaid_amount,
        (
          SELECT COALESCE(SUM(tc.duration_hours), 0)
          FROM time_clocks tc
          JOIN work_orders wo2 ON wo2.id = tc.work_order_id
          WHERE wo2.customer_id = c.id AND tc.equipment_id IS NOT NULL
          ${dateWhere.replace(/wo\./g, "wo2.")}
        ) as equipment_usage_hours
      FROM customers c
      LEFT JOIN work_orders wo ON wo.customer_id = c.id ${dateWhere}
      LEFT JOIN bills b ON b.work_order_id = wo.id
      GROUP BY c.id, c.name, c.industry
      HAVING order_count > 0
      ORDER BY total_service_hours DESC
    `,
      )
      .all(...queryParams, ...queryParams);

    const totals = list.reduce(
      (acc, item) => ({
        order_count: acc.order_count + item.order_count,
        completed_count: acc.completed_count + item.completed_count,
        total_service_hours: acc.total_service_hours + item.total_service_hours,
        total_amount: acc.total_amount + item.total_amount,
        paid_amount: acc.paid_amount + item.paid_amount,
        unpaid_amount: acc.unpaid_amount + item.unpaid_amount,
        equipment_usage_hours:
          acc.equipment_usage_hours + item.equipment_usage_hours,
      }),
      {
        order_count: 0,
        completed_count: 0,
        total_service_hours: 0,
        total_amount: 0,
        paid_amount: 0,
        unpaid_amount: 0,
        equipment_usage_hours: 0,
      },
    );

    return { list, totals };
  }

  static getByTestType(params = {}) {
    const { start_date, end_date } = params;
    const conditions = [];
    const queryParams = [];

    if (start_date) {
      conditions.push("DATE(wo.created_at) >= ?");
      queryParams.push(start_date);
    }
    if (end_date) {
      conditions.push("DATE(wo.created_at) <= ?");
      queryParams.push(end_date);
    }

    const dateWhere =
      conditions.length > 0 ? "AND " + conditions.join(" AND ") : "";

    const list = db
      .prepare(
        `
      SELECT
        tt.id,
        tt.name,
        tt.code,
        tt.hourly_rate,
        tt.unit,
        COUNT(wo.id) as order_count,
        COUNT(CASE WHEN wo.status = 'completed' THEN 1 END) as completed_count,
        COUNT(CASE WHEN wo.status = 'settled' THEN 1 END) as settled_count,
        COUNT(CASE WHEN wo.status = 'in_progress' THEN 1 END) as in_progress_count,
        COALESCE(SUM(wo.actual_hours), 0) as total_service_hours,
        COALESCE(SUM(wo.planned_hours), 0) as total_planned_hours,
        COALESCE(SUM(b.total_amount), 0) as total_amount,
        COALESCE(SUM(CASE WHEN b.status = 'settled' THEN b.total_amount ELSE 0 END), 0) as paid_amount,
        COALESCE(SUM(CASE WHEN b.status = 'unsettled' THEN b.total_amount ELSE 0 END), 0) as unpaid_amount,
        (
          SELECT COALESCE(SUM(tc.duration_hours), 0)
          FROM time_clocks tc
          JOIN work_orders wo2 ON wo2.id = tc.work_order_id
          WHERE wo2.test_type_id = tt.id AND tc.equipment_id IS NOT NULL
          ${dateWhere.replace(/wo\./g, "wo2.")}
        ) as equipment_usage_hours
      FROM test_types tt
      LEFT JOIN work_orders wo ON wo.test_type_id = tt.id ${dateWhere}
      LEFT JOIN bills b ON b.work_order_id = wo.id
      GROUP BY tt.id, tt.name, tt.code, tt.hourly_rate, tt.unit
      HAVING order_count > 0
      ORDER BY total_service_hours DESC
    `,
      )
      .all(...queryParams, ...queryParams);

    const totals = list.reduce(
      (acc, item) => ({
        order_count: acc.order_count + item.order_count,
        completed_count: acc.completed_count + item.completed_count,
        total_service_hours: acc.total_service_hours + item.total_service_hours,
        total_amount: acc.total_amount + item.total_amount,
        paid_amount: acc.paid_amount + item.paid_amount,
        unpaid_amount: acc.unpaid_amount + item.unpaid_amount,
        equipment_usage_hours:
          acc.equipment_usage_hours + item.equipment_usage_hours,
      }),
      {
        order_count: 0,
        completed_count: 0,
        total_service_hours: 0,
        total_amount: 0,
        paid_amount: 0,
        unpaid_amount: 0,
        equipment_usage_hours: 0,
      },
    );

    return { list, totals };
  }

  static getByInspector(params = {}) {
    const { start_date, end_date } = params;
    const conditions = [];
    const queryParams = [];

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
      SELECT
        i.id,
        i.name,
        i.employee_no,
        COUNT(DISTINCT tc.work_order_id) as order_count,
        COUNT(tc.id) as clock_count,
        COALESCE(SUM(tc.duration_hours), 0) as total_hours,
        MIN(tc.clock_in) as first_clock,
        MAX(tc.clock_in) as last_clock
      FROM inspectors i
      LEFT JOIN time_clocks tc ON tc.inspector_id = i.id ${whereClause}
      GROUP BY i.id, i.name, i.employee_no
      HAVING order_count > 0
      ORDER BY total_hours DESC
    `,
      )
      .all(...queryParams);

    return list;
  }

  static getByEquipment(params = {}) {
    const { start_date, end_date } = params;
    const conditions = [];
    const queryParams = [];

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
      SELECT
        e.id,
        e.name,
        e.model,
        e.serial_no,
        e.category,
        COUNT(DISTINCT tc.work_order_id) as order_count,
        COUNT(tc.id) as usage_count,
        COALESCE(SUM(tc.duration_hours), 0) as total_hours,
        MIN(tc.clock_in) as first_used,
        MAX(tc.clock_in) as last_used
      FROM equipment e
      LEFT JOIN time_clocks tc ON tc.equipment_id = e.id ${whereClause}
      ${whereClause ? "AND" : "WHERE"} tc.equipment_id IS NOT NULL OR e.id IS NOT NULL
      GROUP BY e.id, e.name, e.model, e.serial_no, e.category
      HAVING usage_count > 0
      ORDER BY total_hours DESC
    `,
      )
      .all(...queryParams);

    return list;
  }

  static getTrend(params = {}) {
    const { period = "month", months = 12 } = params;
    const limit = parseInt(months);

    if (period === "month") {
      return db
        .prepare(
          `
        SELECT
          strftime('%Y-%m', wo.created_at) as period,
          COUNT(wo.id) as order_count,
          COALESCE(SUM(wo.actual_hours), 0) as service_hours,
          COALESCE(SUM(b.total_amount), 0) as revenue
        FROM work_orders wo
        LEFT JOIN bills b ON b.work_order_id = wo.id
        GROUP BY strftime('%Y-%m', wo.created_at)
        ORDER BY period DESC
        LIMIT ?
      `,
        )
        .all(limit)
        .reverse();
    } else {
      return db
        .prepare(
          `
        SELECT
          DATE(wo.created_at) as period,
          COUNT(wo.id) as order_count,
          COALESCE(SUM(wo.actual_hours), 0) as service_hours,
          COALESCE(SUM(b.total_amount), 0) as revenue
        FROM work_orders wo
        LEFT JOIN bills b ON b.work_order_id = wo.id
        WHERE wo.created_at >= DATE('now', '-' || ? || ' days')
        GROUP BY DATE(wo.created_at)
        ORDER BY period ASC
      `,
        )
        .all(limit);
    }
  }
}

module.exports = StatisticsService;
