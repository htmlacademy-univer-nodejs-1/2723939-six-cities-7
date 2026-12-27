import {mkdir, rm, writeFile} from 'node:fs/promises';
import {extname, join, resolve} from 'node:path';
import {RequestHandler} from 'express';
import {StatusCodes} from 'http-status-codes';
import multer from 'multer';
import {spawn} from 'node:child_process';
import {nanoid} from 'nanoid';
import {HttpError} from '../http/http-error.js';

const AVATAR_MAX_SIZE = 5 * 1024 * 1024;
const MAX_PIXELS = 4096 * 4096;
const MAX_ENCODED_BYTES = 32 * 1024 * 1024;
const DECODE_TIMEOUT_MS = 10000;
const IMAGE_SIGNATURES = {
  'image/png': Buffer.from('89504e470d0a1a0a', 'hex'),
  'image/jpeg': Buffer.from('ffd8ff', 'hex')
} as const;
const AVATAR_DIRECTORY = 'avatars';
const MANAGED_AVATAR = /^avatars\/[a-zA-Z0-9_-]{21}\.(?:png|jpeg|jpg)$/;

export function isManagedAvatar(path: string): boolean {
  return MANAGED_AVATAR.test(path);
}

export const getAvatarDirectory = (uploadDirectory: string): string => resolve(uploadDirectory, AVATAR_DIRECTORY);

export const requireMultipart: RequestHandler = (request, _response, next) => {
  if (!request.is('multipart/form-data')) {
    next(new HttpError(StatusCodes.UNSUPPORTED_MEDIA_TYPE, 'Expected multipart/form-data.'));
    return;
  }
  next();
};

const AVATAR_UPLOAD = multer({
  limits: {fileSize: AVATAR_MAX_SIZE, files: 1},
  fileFilter(_request, file, callback) {
    const fileExtension = extname(file.originalname).toLowerCase();
    if ((fileExtension === '.jpg' && file.mimetype === 'image/jpeg') ||
      (fileExtension === '.png' && file.mimetype === 'image/png')) {
      callback(null, true);
      return;
    }
    callback(new HttpError(StatusCodes.UNSUPPORTED_MEDIA_TYPE, 'Avatar must be a JPG or PNG image.'));
  }
}).single('avatar');

export const parseAvatar: RequestHandler = (request, response, next) => {
  AVATAR_UPLOAD(request, response, (error: unknown) => {
    if (!error || error instanceof HttpError) {
      next(error);
      return;
    }
    next(new HttpError(StatusCodes.BAD_REQUEST, 'Invalid multipart registration.'));
  });
};

function decodeAvatar(file: Express.Multer.File): Promise<Buffer> {
  const png = file.mimetype === 'image/png';
  const codec = png ? 'png' : 'mjpeg';
  const signature = png ? IMAGE_SIGNATURES['image/png'] : IMAGE_SIGNATURES['image/jpeg'];
  const invalid = new HttpError(StatusCodes.UNSUPPORTED_MEDIA_TYPE, 'Invalid or damaged JPG or PNG image.');
  if (!file.buffer.subarray(0, signature.length).equals(signature)) {
    throw invalid;
  }
  return new Promise((resolveImage, reject) => {
    const process = spawn('ffmpeg', [
      '-v', 'error', '-xerror', '-err_detect', 'explode', '-max_pixels', String(MAX_PIXELS),
      '-threads', '1', '-f', 'image2pipe', '-c:v', codec, '-i', 'pipe:0',
      '-frames:v', '1', '-threads', '1', '-c:v', codec, '-f', 'image2pipe', 'pipe:1'
    ], {timeout: DECODE_TIMEOUT_MS, windowsHide: true, stdio: ['pipe', 'pipe', 'pipe']});
    const chunks: Buffer[] = [];
    let size = 0;
    let failed = false;
    process.on('error', reject);
    process.stdin.on('error', () => {
      failed = true;
    });
    process.stderr.on('data', () => {
      failed = true;
    });
    process.stdout.on('data', (chunk: Buffer) => {
      size += chunk.length;
      if (size > MAX_ENCODED_BYTES) {
        process.kill();
        return;
      }
      chunks.push(chunk);
    });
    process.once('close', (code) => {
      if (code !== 0 || failed || !size || size > MAX_ENCODED_BYTES) {
        reject(invalid);
        return;
      }
      resolveImage(Buffer.concat(chunks));
    });
    process.stdin.end(file.buffer);
  });
}

export async function saveAvatar(file: Express.Multer.File, uploadDirectory: string): Promise<string> {
  const image = await decodeAvatar(file);
  const suffix = file.mimetype === 'image/png' ? 'png' : 'jpg';
  const filename = `${nanoid()}.${suffix}`;
  const directory = getAvatarDirectory(uploadDirectory);
  await mkdir(directory, {recursive: true});
  await writeFile(join(directory, filename), image, {flag: 'wx'});
  return `${AVATAR_DIRECTORY}/${filename}`;
}

export async function deleteAvatar(avatar: string, uploadDirectory: string): Promise<void> {
  if (isManagedAvatar(avatar)) {
    await rm(join(resolve(uploadDirectory), avatar), {force: true});
  }
}
