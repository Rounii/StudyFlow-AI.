# StudyFlow AI

Платформа подготовки к экзаменам по собственным лекциям: конспекты, карточки, тесты и статистика обучения.

## Стек
- Next.js 15 + React + TypeScript
- Supabase Auth, Postgres, Storage + Row Level Security
- OpenAI-compatible AI API
- Chunk-based document processing

## Запуск
1. `npm install`
2. Скопируйте `.env.example` в `.env.local` и заполните Supabase и AI-переменные.
3. Создайте проект Supabase, выполните `supabase/schema.sql` в SQL Editor.
4. `npm run dev`

## Архитектура больших лекций
Файлы хранятся в приватном Supabase Storage, а не в Git или памяти браузера. Обработка разделяется на небольшие смысловые фрагменты, каждый обрабатывается отдельно; затем результаты объединяются в конспект. Генерация карточек и теста идёт отдельными этапами. Для production рекомендуется вынести эту цепочку в очередь фоновых задач (например, Supabase Queues/pgmq или отдельный worker), сохранять результат каждого этапа и поддерживать повторный запуск после ошибки. API route в этом стартовом репозитории демонстрирует chunking и последовательную обработку, но ещё не является очередью production-класса.

## Ограничения стартовой версии
UI является демонстрационным каркасом. Для полноценного multi-user запуска необходимо завершить auth flow, upload API, extraction pipeline для DOCX/PDF/PPTX, worker/queue, сохранение AI-результатов и страницы карточек/тестов/конспекта. Не размещайте service role key или AI key в клиентском коде.

## Деплой
Vercel для Next.js + Supabase для БД/Storage. GitHub Actions можно добавить после настройки секретов.
