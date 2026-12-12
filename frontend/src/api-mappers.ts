import { BACKEND_URL } from './api';
import type { Comment, Location, NewOffer, Offer, OfferListItem, User } from './types/types';

export type ApiUser = Omit<User, 'isPro'> & { userType: 'regular' | 'pro' };

export type ApiOfferListItem = Pick<OfferListItem, 'id' | 'title' | 'isFavorite' | 'isPremium' | 'rating' | 'price'> & {
  city: { name: OfferListItem['city']['name']; coordinates: Location };
  preview: string;
  housingType: OfferListItem['type'];
};

export type ApiOffer = ApiOfferListItem & {
  description: string;
  photos: string[];
  rooms: number;
  guests: number;
  amenities: string[];
  coordinates: Location;
  author: ApiUser;
};

export type ApiComment = Pick<Comment, 'id' | 'rating'> & {
  text: string;
  publishDate: string;
  author: ApiUser;
};

const toUser = ({ name, email, avatarUrl, userType }: ApiUser): User => ({
  name,
  email,
  avatarUrl: new URL(avatarUrl, BACKEND_URL).href,
  isPro: userType === 'pro',
});

export const toOfferListItem = ({ city, preview, housingType, ...offer }: ApiOfferListItem): OfferListItem => ({
  ...offer,
  city: { name: city.name, location: city.coordinates },
  previewImage: preview,
  type: housingType,
});

export const toOffer = ({ description, photos, rooms, guests, amenities, coordinates, author, ...offer }: ApiOffer): Offer => ({
  ...toOfferListItem(offer),
  description,
  images: photos,
  bedrooms: rooms,
  maxAdults: guests,
  goods: amenities,
  location: coordinates,
  host: toUser(author),
});

export const toOfferRequest = (offer: NewOffer) => ({
  title: offer.title,
  description: offer.description,
  city: offer.city.name,
  preview: offer.previewImage,
  photos: offer.images,
  isPremium: offer.isPremium,
  housingType: offer.type,
  rooms: offer.bedrooms,
  guests: offer.maxAdults,
  price: offer.price,
  amenities: offer.goods,
  coordinates: offer.location,
});

export const toComment = ({ id, text, publishDate, rating, author }: ApiComment): Comment => ({
  id,
  comment: text,
  date: publishDate,
  rating,
  user: toUser(author),
});
