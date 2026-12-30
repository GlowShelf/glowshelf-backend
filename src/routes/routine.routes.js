const router = require('express').Router();

const {
  getRoutines,
  getRoutineById,
  createRoutine,
  updateRoutine,
  deleteRoutine,
} = require('../controllers/routine.controller');
const {
  validateRoutineQuery,
  validateRoutineId,
  validateRoutineBody,
} = require('../validators/routine.validator');
const { auth } = require('../middleware/auth');

// Semua endpoint rutinitas wajib login (JWT).
router.use(auth);

router.get('/', validateRoutineQuery, getRoutines);
router.get('/:id', validateRoutineId, getRoutineById);
router.post('/', validateRoutineBody, createRoutine);
router.put('/:id', validateRoutineId, validateRoutineBody, updateRoutine);
router.delete('/:id', validateRoutineId, deleteRoutine);

module.exports = router;
