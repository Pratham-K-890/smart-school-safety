const crypto = require('crypto');
const sharp = require('sharp');
const Photo = require('../models/Photo');
const ApiError = require('./ApiError');

const MAX_DIMENSION = 1280; // longest side in pixels
const JPEG_QUALITY = 75;    // typically 100-300 KB per phone photo, so 512 MB holds thousands

const urlFor = (key) => `/api/photos/${key}`;
const keyFromUrl = (url) => String(url).split('/').pop();

/**
 * Re-encodes every upload as a resized JPEG. This also:
 *  - proves the file really is an image (the client-supplied mimetype is not trusted),
 *  - applies EXIF rotation and then strips ALL metadata, including GPS location,
 *  - flattens transparency onto white.
 */
async function compress(buffer) {
  try {
    return await sharp(buffer, { limitInputPixels: 40e6 })
      .rotate()
      .resize({ width: MAX_DIMENSION, height: MAX_DIMENSION, fit: 'inside', withoutEnlargement: true })
      .flatten({ background: '#ffffff' })
      .jpeg({ quality: JPEG_QUALITY, mozjpeg: true })
      .toBuffer({ resolveWithObject: true });
  } catch (_e) {
    throw new ApiError(400, 'One of the files is not a valid image (or is too large). Please use a JPEG, PNG or WebP photo.');
  }
}

/** All-or-nothing: if any file fails, nothing is kept. Returns URLs like /api/photos/<key>. */
async function storePhotos(files = []) {
  const keys = [];
  try {
    for (const file of files) {
      // eslint-disable-next-line no-await-in-loop
      const { data, info } = await compress(file.buffer);
      const key = crypto.randomBytes(16).toString('base64url');
      // eslint-disable-next-line no-await-in-loop
      await Photo.create({ key, data, contentType: 'image/jpeg', size: data.length, width: info.width, height: info.height });
      keys.push(key);
    }
  } catch (err) {
    await Photo.deleteMany({ key: { $in: keys } });
    throw err;
  }
  return keys.map(urlFor);
}

async function removePhotos(urls = []) {
  if (!urls.length) return;
  await Photo.deleteMany({ key: { $in: urls.map(keyFromUrl) } }).catch(() => {});
}

/** Stores the photos, runs `build(urls)`, and deletes the photos again if `build` throws (no orphans). */
async function withPhotos(files, build) {
  const urls = await storePhotos(files);
  try {
    return await build(urls);
  } catch (err) {
    await removePhotos(urls);
    throw err;
  }
}

module.exports = { storePhotos, removePhotos, withPhotos, urlFor };
