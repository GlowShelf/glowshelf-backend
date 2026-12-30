# GlowShelf Backend

REST API untuk aplikasi **GlowShelf** — pelacak produk skincare, masa kedaluwarsa, **upload foto produk**, dan **Routine Planner (Pagi AM / Malam PM)**.

## Teknologi

- **Runtime & Framework**: Node.js (`>=18`), Express `^5`
- **Database**: MySQL / MariaDB (`mysql2` promise pool)
- **Autentikasi**: JWT (`jsonwebtoken`) dengan header `Authorization: Bearer <token>`
- **Upload Foto**: Multer (`diskStorage`) + static file Express
- **Keamanan lain**: `bcrypt` (hash password), `cors`, rate limit khusus endpoint login

---

## Struktur Folder Utama

```text
glowshelf-backend/
├── database/
│   ├── schema.sql                # Skema tabel lengkap (users, skincare_products, routines)
│   ├── seed.sql                  # Akun & produk demo (KHUSUS LOKAL, jangan di production)
│   └── migration_progress2.sql   # Migrasi aman untuk DB lama (tambah image_url & tabel routines)
├── src/
│   ├── app.js                    # Konfigurasi Express, middleware, mounting routes
│   ├── server.js                 # Entry point: cek koneksi DB lalu listen PORT
│   ├── config/                   # env.js (validasi env) & database.js (pool MySQL)
│   ├── controllers/              # auth, product, routine
│   ├── middleware/               # auth (JWT), upload (Multer), rateLimiter, errorHandler
│   ├── routes/                   # auth, product, routine
│   ├── utils/                    # ApiError, asyncHandler
│   └── validators/               # auth, product, routine
├── test/                         # Test otomatis node:test (unit + integrasi HTTP)
└── uploads/                      # Folder penyimpanan foto produk (isi di-ignore Git)
```

---

## 1. Instalasi & Konfigurasi Lokal

### Prasyarat
- Node.js versi 18 atau lebih baru (`node -v`)
- MySQL / MariaDB berjalan (misalnya **MySQL XAMPP** yang sudah di-Start di XAMPP Control Panel)

### Langkah

1. Install dependency:
   ```bash
   npm install
   ```

2. Buat file `.env` dari contoh:
   ```bash
   copy .env.example .env
   ```
   (Di bash/Linux/macOS gunakan `cp .env.example .env`.) Sesuaikan nilainya dengan MySQL lokal, misalnya XAMPP default:
   ```dotenv
   PORT=3000
   NODE_ENV=development
   DB_HOST=127.0.0.1
   DB_PORT=3306
   DB_NAME=glowshelf
   DB_USER=root
   DB_PASSWORD=
   DB_SSL=false
   JWT_SECRET=ganti_dengan_string_acak_yang_panjang_minimal_32_karakter
   JWT_EXPIRES_IN=1d
   CORS_ORIGIN=*
   ```

### Variabel Lingkungan (`.env`)

| Variabel | Wajib | Default | Keterangan |
|---|---|---|---|
| `PORT` | Tidak | `3000` | Port HTTP server (di Railway diisi otomatis oleh platform) |
| `NODE_ENV` | Tidak | `development` | `development` / `production` |
| `DB_HOST` | Ya | — | Host MySQL (lokal: `127.0.0.1`) |
| `DB_PORT` | Tidak | `3306` | Port MySQL |
| `DB_NAME` | Ya | — | Nama database (contoh: `glowshelf`) |
| `DB_USER` | Ya | — | Username MySQL |
| `DB_PASSWORD` | Tidak | `""` (kosong) | Password MySQL (XAMPP root default kosong) |
| `DB_SSL` | Tidak | `false` | Isi `true` hanya jika server DB mewajibkan TLS |
| `JWT_SECRET` | Ya | — | Secret JWT (panjang & acak di production) |
| `JWT_EXPIRES_IN` | Tidak | `1d` | Masa berlaku token (contoh: `1d`, `12h`) |
| `CORS_ORIGIN` | Tidak | `*` | Origin yang diizinkan, pisahkan dengan koma |
| `UPLOAD_DIR` | Tidak | `<root-backend>/uploads` | Path folder penyimpanan foto upload (berguna untuk mount path Railway Volume) |

> **Catatan:** Server akan menolak start dan menampilkan pesan error jika `DB_HOST`, `DB_NAME`, `DB_USER`, atau `JWT_SECRET` belum diisi. File `.env` sudah di-ignore Git — jangan pernah commit `.env`.

