import type { History } from 'history';
import type { AxiosInstance, AxiosError } from 'axios';
import { createAsyncThunk } from '@reduxjs/toolkit';

import type { UserAuth, Offer, OfferListItem, Comment, CommentAuth, FavoriteAuth, UserRegister, NewOffer } from '../types/types';
import { ApiRoute, AppRoute, HttpCode } from '../const';
import { Token } from '../utils';
import type { ApiComment, ApiOffer, ApiOfferListItem, ApiUser } from '../api-mappers';
import { toComment, toOffer, toOfferListItem, toOfferRequest } from '../api-mappers';

type Extra = {
  api: AxiosInstance;
  history: History;
}

export const Action = {
  FETCH_OFFERS: 'offers/fetch',
  FETCH_OFFER: 'offer/fetch',
  POST_OFFER: 'offer/post-offer',
  EDIT_OFFER: 'offer/edit-offer',
  DELETE_OFFER: 'offer/delete-offer',
  FETCH_FAVORITE_OFFERS: 'offers/fetch-favorite',
  FETCH_PREMIUM_OFFERS: 'offers/fetch-premium',
  FETCH_COMMENTS: 'offer/fetch-comments',
  POST_COMMENT: 'offer/post-comment',
  POST_FAVORITE: 'offer/post-favorite',
  LOGIN_USER: 'user/login',
  LOGOUT_USER: 'user/logout',
  FETCH_USER_STATUS: 'user/fetch-status',
  REGISTER_USER: 'user/register'
};

export const fetchOffers = createAsyncThunk<OfferListItem[], undefined, { extra: Extra }>(
  Action.FETCH_OFFERS,
  async (_, { extra }) => {
    const { api } = extra;
    const { data } = await api.get<ApiOfferListItem[]>(ApiRoute.Offers);

    return data.map(toOfferListItem);
  });

export const fetchFavoriteOffers = createAsyncThunk<OfferListItem[], undefined, { extra: Extra }>(
  Action.FETCH_FAVORITE_OFFERS,
  async (_, { extra }) => {
    const { api } = extra;
    const { data } = await api.get<ApiOfferListItem[]>(ApiRoute.Favorites);

    return data.map(toOfferListItem);
  });

export const fetchOffer = createAsyncThunk<Offer, Offer['id'], { extra: Extra }>(
  Action.FETCH_OFFER,
  async (id, { extra }) => {
    const { api, history } = extra;

    try {
      const { data } = await api.get<ApiOffer>(`${ApiRoute.Offers}/${id}`);

      return toOffer(data);
    } catch (error) {
      const axiosError = error as AxiosError;

      if (axiosError.response?.status === HttpCode.NotFound) {
        history.push(AppRoute.NotFound);
      }

      return Promise.reject(error);
    }
  });

export const postOffer = createAsyncThunk<Offer, NewOffer, { extra: Extra }>(
  Action.POST_OFFER,
  async (newOffer, { extra }) => {
    const { api, history } = extra;
    const { data } = await api.post<ApiOffer>(ApiRoute.Offers, toOfferRequest(newOffer));
    history.push(`${AppRoute.Property}/${data.id}`);
    return toOffer(data);
  });

export const editOffer = createAsyncThunk<Offer, Offer, { extra: Extra }>(
  Action.EDIT_OFFER,
  async (offer, { extra }) => {
    const { api, history } = extra;
    const { data } = await api.put<ApiOffer>(`${ApiRoute.Offers}/${offer.id}`, toOfferRequest(offer));
    history.push(`${AppRoute.Property}/${data.id}`);
    return toOffer(data);
  });

export const deleteOffer = createAsyncThunk<string, string, { extra: Extra }>(
  Action.DELETE_OFFER,
  async (id, { extra }) => {
    const { api, history } = extra;
    await api.delete(`${ApiRoute.Offers}/${id}`);
    history.push(AppRoute.Root);
    return id;
  });

