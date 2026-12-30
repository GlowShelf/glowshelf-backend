const test = require('node:test');
const assert = require('node:assert/strict');

const {
  DEFAULT_PAO_MONTHS,
  addMonths,
  diffInDays,
  computeProductStatus,
  computeProductStats,
  buildRoutineProductWarning,
  todayLocalString,
} = require('../src/utils/product-status');
const { validateProductBody } = require('../src/validators/product.validator');

const REF_NOW = new Date(2026, 11, 28, 10, 0, 0); // 2026-12-28 waktu lokal

function runValidator(body) {
  const req = { body };
  let nextError;
  validateProductBody(req, {}, (err) => {
    nextError = err;
  });
  return { req, nextError };
}

test('addMonths menangani akhir bulan, tahun kabisat, dan pergantian tahun', () => {
  assert.equal(addMonths('2026-01-31', 1), '2026-02-28');
  assert.equal(addMonths('2024-01-31', 1), '2024-02-29');
  assert.equal(addMonths('2026-03-31', 1), '2026-04-30');
  assert.equal(addMonths('2026-12-15', 2), '2027-02-15');
  assert.equal(addMonths('2026-05-10', -5), '2025-12-10');
  assert.equal(addMonths('bukan-tanggal', 1), null);
});

test('diffInDays menghitung selisih hari kalender dengan benar', () => {
  assert.equal(diffInDays('2026-12-29', '2026-12-28'), 1);
  assert.equal(diffInDays('2026-12-28', '2026-12-28'), 0);
  assert.equal(diffInDays('2026-12-20', '2026-12-28'), -8);
  assert.equal(diffInDays('2027-01-01', '2026-12-28'), 4);
});

test('computeProductStatus: batas Aman/Segera Expired/Expired konsisten (30 hari)', () => {
  const base = { usage_status: 'unopened', category: 'Serum', opened_date: null };
  const safe = computeProductStatus({ ...base, expiry_date: '2027-01-29' }, { now: REF_NOW }); // +32 hari
  assert.equal(safe.product_status, 'safe');
  assert.equal(safe.expiry_reason, 'shelf_life');

  const boundarySafe = computeProductStatus({ ...base, expiry_date: '2027-01-28' }, { now: REF_NOW }); // +31 hari
  assert.equal(boundarySafe.product_status, 'safe');

  const boundarySoon = computeProductStatus({ ...base, expiry_date: '2027-01-27' }, { now: REF_NOW }); // +30 hari
  assert.equal(boundarySoon.product_status, 'soon');
  assert.equal(boundarySoon.days_remaining, 30);

  const todayExpiry = computeProductStatus({ ...base, expiry_date: '2026-12-28' }, { now: REF_NOW });
  assert.equal(todayExpiry.product_status, 'soon');
  assert.equal(todayExpiry.days_remaining, 0);

  const expired = computeProductStatus({ ...base, expiry_date: '2026-12-27' }, { now: REF_NOW });
  assert.equal(expired.product_status, 'expired');
  assert.equal(expired.days_remaining, -1);
});

test('computeProductStatus: finished selalu Habis walau expiry masih 2099', () => {
  const info = computeProductStatus(
    {
      usage_status: 'finished',
      category: 'Cleanser',
      expiry_date: '2099-12-31',
      opened_date: '2026-11-01',
    },
    { now: REF_NOW }
  );
  assert.equal(info.product_status, 'finished');
  assert.equal(info.status_label, 'Habis');
  assert.equal(info.expiry_reason, 'usage_finished');
});

test('computeProductStatus: produk dibuka memakai batas lebih awal antara PAO dan kemasan', () => {
  // Serum dibuka 4 bulan lalu, PAO 3 bulan -> lewat PAO walau kemasan 2099.
  const overPao = computeProductStatus(
    {
      usage_status: 'opened',
      category: 'Serum',
      opened_date: '2026-08-28',
      expiry_date: '2099-12-31',
      pao_months: 3,
    },
    { now: REF_NOW }
  );
  assert.equal(overPao.product_status, 'expired');
  assert.equal(overPao.expiry_reason, 'pao');
  assert.equal(overPao.effective_expiry_date, '2026-11-28');
  assert.equal(overPao.pao_expiry_date, '2026-11-28');
  assert.equal(overPao.effective_pao_months, 3);
  assert.equal(overPao.days_remaining, -30);

  // Sunscreen PAO 12 bulan (sampai 2027-08-28), kemasan 2027-03-01 -> kemasan lebih dulu.
  const shelfFirst = computeProductStatus(
    {
      usage_status: 'opened',
      category: 'Sunscreen',
      opened_date: '2026-08-28',
      expiry_date: '2027-03-01',
      pao_months: null,
    },
    { now: REF_NOW }
  );
  assert.equal(shelfFirst.product_status, 'safe');
  assert.equal(shelfFirst.expiry_reason, 'shelf_life');
  assert.equal(shelfFirst.effective_expiry_date, '2027-03-01');
  assert.equal(shelfFirst.pao_expiry_date, '2027-08-28');
  assert.equal(shelfFirst.effective_pao_months, 12);
});

