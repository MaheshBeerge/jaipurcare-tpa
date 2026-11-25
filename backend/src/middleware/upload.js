import multer from 'multer';
import { env } from '../config/env.js';
import { AppError } from './errorHandler.js';

const ALLOWED_MIME_TYPES = new Set([
  'image/png',
  'image/jpeg',
  'image/webp',
  'application/pdf',
]);

export const uploadMiddleware = multer({
  storage: multer.memoryStorage(),
  limits: {
    fileSize: env.maxUploadBytes,
  },
  fileFilter(_req, file, cb) {
    if (!ALLOWED_MIME_TYPES.has(file.mimetype)) {
      return cb(
        new AppError(
          400,
          'UNSUPPORTED_FILE_TYPE',
          'Only PNG, JPEG, WEBP images and PDF documents are supported'
        )
      );
    }
    return cb(null, true);
  },
});
