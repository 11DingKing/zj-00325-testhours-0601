# 检测服务工单系统 - 状态流转与时长计费数据流文档

## 一、系统概述

本系统是基于 Express + better-sqlite3 的检测服务工单与时长台账管理后端。核心业务链路：

**检测委托 → 生成工单 → 派工（检测员+设备）→ 打卡开工/完工 → 时长累计 → 完工出报告 → 按时长×费率计费出账单 → 结算**

---

## 二、核心数据表关系

```
customers (客户)
    │
    └── work_orders (工单) 1:N
          │
          ├── work_order_assignments (派工分配) 1:N
          │     ├── inspectors (检测员)
          │     └── equipment (设备)
          │
          ├── time_clocks (打卡记录) 1:N
          │     ├── inspectors (检测员)
          │     └── equipment (设备)
          │
          └── bills (账单) 1:1
                └── test_types (检测类型/费率)

monthly_statements (月度对账单) 1:N monthly_statement_items
```

---

## 三、工单生成流程

### 3.1 工单创建入口

- **API**：`POST /api/work-orders`
- **路由**：[routes/workOrders.js#L36-L43](file:///Users/ding/Documents/SOLOCODE%203/0615/macmini/zj-00325-testhours-5/src/routes/workOrders.js#L36-L43)
- **服务方法**：[WorkOrderService.create()](file:///Users/ding/Documents/SOLOCODE%203/0615/macmini/zj-00325-testhours-5/src/services/workOrderService.js#L176-L205)

### 3.2 创建逻辑

1. **工单号自动生成**：`generateOrderNo()` → 格式 `WO + YYYYMMDD + 4位序号`
   - 代码位置：[utils/helpers.js#L20-L28](file:///Users/ding/Documents/SOLOCODE%203/0615/macmini/zj-00325-testhours-5/src/utils/helpers.js#L20-L28)

2. **必填字段**：
   - `customer_id`：客户ID
   - `test_type_id`：检测类型ID（关联小时费率）
   - `title`：工单标题

3. **初始状态**：`pending_assignment`（待派工）

4. **可选字段**：计划工时、计划起止日期、优先级、联系人、联系电话、地点、创建人等

---

## 四、派工流程（分配检测员和设备）

### 4.1 派工入口

- **API**：`POST /api/work-orders/:id/assign`
- **路由**：[routes/workOrders.js#L45-L52](file:///Users/ding/Documents/SOLOCODE%203/0615/macmini/zj-00325-testhours-5/src/routes/workOrders.js#L45-L52)
- **服务方法**：[WorkOrderService.assign()](file:///Users/ding/Documents/SOLOCODE%203/0615/macmini/zj-00325-testhours-5/src/services/workOrderService.js#L207-L366)

### 4.2 三种派工方式（可混用）

1. **`assignments` 数组**：精确到每条分配的检测员和/或设备，支持分别设置计划时间
2. **`inspector_ids` 数组**：批量指定检测员
3. **`equipment_ids` 数组**：批量指定设备

代码中处理逻辑：[workOrderService.js#L211-L258](file:///Users/ding/Documents/SOLOCODE%203/0615/macmini/zj-00325-testhours-5/src/services/workOrderService.js#L211-L258)

### 4.3 冲突检测

派工前会检查**检测员**和**设备**的时段冲突：

- 检测员冲突检测：`InspectorService.checkConflict()`
  - 检查 `work_order_assignments` 表中已有派工的计划时段重叠
- 设备冲突检测：`EquipmentService.checkConflict()`
  - 代码位置：[services/equipmentService.js#L212-L251](file:///Users/ding/Documents/SOLOCODE%203/0615/macmini/zj-00325-testhours-5/src/services/equipmentService.js#L212-L251)

**冲突判断规则**：`已有开始时间 < 新结束时间 AND 已有结束时间 > 新开始时间`

### 4.4 派工后的状态变化

- 若工单当前状态为 `pending_assignment` → 自动变为 `in_progress`（检测中）
- 设置 `assigned_at = CURRENT_TIMESTAMP`
- 先删除旧分配记录，再插入新分配（整体事务）

代码位置：[workOrderService.js#L349-L353](file:///Users/ding/Documents/SOLOCODE%203/0615/macmini/zj-00325-testhours-5/src/services/workOrderService.js#L349-L353)

---

## 五、打卡与时长累计

### 5.1 打卡入口

| 操作 | API | 服务方法 |
|------|-----|----------|
| 开工打卡 | `POST /api/time-clocks/clock-in` | [TimeClockService.clockIn()](file:///Users/ding/Documents/SOLOCODE%203/0615/macmini/zj-00325-testhours-5/src/services/timeClockService.js#L12-L113) |
| 完工打卡 | `POST /api/time-clocks/:id/clock-out` | [TimeClockService.clockOut()](file:///Users/ding/Documents/SOLOCODE%203/0615/macmini/zj-00325-testhours-5/src/services/timeClockService.js#L115-L143) |

### 5.2 开工打卡（clockIn）

**前置校验**：
1. 工单必须存在
2. 工单状态必须是 `pending_assignment` 或 `in_progress`
3. 同一检测员在同一工单中不能有未结束的打卡（clock_out IS NULL）
4. 检测员时段冲突检测（基于 time_clocks 实际打卡记录）
5. 设备时段冲突检测（如果指定了设备）

**状态联动**：
- 若工单状态为 `pending_assignment` → 自动变为 `in_progress`
- 设置 `assigned_at` 和 `started_at`

代码位置：[timeClockService.js#L95-L106](file:///Users/ding/Documents/SOLOCODE%203/0615/macmini/zj-00325-testhours-5/src/services/timeClockService.js#L95-L106)

### 5.3 完工打卡（clockOut）

1. 校验打卡记录存在且未结束
2. 计算单条时长：`calculateDurationHours(clock_in, clock_out)`
   - 按分钟差计算，保留两位小数
   - 代码位置：[utils/helpers.js#L62-L67](file:///Users/ding/Documents/SOLOCODE%203/0615/macmini/zj-00325-testhours-5/src/utils/helpers.js#L62-L67)
3. 更新 `time_clocks` 表的 `clock_out` 和 `duration_hours`
4. **重新累计工单总实际时长**：`updateWorkOrderActualHours()`

### 5.4 跨多天多设备的时长累计机制

⚠️ **核心设计：合并重叠区间算法**

函数：`updateWorkOrderActualHours(workOrderId)`
代码位置：[utils/helpers.js#L101-L123](file:///Users/ding/Documents/SOLOCODE%203/0615/macmini/zj-00325-testhours-5/src/utils/helpers.js#L101-L123)

**计算逻辑**：

```
1. 查出该工单所有已结束的打卡记录（clock_out IS NOT NULL）
2. 提取每条的 [clock_in, clock_out] 时间区间
3. 使用合并区间算法（Merge Intervals）：
   - 按开始时间排序
   - 遍历区间，与上一个合并后的区间比较
   - 若重叠则合并（取最大结束时间）
   - 若不重叠则新增
4. 对合并后的所有区间求和，得到 totalHours
5. 更新 work_orders.actual_hours 字段
```

**为什么要合并区间？**
- 支持多检测员并行工作时，工单总时长按实际经过时间计算（不是人头累加）
- 支持跨多天的打卡，自动拼接
- 避免因打卡记录重叠导致重复计时

**触发时机**（每次都会重算）：
- 完工打卡时
- 打卡记录更新时
- 打卡记录删除时
- 工单状态变更为 `pending_report` 时
- 生成账单前

### 5.5 设备时长统计

设备时长在月度对账单中单独统计：
- 统计 `time_clocks` 中 `equipment_id IS NOT NULL` 的记录
- 按工单维度累加 `duration_hours`
- 代码位置：[services/monthlyStatementService.js#L167-L174](file:///Users/ding/Documents/SOLOCODE%203/0615/macmini/zj-00325-testhours-5/src/services/monthlyStatementService.js#L167-L174)

---

## 六、工单状态流转详解

### 6.1 状态枚举

| 状态值 | 中文标签 | 说明 |
|--------|----------|------|
| `pending_assignment` | 待派工 | 工单刚创建，尚未分配检测员/设备 |
| `in_progress` | 检测中 | 已派工或已开工打卡，检测进行中 |
| `pending_report` | 待出具报告 | 现场检测完成，等待出检测报告 |
| `completed` | 已完成 | 报告已出具，可开票结算 |
| `settled` | 已结算 | 账单已结清 |

定义位置：[utils/helpers.js#L4-L18](file:///Users/ding/Documents/SOLOCODE%203/0615/macmini/zj-00325-testhours-5/src/utils/helpers.js#L4-L18)

### 6.2 合法流转规则

函数：`isValidStatusTransition(currentStatus, nextStatus)`
代码位置：[utils/helpers.js#L125-L137](file:///Users/ding/Documents/SOLOCODE%203/0615/macmini/zj-00325-testhours-5/src/utils/helpers.js#L125-L137)

```
pending_assignment ──→ in_progress
       ↑                   │
       │                   ├──→ in_progress (自环，允许)
       │                   └──→ pending_report
       │                          │
       │                          └──→ completed
       │                                 │
       └─────────────────────────────────┴──→ settled
```

### 6.3 各状态变更的驱动代码

#### (1) pending_assignment → in_progress

**触发方式一：派工**
- 代码：[workOrderService.js#L349-L353](file:///Users/ding/Documents/SOLOCODE%203/0615/macmini/zj-00325-testhours-5/src/services/workOrderService.js#L349-L353)
- 时机：调用 `assign()` 派工，且当前状态是待派工时

**触发方式二：直接开工打卡**
- 代码：[timeClockService.js#L95-L106](file:///Users/ding/Documents/SOLOCODE%203/0615/macmini/zj-00325-testhours-5/src/services/timeClockService.js#L95-L106)
- 时机：调用 `clockIn()` 开工打卡，且当前状态是待派工时

**副作用**：
- 设置 `assigned_at = CURRENT_TIMESTAMP`
- 设置 `started_at = clock_in 时间`（打卡触发时）

#### (2) in_progress → pending_report

**触发方式**：手动更新工单状态
- API：`PUT /api/work-orders/:id/status`
- 服务方法：[WorkOrderService.updateStatus()](file:///Users/ding/Documents/SOLOCODE%203/0615/macmini/zj-00325-testhours-5/src/services/workOrderService.js#L368-L404)

**副作用**：
- 设置 `completed_at = 当前时间`
- 调用 `updateWorkOrderActualHours()` 重新累计实际工时

代码位置：[workOrderService.js#L383-L386](file:///Users/ding/Documents/SOLOCODE%203/0615/macmini/zj-00325-testhours-5/src/services/workOrderService.js#L383-L386)

#### (3) pending_report → completed

**触发方式**：手动更新工单状态（填写报告编号）
- 同样通过 `updateStatus()`

**副作用**：
- 自动生成报告编号：`generateReportNo()` → `RPT + YYYYMM + 4位序号`
- 设置 `report_date = 当前日期`（可手动指定）
- 可传入 `report_no` 手动指定

代码位置：[workOrderService.js#L387-L390](file:///Users/ding/Documents/SOLOCODE%203/0615/macmini/zj-00325-testhours-5/src/services/workOrderService.js#L387-L390)

#### (4) completed → settled

**触发方式**：账单结算
- API：`POST /api/bills/:id/settle`
- 服务方法：[BillService.settle()](file:///Users/ding/Documents/SOLOCODE%203/0615/macmini/zj-00325-testhours-5/src/services/billService.js#L174-L205)

**逻辑**：
- 账单状态变为 `settled`
- 若关联工单状态是 `completed` → 工单状态变为 `settled`
- 设置工单 `settled_at = CURRENT_TIMESTAMP`

代码位置：[billService.js#L191-L200](file:///Users/ding/Documents/SOLOCODE%203/0615/macmini/zj-00325-testhours-5/src/services/billService.js#L191-L200)

---

## 七、账单生成与计费

### 7.1 生成账单入口

- **API**：`POST /api/bills/generate/:workOrderId`
- **路由**：[routes/bills.js#L35-L42](file:///Users/ding/Documents/SOLOCODE%203/0615/macmini/zj-00325-testhours-5/src/routes/bills.js#L35-L42)
- **服务方法**：[BillService.generateFromWorkOrder()](file:///Users/ding/Documents/SOLOCODE%203/0615/macmini/zj-00325-testhours-5/src/services/billService.js#L109-L172)

### 7.2 生成条件

1. 工单必须存在
2. 工单状态必须是 `pending_report` 或 `completed`
3. 该工单尚未生成过账单（1:1 关系）
4. 工单必须有有效的服务时长记录（> 0）

### 7.3 计费公式

```
总金额 = 实际总时长 × 小时费率
total_amount = total_hours × hourly_rate
```

其中：
- `total_hours`：通过 `updateWorkOrderActualHours()` 重新计算的合并区间总时长
- `hourly_rate`：从 `test_types` 表关联的该检测类型的小时费率

**金额精度处理**：`Math.round(totalHours * hourly_rate * 100) / 100`（四舍五入到分）

代码位置：[billService.js#L129-L134](file:///Users/ding/Documents/SOLOCODE%203/0615/macmini/zj-00325-testhours-5/src/services/billService.js#L129-L134)

### 7.4 账单字段

- `bill_no`：账单号，自动生成 `BL + YYYYMMDD + 4位序号`
- `total_hours`：计费工时
- `hourly_rate`：小时费率（快照，避免后续费率变更影响历史账单）
- `total_amount`：账单总金额
- `status`：`unsettled`（未结算）/ `settled`（已结算）
- `issued_date`：开票日期（默认当天）
- `due_date`：到期日期（默认 +30 天）

### 7.5 账单生成后的联动

- 设置工单 `billed_at = CURRENT_TIMESTAMP`
- 工单状态**不会**自动变更（保持 pending_report 或 completed）
- 工单状态变更为 settled 要等到账单结算时

---

## 八、工单状态流转 + 时长计费数据流图

```mermaid
flowchart TD
    subgraph 工单创建
        A[客户委托] --> B[创建工单]
        B --> C[状态: pending_assignment]
        C -->|生成工单号| D[WO + YYYYMMDD + 序号]
    end

    subgraph 派工阶段
        C --> E[派工: assign()]
        E --> F{冲突检测?}
        F -->|检测员冲突| G[报错提示]
        F -->|设备冲突| G
        F -->|通过| H[插入 work_order_assignments]
        H --> I[状态: in_progress]
        I --> J[设置 assigned_at]
    end

    subgraph 检测执行-打卡
        I --> K[开工打卡: clockIn()]
        K --> L{冲突检测?}
        L -->|通过| M[插入 time_clocks]
        L -->|冲突| N[报错]
        M --> O[状态: in_progress]
        O -->|首次开工| P[设置 started_at]
        
        O --> Q[多次打卡...]
        Q --> R[完工打卡: clockOut()]
        R --> S[计算单条 duration_hours]
        S --> T[更新 time_clocks]
        T --> U[触发 updateWorkOrderActualHours()]
    end

    subgraph 时长累计
        U --> V[查询所有已完成打卡]
        V --> W[提取时间区间]
        W --> X[合并重叠区间算法]
        X --> Y[计算 totalHours]
        Y --> Z[更新 work_orders.actual_hours]
    end

    subgraph 完工出报告
        Z --> AA[手动更新状态]
        AA --> AB[状态: pending_report]
        AB --> AC[设置 completed_at]
        AC --> AD[再次累计实际工时]
        
        AD --> AE[出具报告]
        AE --> AF[状态: completed]
        AF --> AG[生成报告号 RPT...]
        AF --> AH[设置 report_date]
    end

    subgraph 账单计费
        AH --> AI[生成账单: generateFromWorkOrder()]
        AI --> AJ{工单状态合法?}
        AJ -->|否| AK[报错: 需待出报告或已完成]
        AJ -->|是| AL{已有账单?}
        AL -->|是| AM[报错: 勿重复生成]
        AL -->|否| AN[重新累计 actual_hours]
        AN --> AO[计费: total_hours × hourly_rate]
        AO --> AP[插入 bills 表]
        AP --> AQ[状态: unsettled]
        AQ --> AR[设置工单 billed_at]
    end

    subgraph 结算
        AQ --> AS[账单结算: settle()]
        AS --> AT[账单状态: settled]
        AT --> AU[设置 paid_date]
        AU --> AV{工单状态是 completed?}
        AV -->|是| AW[工单状态: settled]
        AW --> AX[设置 settled_at]
        AV -->|否| AY[保持原状态]
    end

    style C fill:#e1f5fe
    style I fill:#fff9c4
    style AB fill:#ffe0b2
    style AF fill:#c8e6c9
    style AW fill:#d1c4e9
```

---

## 九、关键代码索引

### 9.1 状态常量与流转
- 状态定义：[utils/helpers.js#L4-L10](file:///Users/ding/Documents/SOLOCODE%203/0615/macmini/zj-00325-testhours-5/src/utils/helpers.js#L4-L10)
- 状态标签：[utils/helpers.js#L12-L18](file:///Users/ding/Documents/SOLOCODE%203/0615/macmini/zj-00325-testhours-5/src/utils/helpers.js#L12-L18)
- 合法流转校验：[utils/helpers.js#L125-L137](file:///Users/ding/Documents/SOLOCODE%203/0615/macmini/zj-00325-testhours-5/src/utils/helpers.js#L125-L137)

### 9.2 工单创建
- 服务方法：[WorkOrderService.create()](file:///Users/ding/Documents/SOLOCODE%203/0615/macmini/zj-00325-testhours-5/src/services/workOrderService.js#L176-L205)
- 工单号生成：[generateOrderNo()](file:///Users/ding/Documents/SOLOCODE%203/0615/macmini/zj-00325-testhours-5/src/utils/helpers.js#L20-L28)

### 9.3 派工
- 服务方法：[WorkOrderService.assign()](file:///Users/ding/Documents/SOLOCODE%203/0615/macmini/zj-00325-testhours-5/src/services/workOrderService.js#L207-L366)
- 设备冲突检测：[EquipmentService.checkConflict()](file:///Users/ding/Documents/SOLOCODE%203/0615/macmini/zj-00325-testhours-5/src/services/equipmentService.js#L212-L251)

### 9.4 打卡
- 开工：[TimeClockService.clockIn()](file:///Users/ding/Documents/SOLOCODE%203/0615/macmini/zj-00325-testhours-5/src/services/timeClockService.js#L12-L113)
- 完工：[TimeClockService.clockOut()](file:///Users/ding/Documents/SOLOCODE%203/0615/macmini/zj-00325-testhours-5/src/services/timeClockService.js#L115-L143)
- 检测员打卡冲突：[checkInspectorConflict()](file:///Users/ding/Documents/SOLOCODE%203/0615/macmini/zj-00325-testhours-5/src/utils/helpers.js#L139-L186)
- 设备打卡冲突：[checkEquipmentConflict()](file:///Users/ding/Documents/SOLOCODE%203/0615/macmini/zj-00325-testhours-5/src/utils/helpers.js#L188-L237)

### 9.5 时长累计
- 工单实际时长更新：[updateWorkOrderActualHours()](file:///Users/ding/Documents/SOLOCODE%203/0615/macmini/zj-00325-testhours-5/src/utils/helpers.js#L101-L123)
- 单条时长计算：[calculateDurationHours()](file:///Users/ding/Documents/SOLOCODE%203/0615/macmini/zj-00325-testhours-5/src/utils/helpers.js#L62-L67)
- 合并区间总时长：[calculateMergedDurationHours()](file:///Users/ding/Documents/SOLOCODE%203/0615/macmini/zj-00325-testhours-5/src/utils/helpers.js#L69-L99)

### 9.6 状态变更
- 统一状态更新：[WorkOrderService.updateStatus()](file:///Users/ding/Documents/SOLOCODE%203/0615/macmini/zj-00325-testhours-5/src/services/workOrderService.js#L368-L404)

### 9.7 账单计费
- 生成账单：[BillService.generateFromWorkOrder()](file:///Users/ding/Documents/SOLOCODE%203/0615/macmini/zj-00325-testhours-5/src/services/billService.js#L109-L172)
- 账单结算：[BillService.settle()](file:///Users/ding/Documents/SOLOCODE%203/0615/macmini/zj-00325-testhours-5/src/services/billService.js#L174-L205)

### 9.8 月度对账单
- 生成月度对账单：[MonthlyStatementService.generateMonthlyStatement()](file:///Users/ding/Documents/SOLOCODE%203/0615/macmini/zj-00325-testhours-5/src/services/monthlyStatementService.js#L128-L282)

---

## 十、关键设计要点总结

1. **时长统计用合并区间**：不是简单累加每条打卡的 duration，而是先合并所有时间段再计算总时长。这样多检测员并行工作时，工单总时长反映的是项目实际经过的时间，而非人时。

2. **派工表 vs 打卡表分离**：
   - `work_order_assignments` 是**计划**派工（用于排期、冲突检测）
   - `time_clocks` 是**实际**执行记录（用于工时、计费）
   - 两者独立，实际打卡可能与计划派工的人员/设备不一致

3. **状态驱动分散**：工单状态变更不是集中在一个地方，而是分散在多个业务操作中：
   - 派工时自动推进
   - 打卡时自动推进
   - 手动更新状态
   - 账单结算时自动推进

4. **账单与工单 1:1**：一张工单对应一张账单，通过 `work_order_id` 关联。

5. **费率快照**：账单生成时会把 `hourly_rate` 存一份到 bills 表，避免后续检测类型费率调整影响历史账单。

6. **冲突检测有两套**：
   - 派工阶段：基于 `work_order_assignments` 计划时间检测
   - 打卡阶段：基于 `time_clocks` 实际打卡时间检测
