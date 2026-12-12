import { createSlice } from '@reduxjs/toolkit';

import type { SiteData } from '../../types/state';
import { StoreSlice, SubmitStatus } from '../../const';
import {
  deleteOffer,
  editOffer,
  fetchComments,
  fetchFavoriteOffers,
  fetchOffer,
  fetchOffers,
  fetchPremiumOffers,
  logoutUser,
  postComment,
  postFavorite,
  postOffer,
} from '../action';

const initialState: SiteData = {
  offers: [],
  isOffersLoading: false,
  offer: null,
  currentOfferId: null,
  isOfferLoading: false,
  favoriteOffers: [],
  isFavoriteOffersLoading: false,
  premiumOffers: [],
  comments: [],
  commentStatus: SubmitStatus.Still,
};

export const siteData = createSlice({
  name: StoreSlice.SiteData,
  initialState,
  reducers: {},
  extraReducers(builder) {
    builder
      .addCase(fetchOffers.pending, (state) => {
        state.isOffersLoading = true;
      })
      .addCase(fetchOffers.fulfilled, (state, action) => {
        state.offers = action.payload;
        state.isOffersLoading = false;
      })
      .addCase(fetchOffers.rejected, (state) => {
        state.isOffersLoading = false;
      })
      .addCase(fetchFavoriteOffers.pending, (state) => {
        state.isFavoriteOffersLoading = true;
      })
      .addCase(fetchFavoriteOffers.fulfilled, (state, action) => {
        state.favoriteOffers = action.payload;
        state.isFavoriteOffersLoading = false;
      })
      .addCase(fetchFavoriteOffers.rejected, (state) => {
        state.isFavoriteOffersLoading = false;
      })
      .addCase(fetchOffer.pending, (state, action) => {
        if (state.currentOfferId !== action.meta.arg) {
          state.currentOfferId = action.meta.arg;
          state.offer = null;
          state.premiumOffers = [];
          state.comments = [];
          state.commentStatus = SubmitStatus.Still;
        }
        state.isOfferLoading = true;
      })
      .addCase(fetchOffer.fulfilled, (state, action) => {
        if (state.currentOfferId === action.meta.arg) {
          state.offer = action.payload;
          state.isOfferLoading = false;
        }
      })
      .addCase(fetchOffer.rejected, (state, action) => {
        if (state.currentOfferId === action.meta.arg) {
          state.isOfferLoading = false;
        }
      })
      .addCase(postOffer.fulfilled, (state, action) => {
        state.offers = [action.payload, ...state.offers.filter(({ id }) => id !== action.payload.id)];
      })
      .addCase(editOffer.fulfilled, (state, action) => {
        state.offers = state.offers.map((offer) => offer.id === action.payload.id ? action.payload : offer);
        state.favoriteOffers = state.favoriteOffers.map((offer) => offer.id === action.payload.id ? action.payload : offer);
      })
      .addCase(deleteOffer.fulfilled, (state, action) => {
        state.offers = state.offers.filter(({ id }) => id !== action.payload);
        state.favoriteOffers = state.favoriteOffers.filter(({ id }) => id !== action.payload);
      })
      .addCase(fetchPremiumOffers.fulfilled, (state, action) => {
        if (state.offer?.city.name === action.meta.arg) {
          state.premiumOffers = action.payload;
        }
      })
      .addCase(fetchComments.fulfilled, (state, action) => {
        if (state.currentOfferId === action.meta.arg) {
          const loadedIds = new Set(action.payload.map(({ id }) => id));
          state.comments = [...action.payload, ...state.comments.filter(({ id }) => !loadedIds.has(id))];
        }
      })
      .addCase(postComment.pending, (state) => {
        state.commentStatus = SubmitStatus.Pending;
      })
      .addCase(postComment.fulfilled, (state, action) => {
        if (state.currentOfferId === action.meta.arg.id) {
          state.comments = [action.payload, ...state.comments.filter(({ id }) => id !== action.payload.id)];
          state.commentStatus = SubmitStatus.Fullfilled;
        }
      })
      .addCase(postComment.rejected, (state, action) => {
        if (state.currentOfferId === action.meta.arg.id) {
          state.commentStatus = SubmitStatus.Rejected;
        }
      })
      .addCase(postFavorite.fulfilled, (state, action) => {
        const { id } = action.meta.arg;
        const isFavorite = action.payload !== null;

        state.offers = state.offers.map((offer) => offer.id === id ? { ...offer, isFavorite } : offer);
        state.premiumOffers = state.premiumOffers.map((offer) => offer.id === id ? { ...offer, isFavorite } : offer);

        if (state.offer?.id === id) {
          state.offer.isFavorite = isFavorite;
        }

        const favorites = state.favoriteOffers.filter((offer) => offer.id !== id);
        state.favoriteOffers = action.payload ? [...favorites, action.payload] : favorites;
      })
      .addCase(logoutUser.fulfilled, (state) => {
        state.favoriteOffers = [];
      });
  }
});
