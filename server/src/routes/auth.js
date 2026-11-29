const router = require('express').Router();
const { body } = require('express-validator');
const validate = require('../middleware/validate');
const { protect } = require('../middleware/auth');
const { loginLimiter, registerLimiter } = require('../middleware/rateLimit');
const c = require('../controllers/authController');

const email = body('email').trim().toLowerCase().isEmail().withMessage('Enter a valid email address');

router.post(
  '/register',
  registerLimiter,
  [
    body('name').trim().isLength({ min: 2, max: 50 }).withMessage('Name must be 2-50 characters'),
    email,
    body('password')
      .isLength({ min: 8, max: 72 }).withMessage('Password must be 8-72 characters')
      .matches(/^(?=.*[A-Za-z])(?=.*\d).+$/).withMessage('Password must include a letter and a number'),
  ],
  validate,
  c.register
);
router.post('/login', loginLimiter, [email, body('password').isString().notEmpty().withMessage('Password is required')], validate, c.login);
router.post('/refresh', c.refresh);
router.post('/logout', c.logout);
router.get('/me', protect, c.me);

module.exports = router;
