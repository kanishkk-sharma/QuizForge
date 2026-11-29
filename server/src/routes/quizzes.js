const router = require('express').Router();
const { body, param } = require('express-validator');
const validate = require('../middleware/validate');
const { protect, restrictTo } = require('../middleware/auth');
const c = require('../controllers/quizController');

const id = param('id').isMongoId().withMessage('Invalid quiz id');

const rules = [
  body('title').trim().isLength({ min: 3, max: 120 }).withMessage('Title must be 3-120 characters'),
  body('description').optional().trim().isLength({ max: 1000 }).withMessage('Description is limited to 1000 characters'),
  body('category').optional().trim().isLength({ min: 1, max: 40 }).withMessage('Category must be 1-40 characters'),
  body('timeLimit').isInt({ min: 1, max: 180 }).withMessage('Time limit must be 1-180 minutes').toInt(),
  body('maxAttempts').optional().isInt({ min: 0, max: 100 }).withMessage('Attempt limit must be 0-100 (0 means unlimited)').toInt(),
  body('isPublished').optional().isBoolean().withMessage('isPublished must be true or false').toBoolean(),
  body('questions').optional().isArray({ max: 100 }).withMessage('A quiz can have up to 100 questions'),
  body('questions.*.text').trim().notEmpty().withMessage('Every question needs text').isLength({ max: 500 }).withMessage('Question text is limited to 500 characters'),
  body('questions.*.options').isArray({ min: 2, max: 6 }).withMessage('Each question needs 2-6 options'),
  body('questions.*.options.*').trim().notEmpty().withMessage('Options cannot be empty'),
  body('questions.*.correctIndex').isInt({ min: 0, max: 5 }).withMessage('Choose a correct answer for every question').toInt(),
  body('questions.*.points').optional().isInt({ min: 1, max: 100 }).withMessage('Points must be 1-100').toInt(),
  body('questions')
    .custom((qs) => (qs || []).every((q) => q.correctIndex < (q.options || []).length))
    .withMessage('Correct answer must match one of the options'),
];

router.use(protect);
router.get('/', c.list);
router.get('/categories', c.categories);
router.get('/:id', id, validate, c.getOne);

router.use(restrictTo('admin'));
router.post('/', rules, validate, c.create);
router.put('/:id', id, rules, validate, c.update);
router.patch('/:id/publish', id, validate, c.togglePublish);
router.delete('/:id', id, validate, c.remove);

module.exports = router;
