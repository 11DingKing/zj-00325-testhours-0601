const express = require('express');
const router = express.Router();
const TimeClockService = require('../services/timeClockService');

router.get('/active', (req, res) => {
  try {
    const data = TimeClockService.getActive(req.query);
    res.json({ success: true, data });
  } catch (err) {
    res.status(400).json({ success: false, error: err.message });
  }
});

router.get('/history', (req, res) => {
  try {
    const result = TimeClockService.getHistory(req.query);
    res.json({ success: true, data: result });
  } catch (err) {
    res.status(400).json({ success: false, error: err.message });
  }
});

router.get('/work-order/:workOrderId', (req, res) => {
  try {
    const data = TimeClockService.getByWorkOrder(req.params.workOrderId);
    res.json({ success: true, data });
  } catch (err) {
    res.status(400).json({ success: false, error: err.message });
  }
});

router.get('/:id', (req, res) => {
  try {
    const data = TimeClockService.getById(req.params.id);
    if (!data) {
      return res.status(404).json({ success: false, error: '打卡记录不存在' });
    }
    res.json({ success: true, data });
  } catch (err) {
    res.status(400).json({ success: false, error: err.message });
  }
});

router.post('/clock-in', (req, res) => {
  try {
    const data = TimeClockService.clockIn(req.body);
    res.json({ success: true, data });
  } catch (err) {
    res.status(400).json({ success: false, error: err.message });
  }
});

router.post('/:id/clock-out', (req, res) => {
  try {
    const data = TimeClockService.clockOut(req.params.id, req.body);
    res.json({ success: true, data });
  } catch (err) {
    res.status(400).json({ success: false, error: err.message });
  }
});

router.put('/:id', (req, res) => {
  try {
    const data = TimeClockService.update(req.params.id, req.body);
    res.json({ success: true, data });
  } catch (err) {
    res.status(400).json({ success: false, error: err.message });
  }
});

router.delete('/:id', (req, res) => {
  try {
    TimeClockService.delete(req.params.id);
    res.json({ success: true });
  } catch (err) {
    res.status(400).json({ success: false, error: err.message });
  }
});

module.exports = router;
