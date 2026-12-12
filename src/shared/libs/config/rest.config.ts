import { config } from 'dotenv';
import { inject, injectable } from 'inversify';
import { Config } from './config.interface.js';
import { RestSchema, configRestSchema } from './rest.schema.js';
import { Logger } from '../logger/index.js';
import { Component } from '../../types/index.js';

export function loadEnvironment(): void {
  const { error } = config({ quiet: true });

  if (error && (error as NodeJS.ErrnoException).code !== 'ENOENT') {
    throw error;
  }
}

export function readPort(name: 'PORT' | 'DB_PORT'): number {
  const raw = process.env[name];
  const port = Number(raw);
  const min = name === 'DB_PORT' ? 1 : 0;

  if (!raw || !/^\d+$/.test(raw) || port < min || port > 65535) {
    throw new Error(`${name} must be an integer between ${min} and 65535`);
  }

  return port;
}

@injectable()
export class RestConfig implements Config<RestSchema> {
  private readonly config: RestSchema;

  constructor(
    @inject(Component.Logger) private readonly logger: Logger
  ) {
    loadEnvironment();
    readPort('PORT');
    readPort('DB_PORT');
    configRestSchema.load({});
    configRestSchema.validate({ allowed: 'strict', output: this.logger.info.bind(this.logger) });

    this.config = configRestSchema.getProperties();
    this.logger.info('Environment configuration validated.');
  }

  public get<K extends keyof RestSchema>(key: K): RestSchema[K] {
    return this.config[key];
  }
}
