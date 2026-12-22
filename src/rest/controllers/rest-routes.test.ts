import 'reflect-metadata';
import assert from 'node:assert/strict';
import { randomBytes } from 'node:crypto';
import { once } from 'node:events';
import { mkdtempSync } from 'node:fs';
import { readdir, readFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { after, before, test } from 'node:test';
import { setTimeout } from 'node:timers/promises';
import { SignJWT } from 'jose';
import { Config, RestSchema } from '../../shared/libs/config/index.js';
import { DatabaseClient } from '../../shared/libs/database-client/index.js';
import { Logger } from '../../shared/libs/logger/index.js';
import { CommentService, CreateCommentDto } from '../../shared/modules/comment/index.js';
import { CreateOfferDto, OfferService, UpdateOfferDto } from '../../shared/modules/offer/index.js';
import { UserService } from '../../shared/modules/user/index.js';
import { AppExceptionFilter, HttpErrorExceptionFilter } from '../exception-filters/index.js';
import { createAccessToken } from '../helpers/auth.js';
import { AVATAR_URL_PATH, DEFAULT_AVATAR_URL } from '../helpers/avatar.js';
import { RestApplication } from '../rest.application.js';
import { CommentController, FavoritesController, OfferController, UserController } from './index.js';

const id = '0123456789abcdef01234567';
const existingOfferId = '0123456789abcdef01234568';
const avatarUserId = randomBytes(12).toString('hex');
const otherUserId = randomBytes(12).toString('hex');
const secret = randomBytes(32).toString('hex');
const tempDirectory = mkdtempSync(join(tmpdir(), 'six-cities-'));
const uploadDirectory = join(tempDirectory, 'avatars');
const noop = () => undefined;
const logger: Logger = { info: noop, error: noop, warn: noop, debug: noop };
const config = { get: (key: keyof RestSchema) => key === 'UPLOAD_DIRECTORY' ? uploadDirectory : secret } as Config<RestSchema>;
const user = { id: avatarUserId, email: 'user@example.com' };
const usersById = new Map([[avatarUserId, user], [otherUserId, { id: otherUserId, email: 'other@example.com' }]]);
const offer = {
  id: existingOfferId, title: 'An apartment in Paris', postDate: new Date('2025-01-01T00:00:00Z'), city: 'Paris',
  location: { latitude: 48.9, longitude: 2.4 }, previewImage: 'https://example.com/room.jpg',
  isPremium: false, rating: 0, type: 'apartment', price: 100, commentCount: 0, authorId: user,
};
const withFavorite = (userId?: string) => ({ ...offer, isFavorite: userId === avatarUserId });
const offers = {
  find: async (_limit?: number, userId?: string) => [withFavorite(userId)],
  findPremiumByCity: async (_city: string, userId?: string) => [withFavorite(userId)],
  findById: async (offerId: string, userId?: string) => offerId === existingOfferId ? withFavorite(userId) : null,
  create: async (dto: CreateOfferDto, authorId: string) => ({
    ...offer, authorId, postDate: dto.publishDate ?? offer.postDate,
  }),
  updateById: async (_offerId: string, dto: UpdateOfferDto, userId?: string) => ({
    ...withFavorite(userId), postDate: dto.publishDate ?? offer.postDate,
  }),
  deleteById: async () => offer,
  addFavorite: async (_offerId: string, userId: string) => withFavorite(userId),
} as unknown as OfferService;
const users = {
  findFavoriteOffers: async (userId: string) => userId === avatarUserId ? [withFavorite(userId)] : [],
  findById: async (userId: string) => usersById.get(userId) ?? null,
  verifyUser: async ({ email, password }: { email: string; password: string }) =>
    email === user.email && password === 'password123' ? user : null,
  removeFavoriteOffer: async (userId: string) => userId === avatarUserId ? user : null,
  updateAvatar: async (userId: string, avatarPath: string) => userId === avatarUserId ? { id: userId, avatarPath } : null,
} as unknown as UserService;
const comments = {
  create: async (dto: CreateCommentDto) => ({ ...dto, id, authorId: dto.authorId, postDate: new Date() }),
  findByOfferId: async () => [],
} as unknown as CommentService;
const application = new RestApplication(
  logger,
  config,
  {} as DatabaseClient,
  new UserController(logger, config, users),
  new OfferController(logger, config, offers, users),
  new FavoritesController(logger, config, users, offers),
  new CommentController(logger, config, comments, offers, users),
  new HttpErrorExceptionFilter(logger),
  new AppExceptionFilter(logger),
);
application.registerMiddleware();
application.registerRoutes();
application.registerExceptionFilters();
const server = application['expressApp'].listen(0, '127.0.0.1');
let url: string;
let token: string;
let otherToken: string;

before(async () => {
  await once(server, 'listening');
  const address = server.address();
  assert(address && typeof address !== 'string');
  url = `http://127.0.0.1:${address.port}`;
  [token, otherToken] = await Promise.all([createAccessToken(avatarUserId, secret), createAccessToken(otherUserId, secret)]);
});

after(async () => {
  server.close();
  server.closeAllConnections();
  await rm(tempDirectory, { recursive: true, force: true });
});

function request(path: string, method = 'GET', body?: unknown, accessToken?: string) {
  const headers = new Headers();

  if (accessToken) {
    headers.set('Authorization', `Bearer ${accessToken}`);
  }

  if (body !== undefined) {
    headers.set('Content-Type', 'application/json');
  }

  const prefix = path.startsWith(AVATAR_URL_PATH) ? '' : '/api';
  return fetch(`${url}${prefix}${path}`, {
    method,
    headers,
    body: JSON.stringify(body),
  });
}

function uploadAvatar(body: FormData) {
  return fetch(`${url}/api/users/avatar`, { method: 'POST', headers: { Authorization: `Bearer ${token}` }, body });
}

test('handles CORS preflight globally and preserves authorization on the actual request', async () => {
  const origin = 'https://client.example.com';
  const preflight = await fetch(`${url}/api/favorites`, {
    method: 'OPTIONS',
    headers: {
      Origin: origin,
      'Access-Control-Request-Method': 'GET',
      'Access-Control-Request-Headers': 'authorization',
    },
  });
  assert.equal(preflight.status, 204);
  assert.equal(preflight.headers.get('Access-Control-Allow-Origin'), '*');
  assert.match(preflight.headers.get('Access-Control-Allow-Headers') ?? '', /authorization/i);

  for (const [path, status] of [['/api/favorites', 401], ['/api/missing', 404], [DEFAULT_AVATAR_URL, 200]] as const) {
    const response = await fetch(`${url}${path}`, { headers: { Origin: origin } });
    assert.equal(response.status, status);
    assert.equal(response.headers.get('Access-Control-Allow-Origin'), '*');
  }
});

test('rejects malformed identifiers on every offer route before reaching the service', async () => {
  for (const [method, suffix] of [
    ['GET', ''], ['PUT', ''], ['DELETE', ''], ['GET', '/comments'], ['POST', '/comments'],
    ['POST', '/favorites'], ['DELETE', '/favorites'],
  ]) {
    const response = await request(`/offers/invalid${suffix}`, method, undefined, token);
    assert.equal(response.status, 400, `${method} ${suffix}`);
    assert.equal((await response.json()).details[0].field, 'offerId');
  }
});

test('validates a partial offer update and does not treat null as omitted', async () => {
  assert.equal((await request(`/offers/${id}`, 'PUT', { rooms: null }, token)).status, 400);
  assert.equal((await request(`/offers/${id}`, 'PUT', { coordinates: [] }, token)).status, 400);
  assert.equal((await request(`/offers/${id}`, 'PUT', { coordinates: { latitude: 12 } }, token)).status, 400);
  assert.equal((await request(`/offers/${id}`, 'PUT', { coordinates: { latitude: 91, longitude: 2 } }, token)).status, 400);
  assert.equal((await request(`/offers/${id}`, 'PUT', { rooms: 3 }, token)).status, 404);
  assert.equal((await request(`/offers/${id}`, 'PUT', { publishDate: null }, token)).status, 400);
});

test('rejects invalid credentials and invalid comment data before database access', async () => {
  assert.equal((await request('/users/register', 'POST', { email: 'invalid' })).status, 400);
  assert.equal((await request('/users/login', 'POST', { email: [], password: 'valid123' })).status, 400);
  assert.equal((await request(`/offers/${id}/comments`, 'POST', { text: 'Valid comment', rating: 6 }, token)).status, 400);
  assert.equal((await request(`/offers/${id}/comments`, 'POST', { text: 'Valid comment', rating: 5 }, token)).status, 404);
});

test('requires all offer fields and uses the token subject for the offer author', async () => {
  const preview = 'https://example.com/room.jpg';
  const body = {
    title: 'An apartment in Paris',
    description: 'An apartment with room for two guests',
    city: 'Paris',
    preview,
    photos: Array(6).fill(preview),
    isPremium: false,
    housingType: 'apartment',
    rooms: 1,
    guests: 2,
    price: 100,
    amenities: ['Breakfast'],
    coordinates: { latitude: 48, longitude: 2 },
  };

  assert.equal((await request('/offers', 'POST', {}, token)).status, 400);
  assert.equal((await request('/offers', 'POST', { ...body, photos: [preview] }, token)).status, 400);
  assert.equal((await request('/offers', 'POST', body, token)).status, 201);
  const publishDate = '2024-02-29T12:00:00.000Z';
  assert.equal((await request('/offers', 'POST', { ...body, publishDate: '2025-02-29T12:00:00Z' }, token)).status, 400);
  const response = await request('/offers', 'POST', { ...body, authorId: otherUserId, publishDate }, token);
  assert.equal(response.status, 201);
  const created = await response.json();
  assert.equal(created.author.id, avatarUserId);
  assert.equal(created.publishDate, publishDate);
  const edited = await request(`/offers/${existingOfferId}`, 'PUT', { publishDate }, token);
  assert.equal(edited.status, 200);
  assert.equal((await edited.json()).publishDate, publishDate);
});

test('allows only the author to edit or delete an offer', async () => {
  const path = `/offers/${existingOfferId}`;
  assert.equal((await request(`/offers/${id}`, 'DELETE', undefined, token)).status, 404);
  assert.equal((await request(path, 'DELETE', undefined, otherToken)).status, 403);
  assert.equal((await request(path, 'PUT', { rooms: 2 }, otherToken)).status, 403);
  assert.equal((await request(path, 'PUT', { rooms: 2 }, token)).status, 200);
  assert.equal((await request(path, 'DELETE', undefined, token)).status, 204);
});

test('rejects anonymous requests on private routes', async () => {
  for (const [method, path] of [
    ['GET', '/users/login'], ['POST', '/users/avatar'], ['POST', '/users/logout'],
    ['POST', '/offers'], ['PUT', `/offers/${id}`], ['DELETE', `/offers/${id}`],
    ['POST', `/offers/${id}/comments`], ['GET', '/favorites'],
    ['POST', `/offers/${id}/favorites`], ['DELETE', `/offers/${id}/favorites`],
  ]) {
    const response = await request(path, method);
    assert.equal(response.status, 401, `${method} ${path}`);
    assert.equal(response.headers.get('WWW-Authenticate'), 'Bearer');
  }
});

test('allows logout only with a valid token and blocks registration for authenticated users', async () => {
  assert.equal((await request('/users/register', 'POST', {}, token)).status, 403);
  assert.equal((await request('/users/register', 'POST', {}, 'invalid')).status, 400);
  assert.equal((await request('/users/logout', 'POST', undefined, 'invalid')).status, 401);
  assert.equal((await request('/users/logout', 'POST', undefined, token)).status, 204);
  assert.equal((await request(`/offers/${existingOfferId}/comments`)).status, 200);
});

test('issues a JWT on login and rejects invalid, expired or unknown-user tokens', async () => {
  assert.equal((await request('/users/login', 'POST', { email: user.email, password: 'bad-password' })).status, 401);
  const login = await request('/users/login', 'POST', { email: user.email, password: 'password123' });
  assert.equal(login.status, 200);
  const { token: issuedToken } = await login.json();
  const status = await request('/users/login', 'GET', undefined, issuedToken);
  assert.equal(status.status, 200);
  assert.equal((await status.json()).id, avatarUserId);

  const expired = await new SignJWT().setProtectedHeader({ alg: 'HS256' })
    .setSubject(avatarUserId).setExpirationTime(1).sign(Buffer.from(secret));
  const unknownUser = await createAccessToken(id, secret);
  const forged = await createAccessToken(avatarUserId, randomBytes(32).toString('hex'));
  for (const invalidToken of ['invalid', expired, unknownUser, forged]) {
    assert.equal((await request('/users/login', 'GET', undefined, invalidToken)).status, 401);
  }
});

test('uses the token subject for comments and all favorite operations', async () => {
  const path = `/offers/${existingOfferId}`;
  const comment = await request(`${path}/comments`, 'POST', { text: 'Valid comment', rating: 5, authorId: otherUserId }, token);
  assert.equal(comment.status, 201);
  assert.equal((await comment.json()).author.id, avatarUserId);

  const list = await request(`/favorites?userId=${otherUserId}`, 'GET', undefined, token);
  assert.equal(list.status, 200);
  assert.equal((await list.json())[0].id, existingOfferId);
  const favorite = await request(`${path}/favorites?userId=${otherUserId}`, 'POST', undefined, token);
  assert.equal(favorite.status, 201);
  assert.equal((await favorite.json()).isFavorite, true);
  assert.equal((await request(`${path}/favorites?userId=${otherUserId}`, 'DELETE', undefined, token)).status, 204);
});

test('personalizes the favorite flag on public offer routes', async () => {
  for (const path of ['/offers', '/cities/Paris/premium', `/offers/${existingOfferId}`]) {
    for (const accessToken of [undefined, 'invalid', token, otherToken]) {
      const response = await request(`${path}?userId=${avatarUserId}`, 'GET', undefined, accessToken);
      assert.equal(response.status, 200);
      const result = await response.json();
      assert.equal((Array.isArray(result) ? result[0] : result).isFavorite, accessToken === token);
    }
  }
});

test('uses the city center rather than the coordinates of the property', async () => {
  const response = await request('/offers');
  assert.equal(response.status, 200);
  const [listedOffer] = await response.json();
  assert.deepEqual(listedOffer.city, { name: 'Paris', coordinates: { latitude: 48.85661, longitude: 2.351499 } });
  assert.equal(listedOffer.rating, 1);
});

test('rejects an avatar whose reported image type does not match its contents', async () => {
  const body = new FormData();
  body.set('avatar', new Blob(['not a JPEG'], { type: 'image/jpeg' }), 'avatar.jpg');
  const response = await uploadAvatar(body);
  assert.equal(response.status, 400);
});

test('rejects an avatar larger than 5 MiB', async () => {
  const body = new FormData();
  body.set('avatar', new Blob([new Uint8Array(5 * 1024 * 1024 + 1)], { type: 'image/png' }), 'avatar.png');
  const response = await uploadAvatar(body);
  assert.equal(response.status, 400);
  assert.equal((await response.json()).message, 'Invalid avatar upload');
});

test('stores an uploaded avatar for the token subject and serves the original image bytes', async (t) => {
  const image = await readFile(new URL('../../../markup/img/avatar-max.jpg', import.meta.url));
  const body = new FormData();
  body.set('userId', otherUserId);
  body.set('avatar', new Blob([new Uint8Array(image)], { type: 'image/jpeg' }), 'avatar.jpg');
  const response = await uploadAvatar(body);
  assert.equal(response.status, 200);
  const { avatarUrl } = await response.json();
  assert.match(avatarUrl, /^\/avatars\/[\w-]{21}\.jpe?g$/);
  assert(!avatarUrl.includes(avatarUserId));
  const imageResponse = await request(avatarUrl);
  assert.equal(imageResponse.status, 200);
  assert.deepEqual(Buffer.from(await imageResponse.arrayBuffer()), image);

  const truncated = new FormData();
  truncated.set('avatar', new Blob([new Uint8Array(image.subarray(0, image.length - 10))], {
    type: 'image/jpeg',
  }), 'avatar.jpg');
  assert.equal((await uploadAvatar(truncated)).status, 400);
  assert.deepEqual(Buffer.from(await (await request(avatarUrl)).arrayBuffer()), image);

  const secondResponse = await uploadAvatar(body);
  assert.equal(secondResponse.status, 200);
  const secondAvatarUrl = (await secondResponse.json()).avatarUrl;
  assert.notEqual(secondAvatarUrl, avatarUrl);

  t.mock.method(users, 'updateAvatar', async () => null);
  assert.equal((await uploadAvatar(body)).status, 404);
  for (let attempt = 0; attempt < 20 && (await readdir(uploadDirectory)).length > 2; attempt++) {
    await setTimeout(10);
  }
  assert.deepEqual((await readdir(uploadDirectory)).sort(), [avatarUrl, secondAvatarUrl]
    .map((path: string) => path.split('/').pop()).sort());
});

test('stores a PNG avatar using its MIME type', async () => {
  const image = await readFile(new URL('../../../markup/img/no-places.png', import.meta.url));
  const body = new FormData();
  body.set('avatar', new Blob([new Uint8Array(image)], { type: 'image/png' }), 'avatar.jpg');
  const response = await uploadAvatar(body);
  assert.equal(response.status, 200);
  const { avatarUrl } = await response.json();
  assert.match(avatarUrl, /\.png$/);
  assert.deepEqual(Buffer.from(await (await request(avatarUrl)).arrayBuffer()), image);
});
