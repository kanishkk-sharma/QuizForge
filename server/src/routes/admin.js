const router = require('express').Router();
const { protect, restrictTo } = require('../middleware/auth');
const { overview } = require('../controllers/analyticsController');

router.get('/analytics', protect, restrictTo('admin'), overview);

module.exports = router;
