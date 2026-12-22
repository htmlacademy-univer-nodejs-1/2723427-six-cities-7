import { configureStore } from '@reduxjs/toolkit';

import { createAPI } from '../api';
import { rootReducer } from './root-reducer';
import { fetchOffers, fetchFavoriteOffers, fetchUserStatus } from './action';
import history from '../history';

const api = createAPI();
const store = configureStore({
  reducer: rootReducer,
  middleware: (getDefaultMiddleware) => getDefaultMiddleware({
    thunk: {
      extraArgument: {
        api,
        history
      },
    },
  }),
});

void store.dispatch(fetchUserStatus()).then((action) => {
  store.dispatch(fetchOffers());

  if (fetchUserStatus.fulfilled.match(action)) {
    store.dispatch(fetchFavoriteOffers());
  }
});

export default store;
