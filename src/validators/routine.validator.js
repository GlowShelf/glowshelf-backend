const ApiError = require('../utils/ApiError');

const ALLOWED_TIME_OF_DAY = ['AM', 'PM'];
const MAX_UNSIGNED_INT = 4294967295; // Batas INT UNSIGNED di MySQL/MariaDB

function parsePositiveInt(value) {
  if (typeof value === 'number') {
    return Number.isInteger(value) && value > 0 ? value : null;
  }
  if (typeof value === 'string') {
    const trimmed = value.trim();
    if (!/^\d+$/.test(trimmed)) return null;
    const parsed = Number(trimmed);
    return Number.isSafeInteger(parsed) && parsed > 0 ? parsed : null;
  }
  return null;
}

function validateRoutineQuery(req, res, next) {
  const { time_of_day: rawTimeOfDay } = req.query;

  if (
    rawTimeOfDay === undefined ||
    rawTimeOfDay === null ||
    rawTimeOfDay === ''
  ) {
    req.timeOfDayFilter = null;
    return next();
  }

  if (typeof rawTimeOfDay !== 'string') {
    return next(
      new ApiError(400, 'Filter waktu rutinitas tidak valid', [
        'time_of_day hanya boleh AM atau PM',
      ])
    );
  }

  const normalized = rawTimeOfDay.trim().toUpperCase();
  if (normalized === '') {
    req.timeOfDayFilter = null;
    return next();
  }

  if (!ALLOWED_TIME_OF_DAY.includes(normalized)) {
    return next(
      new ApiError(400, 'Filter waktu rutinitas tidak valid', [
        'time_of_day hanya boleh AM atau PM',
      ])
    );
  }

  req.timeOfDayFilter = normalized;
  return next();
}

function validateRoutineId(req, res, next) {
  const id = Number(req.params.id);

  if (!Number.isInteger(id) || id <= 0) {
    return next(new ApiError(400, 'ID rutinitas tidak valid'));
  }

  req.routineId = id;
  return next();
}

function validateRoutineBody(req, res, next) {
  req.body = req.body || {};

  const {
    product_id: rawProductId,
    time_of_day: rawTimeOfDay,
    step_order: rawStepOrder,
    notes: rawNotes,
  } = req.body;

  const errors = [];

  const productId = parsePositiveInt(rawProductId);
  if (productId === null || productId > MAX_UNSIGNED_INT) {
    errors.push('product_id wajib berupa ID produk yang valid');
  }

  const timeOfDay =
    typeof rawTimeOfDay === 'string' ? rawTimeOfDay.trim().toUpperCase() : '';
  if (!ALLOWED_TIME_OF_DAY.includes(timeOfDay)) {
    errors.push('time_of_day wajib berisi AM atau PM');
  }

  let stepOrder = 1;
  if (
    rawStepOrder !== undefined &&
    rawStepOrder !== null &&
    rawStepOrder !== ''
  ) {
    let parsedStep = null;
    if (typeof rawStepOrder === 'number') {
      parsedStep = Number.isInteger(rawStepOrder) ? rawStepOrder : null;
    } else if (typeof rawStepOrder === 'string' && /^\d+$/.test(rawStepOrder.trim())) {
      parsedStep = Number(rawStepOrder.trim());
    }

    if (
      parsedStep === null ||
      parsedStep < 1 ||
      parsedStep > MAX_UNSIGNED_INT
    ) {
      errors.push('step_order harus berupa angka bulat minimal 1');
    } else {
      stepOrder = parsedStep;
    }
  }

  let notes = null;
  if (rawNotes !== undefined && rawNotes !== null) {
    if (typeof rawNotes !== 'string') {
      errors.push('Catatan harus berupa teks');
    } else {
      const trimmedNotes = rawNotes.trim();
      if (trimmedNotes.length > 255) {
        errors.push('Catatan maksimal 255 karakter');
      } else if (trimmedNotes.length > 0) {
        notes = trimmedNotes;
      }
    }
  }

  if (errors.length > 0) {
    return next(new ApiError(400, 'Validasi rutinitas gagal', errors));
  }

  req.validatedRoutine = {
    product_id: productId,
    time_of_day: timeOfDay,
    step_order: stepOrder,
    notes,
  };

  return next();
}

module.exports = {
  ALLOWED_TIME_OF_DAY,
  validateRoutineQuery,
  validateRoutineId,
  validateRoutineBody,
};
