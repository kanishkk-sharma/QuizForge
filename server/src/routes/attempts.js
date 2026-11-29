const router = require('express').Router();
const { body, param } = require('express-validator');
const validate = require('../middleware/validate');
const { protect } = require('../middleware/auth');
const c = require('../controllers/attemptController');

const id = param('id').isMongoId().withMessage('Invalid attempt id');

const answers = [
  body('answers').isArray({ max: 200 }).withMessage('Answers must be a list'),
  body('answers.*.questionId').isMongoId().withMessage('Invalid question id'),
  body('answers.*.selected').optional({ nullable: true }).isInt({ min: 0, max: 5 }).withMessage('Invalid option').toInt(),
];

router.use(protect);
router.post('/start', body('quizId').isMongoId().withMessage('Invalid quiz id'), validate, c.start);
router.get('/mine', c.mine);
router.get('/:id', id, validate, c.getOne);
router.put('/:id/draft', [id, ...answers], validate, c.saveDraft); // autosave while the quiz is running
router.post('/:id/submit', [id, ...answers], validate, c.submit);

module.exports = router;