test('computeProductStatus: default PAO per kategori & fallback legacy opened_date null', () => {
  assert.deepEqual(DEFAULT_PAO_MONTHS, {
    Cleanser: 12,
    Toner: 12,
    Serum: 6,
    Moisturizer: 12,
    Sunscreen: 12,
    Mask: 6,
  });

  const defaultSerum = computeProductStatus(
    {
      usage_status: 'opened',
      category: 'Serum',
      opened_date: '2026-10-28',
      expiry_date: '2028-01-01',
      pao_months: null,
    },
    { now: REF_NOW }
  );
  assert.equal(defaultSerum.effective_pao_months, 6);
  assert.equal(defaultSerum.pao_expiry_date, '2027-04-28');
  assert.equal(defaultSerum.product_status, 'safe');

  const legacyOpened = computeProductStatus(
    {
      usage_status: 'opened',
      category: 'Serum',
      opened_date: null,
      expiry_date: '2028-01-01',
      pao_months: null,
    },
    { now: REF_NOW }
  );
  assert.equal(legacyOpened.pao_expiry_date, null);
  assert.equal(legacyOpened.effective_expiry_date, '2028-01-01');
  assert.equal(legacyOpened.product_status, 'safe');
});

test('computeProductStats: total aktif = safe+soon+expired, finished terpisah, all_total semua', () => {
  const rows = [
    { usage_status: 'unopened', category: 'Serum', expiry_date: '2028-01-01' },
    { usage_status: 'opened', category: 'Serum', opened_date: '2026-08-28', expiry_date: '2099-01-01', pao_months: 3 },
    { usage_status: 'unopened', category: 'Toner', expiry_date: '2027-01-10' },
    { usage_status: 'finished', category: 'Cleanser', expiry_date: '2099-01-01' },
    { usage_status: 'finished', category: 'Cleanser', expiry_date: '2020-01-01' },
  ];
  const stats = computeProductStats(rows, { now: REF_NOW });
  assert.deepEqual(stats, {
    total: 3,
    safe: 1,
    soon: 1,
    expired: 1,
    finished: 2,
    all_total: 5,
  });
});

test('buildRoutineProductWarning memberi peringatan tepat sesuai status', () => {
  assert.equal(buildRoutineProductWarning({ product_status: 'safe' }), null);
  assert.match(buildRoutineProductWarning({ product_status: 'finished' }), /habis/i);
  assert.match(
    buildRoutineProductWarning({ product_status: 'expired', expiry_reason: 'pao', effective_pao_months: 3 }),
    /PAO \(3 bulan/
  );
  assert.match(
    buildRoutineProductWarning({ product_status: 'expired', expiry_reason: 'shelf_life' }),
    /kedaluwarsa/
  );
  assert.match(
    buildRoutineProductWarning({ product_status: 'soon', days_remaining: 12 }),
    /12 hari/
  );
});

test('validateProductBody: pao_months & normalisasi opened_date sesuai usage_status', () => {
  const baseBody = {
    product_name: 'Serum Test',
    brand: 'Brand',
    category: 'Serum',
    expiry_date: '2028-01-01',
  };

  // opened tanpa opened_date -> otomatis hari ini.
  const autoOpened = runValidator({ ...baseBody, usage_status: 'opened', pao_months: ' 6 ' });
  assert.equal(autoOpened.nextError, undefined);
  assert.equal(autoOpened.req.validatedProduct.opened_date, todayLocalString());
  assert.equal(autoOpened.req.validatedProduct.pao_months, 6);

  // unopened dengan opened_date terisi -> dibersihkan ke null.
  const unopened = runValidator({
    ...baseBody,
    usage_status: 'unopened',
    opened_date: '2026-12-01',
    pao_months: '',
  });
  assert.equal(unopened.nextError, undefined);
  assert.equal(unopened.req.validatedProduct.opened_date, null);
  assert.equal(unopened.req.validatedProduct.pao_months, null);

  // finished tetap menyimpan opened_date historis bila diisi.
  const finished = runValidator({
    ...baseBody,
    usage_status: 'finished',
    opened_date: '2026-06-15',
  });
  assert.equal(finished.nextError, undefined);
  assert.equal(finished.req.validatedProduct.opened_date, '2026-06-15');
  assert.equal(finished.req.validatedProduct.pao_months, null);

  // Nilai tidak valid ditolak.
  for (const badPao of [0, -3, 61, 1.5, '1.5', 'abc', true, {}]) {
    const { nextError } = runValidator({ ...baseBody, usage_status: 'opened', pao_months: badPao });
    assert.equal(nextError?.statusCode, 400, `pao_months ${JSON.stringify(badPao)} harus 400`);
  }

  // Batas 1 dan 60 diterima.
  for (const okPao of [1, 60, '1', '60']) {
    const { nextError } = runValidator({ ...baseBody, pao_months: okPao });
    assert.equal(nextError, undefined);
  }
});
