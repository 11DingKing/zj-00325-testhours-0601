const { db, initDatabase } = require('../config/database');
const dayjs = require('dayjs');

const fs = require('fs');
const path = require('path');

const dbDir = path.join(__dirname, '../../data');
if (!fs.existsSync(dbDir)) {
  fs.mkdirSync(dbDir, { recursive: true });
}

initDatabase();

db.pragma('foreign_keys = OFF');
db.exec(`
  DELETE FROM bills;
  DELETE FROM time_clocks;
  DELETE FROM work_order_assignments;
  DELETE FROM work_orders;
  DELETE FROM test_types;
  DELETE FROM equipment;
  DELETE FROM inspectors;
  DELETE FROM customers;
`);
db.pragma('foreign_keys = ON');

const customers = [
  { name: '大疆创新科技有限公司', contact_person: '张工程师', phone: '13800138001', address: '深圳市南山区高新南四道18号', industry: '无人机/航空航天' },
  { name: '顺丰速运有限公司', contact_person: '李经理', phone: '13800138002', address: '深圳市宝安区福永街道顺丰总部大厦', industry: '物流/快递' },
  { name: '比亚迪股份有限公司', contact_person: '王工', phone: '13800138003', address: '深圳市坪山区比亚迪路3009号', industry: '新能源/汽车制造' },
  { name: '华为技术有限公司', contact_person: '陈主任', phone: '13800138004', address: '深圳市龙岗区坂田街道华为基地', industry: '通信/电子' },
  { name: '腾讯科技有限公司', contact_person: '刘经理', phone: '13800138005', address: '深圳市南山区科技园腾讯大厦', industry: '互联网/软件' },
  { name: '中国南方航空股份有限公司', contact_person: '赵工', phone: '13800138006', address: '广州市白云区机场路278号', industry: '航空运输' }
];

const customerIds = [];
const insertCustomer = db.prepare(`
  INSERT INTO customers (name, contact_person, phone, address, industry, created_at)
  VALUES (?, ?, ?, ?, ?, ?)
`);
for (const c of customers) {
  const result = insertCustomer.run(
    c.name, c.contact_person, c.phone, c.address, c.industry,
    dayjs().subtract(365 + Math.random() * 200, 'day').format('YYYY-MM-DD HH:mm:ss')
  );
  customerIds.push(result.lastInsertRowid);
}
console.log('✓ 客户企业数据已插入:', customerIds.length, '条');

const inspectors = [
  { name: '张伟', employee_no: 'INS202301', phone: '13900139001', certification: '高级无损检测工程师', status: 'active' },
  { name: '李娜', employee_no: 'INS202302', phone: '13900139002', certification: '电磁检测工程师', status: 'active' },
  { name: '王强', employee_no: 'INS202303', phone: '13900139003', certification: '超声波检测工程师', status: 'active' },
  { name: '刘洋', employee_no: 'INS202304', phone: '13900139004', certification: '射线检测工程师', status: 'active' },
  { name: '陈明', employee_no: 'INS202305', phone: '13900139005', certification: '渗透检测工程师', status: 'active' },
  { name: '赵丽', employee_no: 'INS202306', phone: '13900139006', certification: '磁粉检测工程师', status: 'active' },
  { name: '孙磊', employee_no: 'INS202307', phone: '13900139007', certification: '目视检测工程师', status: 'active' },
  { name: '周芳', employee_no: 'INS202308', phone: '13900139008', certification: '振动测试工程师', status: 'active' }
];

const inspectorIds = [];
const insertInspector = db.prepare(`
  INSERT INTO inspectors (name, employee_no, phone, certification, status, created_at)
  VALUES (?, ?, ?, ?, ?, ?)
`);
for (const i of inspectors) {
  const result = insertInspector.run(
    i.name, i.employee_no, i.phone, i.certification, i.status,
    dayjs().subtract(300 + Math.random() * 100, 'day').format('YYYY-MM-DD HH:mm:ss')
  );
  inspectorIds.push(result.lastInsertRowid);
}
console.log('✓ 检测员数据已插入:', inspectorIds.length, '条');

