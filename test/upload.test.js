const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const os = require('os');
const path = require('path');
const express = require('express');

// Isolasi folder upload khusus untuk proses test ini agar tidak bentrok dengan test file lain.
process.env.UPLOAD_DIR = fs.mkdtempSync(path.join(os.tmpdir(), 'glowshelf-upl-test-'));

process.env.DB_HOST ||= 'localhost';
process.env.DB_NAME ||= 'glowshelf';
process.env.DB_USER ||= 'glowshelf_app';
process.env.JWT_SECRET ||= 'test_secret_bukan_untuk_production';

const {
  UPLOAD_DIR,
  MAX_FILE_SIZE,
  uploadProductImage,
} = require('../src/middleware/upload');
const { errorHandler } = require('../src/middleware/errorHandler');

function startTestServer() {
  const app = express();

  // Sama persis dengan app.js agar terbukti limit JSON 1mb tidak menghalangi multipart.
  app.use(express.json({ limit: '1mb' }));
  app.use('/uploads', express.static(UPLOAD_DIR));

  app.post('/test-upload', uploadProductImage, (req, res) => {
    res.status(201).json({
      success: true,
      file: req.file
        ? {
            filename: req.file.filename,
            image_url: `/uploads/${req.file.filename}`,
            size: req.file.size,
            mimetype: req.file.mimetype,
          }
        : null,
    });
  });

  app.use(errorHandler);

  return new Promise((resolve) => {
    const server = app.listen(0, '127.0.0.1', () => {
      const { port } = server.address();
      resolve({ server, baseUrl: `http://127.0.0.1:${port}` });
    });
  });
}

test('Middleware upload foto produk (Multer)', async (t) => {
  const { server, baseUrl } = await startTestServer();

  t.after(async () => {
    await new Promise((resolve) => server.close(resolve));
    fs.rmSync(UPLOAD_DIR, { recursive: true, force: true });
  });

  const trackUploaded = (imageUrl) => path.join(UPLOAD_DIR, path.basename(imageUrl));

  await t.test('menerima JPG (termasuk ekstensi huruf besar) dan bisa diakses di /uploads', async () => {
    const jpgBytes = Buffer.from([0xff, 0xd8, 0xff, 0xd9]);
    const form = new FormData();
    form.append('image', new Blob([jpgBytes], { type: 'image/jpeg' }), 'Serum.JPG');

    const res = await fetch(`${baseUrl}/test-upload`, { method: 'POST', body: form });
    const body = await res.json();

    assert.equal(res.status, 201);
    assert.equal(body.success, true);
    assert.ok(body.file.filename.endsWith('.jpg'));
    assert.equal(body.file.image_url, `/uploads/${body.file.filename}`);
    assert.equal(body.file.mimetype, 'image/jpeg');

    const savedPath = trackUploaded(body.file.image_url);
    assert.equal(fs.existsSync(savedPath), true);

    // Verifikasi static route /uploads menyajikan file yang persis sama.
    const staticRes = await fetch(`${baseUrl}${body.file.image_url}`);
    assert.equal(staticRes.status, 200);
    assert.equal(staticRes.headers.get('content-type'), 'image/jpeg');
    const downloaded = Buffer.from(await staticRes.arrayBuffer());
    assert.deepEqual(downloaded, jpgBytes);
  });

  await t.test('menerima PNG 1,5 MB walau limit JSON hanya 1 MB (foto sampai 2 MB tetap bisa)', async () => {
    const pngSize = Math.floor(1.5 * 1024 * 1024);
    const form = new FormData();
    form.append(
      'image',
      new Blob([Buffer.alloc(pngSize, 1)], { type: 'image/png' }),
      'toner.png'
    );

    const res = await fetch(`${baseUrl}/test-upload`, { method: 'POST', body: form });
    const body = await res.json();

    assert.equal(res.status, 201);
    assert.equal(body.file.size, pngSize);
    assert.ok(body.file.filename.endsWith('.png'));

    trackUploaded(body.file.image_url);
  });

  await t.test('menerima request tanpa file foto karena foto produk bersifat opsional', async () => {
    const res = await fetch(`${baseUrl}/test-upload`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ product_name: 'Produk Tanpa Foto' }),
    });
    const body = await res.json();

    assert.equal(res.status, 201);
    assert.equal(body.file, null);
  });

  await t.test('menolak format selain JPG/JPEG/PNG/WEBP dengan status 400 tanpa menyimpan file', async () => {
    const before = fs.readdirSync(UPLOAD_DIR).sort();

    const gifForm = new FormData();
    gifForm.append('image', new Blob(['GIF89a'], { type: 'image/gif' }), 'gerak.gif');
    const gifRes = await fetch(`${baseUrl}/test-upload`, { method: 'POST', body: gifForm });
    const gifBody = await gifRes.json();

    assert.equal(gifRes.status, 400);
    assert.equal(gifBody.success, false);
    assert.match(gifBody.message, /Format foto tidak didukung/);

    // Mimetype palsu (dikirim image/png tapi ekstensi .exe) juga harus ditolak.
    const fakeForm = new FormData();
    fakeForm.append('image', new Blob(['MZ'], { type: 'image/png' }), 'virus.exe');
    const fakeRes = await fetch(`${baseUrl}/test-upload`, { method: 'POST', body: fakeForm });
    assert.equal(fakeRes.status, 400);

    assert.deepEqual(fs.readdirSync(UPLOAD_DIR).sort(), before);
  });

  await t.test('menolak file lebih dari 2 MB dengan status 413 dan membersihkan file parsial', async () => {
    const before = fs.readdirSync(UPLOAD_DIR).sort();

    const bigForm = new FormData();
    bigForm.append(
      'image',
      new Blob([Buffer.alloc(MAX_FILE_SIZE + 1, 2)], { type: 'image/png' }),
      'besar.png'
    );

    const res = await fetch(`${baseUrl}/test-upload`, { method: 'POST', body: bigForm });
    const body = await res.json();

    assert.equal(res.status, 413);
    assert.equal(body.success, false);
    assert.equal(body.message, 'Ukuran foto maksimal 2 MB');
    assert.deepEqual(fs.readdirSync(UPLOAD_DIR).sort(), before);
  });

  await t.test('menolak field file selain key "image" dengan status 400', async () => {
    const form = new FormData();
    form.append('foto', new Blob([Buffer.from([0xff, 0xd8, 0xff])], { type: 'image/jpeg' }), 'a.jpg');

    const res = await fetch(`${baseUrl}/test-upload`, { method: 'POST', body: form });
    const body = await res.json();

    assert.equal(res.status, 400);
    assert.equal(body.success, false);
    assert.match(body.message, /"image"/);
  });
});
