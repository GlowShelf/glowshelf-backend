const test = require('node:test');
const assert = require('node:assert/strict');

process.env.DB_HOST ||= 'localhost';
process.env.DB_NAME ||= 'glowshelf';
process.env.DB_USER ||= 'glowshelf_app';
process.env.JWT_SECRET ||= 'test_secret_bukan_untuk_production';

const app = require('../src/app');
const { pool } = require('../src/config/database');
const { signToken } = require('../src/middleware/auth');
const {
  validateRoutineQuery,
  validateRoutineId,
  validateRoutineBody,
} = require('../src/validators/routine.validator');

function runValidator(fn, { query = {}, params = {}, body = {} } = {}) {
  const req = { query, params, body };
  let nextError;
  fn(req, {}, (err) => {
    nextError = err;
  });
  return { req, nextError };
}

test('validateRoutineQuery menerima AM/PM (case-insensitive) dan menolak nilai lain', () => {
  assert.equal(runValidator(validateRoutineQuery, { query: {} }).req.timeOfDayFilter, null);
  assert.equal(
    runValidator(validateRoutineQuery, { query: { time_of_day: 'am' } }).req.timeOfDayFilter,
    'AM'
  );
  assert.equal(
    runValidator(validateRoutineQuery, { query: { time_of_day: ' PM ' } }).req
      .timeOfDayFilter,
    'PM'
  );

  for (const bad of ['NOON', 'pagi', 'AM,PM']) {
    const { nextError } = runValidator(validateRoutineQuery, {
      query: { time_of_day: bad },
    });
    assert.equal(nextError.statusCode, 400);
    assert.equal(nextError.details.length, 1);
  }
});

test('validateRoutineId menerima integer positif dan menolak lainnya', () => {
  const ok = runValidator(validateRoutineId, { params: { id: '7' } });
  assert.equal(ok.nextError, undefined);
  assert.equal(ok.req.routineId, 7);

  for (const bad of ['0', '-1', 'abc', '1.5']) {
    const { nextError } = runValidator(validateRoutineId, { params: { id: bad } });
    assert.equal(nextError.statusCode, 400);
  }
});

test('validateRoutineBody memvalidasi dan menormalkan field sesuai Flutter', () => {
  const ok = runValidator(validateRoutineBody, {
    body: {
      product_id: 12,
      time_of_day: 'pm',
      step_order: 3,
      notes: '  Gunakan 2 tetes  ',
    },
  });
  assert.equal(ok.nextError, undefined);
  assert.deepEqual(ok.req.validatedRoutine, {
    product_id: 12,
    time_of_day: 'PM',
    step_order: 3,
    notes: 'Gunakan 2 tetes',
  });

  // Default step_order = 1 jika kosong, notes kosong menjadi null.
  const defaults = runValidator(validateRoutineBody, {
    body: { product_id: '5', time_of_day: 'AM', notes: '   ' },
  });
  assert.equal(defaults.nextError, undefined);
  assert.deepEqual(defaults.req.validatedRoutine, {
    product_id: 5,
    time_of_day: 'AM',
    step_order: 1,
    notes: null,
  });

  // Semua kesalahan terkumpul di details.
  const bad = runValidator(validateRoutineBody, {
    body: {
      product_id: 0,
      time_of_day: 'MALAM',
      step_order: 0,
      notes: 'a'.repeat(256),
    },
  });
  assert.equal(bad.nextError.statusCode, 400);
  assert.equal(bad.nextError.details.length, 4);

  for (const badProductId of [null, undefined, -3, 1.5, 'abc', '12.5']) {
    const { nextError } = runValidator(validateRoutineBody, {
      body: { product_id: badProductId, time_of_day: 'AM' },
    });
    assert.equal(nextError.statusCode, 400);
  }

  for (const badStep of [0, -1, 1.5, 1.2, '1.5', 'abc', 4294967296]) {
    const { nextError } = runValidator(validateRoutineBody, {
      body: { product_id: 1, time_of_day: 'AM', step_order: badStep },
    });
    assert.equal(nextError.statusCode, 400, `step_order ${badStep} harus ditolak`);
  }
});

