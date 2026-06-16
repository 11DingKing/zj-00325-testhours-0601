const express = require('express');
const router = express.Router();
const EquipmentService = require('../services/equipmentService');

router.get('/', (req, res) => {
  try {
    const result = EquipmentService.getAll(req.query);
    res.json({ success: true, data: result });
  } catch (err) {
    res.status(400).json({ success: false, error: err.message });
  }
});

router.get('/categories', (req, res) => {
  try {
    const data = EquipmentService.getCategories();
    res.json({ success: true, data });
  } catch (err) {
    res.status(400).json({ success: false, error: err.message });
  }
});

router.get('/schedule', (req, res) => {
  try {
    const data = EquipmentService.getSchedule(req.query);
    res.json({ success: true, data });
  } catch (err) {
    res.status(400).json({ success: false, error: err.message });
  }
});

router.get('/check-conflict', (req, res) => {
  try {
    const { equipment_id, planned_start_date, planned_end_date, exclude_work_order_id } = req.query;
    const data = EquipmentService.checkConflict(
      equipment_id,
      planned_start_date,
      planned_end_date,
      exclude_work_order_id
    );
    res.json({ success: true, data });
  } catch (err) {
    res.status(400).json({ success: false, error: err.message });
  }
});

router.get('/:id', (req, res) => {
  try {
    const data = EquipmentService.getById(req.params.id);
    if (!data) {
      return res.status(404).json({ success: false, error: '设备不存在' });
    }
    res.json({ success: true, data });
  } catch (err) {
    res.status(400).json({ success: false, error: err.message });
  }
});

router.post('/', (req, res) => {
  try {
    const data = EquipmentService.create(req.body);
    res.json({ success: true, data });
  } catch (err) {
    res.status(400).json({ success: false, error: err.message });
  }
});

router.put('/:id', (req, res) => {
  try {
    const data = EquipmentService.update(req.params.id, req.body);
    res.json({ success: true, data });
  } catch (err) {
    res.status(400).json({ success: false, error: err.message });
  }
});

router.delete('/:id', (req, res) => {
  try {
    EquipmentService.delete(req.params.id);
    res.json({ success: true });
  } catch (err) {
    res.status(400).json({ success: false, error: err.message });
  }
});

module.exports = router;
