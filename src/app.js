const express = require('express');
const cors = require('cors');

const { corsOrigin } = require('./config/env');
const ApiError = require('./utils/ApiError');
const authRoutes = require('./routes/auth.routes');
const productRoutes = require('./routes/product.routes');
const { notFound, errorHandler } = require('./middleware/errorHandler');

const app = express();

// Railway/Render berjalan di balik reverse proxy.
app.set('trust proxy', 1);

const allowedOrigins = corsOrigin
  .split(',')
  .map((origin) => origin.trim())
  .filter(Boolean);

app.use(
  cors({
    origin: (origin, callback) => {
      // Mobile native biasanya tidak mengirim header Origin, jadi tetap diizinkan.
      if (!origin || allowedOrigins.includes('*') || allowedOrigins.includes(origin)) {
        return callback(null, true);
      }
      return callback(new ApiError(403, 'Origin tidak diizinkan oleh CORS'));
    },
  })
);

app.use(express.json({ limit: '1mb' }));
app.use(express.urlencoded({ extended: true }));

app.get('/api/health', (req, res) => {
  res.json({
    success: true,
    message: 'GlowShelf API siap',
    timestamp: new Date().toISOString(),
  });
});

app.use('/api/auth', authRoutes);
app.use('/api/products', productRoutes);

// Lanjutan Progress 2: POST, PUT, DELETE produk di product.routes.js

app.use(notFound);
app.use(errorHandler);

module.exports = app;
