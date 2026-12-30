// Logika tunggal status efektif produk (Status Pemakaian + PAO + kedaluwarsa kemasan).
// Dipakai oleh controller produk, statistik Dashboard, dan controller rutinitas.

const DEFAULT_PAO_MONTHS = Object.freeze({
  Cleanser: 12,
  Toner: 12,
  Serum: 6,
  Moisturizer: 12,
  Sunscreen: 12,
  Mask: 6,
});

const MIN_PAO_MONTHS = 1;
const MAX_PAO_MONTHS = 60;
const SOON_THRESHOLD_DAYS = 30;
const MS_PER_DAY = 24 * 60 * 60 * 1000;

const PRODUCT_STATUS_LABELS = Object.freeze({
  safe: 'Aman',
  soon: 'Segera Expired',
  expired: 'Expired',
  finished: 'Habis',
});

function pad2(value) {
  return String(value).padStart(2, '0');
}

// Tanggal hari ini dalam zona waktu lokal server (format YYYY-MM-DD).
function todayLocalString(now = new Date()) {
  const date = now instanceof Date ? now : new Date(now);
  return `${date.getFullYear()}-${pad2(date.getMonth() + 1)}-${pad2(date.getDate())}`;
}

function daysInMonth(year, month) {
  return new Date(Date.UTC(year, month, 0)).getUTCDate();
}

// Mem-parse 'YYYY-MM-DD' (atau objek Date dari driver) menjadi komponen tanggal UTC-safe.
function parseDateOnly(value) {
  if (value instanceof Date && !Number.isNaN(value.getTime())) {
    return {
      year: value.getFullYear(),
      month: value.getMonth() + 1,
      day: value.getDate(),
    };
  }

  if (typeof value !== 'string') return null;
  const trimmed = value.trim();
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(trimmed);
  if (!match) return null;

  const year = Number(match[1]);
  const month = Number(match[2]);
  const day = Number(match[3]);

  if (month < 1 || month > 12) return null;
  if (day < 1 || day > daysInMonth(year, month)) return null;

  return { year, month, day };
}

function formatDateOnly(parts) {
  return `${parts.year}-${pad2(parts.month)}-${pad2(parts.day)}`;
}

// Menambah bulan dengan koreksi akhir bulan (mis. 31 Jan + 1 bulan = 28/29 Feb).
function addMonths(dateString, months) {
  const parts = parseDateOnly(dateString);
  if (!parts || !Number.isInteger(months)) return null;

  const totalMonths = parts.year * 12 + (parts.month - 1) + months;
  const targetYear = Math.floor(totalMonths / 12);
  const targetMonth = (totalMonths % 12) + 1;
  const targetDay = Math.min(parts.day, daysInMonth(targetYear, targetMonth));

  return formatDateOnly({ year: targetYear, month: targetMonth, day: targetDay });
}

// Selisih hari kalender (target - reference). Bisa negatif.
function diffInDays(targetDateString, referenceDateString) {
  const target = parseDateOnly(targetDateString);
  const reference = parseDateOnly(referenceDateString);
  if (!target || !reference) return 0;

  const targetUtc = Date.UTC(target.year, target.month - 1, target.day);
  const referenceUtc = Date.UTC(reference.year, reference.month - 1, reference.day);
  return Math.round((targetUtc - referenceUtc) / MS_PER_DAY);
}

function resolveEffectivePaoMonths(category, paoMonths) {
  const numeric =
    typeof paoMonths === 'number'
      ? paoMonths
      : typeof paoMonths === 'string' && /^\d+$/.test(paoMonths.trim())
        ? Number(paoMonths.trim())
        : NaN;

  if (Number.isInteger(numeric) && numeric >= MIN_PAO_MONTHS && numeric <= MAX_PAO_MONTHS) {
    return numeric;
  }

  return DEFAULT_PAO_MONTHS[category] || 12;
}

/**
 * Menghitung status efektif satu produk.
 * - finished -> 'finished' (tidak dihitung stok aktif)
 * - opened (dengan opened_date) -> batas efektif = min(expiry_date, opened_date + PAO)
 * - selain itu -> batas efektif = expiry_date
 */