---

## 2. Setup Database

Buat database terlebih dahulu (lewat phpMyAdmin atau MySQL CLI):
```sql
CREATE DATABASE IF NOT EXISTS glowshelf
  CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;
```

### A. Database baru (belum punya tabel apa pun)
Jalankan `schema.sql` (sudah memuat `pao_months`, `image_url`, `category VARCHAR(50)`, dan tabel `routines` versi lengkap), lalu opsional `seed.sql` untuk data lokal:
```bash
# Contoh XAMPP Windows (dari root glowshelf-backend):
C:\xampp\mysql\bin\mysql.exe -u root glowshelf < database/schema.sql
C:\xampp\mysql\bin\mysql.exe -u root glowshelf < database/seed.sql
```
Atau jalankan SQL di dalam `database/schema.sql` lewat phpMyAdmin / MySQL Workbench.

`seed.sql` membuat 2 akun demo lokal (hanya untuk pengembangan, **jangan import ke production**):
- `anggota1@glowshelf.test` — password `password123`
- `anggota2@glowshelf.test` — password `password456`

> Perhatian: `seed.sql` memakai `ON DUPLICATE KEY UPDATE` pada akun demo, sehingga menjalankannya ulang akan mengembalikan `name` dan `npm` akun tersebut ke nilai awal di file seed.

### B. Database lama yang sudah berisi data (migrasi Progress 2)
Gunakan file `database/migration_progress2.sql` — **aman dijalankan berulang kali (idempoten) dan tidak menghapus data**, kompatibel dengan MariaDB (XAMPP) maupun MySQL 8:
```bash
C:\xampp\mysql\bin\mysql.exe -u root --default-character-set=utf8mb4 < database/migration_progress2.sql
```
File ini melakukan:
1. Memilih database aktif (fallback `glowshelf` bila belum ada database dipilih; di Railway cukup sertakan `$MYSQLDATABASE` saat menjalankan `mysql`).
2. Menambahkan kolom `image_url VARCHAR(255) NULL` ke `skincare_products` jika belum ada.
3. Membuat tabel `routines` (lengkap dengan `notes`, foreign key `ON DELETE CASCADE` ke `users` dan `skincare_products`) jika belum ada.
4. Menambahkan kolom `notes VARCHAR(255) NULL` ke tabel `routines` yang sudah terlanjur dibuat tanpa kolom `notes`.
5. Menambahkan kolom `pao_months INT NULL` ke `skincare_products` jika belum ada.
6. Mengubah `skincare_products.category` dari `ENUM` menjadi `VARCHAR(50) NOT NULL` agar kategori custom ("Lainnya...") bisa tersimpan.

### Struktur Tabel Utama
- **`users`**: `id BIGINT UNSIGNED PK`, `name`, `npm`, `email UNIQUE`, `password_hash`, `created_at`, `updated_at`.
- **`skincare_products`**: `id BIGINT UNSIGNED PK`, `user_id FK -> users(id)`, `product_name`, `brand`, `category VARCHAR(50)`, `opened_date DATE NULL`, `expiry_date DATE`, `usage_status ENUM('unopened','opened','finished')`, `pao_months INT NULL`, `notes TEXT NULL`, `image_url VARCHAR(255) NULL`, `created_at`, `updated_at`.
- **`routines`**: `id BIGINT UNSIGNED PK`, `user_id BIGINT UNSIGNED NOT NULL`, `product_id BIGINT UNSIGNED NOT NULL`, `time_of_day ENUM('AM','PM') NOT NULL`, `step_order INT UNSIGNED NOT NULL DEFAULT 1`, `notes VARCHAR(255) NULL`, `created_at`, `updated_at`.
  - FK `user_id -> users(id) ON DELETE CASCADE`
  - FK `product_id -> skincare_products(id) ON DELETE CASCADE` (menghapus produk otomatis menghapus rutinitas terkait)

---

## 3. Menjalankan Server & Test

```bash
# Mode development (auto-restart pakai nodemon)
npm run dev

# Mode production / biasa
npm start

# Menjalankan seluruh test otomatis (unit test + integrasi HTTP Multer/Produk/Rutinitas)
npm test
```

Health check:
- `GET http://localhost:3000/api/health` → `{ "success": true, "message": "GlowShelf API siap", "timestamp": "..." }`

---

## 4. Dokumentasi Endpoint API

Base URL lokal: `http://localhost:3000/api`

