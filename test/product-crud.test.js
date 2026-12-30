const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const os = require('os');
const path = require('path');

// Isolasi folder upload khusus untuk proses test ini agar tidak bentrok dengan test file lain.
process.env.UPLOAD_DIR = fs.mkdtempSync(path.join(os.tmpdir(), 'glowshelf-pcrud-test-'));

process.env.DB_HOST ||= 'localhost';
process.env.DB_NAME ||= 'glowshelf';
process.env.DB_USER ||= 'glowshelf_app';
process.env.JWT_SECRET ||= 'test_secret_bukan_untuk_production';

const app = require('../src/app');
const { pool } = require('../src/config/database');
const { todayLocalString } = require('../src/utils/product-status');
const { signToken } = require('../src/middleware/auth');
const { UPLOAD_DIR } = require('../src/middleware/upload');

const PNG_BYTES = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 1, 2, 3]);
const JPG_BYTES = Buffer.from([0xff, 0xd8, 0xff, 0xe0, 4, 5, 6, 0xff, 0xd9]);

function tokenFor(user) {
  return signToken({ id: user.id, name: user.name, npm: user.npm });
}

function localFilePath(imageUrl) {
  return path.join(UPLOAD_DIR, path.basename(imageUrl));
}

function listProductFiles() {
  return fs
    .readdirSync(UPLOAD_DIR)
    .filter((name) => name.startsWith('product_'))
    .sort();
}

function buildMultipart({ fields = {}, image } = {}) {
  const form = new FormData();
  for (const [key, value] of Object.entries(fields)) {
    // Meniru ProductService._buildMultipartData di Flutter: null -> ''.
    form.append(key, value === null || value === undefined ? '' : String(value));
  }
  if (image) {
    form.append(
      'image',
      new Blob([image.bytes], { type: image.mimeType }),
      image.filename
    );
  }
  return form;
}

async function waitForNoNewUploads(beforeFiles) {
  // Karena folder upload terisolasi per proses test, perbandingan snapshot bersifat deterministik.
  assert.deepEqual(
    listProductFiles(),
    beforeFiles,
    `Masih ada file upload yatim yang tertinggal di ${UPLOAD_DIR}`
  );
}

