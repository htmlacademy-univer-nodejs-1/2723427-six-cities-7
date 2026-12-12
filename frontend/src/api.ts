import axios, { AxiosInstance, AxiosRequestConfig, AxiosError } from 'axios';
import { toast } from 'react-toastify';

import { Token } from './utils';
import { ApiRoute, HttpCode } from './const';

export const BACKEND_URL = process.env.REACT_APP_API_URL || 'http://localhost:4000/api';
const REQUEST_TIMEOUT = 5000;

export const createAPI = (): AxiosInstance => {
  const api = axios.create({
    baseURL: BACKEND_URL,
    timeout: REQUEST_TIMEOUT,
  });

  api.interceptors.request.use(
    (config: AxiosRequestConfig) => {
      const token = Token.get();

      if (token && !config.headers.Authorization) {
        config.headers.Authorization = `Bearer ${token}`;
      }

      return config;
    }
  );

  api.interceptors.response.use(
    (response) => response,
    (error: AxiosError<{ message?: string; details?: { message: string }[] }>) => {
      const isExpiredSessionCheck = error.config?.method === 'get'
        && error.config.url === ApiRoute.Login
        && error.response?.status === HttpCode.NoAuth;

      if (!isExpiredSessionCheck) {
        const body = error.response?.data;
        toast.warn(body?.details?.[0]?.message || body?.message || error.message);
      }

      return Promise.reject(error);
    }
  );

  return api;
};