### Format Response Umum
- **Sukses**: `{ "success": true, "message": "...", "data": { ... } }` (pada `GET` list berisi `{ products: [...] }` atau `{ routines: [...] }`).
- **Error**:
  ```json
  {
    "success": false,
    "message": "Pesan kesalahan utama",
    "errors": ["Detail error 1", "Detail error 2"]
  }
  ```
  (`errors` hanya muncul pada error validasi yang memiliki daftar detail.)
- Endpoint bertanda 🔒 mewajibkan header: `Authorization: Bearer <token>`.

---

### A. Autentikasi (`/api/auth`)

#### 1. Login — `POST /api/auth/login`
Memiliki rate limit maksimal **10 percobaan per 15 menit per IP** (kelebihan → `429`).

Body JSON:
```json
{
  "email": "anggota1@glowshelf.test",
  "password": "password123"
}
```

Response `200`:
```json
{
  "success": true,
  "message": "Login berhasil",
  "data": {
    "token": "eyJhbGciOi...",
    "user": {
      "id": 1,
      "name": "Anggota Satu",
      "npm": "714240003",
      "email": "anggota1@glowshelf.test"
    }
  }
}
```
Error `401` jika email/password salah. *(Tidak ada endpoint register publik; akun dibuat via database/seed.)*

#### 2. Profil Saya — `GET /api/auth/me` 🔒
Response `200`:
```json
{
  "success": true,
  "data": {
    "user": { "id": 1, "name": "Anggota Satu", "npm": "714240003", "email": "anggota1@glowshelf.test", "created_at": "..." }
  }
}
```

#### 3. Logout — `POST /api/auth/logout` 🔒
JWT bersifat stateless; server merespons `204 No Content` dan client menghapus token di penyimpanan lokal.

---

### B. Produk Skincare (`/api/products`) — Semua 🔒

Semua produk selalu difilter berdasarkan `user_id` pemilik dari JWT. Produk milik user lain dianggap `404`.

Kategori valid: `Cleanser`, `Toner`, `Serum`, `Moisturizer`, `Sunscreen`, `Mask`.
`usage_status` valid: `unopened` (default jika kosong), `opened`, `finished`.

| Method | Endpoint | Keterangan |
|---|---|---|
| `GET` | `/api/products?search=...&category=...` | Daftar produk milik user, urut `expiry_date ASC, id DESC` → `data.products` |
| `GET` | `/api/products/stats` | Ringkasan dashboard → `data: { total, safe, soon, expired }` (`soon` = kedaluwarsa dalam 0–30 hari, `expired` = sudah lewat) |
| `GET` | `/api/products/:id` | Detail produk → `data.product` |
| `POST` | `/api/products` | Tambah produk (JSON atau multipart) → `201 data.product` |
| `PUT` | `/api/products/:id` | Edit produk (JSON atau multipart) → `200 data.product` |
| `DELETE` | `/api/products/:id` | Hapus produk beserta file fotonya di disk → `200` |

#### Field Body Produk
- `product_name` (wajib, maks 150 karakter)
- `brand` (wajib, maks 100 karakter)
- `category` (wajib, salah satu kategori valid)
- `expiry_date` (wajib, format `YYYY-MM-DD` yang valid)
- `opened_date` (opsional, `YYYY-MM-DD` atau kosong/`""`/`null` → disimpan `NULL`)
- `usage_status` (opsional, default `unopened`)
- `notes` (opsional, string maks 2000 karakter atau `null`)
- `image` (**field file** pada `multipart/form-data`, opsional) — `image_url` tidak bisa diatur langsung lewat body.

#### Aturan Upload Foto Produk
- Key/field file **wajib** bernama **`image`** (maksimal 1 file). Key file lain → `400`.
- Format yang diterima hanya **JPG, JPEG, PNG, WEBP** (dicek dari MIME type maupun ekstensi). GIF, PDF, `.exe`, dll. → `400`.
- Ukuran maksimal **2 MB**. Lebih dari 2 MB → `413` dengan pesan `Ukuran foto maksimal 2 MB`.
- Foto disimpan di folder `uploads/` dengan nama acak aman `product_<timestamp>_<random>.<ext>`, lalu path relatif `/uploads/<filename>` disimpan ke kolom `image_url`.
- **POST tanpa foto** → produk dibuat dengan `image_url: null`.
- **PUT tanpa file baru** (baik JSON maupun multipart tanpa file `image`) → **`image_url` lama dipertahankan**.
- **PUT dengan file baru** → `image_url` diganti file baru dan **file foto lama dihapus dari disk** (setelah update DB berhasil).
- **DELETE produk** → baris database dan **file foto di disk ikut dihapus**.
- Jika validasi field gagal (`400`) atau database gagal setelah file terupload, file yang sempat tersimpan otomatis dibersihkan (tidak ada file yatim).
- Nilai `image_url` di response berupa path relatif `/uploads/...`, yang digabung otomatis dengan host server oleh `ProductModel.resolvedImageUrl` di Flutter.