test('CRUD Produk + Upload Foto (integrasi HTTP penuh dengan stub pool.execute)', async (t) => {
  const userA = { id: 9101, name: 'User A', npm: '714240001' };
  const userB = { id: 9102, name: 'User B', npm: '714240002' };
  const tokenA = tokenFor(userA);
  const tokenB = tokenFor(userB);
  const authA = { Authorization: `Bearer ${tokenA}` };
  const authB = { Authorization: `Bearer ${tokenB}` };

  let fakeRows = [];
  let nextId = 1;
  let failNextInsert = false;

  // Stub pool.execute dengan tabel in-memory agar tidak mengubah database MySQL lokal.
  const originalExecute = pool.execute.bind(pool);
  pool.execute = async (rawSql, params = []) => {
    const sql = rawSql.replace(/\s+/g, ' ').trim();

    if (sql.startsWith('INSERT INTO skincare_products')) {
      if (failNextInsert) {
        failNextInsert = false;
        throw new Error('Simulasi koneksi database terputus saat INSERT');
      }
      const row = {
        id: nextId,
        user_id: params[0],
        product_name: params[1],
        brand: params[2],
        category: params[3],
        opened_date: params[4],
        expiry_date: params[5],
        usage_status: params[6],
        pao_months: params[7],
        notes: params[8],
        image_url: params[9],
        created_at: '2026-12-28 13:00:00',
        updated_at: '2026-12-28 13:00:00',
      };
      nextId += 1;
      fakeRows.push(row);
      return [{ insertId: row.id, affectedRows: 1 }];
    }

    if (sql.startsWith('UPDATE skincare_products')) {
      const id = params[9];
      const userId = params[10];
      const index = fakeRows.findIndex((r) => r.id === id && r.user_id === userId);
      if (index === -1) return [{ affectedRows: 0 }];
      fakeRows[index] = {
        ...fakeRows[index],
        product_name: params[0],
        brand: params[1],
        category: params[2],
        opened_date: params[3],
        expiry_date: params[4],
        usage_status: params[5],
        pao_months: params[6],
        notes: params[7],
        image_url: params[8],
      };
      return [{ affectedRows: 1 }];
    }

    if (sql.startsWith('DELETE FROM skincare_products')) {
      const id = params[0];
      const userId = params[1];
      const beforeLength = fakeRows.length;
      fakeRows = fakeRows.filter((r) => !(r.id === id && r.user_id === userId));
      return [{ affectedRows: beforeLength - fakeRows.length }];
    }

    if (sql.startsWith('SELECT') && sql.includes('WHERE id = ? AND user_id = ?')) {
      const id = params[0];
      const userId = params[1];
      return [fakeRows.filter((r) => r.id === id && r.user_id === userId)];
    }

    if (sql.startsWith('SELECT') && sql.includes('WHERE user_id = ?')) {
      return [fakeRows.filter((r) => r.user_id === params[0])];
    }

    throw new Error(`Query tidak dikenali di stub test: ${sql}`);
  };

  const server = await new Promise((resolve) => {
    const s = app.listen(0, '127.0.0.1', () => resolve(s));
  });
  const { port } = server.address();
  const baseUrl = `http://127.0.0.1:${port}`;

  t.after(async () => {
    pool.execute = originalExecute;
    await new Promise((resolve) => server.close(resolve));
    await pool.end();
    // Hapus seluruh folder temporary test beserta semua file di dalamnya.
    fs.rmSync(UPLOAD_DIR, { recursive: true, force: true });
  });

  const validFields = {
    product_name: 'Niacinamide Serum',
    brand: 'The Ordinary',
    category: 'Serum',
    opened_date: '2026-12-01',
    expiry_date: '2027-12-01',
    usage_status: 'opened',
    notes: 'Pakai malam hari',
  };

  const track = (imageUrl) => localFilePath(imageUrl);

  await t.test('POST tanpa JWT dengan multipart ditolak 401 dan file tidak ditulis ke disk', async () => {
    const before = listProductFiles();
    const res = await fetch(`${baseUrl}/api/products`, {
      method: 'POST',
      body: buildMultipart({
        fields: validFields,
        image: { bytes: PNG_BYTES, mimeType: 'image/png', filename: 'serum.png' },
      }),
    });

    assert.equal(res.status, 401);
    assert.deepEqual(listProductFiles(), before);
  });

  let productWithPhotoId;
  let firstImageUrl;
  let secondImageUrl;

  await t.test('POST multipart dengan foto PNG (field null menjadi "") menyimpan image_url dan menormalkan tanggal dibuka', async () => {
    const res = await fetch(`${baseUrl}/api/products`, {
      method: 'POST',
      headers: authA,
      body: buildMultipart({
        fields: {
          ...validFields,
          opened_date: '',
          notes: null,
        },
        image: { bytes: PNG_BYTES, mimeType: 'image/png', filename: 'serum.png' },
      }),
    });
    const body = await res.json();

    assert.equal(res.status, 201, JSON.stringify(body));
    assert.equal(body.success, true);
    assert.equal(body.data.product.product_name, 'Niacinamide Serum');
    assert.equal(body.data.product.user_id, userA.id);
    assert.equal(body.data.product.opened_date, todayLocalString());
    assert.equal(body.data.product.notes, null);
    assert.match(body.data.product.image_url, /^\/uploads\/product_.+\.png$/);

    productWithPhotoId = body.data.product.id;
    firstImageUrl = body.data.product.image_url;
    track(firstImageUrl);

    assert.equal(fs.existsSync(localFilePath(firstImageUrl)), true);
    assert.deepEqual(fs.readFileSync(localFilePath(firstImageUrl)), PNG_BYTES);

    // File bisa diambil publik lewat static /uploads (tanpa header JWT, seperti Image.network).
    const imgRes = await fetch(`${baseUrl}${firstImageUrl}`);
    assert.equal(imgRes.status, 200);
    assert.deepEqual(Buffer.from(await imgRes.arrayBuffer()), PNG_BYTES);
  });

  await t.test('POST multipart tanpa foto tetap berhasil dengan image_url null', async () => {
    const res = await fetch(`${baseUrl}/api/products`, {
      method: 'POST',
      headers: authA,
      body: buildMultipart({ fields: { ...validFields, product_name: 'Tanpa Foto' } }),
    });
    const body = await res.json();

    assert.equal(res.status, 201);
    assert.equal(body.data.product.image_url, null);
  });

  await t.test('GET /api/products dan GET /api/products/:id mengembalikan image_url', async () => {
    const listRes = await fetch(`${baseUrl}/api/products`, { headers: authA });
    const listBody = await listRes.json();
    assert.equal(listRes.status, 200);
    assert.equal(listBody.data.products.length, 2);
    assert.ok(
      listBody.data.products.some((p) => p.image_url === firstImageUrl)
    );

    const detailRes = await fetch(`${baseUrl}/api/products/${productWithPhotoId}`, {
      headers: authA,
    });
    const detailBody = await detailRes.json();
    assert.equal(detailRes.status, 200);
    assert.equal(detailBody.data.product.image_url, firstImageUrl);
  });

  await t.test('PUT tanpa file baru (JSON dan multipart) mempertahankan foto lama', async () => {
    const jsonRes = await fetch(`${baseUrl}/api/products/${productWithPhotoId}`, {
      method: 'PUT',
      headers: { ...authA, 'Content-Type': 'application/json' },
      body: JSON.stringify({ ...validFields, product_name: 'Judul JSON Baru' }),
    });
    const jsonBody = await jsonRes.json();

    assert.equal(jsonRes.status, 200);
    assert.equal(jsonBody.data.product.product_name, 'Judul JSON Baru');
    assert.equal(jsonBody.data.product.image_url, firstImageUrl);

    const multipartRes = await fetch(`${baseUrl}/api/products/${productWithPhotoId}`, {
      method: 'PUT',
      headers: authA,
      body: buildMultipart({
        fields: { ...validFields, product_name: 'Judul Multipart Baru', notes: null },
      }),
    });
    const multipartBody = await multipartRes.json();

    assert.equal(multipartRes.status, 200);
    assert.equal(multipartBody.data.product.product_name, 'Judul Multipart Baru');
    assert.equal(multipartBody.data.product.image_url, firstImageUrl);
    assert.equal(fs.existsSync(localFilePath(firstImageUrl)), true);
  });

  await t.test('PUT dengan foto baru mengganti image_url dan menghapus file foto lama', async () => {
    const res = await fetch(`${baseUrl}/api/products/${productWithPhotoId}`, {
      method: 'PUT',
      headers: authA,
      body: buildMultipart({
        fields: validFields,
        image: { bytes: JPG_BYTES, mimeType: 'image/jpeg', filename: 'foto-baru.jpg' },
      }),
    });
    const body = await res.json();

    assert.equal(res.status, 200, JSON.stringify(body));
    secondImageUrl = body.data.product.image_url;
    track(secondImageUrl);

    assert.notEqual(secondImageUrl, firstImageUrl);
    assert.match(secondImageUrl, /\.jpg$/);
    assert.equal(fs.existsSync(localFilePath(secondImageUrl)), true);
    assert.deepEqual(fs.readFileSync(localFilePath(secondImageUrl)), JPG_BYTES);
    assert.equal(fs.existsSync(localFilePath(firstImageUrl)), false, 'File lama harus terhapus');
  });

  await t.test('POST multipart dengan field tidak valid (400) menghapus file yang sempat terupload', async () => {
    const before = listProductFiles();
    const res = await fetch(`${baseUrl}/api/products`, {
      method: 'POST',
      headers: authA,
      body: buildMultipart({
        fields: { ...validFields, expiry_date: '2026-02-30' },
        image: { bytes: PNG_BYTES, mimeType: 'image/png', filename: 'orphan.png' },
      }),
    });
    const body = await res.json();

    assert.equal(res.status, 400);
    assert.equal(body.success, false);
    assert.equal(Array.isArray(body.errors), true);
    assert.equal(body.errors.length, 1);
    await waitForNoNewUploads(before);
  });

  await t.test('POST multipart dengan GIF atau file > 2 MB ditolak tanpa mengubah DB', async () => {
    const beforeCount = fakeRows.length;
    const before = listProductFiles();

    const gifRes = await fetch(`${baseUrl}/api/products`, {
      method: 'POST',
      headers: authA,
      body: buildMultipart({
        fields: validFields,
        image: { bytes: Buffer.from('GIF89a'), mimeType: 'image/gif', filename: 'a.gif' },
      }),
    });
    assert.equal(gifRes.status, 400);

    const bigRes = await fetch(`${baseUrl}/api/products`, {
      method: 'POST',
      headers: authA,
      body: buildMultipart({
        fields: validFields,
        image: {
          bytes: Buffer.alloc(2 * 1024 * 1024 + 10),
          mimeType: 'image/png',
          filename: 'besar.png',
        },
      }),
    });
    assert.equal(bigRes.status, 413);

    assert.equal(fakeRows.length, beforeCount);
    await waitForNoNewUploads(before);
  });

  await t.test('Jika INSERT database gagal, file yang baru diupload dibersihkan', async () => {
    failNextInsert = true;
    const before = listProductFiles();
    const beforeCount = fakeRows.length;

    const res = await fetch(`${baseUrl}/api/products`, {
      method: 'POST',
      headers: authA,
      body: buildMultipart({
        fields: validFields,
        image: { bytes: JPG_BYTES, mimeType: 'image/jpeg', filename: 'gagal-db.jpg' },
      }),
    });
    const body = await res.json();

    assert.equal(res.status, 500);
    assert.equal(body.success, false);
    assert.equal(fakeRows.length, beforeCount);
    assert.equal(listProductFiles().filter((f) => !before.includes(f)).length, 0);
  });

  await t.test('Kepemilikan: User B tidak bisa lihat, edit (dengan foto), atau hapus produk User A', async () => {
    const beforeOldPhoto = localFilePath(secondImageUrl);
    assert.equal(fs.existsSync(beforeOldPhoto), true);

    const getRes = await fetch(`${baseUrl}/api/products/${productWithPhotoId}`, {
      headers: authB,
    });
    assert.equal(getRes.status, 404);

    const before = listProductFiles();
    const putRes = await fetch(`${baseUrl}/api/products/${productWithPhotoId}`, {
      method: 'PUT',
      headers: authB,
      body: buildMultipart({
        fields: { ...validFields, product_name: 'Milik User B' },
        image: { bytes: JPG_BYTES, mimeType: 'image/jpeg', filename: 'ambil-alih.jpg' },
      }),
    });
    assert.equal(putRes.status, 404);
    await waitForNoNewUploads(before);

    const delRes = await fetch(`${baseUrl}/api/products/${productWithPhotoId}`, {
      method: 'DELETE',
      headers: authB,
    });
    assert.equal(delRes.status, 404);

    // Data dan foto User A harus tetap utuh.
    assert.equal(fs.existsSync(beforeOldPhoto), true);
    const detailA = await fetch(`${baseUrl}/api/products/${productWithPhotoId}`, {
      headers: authA,
    });
    const detailBodyA = await detailA.json();
    assert.equal(detailA.status, 200);
    assert.equal(detailBodyA.data.product.image_url, secondImageUrl);
    assert.notEqual(detailBodyA.data.product.product_name, 'Milik User B');
  });

  await t.test('PUT ke ID yang tidak ada menghapus file yang baru diupload', async () => {
    const before = listProductFiles();
    const res = await fetch(`${baseUrl}/api/products/999999`, {
      method: 'PUT',
      headers: authA,
      body: buildMultipart({
        fields: validFields,
        image: { bytes: JPG_BYTES, mimeType: 'image/jpeg', filename: 'id-tidak-ada.jpg' },
      }),
    });
    assert.equal(res.status, 404);
    await waitForNoNewUploads(before);
  });

  await t.test('Status Efektif + PAO + aksi status pada CRUD dan stats', async (t2) => {
    const { todayLocalString, addMonths } = require('../src/utils/product-status');
    const today = todayLocalString();
    const createdIds = [];

    const postJsonProduct = async (body) => {
      const res = await fetch(`${baseUrl}/api/products`, {
        method: 'POST',
        headers: { ...authA, 'Content-Type': 'application/json' },
        body: JSON.stringify(body),
      });
      const json = await res.json();
      assert.equal(res.status, 201, JSON.stringify(json));
      createdIds.push(json.data.product.id);
      return json.data.product;
    };

    await t2.test('POST opened tanpa opened_date mengisi tanggal hari ini; PAO string dinormalkan', async () => {
      const p = await postJsonProduct({
        product_name: 'Vitamin C Serum',
        brand: 'TestBrand',
        category: 'Serum',
        expiry_date: '2099-12-31',
        usage_status: 'opened',
        pao_months: '3',
      });
      assert.equal(p.usage_status, 'opened');
      assert.equal(p.opened_date, today);
      assert.equal(p.pao_months, 3);
      assert.equal(p.effective_pao_months, 3);
      assert.equal(p.product_status, 'safe');
      assert.equal(p.expiry_reason, 'pao');
    });

    await t2.test('Produk Habis ber-expiry jauh tidak dihitung Aman maupun total aktif', async () => {
      const beforeRes = await fetch(`${baseUrl}/api/products/stats`, { headers: authA });
      const before = (await beforeRes.json()).data;

      const finishedProduct = await postJsonProduct({
        product_name: 'Moisturizer Habis',
        brand: 'TestBrand',
        category: 'Moisturizer',
        expiry_date: '2099-12-31',
        usage_status: 'finished',
      });
      assert.equal(finishedProduct.product_status, 'finished');
      assert.equal(finishedProduct.status_label, 'Habis');
      assert.equal(finishedProduct.expiry_reason, 'usage_finished');

      const afterRes = await fetch(`${baseUrl}/api/products/stats`, { headers: authA });
      const after = (await afterRes.json()).data;
      assert.equal(after.finished, before.finished + 1);
      assert.equal(after.safe, before.safe);
      assert.equal(after.total, before.total);
      assert.equal(after.all_total, before.all_total + 1);
      assert.equal(after.total, after.safe + after.soon + after.expired);
    });

    await t2.test('PAO membuat produk dengan expiry kemasan 2099 menjadi Expired di detail & stats', async () => {
      const paoExpired = await postJsonProduct({
        product_name: 'Serum Oksidasi',
        brand: 'TestBrand',
        category: 'Serum',
        opened_date: addMonths(today, -4),
        expiry_date: '2099-12-31',
        usage_status: 'opened',
        // pao_months dikosongkan -> default Serum 6 bulan; pakai 3 bulan lewat update di bawah.
      });
      assert.equal(paoExpired.effective_pao_months, 6);
      assert.equal(paoExpired.product_status, 'safe');

      const putRes = await fetch(`${baseUrl}/api/products/${paoExpired.id}`, {
        method: 'PUT',
        headers: { ...authA, 'Content-Type': 'application/json' },
        body: JSON.stringify({
          product_name: 'Serum Oksidasi',
          brand: 'TestBrand',
          category: 'Serum',
          opened_date: addMonths(today, -4),
          expiry_date: '2099-12-31',
          usage_status: 'opened',
          pao_months: 3,
        }),
      });
      const updated = (await putRes.json()).data.product;
      assert.equal(updated.product_status, 'expired');
      assert.equal(updated.expiry_reason, 'pao');
      assert.ok(updated.days_remaining < 0);

      const stats = (await (await fetch(`${baseUrl}/api/products/stats`, { headers: authA })).json()).data;
      assert.ok(stats.expired >= 1);
    });

    await t2.test('PAO invalid (0, 61, desimal) ditolak 400 tanpa menambah data', async () => {
      for (const badPao of [0, 61, 2.5, '2.5', 'abc', true]) {
        const res = await fetch(`${baseUrl}/api/products`, {
          method: 'POST',
          headers: { ...authA, 'Content-Type': 'application/json' },
          body: JSON.stringify({
            product_name: 'Invalid PAO',
            brand: 'TestBrand',
            category: 'Serum',
            expiry_date: '2099-12-31',
            usage_status: 'opened',
            pao_months: badPao,
          }),
        });
        assert.equal(res.status, 400, `pao_months ${JSON.stringify(badPao)} harus 400`);
      }
    });

    // Bersihkan produk yang dibuat khusus di blok subtest ini agar subtest berikutnya tetap deterministik.
    for (const id of createdIds) {
      await fetch(`${baseUrl}/api/products/${id}`, { method: 'DELETE', headers: authA });
    }
  });

  await t.test('DELETE oleh pemilik menghapus baris database dan file foto di disk', async () => {
    const res = await fetch(`${baseUrl}/api/products/${productWithPhotoId}`, {
      method: 'DELETE',
      headers: authA,
    });
    const body = await res.json();

    assert.equal(res.status, 200);
    assert.equal(body.success, true);
    assert.equal(fs.existsSync(localFilePath(secondImageUrl)), false);

    const getRes = await fetch(`${baseUrl}/api/products/${productWithPhotoId}`, {
      headers: authA,
    });
    assert.equal(getRes.status, 404);
  });
});