export const fetchPremiumOffers = createAsyncThunk<OfferListItem[], string, { extra: Extra }>(
  Action.FETCH_PREMIUM_OFFERS,
  async (cityName, { extra }) => {
    const { api } = extra;
    const { data } = await api.get<ApiOfferListItem[]>(`${ApiRoute.Cities}/${encodeURIComponent(cityName)}/premium`);

    return data.map(toOfferListItem);
  });

export const fetchComments = createAsyncThunk<Comment[], Offer['id'], { extra: Extra }>(
  Action.FETCH_COMMENTS,
  async (id, { extra }) => {
    const { api } = extra;
    const { data } = await api.get<ApiComment[]>(`${ApiRoute.Offers}/${id}/comments`);

    return data.map(toComment);
  });

export const fetchUserStatus = createAsyncThunk<UserAuth['email'], undefined, { extra: Extra }>(
  Action.FETCH_USER_STATUS,
  async (_, { extra }) => {
    const { api } = extra;

    if (!Token.get()) {
      throw new Error('No active session');
    }

    try {
      const { data } = await api.get<ApiUser>(ApiRoute.Login);

      return data.email;
    } catch (error) {
      const axiosError = error as AxiosError;

      if (axiosError.response?.status === HttpCode.NoAuth) {
        Token.drop();
      }

      return Promise.reject(error);
    }
  });

export const loginUser = createAsyncThunk<UserAuth['email'], UserAuth, { extra: Extra }>(
  Action.LOGIN_USER,
  async ({ email, password }, { dispatch, extra }) => {
    const { api, history } = extra;
    const { data } = await api.post<{ token: string; user: ApiUser }>(ApiRoute.Login, { email, password });
    const { token } = data;

    Token.save(token);
    dispatch(fetchOffers());
    dispatch(fetchFavoriteOffers());
    history.push(AppRoute.Root);

    return data.user.email;
  });

export const logoutUser = createAsyncThunk<void, undefined, { extra: Extra }>(
  Action.LOGOUT_USER,
  async (_, { dispatch, extra }) => {
    const { api } = extra;

    try {
      await api.post(ApiRoute.Logout);
    } catch (error) {
      if ((error as AxiosError).response?.status !== HttpCode.NoAuth) {
        throw error;
      }
    }

    Token.drop();
    dispatch(fetchOffers());
  });

export const registerUser = createAsyncThunk<void, UserRegister, { extra: Extra }>(
  Action.REGISTER_USER,
  async ({ email, password, name, avatar, isPro }, { extra }) => {
    const { api, history } = extra;
    const credentials = { email, password };
    await api.post(ApiRoute.Register, { ...credentials, name, userType: isPro ? 'pro' : 'regular' });

    if (avatar) {
      try {
        const { data } = await api.post<{ token: string }>(ApiRoute.Login, credentials);
        const payload = new FormData();
        payload.append('avatar', avatar);
        await api.post(ApiRoute.Avatar, payload, {
          headers: { Authorization: `Bearer ${data.token}` },
        });
      } finally {
        history.push(AppRoute.Login);
      }
      return;
    }

    history.push(AppRoute.Login);
  });


export const postComment = createAsyncThunk<Comment, CommentAuth, { extra: Extra }>(
  Action.POST_COMMENT,
  async ({ id, comment, rating }, { extra }) => {
    const { api } = extra;
    const { data } = await api.post<ApiComment>(`${ApiRoute.Offers}/${id}/comments`, { text: comment, rating });

    return toComment(data);
  });

export const postFavorite = createAsyncThunk<OfferListItem | null, FavoriteAuth, { extra: Extra }>(
  Action.POST_FAVORITE,
  async ({ id, status }, { extra }) => {
    const { api, history } = extra;

    try {
      const url = `${ApiRoute.Offers}/${id}/favorites`;
      if (status === 0) {
        await api.delete(url);
        return null;
      }

      const { data } = await api.post<ApiOfferListItem>(url);
      return toOfferListItem(data);
    } catch (error) {
      const axiosError = error as AxiosError;

      if (axiosError.response?.status === HttpCode.NoAuth) {
        history.push(AppRoute.Login);
      }

      return Promise.reject(error);
    }
  });
