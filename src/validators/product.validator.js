const ApiError = require('../utils/ApiError');
const {
  MIN_PAO_MONTHS,
  MAX_PAO_MONTHS,
  todayLocalString,
} = require('../utils/product-status');

const ALLOWED_CATEGORIES = [
  'Cleanser',
  'Toner',
  'Serum',
  'Moisturizer',
  'Sunscreen',
  'Mask',
];

const ALLOWED_USAGE_STATUSES = ['unopened', 'opened', 'finished'];

const DATE_REGEX = /^\d{4}-\d{2}-\d{2}$/;

function isValidDateString(value) {
  if (typeof value !== 'string' || !DATE_REGEX.test(value)) {
    return false;
  }

  const [year, month, day] = value.split('-').map(Number);
  const date = new Date(Date.UTC(year, month - 1, day));

  return (
    date.getUTCFullYear() === year &&
    date.getUTCMonth() === month - 1 &&
    date.getUTCDate() === day
  );
}

function validateProductQuery(req, res, next) {
  const { search, category } = req.query;
  const errors = [];

  if (category !== undefined && category !== '') {
    if (typeof category !== 'string') {
      errors.push('Parameter category harus berupa teks');
    } else if (category.trim().length > 50) {
      errors.push('Parameter category maksimal 50 karakter');
    }
  }

  if (search !== undefined && typeof search !== 'string') {
    errors.push('Parameter search harus berupa teks');
  }

  if (errors.length > 0) {
    return next(new ApiError(400, 'Parameter pencarian tidak valid', errors));
  }

  return next();
}

function validateProductId(req, res, next) {
  const id = Number(req.params.id);

  if (!Number.isInteger(id) || id <= 0) {
    return next(new ApiError(400, 'ID produk tidak valid'));
  }

  req.productId = id;
  return next();
}

function validateProductBody(req, res, next) {
  req.body = req.body || {};

  const {
    product_name: rawName,
    brand: rawBrand,
    category: rawCategory,
    opened_date: rawOpenedDate,
    expiry_date: rawExpiryDate,
    usage_status: rawUsageStatus,
    pao_months: rawPaoMonths,
    notes: rawNotes,
  } = req.body;

  const errors = [];

  const productName = typeof rawName === 'string' ? rawName.trim() : '';
  if (!productName) {
    errors.push('Nama produk wajib diisi');
  } else if (productName.length > 150) {
    errors.push('Nama produk maksimal 150 karakter');
  }

  const brand = typeof rawBrand === 'string' ? rawBrand.trim() : '';
  if (!brand) {
    errors.push('Merek wajib diisi');
  } else if (brand.length > 100) {
    errors.push('Merek maksimal 100 karakter');
  }

  const category = typeof rawCategory === 'string' ? rawCategory.trim() : '';
  if (!category) {
    errors.push('Kategori wajib diisi');
  } else if (category.length > 50) {
    errors.push('Kategori maksimal 50 karakter');
  }

  let openedDate = null;
  if (rawOpenedDate !== undefined && rawOpenedDate !== null && rawOpenedDate !== '') {
    const trimmedOpened =
      typeof rawOpenedDate === 'string' ? rawOpenedDate.trim() : '';
    if (!isValidDateString(trimmedOpened)) {
      errors.push('Tanggal dibuka harus berformat YYYY-MM-DD yang valid');
    } else {
      openedDate = trimmedOpened;
    }
  }

  const expiryDate =
    typeof rawExpiryDate === 'string' ? rawExpiryDate.trim() : '';
  if (!isValidDateString(expiryDate)) {
    errors.push('Tanggal kedaluwarsa wajib diisi dengan format YYYY-MM-DD yang valid');
  }

  let usageStatus = 'unopened';
  if (
    rawUsageStatus !== undefined &&
    rawUsageStatus !== null &&
    rawUsageStatus !== ''
  ) {
    const trimmedStatus =
      typeof rawUsageStatus === 'string' ? rawUsageStatus.trim() : '';
    if (!ALLOWED_USAGE_STATUSES.includes(trimmedStatus)) {
      errors.push(
        `Status pemakaian tidak valid. Pilihan: ${ALLOWED_USAGE_STATUSES.join(', ')}`
      );
    } else {
      usageStatus = trimmedStatus;
    }
  }

  let notes = null;
  if (rawNotes !== undefined && rawNotes !== null) {
    if (typeof rawNotes !== 'string') {
      errors.push('Catatan harus berupa teks');
    } else {
      const trimmedNotes = rawNotes.trim();
      if (trimmedNotes.length > 2000) {
        errors.push('Catatan maksimal 2000 karakter');
      } else if (trimmedNotes.length > 0) {
        notes = trimmedNotes;
      }
    }
  }

  let paoMonths = null;
  if (rawPaoMonths !== undefined && rawPaoMonths !== null && rawPaoMonths !== '') {
    const isNumericString =
      typeof rawPaoMonths === 'string' && /^\d+$/.test(rawPaoMonths.trim());
    const numeric = typeof rawPaoMonths === 'number' ? rawPaoMonths : isNumericString ? Number(rawPaoMonths.trim()) : NaN;
    if (!Number.isInteger(numeric) || numeric < MIN_PAO_MONTHS || numeric > MAX_PAO_MONTHS) {
      errors.push(
        `PAO (masa pakai setelah dibuka) harus berupa bilangan bulat ${MIN_PAO_MONTHS}-${MAX_PAO_MONTHS} bulan`
      );
    } else {
      paoMonths = numeric;
    }
  }

  // Normalisasi tanggal dibuka agar konsisten dengan status pemakaian:
  // - Dipakai (opened) tanpa tanggal -> otomatis diisi tanggal hari ini.
  // - Belum Dibuka (unopened) -> tanggal dibuka dikosongkan.
  if (usageStatus === 'opened' && openedDate === null) {
    openedDate = todayLocalString();
  } else if (usageStatus === 'unopened') {
    openedDate = null;
  }

  if (errors.length > 0) {
    return next(new ApiError(400, 'Validasi produk gagal', errors));
  }

  req.validatedProduct = {
    product_name: productName,
    brand,
    category,
    opened_date: openedDate,
    expiry_date: expiryDate,
    usage_status: usageStatus,
    pao_months: paoMonths,
    notes,
  };

  return next();
}

module.exports = {
  ALLOWED_CATEGORIES,
  ALLOWED_USAGE_STATUSES,
  isValidDateString,
  validateProductQuery,
  validateProductId,
  validateProductBody,
};
