import { Request, Response } from 'express';
import { inject, injectable } from 'inversify';
import { StatusCodes } from 'http-status-codes';
import { Logger } from '../../shared/libs/logger/index.js';
import { Config, RestSchema } from '../../shared/libs/config/index.js';
import { Component } from '../../shared/types/index.js';
import { CommentService, CreateCommentRequestDto } from '../../shared/modules/comment/index.js';
import { OfferService } from '../../shared/modules/offer/index.js';
import { UserService } from '../../shared/modules/user/index.js';
import { HttpError } from '../errors/http-error.js';
import { toCommentResponse } from '../helpers/response.mapper.js';
import { AuthMiddleware } from '../middleware/auth.middleware.js';
import { DocumentExistsMiddleware } from '../middleware/document-exists.middleware.js';
import { ValidateDtoMiddleware } from '../middleware/validate-dto.middleware.js';
import { ValidateObjectIdMiddleware } from '../middleware/validate-object-id.middleware.js';
import { HttpMethod } from '../types/http-method.enum.js';
import { Controller } from './controller.js';

@injectable()
export class CommentController extends Controller {
  constructor(
    @inject(Component.Logger) logger: Logger,
    @inject(Component.Config) config: Config<RestSchema>,
    @inject(Component.CommentService) private readonly commentService: CommentService,
    @inject(Component.OfferService) offerService: OfferService,
    @inject(Component.UserService) userService: UserService,
  ) {
    super(logger, config);

    const requireAuth = new AuthMiddleware(config.get('JWT_SECRET'), userService);
    const offerId = new ValidateObjectIdMiddleware('offerId');
    const offerExists = new DocumentExistsMiddleware(offerService, 'Offer', 'offerId');
    this.addRoute({
      path: '/offers/:offerId/comments', method: HttpMethod.Get, handler: this.index, middleware: [offerId, offerExists],
    });
    this.addRoute({
      path: '/offers/:offerId/comments', method: HttpMethod.Post, handler: this.create,
      middleware: [requireAuth, offerId, new ValidateDtoMiddleware(CreateCommentRequestDto), offerExists],
    });
  }

  public async index(req: Request, res: Response): Promise<void> {
    const comments = await this.commentService.findByOfferId(req.params.offerId);

    this.ok(res, comments.map(toCommentResponse));
  }

  public async create(
    req: Request<Record<string, string>, Record<string, unknown>, CreateCommentRequestDto>,
    res: Response,
  ): Promise<void> {
    const { text, rating } = req.body;

    const comment = await this.commentService.create({
      text, rating, authorId: this.requireUserId(res), offerId: req.params.offerId,
    });

    if (!comment) {
      throw new HttpError(StatusCodes.NOT_FOUND, `Offer with id «${req.params.offerId}» not found`);
    }

    this.created(res, toCommentResponse(comment));
  }
}
