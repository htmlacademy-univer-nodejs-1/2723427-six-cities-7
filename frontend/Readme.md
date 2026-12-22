# Фронтенд проекта «Шесть городов»

1. В корне проекта настройте `.env` по `.env.example`. Укажите `JWT_SECRET` длиной от 32 байт и `SALT` для хеширования паролей. Запустите MongoDB и REST API.

   ```sh
   docker compose up -d --wait db
   npm ci
   npm run start:dev
   ```
2. Установите зависимости и запустите фронтенд.

   ```sh
   cd frontend
   npm ci
   npm start
   ```

3. Откройте приложение по адресу `http://localhost:3000`.

По умолчанию фронтенд обращается к `http://localhost:4000/api`. Для другого адреса скопируйте `.env.example` в `.env.local`, измените `REACT_APP_API_URL` и перезапустите фронтенд.

Для сборки выполните `npm run build` из директории `frontend`.
