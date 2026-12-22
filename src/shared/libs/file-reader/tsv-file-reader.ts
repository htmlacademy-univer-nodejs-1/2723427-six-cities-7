import { createReadStream } from 'node:fs';
import { EventEmitter } from 'node:events';
import { isISO8601 } from 'class-validator';
import { FileReader } from './file-reader.interface.js';
import { Amenity, City, HousingType, Offer, UserType } from '../../types/index.js';

const OFFER_FIELDS_COUNT = 19;
const CHUNK_SIZE = 16 * 1024;

export class TSVFileReader extends EventEmitter implements FileReader {
  constructor(
    private readonly filename: string
  ) {
    super();
  }

  private parseLineToOffer(line: string): Offer {
    const fields = line.split('\t');

    if (fields.length !== OFFER_FIELDS_COUNT) {
      throw new Error(`Expected ${OFFER_FIELDS_COUNT} fields, got ${fields.length}`);
    }

    const [
      title,
      description,
      postDate,
      city,
      previewImage,
      images,
      isPremium,
      isFavorite,
      rating,
      type,
      bedrooms,
      maxAdults,
      price,
      amenities,
      authorName,
      authorEmail,
      authorAvatar,
      authorType,
      location,
    ] = fields;

    const date = new Date(postDate);
    if (!isISO8601(postDate, { strict: true }) || Number.isNaN(date.getTime())) {
      throw new Error('Invalid publication date');
    }

    if (!/^(?:[1-4](?:\.\d)?|5(?:\.0)?)$/.test(rating)) {
      throw new Error('Rating must be between 1 and 5 with at most one decimal place');
    }

    return {
      title,
      description,
      postDate: date,
      city: city as City,
      previewImage,
      images: this.parseList(images),
      isPremium: this.parseBoolean(isPremium),
      isFavorite: this.parseBoolean(isFavorite),
      rating: Number(rating),
      type: type as HousingType,
      bedrooms: this.parseInteger(bedrooms, 'rooms'),
      maxAdults: this.parseInteger(maxAdults, 'guests'),
      price: this.parseInteger(price, 'price'),
      amenities: this.parseList(amenities) as Amenity[],
      author: {
        name: authorName,
        email: authorEmail,
        avatarPath: authorAvatar || undefined,
        type: authorType as UserType,
      },
      commentCount: 0,
      location: this.parseLocation(location),
    };
  }

  private parseList(value: string): string[] {
    return value.split(';').map((item) => item.trim()).filter((item) => item.length > 0);
  }

  private parseBoolean(value: string): boolean {
    if (value !== 'true' && value !== 'false') {
      throw new Error('Expected true or false');
    }
    return value === 'true';
  }

  private parseInteger(value: string, field: string): number {
    if (!/^-?\d+$/.test(value)) {
      throw new Error(`${field} must be an integer`);
    }
    return Number(value);
  }

  private parseLocation(value: string): Offer['location'] {
    const parts = value.split(';');
    if (parts.length !== 2 || parts.some((part) => !part.trim())) {
      throw new Error('Expected a latitude and longitude');
    }
    const [latitude, longitude] = parts.map(Number);
    return { latitude, longitude };
  }

  private async emitLine(line: string, lineNumber: number): Promise<void> {
    const trimmedLine = line.replace(/\r$/, '');

    if (trimmedLine.trim().length === 0) {
      return;
    }

    try {
      const offer = this.parseLineToOffer(trimmedLine);
      await new Promise<void>((resolve, reject) => {
        this.emit('offer', offer, resolve, reject);
      });
    } catch (error) {
      throw new Error(`Line ${lineNumber}: ${error instanceof Error ? error.message : String(error)}`, { cause: error });
    }
  }

  public async read(): Promise<void> {
    const readStream = createReadStream(this.filename, {
      encoding: 'utf-8',
      highWaterMark: CHUNK_SIZE,
    });

    let remainder = '';
    let lineNumber = 0;

    for await (const chunk of readStream) {
      const lines = `${remainder}${String(chunk)}`.split('\n');
      remainder = lines.pop() ?? '';

      for (const line of lines) {
        lineNumber++;
        await this.emitLine(line, lineNumber);
      }
    }

    if (remainder.length > 0) {
      lineNumber++;
      await this.emitLine(remainder, lineNumber);
    }

  }
}
