import { CITIES, Sorting, TYPES } from '../const';

export type CityName = typeof CITIES[number];
export type Type = typeof TYPES[number];
export type SortName = keyof typeof Sorting;

export type Location = {
  latitude: number;
  longitude: number;
};

export type City = {
  name: CityName;
  location: Location;
};

export type User = {
  name: string;
  avatarUrl: string;
  isPro: boolean;
  email: string;
};

export type UserAuth = Pick<User, 'email'> & { password: string };
export type CommentAuth = Pick<Comment, 'comment' | 'rating'> &
  Pick<Offer, 'id'>;
export type FavoriteAuth = Pick<Offer, 'id'> & { status: 1 | 0 };
export type UserRegister = UserAuth & Pick<User, 'name' | 'isPro'> & { avatar?: File };

export type Comment = {
  id: string;
  comment: string;
  date: string;
  rating: number;
  user: User;
};

export type OfferListItem = {
  id: string;
  price: number;
  rating: number;
  title: string;
  isPremium: boolean;
  isFavorite: boolean;
  city: City;
  previewImage: string;
  type: Type;
};

export type NewOffer = Pick<OfferListItem, 'title' | 'city' | 'previewImage' | 'isPremium' | 'type' | 'price'> & {
  bedrooms: number;
  description: string;
  goods: string[];
  images: string[];
  maxAdults: number;
  location: Location;
};

export type Offer = OfferListItem & NewOffer & { host: User };
