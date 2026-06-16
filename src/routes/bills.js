const express = require('express');
const router = express.Router();
const BillService = require('../services/billService');

router.get('/', (req, res) => {
  try {
    const result = BillService.getAll(req.query);
    res.json({ success: true, data: result });
  } catch (err) {
    res.status(400).json({ success: false, error: err.message });
  }
});

router.get('/summary', (req, res) => {
  try {
    const data = BillService.getSummary(req.query.customer_id);
    res.json({ success: true, data });
  } catch (err) {
    res.status(400).json({ success: false, error: err.message });
  }
});

router.get('/:id', (req, res) => {
  try {
    const data = BillService.getById(req.params.id);
    if (!data) {
      return res.status(404).json({ success: false, error: '账单不存在' });
    }
    res.json({ success: true, data });
  } catch (err) {
    res.status(400).json({ success: false, error: err.message });
  }
});

router.post('/generate/:workOrderId', (req, res) => {
  try {
    const data = BillService.generateFromWorkOrder(req.params.workOrderId, req.body);
    res.json({ success: true, data });
  } catch (err) {
    res.status(400).json({ success: false, error: err.message });
  }
});

router.post('/:id/settle', (req, res) => {
  try {
    const data = BillService.settle(req.params.id, req.body);
    res.json({ success: true, data });
  } catch (err) {
    res.status(400).json({ success: false, error: err.message });
  }
});

router.put('/:id', (req, res) => {
  try {
    const data = BillService.update(req.params.id, req.body);
    res.json({ success: true, data });
  } catch (err) {
    res.status(400).json({ success: false, error: err.message });
  }
});

router.delete('/:id', (req, res) => {
  try {
    BillService.delete(req.params.id);
    res.json({ success: true });
  } catch (err) {
    res.status(400).json({ success: false, error: err.message });
  }
});

module.exports = router;
