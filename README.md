# Дневник силовых тренировок

## Требования

- Node.js 22.13+ в ветке 22.x или Node.js 24 и новее.
- pnpm 11.25.0.

## Локальный запуск

В корне репозитория выполните:

```bash
pnpm install --frozen-lockfile
pnpm dev
```

Откройте адрес из строки `Local` в терминале. По умолчанию это [http://localhost:5173/](http://localhost:5173/).

## Просмотр production-сборки

После установки зависимостей выполните:

```bash
pnpm build
pnpm preview
```

Откройте адрес из строки `Local` в терминале. По умолчанию это [http://localhost:4173/](http://localhost:4173/).
