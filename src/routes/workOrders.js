const express = require('express');
const router = express.Router();
const WorkOrderService = require('../services/workOrderService');
const { WORK_ORDER_STATUS } = require('../utils/helpers');

router.get('/', (req, res) => {
  try {
    const result = WorkOrderService.getAll(req.query);
    res.json({ success: true, data: result });
  } catch (err) {
    res.status(400).json({ success: false, error: err.message });
  }
});

router.get('/status-counts', (req, res) => {
  try {
    const data = WorkOrderService.getStatusCounts();
    res.json({ success: true, data });
  } catch (err) {
    res.status(400).json({ success: false, error: err.message });
  }
});

router.get('/:id', (req, res) => {
  try {
    const data = WorkOrderService.getById(req.params.id);
    if (!data) {
      return res.status(404).json({ success: false, error: '工单不存在' });
    }
    res.json({ success: true, data });
  } catch (err) {
    res.status(400).json({ success: false, error: err.message });
  }
});

router.post('/', (req, res) => {
  try {
    const data = WorkOrderService.create(req.body);
    res.json({ success: true, data });
  } catch (err) {
    res.status(400).json({ success: false, error: err.message });
  }
});

router.post('/:id/assign', (req, res) => {
  try {
    const data = WorkOrderService.assign(req.params.id, req.body);
    res.json({ success: true, data });
  } catch (err) {
    res.status(400).json({ success: false, error: err.message });
  }
});

router.put('/:id/status', (req, res) => {
  try {
    const { status, ...rest } = req.body;
    const data = WorkOrderService.updateStatus(req.params.id, status, rest);
    res.json({ success: true, data });
  } catch (err) {
    res.status(400).json({ success: false, error: err.message });
  }
});

router.put('/:id', (req, res) => {
  try {
    const data = WorkOrderService.update(req.params.id, req.body);
    res.json({ success: true, data });
  } catch (err) {
    res.status(400).json({ success: false, error: err.message });
  }
});

router.delete('/:id', (req, res) => {
  try {
    WorkOrderService.delete(req.params.id);
    res.json({ success: true });
  } catch (err) {
    res.status(400).json({ success: false, error: err.message });
  }
});

module.exports = router;