Contoh upload dengan `curl.exe` (PowerShell/CMD):
```bash
curl.exe -X POST http://localhost:3000/api/products ^
  -H "Authorization: Bearer <TOKEN>" ^
  -F "product_name=Vitamin C Serum" ^
  -F "brand=Skintific" ^
  -F "category=Serum" ^
  -F "expiry_date=2027-12-31" ^
  -F "usage_status=opened" ^
  -F "notes=Pagi 3 tetes" ^
  -F "image=@D:/path/foto-serum.png"
```

---

### C. File Statis Upload (`/uploads`)

- `GET /uploads/<filename>` — **tanpa JWT**, melayani file gambar langsung dari folder `uploads/`.
- Sengaja publik karena widget Flutter `Image.network` mengambil gambar tanpa membawa header `Authorization`.
- Keamanan data tetap terjaga karena endpoint JSON produk tetap wajib JWT dan terisolasi per `user_id`.

---

### D. Routine Planner (`/api/routines`) — Semua 🔒

Semua rutinitas selalu difilter berdasarkan `user_id` pemilik JWT.

| Method | Endpoint | Keterangan |
|---|---|---|
| `GET` | `/api/routines` atau `/api/routines?time_of_day=AM` / `?time_of_day=PM` | Daftar rutinitas user → `data.routines`. Urut `step_order ASC, id ASC`. Nilai `time_of_day` selain AM/PM → `400` |
| `GET` | `/api/routines/:id` | Detail satu rutinitas milik user → `data.routine` |
| `POST` | `/api/routines` | Tambah rutinitas → `201 data.routine` |
| `PUT` | `/api/routines/:id` | Edit rutinitas (termasuk pindah produk atau AM/PM) → `200 data.routine` |
| `DELETE` | `/api/routines/:id` | Hapus rutinitas → `200` (hanya pemilik; bukan pemilik → `404`) |

#### Field Body POST & PUT Rutinitas (JSON)
```json
{
  "product_id": 1,
  "time_of_day": "AM",
  "step_order": 1,
  "notes": "Gunakan 2 tetes setelah toner"
}
```
- `product_id`: wajib integer positif dan **harus produk milik user yang sedang login** (produk user lain atau tidak ada → `400` dengan pesan `Produk tidak ditemukan atau bukan milik Anda`).
- `time_of_day`: wajib `'AM'` atau `'PM'` (huruf kecil otomatis di-uppercase).
- `step_order`: integer minimal `1` (default `1` jika tidak dikirim). Boleh ada dua rutinitas dengan `step_order` sama; urutan tie-break memakai `id ASC`.
- `notes`: opsional, maksimal **255 karakter**; kosong/`null` disimpan sebagai `NULL`.

Contoh objek rutinitas di dalam `data.routine` / elemen `data.routines` (hasil `INNER JOIN skincare_products`):
```json
{
  "id": 1,
  "user_id": 1,
  "product_id": 3,
  "product_name": "Niacinamide 10% + Zinc 1%",
  "brand": "The Ordinary",
  "category": "Serum",
  "time_of_day": "AM",
  "step_order": 2,
  "notes": "Gunakan 2 tetes",
  "created_at": "2026-12-28T14:00:00.000Z",
  "updated_at": "2026-12-28T14:00:00.000Z"
}
```

---

## 5. Integrasi dengan Aplikasi Flutter

`API_BASE_URL` di Flutter diatur melalui `--dart-define` (nilai default bawaan aplikasi adalah `http://10.0.2.2:3000/api`):

| Target Flutter | Perintah `flutter run` |
|---|---|
| **Android Emulator** | `flutter run --dart-define=API_BASE_URL=http://10.0.2.2:3000/api` |
| **HP Android fisik (satu Wi-Fi)** | `flutter run --dart-define=API_BASE_URL=http://<IP_LAN_LAPTOP>:3000/api` (pastikan firewall Windows mengizinkan port 3000, atau gunakan `adb reverse tcp:3000 tcp:3000` dengan URL `http://127.0.0.1:3000/api`) |
| **Chrome / Web lokal** | `flutter run -d chrome --dart-define=API_BASE_URL=http://localhost:3000/api` |

