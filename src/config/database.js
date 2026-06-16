const Database = require('better-sqlite3');
const path = require('path');
const fs = require('fs');

const dataDir = path.join(__dirname, '../../data');
if (!fs.existsSync(dataDir)) {
  fs.mkdirSync(dataDir, { recursive: true });
}

const dbPath = path.join(dataDir, 'testhours.db');
const db = new Database(dbPath);

db.pragma('journal_mode = WAL');
db.pragma('foreign_keys = ON');

function initDatabase() {
  db.exec(`
    CREATE TABLE IF NOT EXISTS customers (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      name TEXT NOT NULL,
      contact_person TEXT,
      phone TEXT,
      address TEXT,
      industry TEXT,
      created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
      updated_at DATETIME DEFAULT CURRENT_TIMESTAMP
    );

    CREATE TABLE IF NOT EXISTS inspectors (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      name TEXT NOT NULL,
      employee_no TEXT UNIQUE,
      phone TEXT,
      certification TEXT,
      status TEXT DEFAULT 'active',
      created_at DATETIME DEFAULT CURRENT_TIMESTAMP
    );

    CREATE TABLE IF NOT EXISTS equipment (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      name TEXT NOT NULL,
      model TEXT,
      serial_no TEXT UNIQUE,
      category TEXT,
      status TEXT DEFAULT 'available',
      last_calibration_date DATE,
      created_at DATETIME DEFAULT CURRENT_TIMESTAMP
    );

    CREATE TABLE IF NOT EXISTS test_types (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      name TEXT NOT NULL,
      code TEXT UNIQUE,
      hourly_rate DECIMAL(10,2) NOT NULL,
      unit TEXT DEFAULT '小时',
      description TEXT,
      created_at DATETIME DEFAULT CURRENT_TIMESTAMP
    );

    CREATE TABLE IF NOT EXISTS work_orders (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      order_no TEXT UNIQUE NOT NULL,
      customer_id INTEGER NOT NULL,
      test_type_id INTEGER NOT NULL,
      title TEXT NOT NULL,
      description TEXT,
      planned_hours DECIMAL(10,2),
      actual_hours DECIMAL(10,2) DEFAULT 0,
      status TEXT DEFAULT 'pending_assignment',
      priority TEXT DEFAULT 'normal',
      contact_person TEXT,
      contact_phone TEXT,
      location TEXT,
      report_no TEXT,
      report_date DATE,
      created_by TEXT,
      assigned_at DATETIME,
      started_at DATETIME,
      completed_at DATETIME,
      billed_at DATETIME,
      settled_at DATETIME,
      created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
      updated_at DATETIME DEFAULT CURRENT_TIMESTAMP,
      FOREIGN KEY (customer_id) REFERENCES customers(id),
      FOREIGN KEY (test_type_id) REFERENCES test_types(id)
    );

    CREATE TABLE IF NOT EXISTS work_order_assignments (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      work_order_id INTEGER NOT NULL,
      inspector_id INTEGER,
      equipment_id INTEGER,
      assigned_at DATETIME DEFAULT CURRENT_TIMESTAMP,
      FOREIGN KEY (work_order_id) REFERENCES work_orders(id) ON DELETE CASCADE,
      FOREIGN KEY (inspector_id) REFERENCES inspectors(id),
      FOREIGN KEY (equipment_id) REFERENCES equipment(id)
    );

    CREATE TABLE IF NOT EXISTS time_clocks (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      work_order_id INTEGER NOT NULL,
      inspector_id INTEGER NOT NULL,
      equipment_id INTEGER,
      clock_in DATETIME NOT NULL,
      clock_out DATETIME,
      duration_hours DECIMAL(10,2) DEFAULT 0,
      notes TEXT,
      created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
      FOREIGN KEY (work_order_id) REFERENCES work_orders(id) ON DELETE CASCADE,
      FOREIGN KEY (inspector_id) REFERENCES inspectors(id),
      FOREIGN KEY (equipment_id) REFERENCES equipment(id)
    );

    CREATE TABLE IF NOT EXISTS bills (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      bill_no TEXT UNIQUE NOT NULL,
      work_order_id INTEGER NOT NULL,
      customer_id INTEGER NOT NULL,
      test_type_id INTEGER NOT NULL,
      total_hours DECIMAL(10,2) NOT NULL,
      hourly_rate DECIMAL(10,2) NOT NULL,
      total_amount DECIMAL(12,2) NOT NULL,
      status TEXT DEFAULT 'unsettled',
      issued_date DATE,
      due_date DATE,
      paid_date DATE,
      remarks TEXT,
      created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
      updated_at DATETIME DEFAULT CURRENT_TIMESTAMP,
      FOREIGN KEY (work_order_id) REFERENCES work_orders(id),
      FOREIGN KEY (customer_id) REFERENCES customers(id),
      FOREIGN KEY (test_type_id) REFERENCES test_types(id)
    );

    CREATE INDEX IF NOT EXISTS idx_work_orders_customer ON work_orders(customer_id);
    CREATE INDEX IF NOT EXISTS idx_work_orders_status ON work_orders(status);
    CREATE INDEX IF NOT EXISTS idx_work_orders_test_type ON work_orders(test_type_id);
    CREATE INDEX IF NOT EXISTS idx_time_clocks_work_order ON time_clocks(work_order_id);
    CREATE INDEX IF NOT EXISTS idx_time_clocks_inspector ON time_clocks(inspector_id);
    CREATE INDEX IF NOT EXISTS idx_bills_customer ON bills(customer_id);
    CREATE INDEX IF NOT EXISTS idx_bills_status ON bills(status);
  `);
}

module.exports = { db, initDatabase };
