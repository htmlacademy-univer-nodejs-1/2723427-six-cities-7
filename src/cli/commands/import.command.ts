import chalk from 'chalk';
import { validateSync } from 'class-validator';
import { fillDTO } from '../../rest/helpers/fill-dto.js';
import { Command } from './command.interface.js';
import { TSVFileReader } from '../../shared/libs/file-reader/index.js';
import { DatabaseClient, MongoDatabaseClient } from '../../shared/libs/database-client/index.js';
import { Logger, PinoLogger } from '../../shared/libs/logger/index.js';
import { CreateUserDto, DefaultUserService, UserModel, UserService } from '../../shared/modules/user/index.js';
import { CreateOfferDto, DefaultOfferService, OfferModel, OfferService } from '../../shared/modules/offer/index.js';
import { CommentModel } from '../../shared/modules/comment/index.js';
import { getMongoURI } from '../../shared/helpers/database.js';
import { loadEnvironment, readPort } from '../../shared/libs/config/rest.config.js';
import { Offer } from '../../shared/types/index.js';

const DEFAULT_DB_PORT = 27017;
const DEFAULT_USER_PASSWORD = '123456';
const USAGE = 'Пример: --import <path>';

export class ImportCommand implements Command {
  private readonly logger: Logger;
  private readonly databaseClient: DatabaseClient;
  private readonly userService: UserService;
  private readonly offerService: OfferService;

  constructor() {
    this.logger = new PinoLogger();
    this.databaseClient = new MongoDatabaseClient(this.logger);
    this.userService = new DefaultUserService(this.logger, UserModel);
    this.offerService = new DefaultOfferService(this.logger, OfferModel, CommentModel, this.userService);
  }

  public getName(): string {
    return '--import';
  }

  private async saveOffer(offer: Offer, salt: string): Promise<void> {
    const userDto = fillDTO(CreateUserDto, {
      name: offer.author.name,
      email: offer.author.email,
      avatarPath: offer.author.avatarPath,
      password: DEFAULT_USER_PASSWORD,
      userType: offer.author.type,
    });

    const offerDto = fillDTO(CreateOfferDto, {
      title: offer.title,
      description: offer.description,
      city: offer.city,
      preview: offer.previewImage,
      photos: offer.images,
      isPremium: offer.isPremium,
      housingType: offer.type,
      rooms: offer.bedrooms,
      guests: offer.maxAdults,
      price: offer.price,
      amenities: offer.amenities,
      coordinates: offer.location,
    });

    const validationOptions = { validationError: { target: false, value: false } };
    const errors = [...validateSync(userDto, validationOptions), ...validateSync(offerDto, validationOptions)];
    if (errors.length > 0) {
      throw new Error(`Недопустимые поля: ${errors.map(({ property }) => property).join(', ')}`);
    }

    const user = await this.userService.findOrCreate(userDto, salt);
    await this.offerService.create(offerDto, user.id, offer.postDate);
  }

  public async execute(...parameters: string[]): Promise<void> {
    const [filename, ...connectionArgs] = parameters;

    if (!filename?.trim() || (connectionArgs.length !== 0 && connectionArgs.length !== 5)) {
      console.error(chalk.red(`Неверные аргументы. ${USAGE}`));
      process.exitCode = 1;
      return;
    }

    try {
      if (connectionArgs.length === 0) {
        loadEnvironment();
      }

      const { DB_USER, DB_PASSWORD, DB_HOST, DB_NAME, SALT } = process.env;
      const [login, password, host, dbname, salt] = connectionArgs.length
        ? connectionArgs
        : [DB_USER, DB_PASSWORD, DB_HOST, DB_NAME, SALT];
      const port = connectionArgs.length ? DEFAULT_DB_PORT : readPort('DB_PORT');

      if (!login || !password || !host || !dbname || !salt) {
        throw new Error('Укажите DB_USER, DB_PASSWORD, DB_HOST, DB_NAME и SALT.');
      }

      const fileReader = new TSVFileReader(filename.trim());
      let offerCount = 0;

      fileReader.on('offer', (offer: Offer, resolve: () => void, reject: (error: unknown) => void) => {
        this.saveOffer(offer, salt)
          .then(() => {
            offerCount++;
            resolve();
          })
          .catch(reject);
      });

      await this.databaseClient.connect(getMongoURI(login, password, host, port, dbname));
      await fileReader.read();
      console.info(chalk.green(`Импортировано предложений: ${offerCount}`));
    } catch (error: unknown) {
      console.error(chalk.red(`Не удалось импортировать данные из файла: ${filename}`));

      if (error instanceof Error) {
        console.error(chalk.red(error.message));
      }

      process.exitCode = 1;
    } finally {
      await this.databaseClient.disconnect().catch(() => undefined);
    }
  }
}
