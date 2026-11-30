import multer from 'multer';
import path from 'path';
import fs from 'fs';
import { v4 as uuidv4 } from 'uuid';

const UPLOADS_DIR = path.resolve(process.cwd(), 'uploads', 'templates');

// Ensure directory exists
if (!fs.existsSync(UPLOADS_DIR)) {
  fs.mkdirSync(UPLOADS_DIR, { recursive: true });
}

const storage = multer.diskStorage({
  destination: (req, file, cb) => {
    cb(null, UPLOADS_DIR);
  },
  filename: (req, file, cb) => {
    const ext = path.extname(file.originalname).toLowerCase();
    const safeName = `tpl-media-${Date.now()}-${uuidv4().slice(0, 8)}${ext}`;
    cb(null, safeName);
  }
});

const RAW_CHUNKS_DIR = path.resolve(process.cwd(), 'uploads', 'chunks', 'raw');
if (!fs.existsSync(RAW_CHUNKS_DIR)) {
  fs.mkdirSync(RAW_CHUNKS_DIR, { recursive: true });
}

export const chunkUpload = multer({
  dest: RAW_CHUNKS_DIR,
  limits: {
    fileSize: 10 * 1024 * 1024 // 10MB per chunk limit
  }
});

const fileFilter = (req, file, cb) => {
  const allowedExts = ['.jpg', '.jpeg', '.png', '.mp4', '.pdf'];
  const ext = path.extname(file.originalname).toLowerCase();

  if (!allowedExts.includes(ext)) {
    const err = new Error(`Unsupported file type: ${ext}. Supported: .jpg, .png, .mp4, .pdf`);
    err.statusCode = 400;
    return cb(err, false);
  }

  cb(null, true);
};

export const templateMediaUpload = multer({
  storage,
  fileFilter,
  limits: {
    fileSize: 100 * 1024 * 1024 // 100MB
  }
});

const PROFILE_UPLOADS_DIR = path.resolve(process.cwd(), 'uploads', 'profiles');
if (!fs.existsSync(PROFILE_UPLOADS_DIR)) {
  fs.mkdirSync(PROFILE_UPLOADS_DIR, { recursive: true });
}

const profileStorage = multer.diskStorage({
  destination: (req, file, cb) => {
    cb(null, PROFILE_UPLOADS_DIR);
  },
  filename: (req, file, cb) => {
    const ext = path.extname(file.originalname).toLowerCase() || '.jpg';
    const safeName = `wa-profile-${Date.now()}-${uuidv4().slice(0, 8)}${ext}`;
    cb(null, safeName);
  }
});

const profileImageFilter = (req, file, cb) => {
  const allowedExts = ['.jpg', '.jpeg', '.png'];
  const ext = path.extname(file.originalname).toLowerCase();
  const allowedMimes = ['image/jpeg', 'image/jpg', 'image/png'];

  if (!allowedExts.includes(ext) && !allowedMimes.includes((file.mimetype || '').toLowerCase())) {
    const err = new Error('Profile picture must be a PNG or JPG/JPEG image.');
    err.statusCode = 400;
    return cb(err, false);
  }

  cb(null, true);
};

export const profilePictureUpload = multer({
  storage: profileStorage,
  fileFilter: profileImageFilter,
  limits: {
    fileSize: 5 * 1024 * 1024 // 5MB Meta WhatsApp profile picture limit
  }
});

export default templateMediaUpload;
