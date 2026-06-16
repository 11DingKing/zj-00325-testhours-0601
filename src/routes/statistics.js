const express = require('express');
const router = express.Router();
const StatisticsService = require('../services/statisticsService');

router.get('/dashboard', (req, res) => {
  try {
    const data = StatisticsService.getDashboard();
    res.json({ success: true, data });
  } catch (err) {
    res.status(400).json({ success: false, error: err.message });
  }
});

router.get('/by-customer', (req, res) => {
  try {
    const data = StatisticsService.getByCustomer(req.query);
    res.json({ success: true, data });
  } catch (err) {
    res.status(400).json({ success: false, error: err.message });
  }
});

router.get('/by-test-type', (req, res) => {
  try {
    const data = StatisticsService.getByTestType(req.query);
    res.json({ success: true, data });
  } catch (err) {
    res.status(400).json({ success: false, error: err.message });
  }
});

router.get('/by-inspector', (req, res) => {
  try {
    const data = StatisticsService.getByInspector(req.query);
    res.json({ success: true, data });
  } catch (err) {
    res.status(400).json({ success: false, error: err.message });
  }
});

router.get('/by-equipment', (req, res) => {
  try {
    const data = StatisticsService.getByEquipment(req.query);
    res.json({ success: true, data });
  } catch (err) {
    res.status(400).json({ success: false, error: err.message });
  }
});

router.get('/trend', (req, res) => {
  try {
    const data = StatisticsService.getTrend(req.query);
    res.json({ success: true, data });
  } catch (err) {
    res.status(400).json({ success: false, error: err.message });
  }
});

module.exports = router;
