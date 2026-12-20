import { NextFunction, Request, Response } from 'express';
import { StatusCodes } from 'http-status-codes';
import { UserService } from '../../shared/modules/user/index.js';
import { HttpError } from '../errors/http-error.js';
import { getUserIdFromToken } from '../helpers/auth.js';
import { Middleware } from '../types/middleware.interface.js';

export class AuthMiddleware implements Middleware {
  constructor(
    private readonly secret: string,
    private readonly userService: UserService,
    private readonly required = true,
  ) {}

  public async execute(req: Request, res: Response, next: NextFunction): Promise<void> {
    res.vary('Authorization').set('Cache-Control', 'private, no-store');

    const token = /^Bearer +([^\s]+)$/i.exec(req.headers.authorization ?? '')?.[1];
    const userId = token ? await getUserIdFromToken(token, this.secret) : undefined;

    if (this.required) {
      const user = userId ? await this.userService.findById(userId) : null;

      if (!user) {
        res.set('WWW-Authenticate', 'Bearer');
        throw new HttpError(StatusCodes.UNAUTHORIZED, 'Unauthorized');
      }

      res.locals.authenticatedUser = user;
    }

    res.locals.userId = userId;
    next();
  }
}
