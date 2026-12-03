# Инструменты и проверки

## Ветки, PR и журналы задач

1. Перед изменениями для каждой задачи обнови сведения об удалённом репозитории и создай отдельную ветку от актуального `main` (`origin/main`, если `origin` — основной удалённый репозиторий).
2. По ходу работы веди отчёт о задаче в отдельном Markdown-файле непосредственно в `docs/task-progress/`. Имя файла формируй по названию задачи. Для нумерованной задачи добавляй её номер, например `docs/task-progress/01-app-shell.md`. Записывай изменения, решения и результаты проверок.
3. По завершении задачи опубликуй её ветку и создай PR из этой ветки в `main`. В теле PR кратко опиши выполненную работу на русском языке.

## Форматирование и линтинг

Используем команды из `package.json`, если они определены. После установки зависимостей инструменты можно запускать напрямую. Ниже пример для pnpm:

```bash
pnpm exec oxlint src      # линтинг и проверка типов
pnpm exec oxfmt --check src
pnpm exec vitest run
```

## Форматирование (oxfmt)

- Процесс форматирования автоматизирован (`oxfmt.config.ts`): без точек с запятой, одинарные кавычки, ширина строки 120, автосортировка импортов группами (side-effect → type-import → builtin/external → internal → relative).
- Не правим форматирование и порядок импортов вручную — это делает oxfmt.
- Для удобства работы рекомендуется добавить в IDE автоматическое форматирование при сохранении файла.

## Линтинг (oxlint)

- `oxlint.config.ts` включает проверку типов (`oxlint-tsgolint`) и использует JS-плагины `eslint-plugin-sonarjs` и `eslint-plugin-react-you-might-not-need-an-effect`. Эти пакеты должны быть установлены для запуска с данным конфигом.
- Для удобства работы рекомендуется добавить в IDE плагин oxc для подсветки ошибок и (опционально) автоматическое исправление возможных проблем при сохранении файла.

## Git-хуки и проверки перед PR

- Перед PR проверяем форматирование, линтинг, типы и тесты, которых касаются изменения.
- Если проект настраивает Git-хуки и CI, используем те же команды, что и при локальной проверке.

## Ключевые правила линтера

Линтер настроен поштучно (все категории выключены, правила включены явно), работает type-aware. Полный список — в `oxlint.config.ts`. Правила, которые чаще всего влияют на код:

| Правило                                                                                 | Уровень      | Что требует                                                                 |
| --------------------------------------------------------------------------------------- | ------------ | --------------------------------------------------------------------------- |
| `typescript/no-explicit-any`                                                            | error        | Без `any`; используем точные типы или `unknown` + сужение                   |
| `typescript/no-non-null-assertion`                                                      | error        | Без `!`; проверяем на `null`/`undefined`, используем `?.` и `??`            |
| `typescript/no-floating-promises`                                                       | error        | Каждый промис — `await`, `void` или `.catch`                                |
| `typescript/consistent-type-imports` / `-exports`                                       | warn         | `import type` / `export type` для типов                                     |
| `typescript/consistent-type-assertions`                                                 | warn         | Минимум `as`, предпочитаем `satisfies`                                      |
| `typescript/ban-ts-comment`                                                             | warn         | Только `@ts-expect-error` с описанием                                       |
| `eslint/no-console`                                                                     | error        | Разрешены только `console.info`, `console.warn`, `console.error`            |
| `eslint/no-param-reassign`, `eslint/no-var`                                             | error        | Не мутируем параметры, без `var`                                            |
| `eslint/no-restricted-imports`                                                          | error        | Именованные импорты из `react`, без `FC`. Локальные импорты `*.module.scss` |
| `eslint/func-style` (`expression`)                                                      | warn         | Функции и компоненты — стрелочные выражения                                 |
| `eslint/max-lines` (500), `max-depth` (3), `max-params` (3), `max-nested-callbacks` (3) | warn         | Лимиты сложности                                                            |
| `sonarjs-js/cognitive-complexity`                                                       | error        | Держим функции маленькими, используем ранний возврат                        |
| `import/no-default-export`                                                              | error        | Только именованные экспорты (исключения: `*.config.*`)                      |
| `unicorn/filename-case`                                                                 | warn         | Имена файлов — `camelCase` или `PascalCase`                                 |
| `react/prefer-function-component`                                                       | error        | Только функциональные компоненты                                            |
| `react/rules-of-hooks`, `react/exhaustive-deps`                                         | warn / error | Правила хуков                                                               |
| `react/react-compiler`                                                                  | warn         | Сообщает о bailout'ах React Compiler                                        |
| `react-you-might-not-need-an-effect-js/*`                                               | warn         | Лишние `useEffect` и производное состояние                                  |
| `jsx-a11y/*`                                                                            | error        | Весь набор правил доступности                                               |
| `react/no-danger`                                                                       | error        | Без `dangerouslySetInnerHTML`                                               |