test('CRUD Rutinitas + filter AM/PM + ownership (integrasi HTTP penuh)', async (t) => {
  const userA = { id: 9201, name: 'User A', npm: '714240001' };
  const userB = { id: 9202, name: 'User B', npm: '714240002' };
  const authA = {
    Authorization: `Bearer ${signToken({ ...userA })}`,
    'Content-Type': 'application/json',
  };
  const authB = {
    Authorization: `Bearer ${signToken({ ...userB })}`,
    'Content-Type': 'application/json',
  };

  // Data produk awal: 3 milik A, 1 milik B.
  const { addMonths, todayLocalString } = require('../src/utils/product-status');
  const today = todayLocalString();
  const products = [
    {
      id: 101,
      user_id: userA.id,
      product_name: 'Facial Wash A',
      brand: 'Brand A',
      category: 'Cleanser',
      expiry_date: '2099-12-31',
      opened_date: null,
      usage_status: 'unopened',
      pao_months: null,
      image_url: null,
    },
    {
      id: 102,
      user_id: userA.id,
      product_name: 'Serum A',
      brand: 'Brand A2',
      category: 'Serum',
      expiry_date: '2099-12-31',
      opened_date: addMonths(today, -8),
      usage_status: 'opened',
      pao_months: null,
      image_url: '/uploads/serum-a.png',
    },
    {
      id: 103,
      user_id: userA.id,
      product_name: 'Krim Habis A',
      brand: 'Brand A3',
      category: 'Moisturizer',
      expiry_date: '2099-12-31',
      opened_date: addMonths(today, -1),
      usage_status: 'finished',
      pao_months: null,
      image_url: null,
    },
    { id: 201, user_id: userB.id, product_name: 'Toner B', brand: 'Brand B', category: 'Toner', expiry_date: '2099-12-31', opened_date: null, usage_status: 'unopened', pao_months: null, image_url: null },
  ];
  let routines = [];
  let nextRoutineId = 1;

  const projectRoutine = (r) => {
    const p = products.find((prod) => prod.id === r.product_id);
    if (!p) return null;
    return {
      id: r.id,
      user_id: r.user_id,
      product_id: r.product_id,
      product_name: p.product_name,
      brand: p.brand,
      category: p.category,
      product_expiry_date: p.expiry_date,
      product_opened_date: p.opened_date,
      product_usage_status: p.usage_status,
      product_pao_months: p.pao_months,
      product_image_url: p.image_url,
      time_of_day: r.time_of_day,
      step_order: r.step_order,
      notes: r.notes,
      created_at: '2026-12-28 14:00:00',
      updated_at: '2026-12-28 14:00:00',
    };
  };

  const sortRows = (list) =>
    [...list].sort((a, b) => a.step_order - b.step_order || a.id - b.id);

  const originalExecute = pool.execute.bind(pool);
  pool.execute = async (rawSql, params = []) => {
    const sql = rawSql.replace(/\s+/g, ' ').trim();

    if (sql.startsWith('SELECT id FROM skincare_products')) {
      const found = products.filter(
        (p) => p.id === params[0] && p.user_id === params[1]
      );
      return [found.map((p) => ({ id: p.id }))];
    }

    if (sql.startsWith('SELECT') && sql.includes('FROM routines r INNER JOIN')) {
      let filtered;
      if (sql.includes('WHERE r.id = ? AND r.user_id = ?')) {
        filtered = routines.filter(
          (r) => r.id === params[0] && r.user_id === params[1]
        );
      } else if (sql.includes('WHERE r.user_id = ? AND r.time_of_day = ?')) {
        filtered = routines.filter(
          (r) => r.user_id === params[0] && r.time_of_day === params[1]
        );
      } else if (sql.includes('WHERE r.user_id = ?')) {
        filtered = routines.filter((r) => r.user_id === params[0]);
      } else {
        throw new Error('WHERE tidak dikenali: ' + sql);
      }
      const mapped = filtered.map(projectRoutine).filter(Boolean);
      return [sortRows(mapped)];
    }

    if (sql.startsWith('INSERT INTO routines')) {
      const row = {
        id: nextRoutineId++,
        user_id: params[0],
        product_id: params[1],
        time_of_day: params[2],
        step_order: params[3],
        notes: params[4],
      };
      routines.push(row);
      return [{ insertId: row.id, affectedRows: 1 }];
    }

    if (sql.startsWith('UPDATE routines')) {
      const index = routines.findIndex(
        (r) => r.id === params[4] && r.user_id === params[5]
      );
      if (index === -1) return [{ affectedRows: 0 }];
      routines[index] = {
        ...routines[index],
        product_id: params[0],
        time_of_day: params[1],
        step_order: params[2],
        notes: params[3],
      };
      return [{ affectedRows: 1 }];
    }

    if (sql.startsWith('DELETE FROM routines')) {
      const before = routines.length;
      routines = routines.filter(
        (r) => !(r.id === params[0] && r.user_id === params[1])
      );
      return [{ affectedRows: before - routines.length }];
    }

    throw new Error('Query tidak dikenali di stub routine test: ' + sql);
  };

  const server = await new Promise((resolve) => {
    const s = app.listen(0, '127.0.0.1', () => resolve(s));
  });
  const baseUrl = `http://127.0.0.1:${server.address().port}`;

  t.after(async () => {
    pool.execute = originalExecute;
    await new Promise((resolve) => server.close(resolve));
    await pool.end();
  });

  const postJson = (url, body, headers) =>
    fetch(`${baseUrl}${url}`, {
      method: 'POST',
      headers,
      body: JSON.stringify(body),
    });

  let am1Id;
  let am2Id;
  let pm1Id;

  await t.test('Semua endpoint /api/routines menolak request tanpa JWT (401)', async () => {
    const results = await Promise.all([
      fetch(`${baseUrl}/api/routines`),
      fetch(`${baseUrl}/api/routines/1`),
      postJson('/api/routines', {}, {}),
      fetch(`${baseUrl}/api/routines/1`, { method: 'PUT', body: '{}' }),
      fetch(`${baseUrl}/api/routines/1`, { method: 'DELETE' }),
    ]);
    for (const res of results) assert.equal(res.status, 401);
  });

  await t.test('POST membuat rutinitas milik user login dengan field JOIN lengkap', async () => {
    // Sengaja dibuat tidak berurutan untuk menguji ORDER BY step_order ASC.
    const r3 = await postJson(
      '/api/routines',
      { product_id: 102, time_of_day: 'AM', step_order: 3, notes: 'Langkah ketiga' },
      authA
    );
    const b3 = await r3.json();
    assert.equal(r3.status, 201, JSON.stringify(b3));
    am2Id = b3.data.routine.id;

    const r1 = await postJson(
      '/api/routines',
      { product_id: 101, time_of_day: 'AM', step_order: 1, notes: null },
      authA
    );
    const b1 = await r1.json();
    assert.equal(r1.status, 201);
    am1Id = b1.data.routine.id;

    const pm = await postJson(
      '/api/routines',
      { product_id: 102, time_of_day: 'PM', step_order: 1, notes: 'Malam 2 tetes' },
      authA
    );
    const bpm = await pm.json();
    assert.equal(pm.status, 201);
    pm1Id = bpm.data.routine.id;

    // Rutinitas milik User B pada jam AM.
    const rb = await postJson(
      '/api/routines',
      { product_id: 201, time_of_day: 'AM', step_order: 1, notes: null },
      authB
    );
    assert.equal(rb.status, 201);

    // Cek persis struktur yang dibaca Routine.fromJson di Flutter.
    assert.deepEqual(Object.keys(b1.data.routine).length >= 9, true);
    assert.equal(b1.data.routine.id, am1Id);
    assert.equal(b1.data.routine.user_id, userA.id);
    assert.equal(b1.data.routine.product_id, 101);
    assert.equal(b1.data.routine.product_name, 'Facial Wash A');
    assert.equal(b1.data.routine.brand, 'Brand A');
    assert.equal(b1.data.routine.category, 'Cleanser');
    assert.equal(b1.data.routine.time_of_day, 'AM');
    assert.equal(b1.data.routine.step_order, 1);
    assert.equal(b1.data.routine.notes, null);
    assert.equal(typeof b1.data.routine.step_order, 'number');
  });

  await t.test('POST menolak product_id milik user lain atau tidak ada', async () => {
    const beforeCount = routines.length;

    const otherUserRes = await postJson(
      '/api/routines',
      { product_id: 201, time_of_day: 'AM', step_order: 1 },
      authA
    );
    assert.equal(otherUserRes.status, 400);
    const otherBody = await otherUserRes.json();
    assert.match(otherBody.message, /Produk tidak ditemukan atau bukan milik Anda/);

    const missingRes = await postJson(
      '/api/routines',
      { product_id: 99999, time_of_day: 'AM', step_order: 1 },
      authA
    );
    assert.equal(missingRes.status, 400);

    assert.equal(routines.length, beforeCount);
  });

  await t.test('POST menolak body tidak valid dengan errors yang bisa dibaca Flutter', async () => {
    const res = await postJson(
      '/api/routines',
      { product_id: null, time_of_day: 'SIANG', step_order: 0, notes: 'x'.repeat(300) },
      authA
    );
    const body = await res.json();

    assert.equal(res.status, 400);
    assert.equal(body.success, false);
    assert.ok(Array.isArray(body.errors));
    assert.equal(body.errors.length, 4);
  });

  await t.test('GET /api/routines mengurutkan step_order ASC dan memfilter ?time_of_day', async () => {
    const allRes = await fetch(`${baseUrl}/api/routines`, { headers: authA });
    const allBody = await allRes.json();
    assert.equal(allRes.status, 200);
    assert.equal(allBody.data.routines.length, 3, 'Hanya rutinitas milik User A');
    assert.deepEqual(
      allBody.data.routines.map((r) => r.id),
      [am1Id, pm1Id, am2Id],
      'Diurutkan step_order ASC lalu id ASC'
    );

    const amRes = await fetch(`${baseUrl}/api/routines?time_of_day=AM`, {
      headers: authA,
    });
    const amBody = await amRes.json();
    assert.equal(amRes.status, 200);
    assert.deepEqual(
      amBody.data.routines.map((r) => r.id),
      [am1Id, am2Id],
      'Hanya AM milik A (bukan AM milik B), terurut step_order'
    );

    const pmRes = await fetch(`${baseUrl}/api/routines?time_of_day=pm`, {
      headers: authA,
    });
    const pmBody = await pmRes.json();
    assert.deepEqual(
      pmBody.data.routines.map((r) => r.id),
      [pm1Id]
    );

    const badFilter = await fetch(`${baseUrl}/api/routines?time_of_day=NOON`, {
      headers: authA,
    });
    assert.equal(badFilter.status, 400);
  });

  await t.test('GET /api/routines/:id mengembalikan data.routine dan menjaga kepemilikan', async () => {
    const okRes = await fetch(`${baseUrl}/api/routines/${am1Id}`, { headers: authA });
    const okBody = await okRes.json();
    assert.equal(okRes.status, 200);
    assert.equal(okBody.data.routine.id, am1Id);
    assert.equal(okBody.data.routine.product_name, 'Facial Wash A');

    const otherRes = await fetch(`${baseUrl}/api/routines/${am1Id}`, {
      headers: authB,
    });
    assert.equal(otherRes.status, 404);

    const invalidId = await fetch(`${baseUrl}/api/routines/abc`, { headers: authA });
    assert.equal(invalidId.status, 400);
  });

  await t.test('Response rutinitas menyertakan status produk efektif & peringatan PAO/Habis', async () => {
    const amRes = await fetch(`${baseUrl}/api/routines?time_of_day=AM`, { headers: authA });
    const amList = (await amRes.json()).data.routines;

    const safeStep = amList.find((r) => r.id === am1Id);
    assert.equal(safeStep.product_status, 'safe');
    assert.equal(safeStep.product_status_label, 'Aman');
    assert.equal(safeStep.product_status_warning, null);
    assert.equal(safeStep.product_usage_status, 'unopened');

    const paoStep = amList.find((r) => r.id === am2Id);
    assert.equal(paoStep.product_name, 'Serum A');
    assert.equal(paoStep.product_status, 'expired');
    assert.equal(paoStep.product_expiry_reason, 'pao');
    assert.match(paoStep.product_status_warning, /PAO/);
    assert.equal(paoStep.product_image_url, '/uploads/serum-a.png');

    // Produk Habis tetap mendapat peringatan khusus meski expiry kemasan masih lama.
    const finCreate = await postJson(
      '/api/routines',
      { product_id: 103, time_of_day: 'PM', step_order: 9, notes: null },
      authA
    );
    const finRoutine = (await finCreate.json()).data.routine;
    assert.equal(finRoutine.product_status, 'finished');
    assert.equal(finRoutine.product_status_label, 'Habis');
    assert.match(finRoutine.product_status_warning, /habis/i);

    await fetch(`${baseUrl}/api/routines/${finRoutine.id}`, {
      method: 'DELETE',
      headers: authA,
    });
  });

  await t.test('PUT memperbarui rutinitas milik sendiri dan menolak milik orang lain / produk orang lain', async () => {
    // User B mencoba edit rutinitas User A -> 404 dan data tidak berubah.
    const hijack = await fetch(`${baseUrl}/api/routines/${am1Id}`, {
      method: 'PUT',
      headers: authB,
      body: JSON.stringify({
        product_id: 201,
        time_of_day: 'PM',
        step_order: 99,
      }),
    });
    assert.equal(hijack.status, 404);

    // User A mencoba memindahkan rutinitas ke produk milik User B -> 400 dan tidak berubah.
    const foreignProduct = await fetch(`${baseUrl}/api/routines/${am1Id}`, {
      method: 'PUT',
      headers: authA,
      body: JSON.stringify({
        product_id: 201,
        time_of_day: 'PM',
        step_order: 2,
      }),
    });
    assert.equal(foreignProduct.status, 400);

    // User A update ke produk 102 yang valid.
    const okPut = await fetch(`${baseUrl}/api/routines/${am1Id}`, {
      method: 'PUT',
      headers: authA,
      body: JSON.stringify({
        product_id: 102,
        time_of_day: 'PM',
        step_order: 2,
        notes: 'Pindah ke PM',
      }),
    });
    const okBody = await okPut.json();
    assert.equal(okPut.status, 200);
    assert.equal(okBody.data.routine.product_id, 102);
    assert.equal(okBody.data.routine.product_name, 'Serum A');
    assert.equal(okBody.data.routine.category, 'Serum');
    assert.equal(okBody.data.routine.time_of_day, 'PM');
    assert.equal(okBody.data.routine.step_order, 2);
    assert.equal(okBody.data.routine.notes, 'Pindah ke PM');
  });

  await t.test('DELETE menghapus rutinitas milik sendiri saja dan menolak yang sudah tidak ada', async () => {
    const otherDelete = await fetch(`${baseUrl}/api/routines/${pm1Id}`, {
      method: 'DELETE',
      headers: authB,
    });
    assert.equal(otherDelete.status, 404);

    const delRes = await fetch(`${baseUrl}/api/routines/${pm1Id}`, {
      method: 'DELETE',
      headers: authA,
    });
    const delBody = await delRes.json();
    assert.equal(delRes.status, 200);
    assert.equal(delBody.success, true);
    assert.equal(typeof delBody.message, 'string');

    const againRes = await fetch(`${baseUrl}/api/routines/${pm1Id}`, {
      method: 'DELETE',
      headers: authA,
    });
    assert.equal(againRes.status, 404);

    const listAfter = await fetch(`${baseUrl}/api/routines?time_of_day=PM`, {
      headers: authA,
    });
    const bodyAfter = await listAfter.json();
    // Sisa PM milik A: am1Id yang tadi dipindah ke PM.
    assert.deepEqual(
      bodyAfter.data.routines.map((r) => r.id),
      [am1Id]
    );
  });
});