function computeProductStatus(product = {}, options = {}) {
  const today = todayLocalString(options.now || new Date());
  const expiryDate = formatDateOnlyOrNull(product.expiry_date) || product.expiry_date || null;
  const openedDate = formatDateOnlyOrNull(product.opened_date);
  const usageStatus = product.usage_status || 'unopened';
  const effectivePaoMonths = resolveEffectivePaoMonths(product.category, product.pao_months);

  const paoApplicable =
    (usageStatus === 'opened' || usageStatus === 'finished') && Boolean(openedDate);
  const paoExpiryDate = paoApplicable
    ? addMonths(openedDate, effectivePaoMonths)
    : null;

  let effectiveExpiryDate = expiryDate;
  let expiryReason = 'shelf_life';

  if (usageStatus === 'opened' && paoExpiryDate && expiryDate) {
    if (paoExpiryDate < expiryDate) {
      effectiveExpiryDate = paoExpiryDate;
      expiryReason = 'pao';
    }
  }

  const daysRemaining = effectiveExpiryDate
    ? diffInDays(effectiveExpiryDate, today)
    : 0;

  let productStatus;
  if (usageStatus === 'finished') {
    productStatus = 'finished';
    expiryReason = 'usage_finished';
  } else if (daysRemaining < 0) {
    productStatus = 'expired';
  } else if (daysRemaining <= SOON_THRESHOLD_DAYS) {
    productStatus = 'soon';
  } else {
    productStatus = 'safe';
  }

  return {
    product_status: productStatus,
    status_label: PRODUCT_STATUS_LABELS[productStatus] || productStatus,
    days_remaining: daysRemaining,
    effective_expiry_date: effectiveExpiryDate,
    pao_expiry_date: paoExpiryDate,
    effective_pao_months: effectivePaoMonths,
    expiry_reason: expiryReason,
  };
}

function formatDateOnlyOrNull(value) {
  const parts = parseDateOnly(value);
  return parts ? formatDateOnly(parts) : null;
}

// Menggabungkan baris produk mentah dengan hasil kalkulasi status efektif.
function serializeProduct(row, options) {
  if (!row) return null;
  return {
    ...row,
    ...computeProductStatus(row, options),
  };
}

/**
 * Ringkasan Dashboard:
 * - total = produk aktif (safe + soon + expired), tidak termasuk yang sudah Habis
 * - finished = produk dengan usage_status 'finished'
 * - all_total = seluruh produk termasuk yang sudah Habis
 */
function computeProductStats(rows, options = {}) {
  const summary = {
    total: 0,
    safe: 0,
    soon: 0,
    expired: 0,
    finished: 0,
    all_total: Array.isArray(rows) ? rows.length : 0,
  };

  for (const row of rows || []) {
    const { product_status: status } = computeProductStatus(row, options);
    if (status === 'finished') {
      summary.finished += 1;
    } else if (status === 'safe' || status === 'soon' || status === 'expired') {
      summary[status] += 1;
      summary.total += 1;
    }
  }

  return summary;
}

// Pesan peringatan singkat untuk kartu Routine Planner (null bila aman dipakai).
function buildRoutineProductWarning(statusInfo) {
  if (!statusInfo || !statusInfo.product_status) return null;

  if (statusInfo.product_status === 'finished') {
    return 'Produk sudah habis — ganti produk';
  }
  if (statusInfo.product_status === 'expired') {
    if (statusInfo.expiry_reason === 'pao') {
      return `Produk melewati batas PAO (${statusInfo.effective_pao_months} bulan setelah dibuka)`;
    }
    return 'Produk sudah kedaluwarsa';
  }
  if (statusInfo.product_status === 'soon') {
    if (statusInfo.days_remaining === 0) {
      return statusInfo.expiry_reason === 'pao'
        ? 'Masa pakai PAO berakhir hari ini'
        : 'Kedaluwarsa hari ini';
    }
    return `Sisa ${statusInfo.days_remaining} hari lagi sebelum batas pakai`;
  }
  return null;
}

module.exports = {
  DEFAULT_PAO_MONTHS,
  MIN_PAO_MONTHS,
  MAX_PAO_MONTHS,
  SOON_THRESHOLD_DAYS,
  PRODUCT_STATUS_LABELS,
  todayLocalString,
  parseDateOnly,
  formatDateOnly,
  addMonths,
  diffInDays,
  resolveEffectivePaoMonths,
  computeProductStatus,
  serializeProduct,
  computeProductStats,
  buildRoutineProductWarning,
};