const equipmentList = [
  { name: '超声波探伤仪', model: 'USM 36', serial_no: 'EQ-2023-001', category: '无损检测', status: 'available', last_calibration_date: '2026-03-15' },
  { name: '超声波探伤仪', model: 'USM Go+', serial_no: 'EQ-2023-002', category: '无损检测', status: 'available', last_calibration_date: '2026-02-20' },
  { name: 'X射线探伤机', model: 'XXH-2505', serial_no: 'EQ-2023-003', category: '无损检测', status: 'available', last_calibration_date: '2026-04-10' },
  { name: '磁粉探伤仪', model: 'CDX-III', serial_no: 'EQ-2023-004', category: '无损检测', status: 'available', last_calibration_date: '2026-01-28' },
  { name: '电磁涡流检测仪', model: 'Nortec 600', serial_no: 'EQ-2023-005', category: '无损检测', status: 'available', last_calibration_date: '2026-03-05' },
  { name: '渗透检测套装', model: 'DPT-5', serial_no: 'EQ-2023-006', category: '无损检测', status: 'available', last_calibration_date: '2026-04-22' },
  { name: '硬度计', model: 'HVS-1000', serial_no: 'EQ-2023-007', category: '材料测试', status: 'available', last_calibration_date: '2026-02-10' },
  { name: '万能材料试验机', model: 'WDW-100', serial_no: 'EQ-2023-008', category: '材料测试', status: 'available', last_calibration_date: '2026-03-20' },
  { name: '振动测试仪', model: 'CSI 2140', serial_no: 'EQ-2023-009', category: '振动测试', status: 'available', last_calibration_date: '2026-04-01' },
  { name: '红外热像仪', model: 'FLIR T840', serial_no: 'EQ-2023-010', category: '热成像', status: 'available', last_calibration_date: '2026-03-12' },
  { name: '三坐标测量机', model: 'Global S', serial_no: 'EQ-2023-011', category: '尺寸测量', status: 'available', last_calibration_date: '2026-04-15' },
  { name: '粗糙度仪', model: 'SJ-410', serial_no: 'EQ-2023-012', category: '尺寸测量', status: 'available', last_calibration_date: '2026-02-28' }
];

const equipmentIds = [];
const insertEquipment = db.prepare(`
  INSERT INTO equipment (name, model, serial_no, category, status, last_calibration_date, created_at)
  VALUES (?, ?, ?, ?, ?, ?, ?)
`);
for (const e of equipmentList) {
  const result = insertEquipment.run(
    e.name, e.model, e.serial_no, e.category, e.status, e.last_calibration_date,
    dayjs().subtract(250 + Math.random() * 150, 'day').format('YYYY-MM-DD HH:mm:ss')
  );
  equipmentIds.push(result.lastInsertRowid);
}
console.log('✓ 检测设备数据已插入:', equipmentIds.length, '条');

const testTypes = [
  { name: '超声波检测', code: 'UT-001', hourly_rate: 800, unit: '小时', description: '利用超声波探测材料内部缺陷' },
  { name: '射线检测', code: 'RT-001', hourly_rate: 1200, unit: '小时', description: '利用X射线或γ射线检测材料内部缺陷' },
  { name: '磁粉检测', code: 'MT-001', hourly_rate: 500, unit: '小时', description: '利用磁粉显示铁磁性材料表面和近表面缺陷' },
  { name: '渗透检测', code: 'PT-001', hourly_rate: 400, unit: '小时', description: '利用渗透液显示非多孔材料表面开口缺陷' },
  { name: '涡流检测', code: 'ET-001', hourly_rate: 700, unit: '小时', description: '利用电磁感应检测导电材料表面和近表面缺陷' },
  { name: '目视检测', code: 'VT-001', hourly_rate: 300, unit: '小时', description: '通过肉眼或辅助光学设备观察检测对象表面' },
  { name: '硬度测试', code: 'HT-001', hourly_rate: 350, unit: '小时', description: '测量材料抵抗硬物压入表面的能力' },
  { name: '拉伸试验', code: 'TS-001', hourly_rate: 600, unit: '小时', description: '测定材料在拉伸载荷下的力学性能' },
  { name: '振动测试', code: 'VIB-001', hourly_rate: 900, unit: '小时', description: '测量和分析结构或设备的振动特性' },
  { name: '红外热成像检测', code: 'IT-001', hourly_rate: 1000, unit: '小时', description: '利用红外热像仪检测物体表面温度分布' },
  { name: '尺寸精度检测', code: 'DM-001', hourly_rate: 450, unit: '小时', description: '使用精密测量设备检测产品尺寸精度' },
  { name: '表面粗糙度检测', code: 'SR-001', hourly_rate: 300, unit: '小时', description: '测量表面微观几何形状误差' }
];

