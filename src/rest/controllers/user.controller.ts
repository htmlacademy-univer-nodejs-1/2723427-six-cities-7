import { resolve } from 'node:path';
import { DocumentType } from '@typegoose/typegoose';
import { Request, Response } from 'express';
import { inject, injectable } from 'inversify';
import { StatusCodes } from 'http-status-codes';
import { Logger } from '../../shared/libs/logger/index.js';
import { Config, RestSchema } from '../../shared/libs/config/index.js';
import { Component } from '../../shared/types/index.js';
import { CreateUserDto, LoginUserDto, UserEntity, UserService } from '../../shared/modules/user/index.js';
import { HttpError } from '../errors/http-error.js';
import { createAccessToken } from '../helpers/auth.js';
import { fillDTO } from '../helpers/fill-dto.js';
import { toUserResponse } from '../helpers/response.mapper.js';
import { AuthMiddleware } from '../middleware/auth.middleware.js';
import { SaveAvatarMiddleware, UploadAvatarMiddleware } from '../middleware/upload-avatar.middleware.js';
import { ValidateDtoMiddleware } from '../middleware/validate-dto.middleware.js';
import { LoggedUserResponse } from '../responses/index.js';
import { HttpMethod } from '../types/http-method.enum.js';
import { Controller } from './controller.js';

@injectable()
export class UserController extends Controller {
  constructor(
    @inject(Component.Logger) logger: Logger,
    @inject(Component.Config) config: Config<RestSchema>,
    @inject(Component.UserService) private readonly userService: UserService,
  ) {
    super(logger, config);

    const requireAuth = new AuthMiddleware(config.get('JWT_SECRET'), userService);
    const requireAnonymous = new AuthMiddleware(config.get('JWT_SECRET'), userService, 'anonymous');
    this.addRoute({
      path: '/users/register', method: HttpMethod.Post, handler: this.create,
      middleware: [requireAnonymous, new ValidateDtoMiddleware(CreateUserDto)],
    });
    this.addRoute({
      path: '/users/login', method: HttpMethod.Post, handler: this.login,
      middleware: [new ValidateDtoMiddleware(LoginUserDto)],
    });
    this.addRoute({
      path: '/users/login', method: HttpMethod.Get, handler: this.checkLoginStatus, middleware: [requireAuth],
    });
    this.addRoute({
      path: '/users/logout', method: HttpMethod.Post, handler: this.logout, middleware: [requireAuth],
    });
    this.addRoute({
      path: '/users/avatar', method: HttpMethod.Post, handler: this.uploadAvatar,
      middleware: [
        requireAuth,
        new UploadAvatarMiddleware(),
        new SaveAvatarMiddleware(resolve(config.get('UPLOAD_DIRECTORY')), logger),
      ],
    });
  }

  public async create(
    { body }: Request<Record<string, string>, Record<string, unknown>, CreateUserDto>,
    res: Response,
  ): Promise<void> {
    const existedUser = await this.userService.findByEmail(body.email);

    if (existedUser) {
      throw new HttpError(StatusCodes.CONFLICT, `User with email «${body.email}» already exists`);
    }

    const user = await this.userService.create(body, this.config.get('SALT'));

    this.created(res, toUserResponse(user));
  }

  public async login(
    { body }: Request<Record<string, string>, Record<string, unknown>, LoginUserDto>,
    res: Response,
  ): Promise<void> {
    const user = await this.userService.verifyUser(body, this.config.get('SALT'));

    if (!user) {
      throw new HttpError(StatusCodes.UNAUTHORIZED, 'Invalid email or password');
    }

    const token = await createAccessToken(user.id, this.config.get('JWT_SECRET'));

    res.set('Cache-Control', 'no-store');
    this.ok(res, fillDTO(LoggedUserResponse, {
      token,
      user: toUserResponse(user),
    }));
  }

  public async checkLoginStatus(_req: Request, res: Response): Promise<void> {
    const user = res.locals.authenticatedUser as DocumentType<UserEntity>;
    this.ok(res, toUserResponse(user));
  }

  public async logout(_req: Request, res: Response): Promise<void> {
    this.noContent(res);
  }

  public async uploadAvatar(_req: Request, res: Response): Promise<void> {
    if (res.destroyed) {
      return;
    }

    const userId = this.requireUserId(res);
    const { url: avatarUrl, discard } = res.locals.pendingAvatar as { url: string; discard: () => Promise<void> };
    delete res.locals.pendingAvatar;

    try {
      if (!await this.userService.updateAvatar(userId, avatarUrl)) {
        throw new HttpError(StatusCodes.NOT_FOUND, `User with id «${userId}» not found`);
      }
    } catch (error) {
      await discard();
      throw error;
    }

    this.ok(res, { avatarUrl });
  }
}
