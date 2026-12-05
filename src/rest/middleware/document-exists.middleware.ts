import { NextFunction, Request, Response } from 'express';
import { StatusCodes } from 'http-status-codes';
import { HttpError } from '../errors/http-error.js';
import { Middleware } from '../types/middleware.interface.js';

interface DocumentService {
  findById(id: string): Promise<object | null>;
}

export class DocumentExistsMiddleware implements Middleware {
  constructor(
    private readonly service: DocumentService,
    private readonly entity: string,
    private readonly field: string,
    private readonly source: 'params' | 'query' | 'body' = 'params',
  ) {}

  public async execute(req: Request, _res: Response, next: NextFunction): Promise<void> {
    const id = req[this.source][this.field] as string;

    if (!await this.service.findById(id)) {
      throw new HttpError(StatusCodes.NOT_FOUND, `${this.entity} with id «${id}» not found`);
    }

    next();
  }
}
