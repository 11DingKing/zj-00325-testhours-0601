const express = require('express');
const router = express.Router();
const TestTypeService = require('../services/testTypeService');

router.get('/', (req, res) => {
  try {
    const result = TestTypeService.getAll(req.query);
    res.json({ success: true, data: result });
  } catch (err) {
    res.status(400).json({ success: false, error: err.message });
  }
});

router.get('/simple', (req, res) => {
  try {
    const data = TestTypeService.getAllSimple();
    res.json({ success: true, data });
  } catch (err) {
    res.status(400).json({ success: false, error: err.message });
  }
});

router.get('/:id', (req, res) => {
  try {
    const data = TestTypeService.getById(req.params.id);
    if (!data) {
      return res.status(404).json({ success: false, error: '检测项目类型不存在' });
    }
    res.json({ success: true, data });
  } catch (err) {
    res.status(400).json({ success: false, error: err.message });
  }
});

router.post('/', (req, res) => {
  try {
    const data = TestTypeService.create(req.body);
    res.json({ success: true, data });
  } catch (err) {
    res.status(400).json({ success: false, error: err.message });
  }
});

router.put('/:id', (req, res) => {
  try {
    const data = TestTypeService.update(req.params.id, req.body);
    res.json({ success: true, data });
  } catch (err) {
    res.status(400).json({ success: false, error: err.message });
  }
});

router.delete('/:id', (req, res) => {
  try {
    TestTypeService.delete(req.params.id);
    res.json({ success: true });
  } catch (err) {
    res.status(400).json({ success: false, error: err.message });
  }
});

module.exports = router;
