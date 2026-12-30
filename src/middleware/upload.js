const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const multer = require('multer');

require('dotenv').config({ quiet: true });

const ApiError = require('../utils/ApiError');

// Path absolut ke folder uploads (default: <root-backend>/uploads).
// Bisa dioverride lewat env UPLOAD_DIR (misalnya untuk Railway Volume atau folder temp test).
const UPLOAD_DIR = process.env.UPLOAD_DIR
  ? path.resolve(process.env.UPLOAD_DIR)
  : path.resolve(__dirname, '../../uploads');
const MAX_FILE_SIZE = 2 * 1024 * 1024; // 2 MB

// Mimetype yang diizinkan dipetakan ke ekstensi penyimpanan yang aman.
const ALLOWED_MIME_TYPES = Object.freeze({
  'image/jpeg': '.jpg', // mencakup file .jpg maupun .jpeg
  'image/png': '.png',
  'image/webp': '.webp',
});

const ALLOWED_EXTENSIONS = new Set(['.jpg', '.jpeg', '.png', '.webp']);

// Pastikan folder uploads selalu ada sebelum server menerima request.
fs.mkdirSync(UPLOAD_DIR, { recursive: true });

const storage = multer.diskStorage({
  destination: (req, file, cb) => {
    cb(null, UPLOAD_DIR);
  },
  filename: (req, file, cb) => {
    const ext = ALLOWED_MIME_TYPES[file.mimetype] || '.jpg';
    const uniqueName = `product_${Date.now()}_${crypto
      .randomBytes(6)
      .toString('hex')}${ext}`;
    cb(null, uniqueName);
  },
});

function fileFilter(req, file, cb) {
  const ext = path.extname(file.originalname || '').toLowerCase();
  const isMimeAllowed = Object.prototype.hasOwnProperty.call(
    ALLOWED_MIME_TYPES,
    file.mimetype
  );
  const isExtAllowed = ALLOWED_EXTENSIONS.has(ext);

  if (isMimeAllowed && isExtAllowed) {
    return cb(null, true);
  }

  return cb(
    new ApiError(400, 'Format foto tidak didukung. Gunakan JPG, JPEG, PNG, atau WEBP')
  );
}

const upload = multer({
  storage,
  fileFilter,
  limits: {
    fileSize: MAX_FILE_SIZE,
    files: 1,
  },
});

// Middleware untuk route: menerima maksimal 1 file dengan field/key bernama "image".
// Error Multer dikonversi menjadi ApiError agar errorHandler mengembalikan JSON konsisten.
function uploadProductImage(req, res, next) {
  // Pengaman cadangan: bila request gagal sebelum masuk controller (misal validator 400),
  // file yang sempat disimpan Multer dihapus begitu respons error selesai dikirim.
  // Penghapusan secara sinkron di event 'finish' memastikan file langsung hilang dari disk.
  res.on('finish', () => {
    if (res.statusCode >= 400 && req.file) {
      const filePath = path.join(UPLOAD_DIR, path.basename(req.file.filename));
      try {
        fs.rmSync(filePath, { force: true });
      } catch (err) {
        console.error('[GlowShelf] Gagal membersihkan file upload yang gagal:', err.message);
      }
    }
  });

  upload.single('image')(req, res, (err) => {
    if (!err) {
      return next();
    }

    if (err instanceof multer.MulterError) {
      if (err.code === 'LIMIT_FILE_SIZE') {
        return next(new ApiError(413, 'Ukuran foto maksimal 2 MB'));
      }
      if (err.code === 'LIMIT_UNEXPECTED_FILE') {
        return next(
          new ApiError(400, 'Key upload tidak sesuai. Gunakan key "image" untuk satu file foto')
        );
      }
      return next(new ApiError(400, `Upload foto gagal: ${err.message}`));
    }

    // Error dari fileFilter sudah berupa ApiError (atau error internal lain).
    return next(err);
  });
}

module.exports = {
  UPLOAD_DIR,
  MAX_FILE_SIZE,
  uploadProductImage,
};