Catatan penting untuk Android:
- `android/app/src/main/AndroidManifest.xml` sudah mengaktifkan `android:usesCleartextTraffic="true"` agar HTTP lokal (tanpa HTTPS) diizinkan saat pengembangan.
- `10.0.2.2` adalah alamat khusus di Android Emulator yang mengarah ke `localhost` (loopback) komputer host tempat backend berjalan.
- Pastikan server backend lokal (`npm run dev` atau `npm start`) dan MySQL XAMPP sudah menyala sebelum membuka aplikasi.

---

## 6. Deployment ke Railway (Penting!)

### Variabel Environment di Railway
Service MySQL di Railway menyediakan variabel `MYSQLHOST`, `MYSQLPORT`, `MYSQLUSER`, `MYSQLPASSWORD`, `MYSQLDATABASE`. Petakan ke variabel yang dibaca aplikasi ini melalui **Variables → Reference Variable**, misalnya:
- `DB_HOST` = `${{MySQL.MYSQLHOST}}`
- `DB_PORT` = `${{MySQL.MYSQLPORT}}`
- `DB_NAME` = `${{MySQL.MYSQLDATABASE}}`
- `DB_USER` = `${{MySQL.MYSQLUSER}}`
- `DB_PASSWORD` = `${{MySQL.MYSQLPASSWORD}}`
- `JWT_SECRET` = string acak panjang (buat dengan `node -e "console.log(require('crypto').randomBytes(48).toString('hex'))"`)
- `JWT_EXPIRES_IN` = `1d`
- `NODE_ENV` = `production`
- `CORS_ORIGIN` = `*` (mobile native tidak mengirim header `Origin`)
- `PORT` tidak perlu diatur manual (Railway mengisinya otomatis, dan `src/server.js` memakai `process.env.PORT`).

Railway menjalankan `npm start` (`node src/server.js`) secara default dari root service. Setelah service MySQL aktif, jalankan `database/schema.sql` (database baru) atau `database/migration_progress2.sql` (migrasi) terhadap database Railway dengan menyertakan nama database dari `MYSQLDATABASE` (mis. `mysql -h "$MYSQLHOST" -P "$MYSQLPORT" -u "$MYSQLUSER" -p"$MYSQLPASSWORD" "$MYSQLDATABASE" < database/migration_progress2.sql`) **jangan import `seed.sql` ke production**.

### Risiko Penyimpanan Lokal `/uploads` di Railway (WAJIB DIPERHATIKAN)

Aplikasi ini menyimpan foto produk di **filesystem lokal container** (`<root-backend>/uploads`). Filesystem container Railway bersifat **sementara (ephemeral)**:

- File yang diupload **akan hilang saat service di-redeploy, restart container, atau dipindah instance**, sedangkan nilai `image_url` (`/uploads/product_...`) tetap tersimpan di database MySQL. Akibatnya URL foto di Flutter akan gagal dimuat (`404`).
- Volume juga tidak dapat dibagi bersama di antara banyak replica container.

**Solusi yang disarankan:**
1. **Railway Volume (paling sederhana untuk single instance)**:
   - Tambahkan **Volume** pada service backend di Railway.
   - Cara paling anti-salah: mount Volume ke path mana pun di container (misalnya **`/app/uploads`** atau `/data/uploads`), lalu set environment variable **`UPLOAD_DIR`** dengan nilai **persis sama** dengan Mount Path tersebut (contoh: `UPLOAD_DIR=/app/uploads`). Aplikasi (`src/middleware/upload.js` dan `express.static` di `app.js`) otomatis memakai path tersebut. Jika `UPLOAD_DIR` tidak diisi, default-nya adalah `<root-backend>/uploads` (biasanya `/app/uploads` di Railway).
   - File upload akan tetap tersimpan di volume meski service redeploy.
2. **Object Storage Eksternal (lebih aman & skalabel untuk jangka panjang)**:
   - Gunakan layanan seperti **Cloudinary**, **AWS S3**, atau **Supabase Storage**, lalu simpan URL publik lengkap (`https://...`) ke kolom `image_url`.
   - `ProductModel.resolvedImageUrl` di Flutter sudah mendukung URL yang diawali `http://` atau `https://` secara langsung tanpa menggabungkan `baseHost`.