const testTypeIds = [];
const insertTestType = db.prepare(`
  INSERT INTO test_types (name, code, hourly_rate, unit, description, created_at)
  VALUES (?, ?, ?, ?, ?, ?)
`);
for (const t of testTypes) {
  const result = insertTestType.run(
    t.name, t.code, t.hourly_rate, t.unit, t.description,
    dayjs().subtract(400 + Math.random() * 100, 'day').format('YYYY-MM-DD HH:mm:ss')
  );
  testTypeIds.push(result.lastInsertRowid);
}
console.log('✓ 检测项目类型数据已插入:', testTypeIds.length, '条');

const titles = [
  '无人机机翼翼梁结构检测',
  '物流仓储货架安全检测',
  '新能源汽车动力电池包检测',
  '通信基站天线支架结构检测',
  '服务器机柜负载测试',
  '飞机发动机叶片探伤检测',
  '碳纤维复合材料板检测',
  '钢结构焊缝无损检测',
  '铝合金铸件内部缺陷检测',
  '精密齿轮齿面硬度测试',
  '高压输电线塔结构检测',
  '半导体芯片封装检测',
  '电梯导轨垂直度检测',
  '工业管道焊缝探伤',
  '电机振动频谱分析',
  '电气设备红外测温检测',
  '航空复合材料分层检测',
  '建筑幕墙安全性能检测',
  '起重机械结构应力检测',
  '风电叶片无损检测',
  '光伏组件EL检测',
  '汽车底盘结构件检测',
  '船舶螺旋桨表面检测',
  '压力容器焊缝探伤',
  '轨道交通轮对超声波检测',
  '航空发动机燃烧室检测',
  '精密模具表面硬度检测',
  '电子产品振动可靠性测试',
  '桥梁钢结构焊缝检测',
  '输气管道内腐蚀检测'
];

const workOrderIds = [];
const insertWorkOrder = db.prepare(`
  INSERT INTO work_orders (
    order_no, customer_id, test_type_id, title, description,
    planned_hours, actual_hours, status, priority, contact_person, contact_phone,
    location, report_no, report_date, created_by,
    assigned_at, started_at, completed_at, billed_at, settled_at,
    created_at, updated_at
  ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
`);

const insertAssignment = db.prepare(`
  INSERT INTO work_order_assignments (work_order_id, inspector_id, equipment_id, assigned_at)
  VALUES (?, ?, ?, ?)
`);

const insertTimeClock = db.prepare(`
  INSERT INTO time_clocks (work_order_id, inspector_id, equipment_id, clock_in, clock_out, duration_hours, notes)
  VALUES (?, ?, ?, ?, ?, ?, ?)
`);

const insertBill = db.prepare(`
  INSERT INTO bills (
    bill_no, work_order_id, customer_id, test_type_id,
    total_hours, hourly_rate, total_amount, status,
    issued_date, due_date, paid_date, remarks, created_at, updated_at
  ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
`);

const statuses = ['settled', 'settled', 'settled', 'settled', 'settled', 'completed', 'pending_report', 'in_progress', 'pending_assignment'];
const priorities = ['high', 'normal', 'normal', 'normal', 'low'];

function randomDate(startDate, endDate) {
  const start = new Date(startDate).getTime();
  const end = new Date(endDate).getTime();
  return dayjs(start + Math.random() * (end - start));
}

function pad(num, size) {
  num = num.toString();
  while (num.length < size) num = '0' + num;
  return num;
}

let orderCounter = 1;
let billCounter = 1;
let totalHours = 0;
const targetHours = 4200;

