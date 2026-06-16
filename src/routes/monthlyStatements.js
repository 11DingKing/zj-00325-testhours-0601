const express = require('express');
const router = express.Router();
const MonthlyStatementService = require('../services/monthlyStatementService');

router.get('/', (req, res) => {
  try {
    const result = MonthlyStatementService.getAll(req.query);
    res.json({ success: true, data: result });
  } catch (err) {
    res.status(400).json({ success: false, error: err.message });
  }
});

router.get('/summary', (req, res) => {
  try {
    const data = MonthlyStatementService.getSummary(req.query);
    res.json({ success: true, data });
  } catch (err) {
    res.status(400).json({ success: false, error: err.message });
  }
});

router.post('/generate', (req, res) => {
  try {
    const { customer_id, period_month, ...rest } = req.body;
    if (!customer_id) {
      return res.status(400).json({ success: false, error: '客户ID不能为空' });
    }
    const data = MonthlyStatementService.generateMonthlyStatement(customer_id, period_month, rest);
    res.json({ success: true, data });
  } catch (err) {
    res.status(400).json({ success: false, error: err.message });
  }
});

router.post('/generate-all', (req, res) => {
  try {
    const { period_month, ...rest } = req.body;
    const data = MonthlyStatementService.generateAllMonthlyStatements(period_month, rest);
    res.json({ success: true, data });
  } catch (err) {
    res.status(400).json({ success: false, error: err.message });
  }
});

router.get('/:id', (req, res) => {
  try {
    const data = MonthlyStatementService.getById(req.params.id);
    if (!data) {
      return res.status(404).json({ success: false, error: '对账单不存在' });
    }
    res.json({ success: true, data });
  } catch (err) {
    res.status(400).json({ success: false, error: err.message });
  }
});

router.put('/:id', (req, res) => {
  try {
    const data = MonthlyStatementService.update(req.params.id, req.body);
    res.json({ success: true, data });
  } catch (err) {
    res.status(400).json({ success: false, error: err.message });
  }
});

router.post('/:id/settle', (req, res) => {
  try {
    const data = MonthlyStatementService.settle(req.params.id, req.body);
    res.json({ success: true, data });
  } catch (err) {
    res.status(400).json({ success: false, error: err.message });
  }
});

router.delete('/:id', (req, res) => {
  try {
    MonthlyStatementService.delete(req.params.id);
    res.json({ success: true });
  } catch (err) {
    res.status(400).json({ success: false, error: err.message });
  }
});

module.exports = router;
