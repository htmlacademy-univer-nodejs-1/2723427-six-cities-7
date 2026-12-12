import { mkdir, open, rm } from 'node:fs/promises';
import { join } from 'node:path';
import { NextFunction, Request, Response } from 'express';
import { StatusCodes } from 'http-status-codes';
import mimeTypes from 'mime-types';
import multer from 'multer';
import { nanoid } from 'nanoid';
import { Logger } from '../../shared/libs/logger/index.js';
import { HttpError } from '../errors/http-error.js';
import { AVATAR_URL_PATH, validateAvatar } from '../helpers/avatar.js';
import { Middleware } from '../types/middleware.interface.js';

export class UploadAvatarMiddleware implements Middleware {
  private readonly parse = multer({
    limits: { fileSize: 5 * 1024 * 1024, files: 1, fields: 1, fieldSize: 24 },
  }).single('avatar');

  public execute(req: Request, res: Response, next: NextFunction): void {
    if (!req.is('multipart/form-data')) {
      throw new HttpError(StatusCodes.BAD_REQUEST, 'Expected multipart/form-data');
    }

    this.parse(req, res, (error?: unknown) => {
      next(error ? new HttpError(StatusCodes.BAD_REQUEST, 'Invalid avatar upload') : undefined);
    });
  }
}

export class SaveAvatarMiddleware implements Middleware {
  constructor(
    private readonly directory: string,
    private readonly logger: Logger,
  ) {}

  public async execute(req: Request, res: Response, next: NextFunction): Promise<void> {
    const file = await validateAvatar(req.file);
    const extension = mimeTypes.extension(file.mimetype);

    if (!extension) {
      throw new HttpError(StatusCodes.BAD_REQUEST, 'Avatar must be a JPG or PNG image');
    }

    const filename = `${nanoid()}.${extension}`;
    const path = join(this.directory, filename);
    const discard = () => rm(path, { force: true }).catch((error: Error) => {
      this.logger.error('Failed to remove an unclaimed avatar', error);
    });

    await mkdir(this.directory, { recursive: true });
    const handle = await open(path, 'wx');

    try {
      await handle.writeFile(file.buffer).finally(() => handle.close());
    } catch (error) {
      await discard();
      throw error;
    }

    if (res.destroyed) {
      await discard();
      return;
    }

    const upload = { url: `${AVATAR_URL_PATH}/${filename}`, discard };
    res.locals.pendingAvatar = upload;
    res.once('close', () => {
      if (res.locals.pendingAvatar === upload) {
        void discard();
      }
    });

    next();
  }
}