const startDate = dayjs().subtract(18, 'month').format('YYYY-MM-DD');
const endDate = dayjs().format('YYYY-MM-DD');

while (totalHours < targetHours) {
  const customerIdx = Math.floor(Math.random() * customerIds.length);
  const customerId = customerIds[customerIdx];
  const testTypeIdx = Math.floor(Math.random() * testTypeIds.length);
  const testTypeId = testTypeIds[testTypeIdx];
  const statusIdx = Math.min(Math.floor(Math.random() * statuses.length), statuses.length - 1);
  const status = statuses[statusIdx];

  const orderDate = randomDate(startDate, endDate);
  const titleIdx = orderCounter % titles.length;
  const priorityIdx = Math.floor(Math.random() * priorities.length);
  const plannedHours = 8 + Math.floor(Math.random() * 96);

  let actualHours = 0;
  let assignedAt = null;
  let startedAt = null;
  let completedAt = null;
  let billedAt = null;
  let settledAt = null;
  let reportNo = null;
  let reportDate = null;

  const orderNo = 'WO' + orderDate.format('YYYYMMDD') + pad(orderCounter, 4);
  orderCounter++;

  if (status !== 'pending_assignment') {
    assignedAt = orderDate.add(1 + Math.random() * 48, 'hour').format('YYYY-MM-DD HH:mm:ss');
    startedAt = dayjs(assignedAt).add(1 + Math.random() * 8, 'hour').format('YYYY-MM-DD HH:mm:ss');
  }

  if (['pending_report', 'completed', 'settled'].includes(status)) {
    actualHours = Math.round((plannedHours * (0.8 + Math.random() * 0.5)) * 100) / 100;
    completedAt = dayjs(startedAt).add(actualHours * 60 + Math.random() * 10000, 'minute').format('YYYY-MM-DD HH:mm:ss');
  }

  if (['completed', 'settled'].includes(status)) {
    reportNo = 'RPT' + dayjs(completedAt).format('YYYYMM') + pad(orderCounter, 4);
    reportDate = dayjs(completedAt).add(1 + Math.random() * 5, 'day').format('YYYY-MM-DD');
  }

  if (status === 'settled') {
    billedAt = dayjs(reportDate).add(1 + Math.random() * 3, 'day').format('YYYY-MM-DD HH:mm:ss');
    settledAt = dayjs(billedAt).add(3 + Math.random() * 30, 'day').format('YYYY-MM-DD HH:mm:ss');
  }

  const woResult = insertWorkOrder.run(
    orderNo, customerId, testTypeId, titles[titleIdx],
    `${titles[titleIdx]}详细检测服务，按照国家标准执行`,
    plannedHours, actualHours, status, priorities[priorityIdx],
    customers[customerIdx].contact_person, customers[customerIdx].phone,
    customers[customerIdx].address, reportNo, reportDate,
    '系统管理员', assignedAt, startedAt, completedAt, billedAt, settledAt,
    orderDate.format('YYYY-MM-DD HH:mm:ss'),
    status === 'settled' ? settledAt : (status === 'completed' ? reportDate : orderDate.format('YYYY-MM-DD HH:mm:ss'))
  );

  const woId = woResult.lastInsertRowid;
  workOrderIds.push(woId);
  totalHours += actualHours;

  if (status !== 'pending_assignment') {
    const numInspectors = 1 + Math.floor(Math.random() * 3);
    const numEquipment = Math.random() > 0.3 ? (1 + Math.floor(Math.random() * 3)) : 0;
    const usedInspectors = [];
    const usedEquipment = [];

    for (let i = 0; i < numInspectors; i++) {
      let inspIdx;
      do {
        inspIdx = Math.floor(Math.random() * inspectorIds.length);
      } while (usedInspectors.includes(inspIdx));
      usedInspectors.push(inspIdx);
      insertAssignment.run(woId, inspectorIds[inspIdx], null, assignedAt);
    }

    for (let i = 0; i < numEquipment; i++) {
      let eqIdx;
      do {
        eqIdx = Math.floor(Math.random() * equipmentIds.length);
      } while (usedEquipment.includes(eqIdx));
      usedEquipment.push(eqIdx);
      insertAssignment.run(woId, null, equipmentIds[eqIdx], assignedAt);
    }

    if (actualHours > 0) {
      let remainingHours = actualHours;
      const numClocks = 1 + Math.floor(remainingHours / 24);
      for (let c = 0; c < numClocks && remainingHours > 0; c++) {
        const inspIdx = usedInspectors[c % usedInspectors.length];
        const eqId = usedEquipment.length > 0 ? equipmentIds[usedEquipment[c % usedEquipment.length]] : null;

        const hoursForClock = c === numClocks - 1
          ? remainingHours
          : Math.max(2, Math.min(remainingHours - (numClocks - c - 1) * 2, 4 + Math.random() * 6));
        const clockDuration = Math.round(hoursForClock * 100) / 100;
        remainingHours = Math.round((remainingHours - clockDuration) * 100) / 100;

        let clockIn, clockOut;
        if (c === 0) {
          clockIn = startedAt;
        } else {
          const prevClockOut = dayjs(startedAt).add(Math.floor(Math.random() * (actualHours * 0.5) * 60), 'minute');
          clockIn = prevClockOut.format('YYYY-MM-DD HH:mm:ss');
        }
        clockOut = dayjs(clockIn).add(clockDuration * 60, 'minute').format('YYYY-MM-DD HH:mm:ss');

        insertTimeClock.run(
          woId, inspectorIds[inspIdx], eqId,
          clockIn, clockOut, clockDuration,
          c === numClocks - 1 ? '当日检测任务完成' : `第${c + 1}段检测记录`
        );
      }
    }
  }

  if (['completed', 'settled'].includes(status)) {
    const hourlyRate = testTypes[testTypeIdx].hourly_rate;
    const totalAmount = Math.round(actualHours * hourlyRate * 100) / 100;
    const billNo = 'BL' + dayjs(reportDate).format('YYYYMMDD') + pad(billCounter, 4);
    billCounter++;
    const issuedDate = billedAt ? dayjs(billedAt).format('YYYY-MM-DD') : dayjs(reportDate).add(1, 'day').format('YYYY-MM-DD');
    const dueDate = dayjs(issuedDate).add(30, 'day').format('YYYY-MM-DD');
    const paidDate = status === 'settled' ? dayjs(settledAt).format('YYYY-MM-DD') : null;
    const billStatus = status === 'settled' ? 'settled' : 'unsettled';

    insertBill.run(
      billNo, woId, customerId, testTypeId,
      actualHours, hourlyRate, totalAmount, billStatus,
      issuedDate, dueDate, paidDate,
      status === 'settled' ? '款项已结清' : '待客户确认付款',
      billedAt || dayjs(reportDate).add(1, 'day').format('YYYY-MM-DD HH:mm:ss'),
      settledAt || dayjs().format('YYYY-MM-DD HH:mm:ss')
    );
  }

  if (workOrderIds.length % 50 === 0) {
    console.log(`  已生成 ${workOrderIds.length} 条工单，累计服务时长: ${totalHours.toFixed(1)} 小时`);
  }
}

console.log('✓ 工单数据已插入:', workOrderIds.length, '条');
console.log('✓ 累计服务时长:', totalHours.toFixed(1), '小时');

const clockCount = db.prepare('SELECT COUNT(*) as count FROM time_clocks').get().count;
const assignmentCount = db.prepare('SELECT COUNT(*) as count FROM work_order_assignments').get().count;
const billCount = db.prepare('SELECT COUNT(*) as count FROM bills').get().count;

console.log('✓ 派工记录已插入:', assignmentCount, '条');
console.log('✓ 打卡时长记录已插入:', clockCount, '条');
console.log('✓ 账单数据已插入:', billCount, '条');

console.log('\n==================== 数据生成完成 ====================');
console.log('客户企业:', customerIds.length, '家');
console.log('检测员:', inspectorIds.length, '人');
console.log('检测设备:', equipmentIds.length, '台');
console.log('检测项目类型:', testTypeIds.length, '种');
console.log('服务工单:', workOrderIds.length, '单');
console.log('累计服务时长:', totalHours.toFixed(1), '小时');
console.log('===================================================');
