import { NextRequest, NextResponse } from "next/server";
import { askAI } from "@/lib/ai";
import { createClient } from "@/lib/supabase/server-auth";
import { z } from "zod";

export const runtime = "nodejs";
export const maxDuration = 300;

const schema = z.object({
  lectureId: z.string().uuid(),
  text: z.string().min(100).max(500000),
  title: z.string().min(1).max(300),
});

export async function POST(req: NextRequest) {
  try {
    // Проверяем авторизацию
    const supabase = await createClient();

    const {
      data: { user },
      error: authError,
    } = await supabase.auth.getUser();

    if (authError || !user) {
      return NextResponse.json(
        { error: "Необходимо войти в аккаунт." },
        { status: 401 }
      );
    }

    // Проверяем входные данные
    const result = schema.safeParse(await req.json());

    if (!result.success) {
      return NextResponse.json(
        {
          error: "Некорректные данные документа.",
          details: result.error.flatten(),
        },
        { status: 400 }
      );
    }

    const body = result.data;
    const chunks = splitText(body.text, 9000);

    if (chunks.length === 0 || chunks.length > 60) {
      return NextResponse.json(
        { error: "Документ слишком большой для обработки." },
        { status: 400 }
      );
    }

    // Этап 1. Анализ фрагментов
    const summaries: string[] = [];

    for (let i = 0; i < chunks.length; i++) {
      const summary = await askAI(
        "Ты методист вуза. Составляй точный учебный материал на русском языке. Не добавляй факты, которых нет в источнике.",
        `Лекция: ${body.title}.
Фрагмент ${i + 1}/${chunks.length}.

Сохрани:
- определения;
- классификации;
- причины и функции;
- этапы и механизмы;
- числовые значения;
- исключения и важные детали.

Не теряй информацию.

${chunks[i]}`
      );

      summaries.push(summary);
    }

    // Этап 2. Создание подробного конспекта
    const notes = await askAI(
      `Ты преподаватель университета.
Создай подробный учебный конспект на русском языке.

Требования:
- Не теряй важные факты из источника.
- Не придумывай информацию.
- Объясняй сложные понятия понятным языком.
- Используй логические заголовки.
- Включай определения, классификации и списки.
- Раскрывай взаимосвязи между понятиями.
- Не заменяй учебный материал поверхностным пересказом.`,
      `Объедини и систематизируй следующие материалы:

${summaries.join("\n\n---\n\n")}`
    );

    // Этап 3. Создание карточек
    const cardsRaw = await askAI(
      `Создай учебные карточки для подготовки к экзамену.

Верни исключительно JSON-массив без Markdown.

Формат:
[
  {
    "question": "Полноценный вопрос с конкретным смыслом",
    "answer": "Подробный и понятный ответ",
    "topic": "Название темы"
  }
]

Требования:
- Вопрос должен быть самостоятельным и понятным.
- Ответ должен подробно раскрывать вопрос.
- Не используй отрывки текста вместо вопросов.
- Не повторяй одинаковые карточки.
- Проверяй разные важные аспекты материала.
- Используй только информацию из конспекта.`,
      notes
    );

    const cards = parseJsonArray(cardsRaw);

    // Этап 4. Создание теста
    const quizRaw = await askAI(
      `Создай экзаменационный тест строго по предоставленному конспекту.

Верни исключительно JSON-массив без Markdown.

Формат:
[
  {
    "question": "Полноценный вопрос",
    "options": [
      "Вариант A",
      "Вариант B",
      "Вариант C",
      "Вариант D"
    ],
    "correctIndex": 0,
    "explanation": "Подробное объяснение правильного ответа"
  }
]

Требования:
- Ровно четыре варианта ответа.
- Только один правильный ответ.
- correctIndex должен быть числом от 0 до 3.
- Не добавляй информацию, которой нет в конспекте.
- Не используй бессмысленные или очевидно неправильные варианты.
- Объясняй правильный ответ.`,
      notes
    );

    const quiz = parseJsonArray(quizRaw);

    if (cards.length === 0 || quiz.length === 0) {
      throw new Error("ИИ не смог создать карточки или тест.");
    }

    return NextResponse.json({
      lectureId: body.lectureId,
      notes,
      cards,
      quiz,
      chunks: chunks.length,
      status: "completed",
    });
  } catch (error) {
    console.error("StudyFlow processing error:", error);

    return NextResponse.json(
      {
        error:
          error instanceof Error
            ? error.message
            : "Не удалось обработать документ.",
      },
      { status: 500 }
    );
  }
}

function parseJsonArray(raw: string): any[] {
  const cleaned = raw
    .replace(/```json/gi, "")
    .replace(/```/g, "")
    .trim();

  const start = cleaned.indexOf("[");
  const end = cleaned.lastIndexOf("]");

  if (start === -1 || end === -1 || end < start) {
    throw new Error("ИИ вернул некорректный формат данных.");
  }

  const parsed = JSON.parse(cleaned.slice(start, end + 1));

  if (!Array.isArray(parsed)) {
    throw new Error("Ожидался массив данных.");
  }

  return parsed;
}

function splitText(text: string, max: number): string[] {
  const paragraphs = text.split(/\n\s*\n/);
  const output: string[] = [];
  let current = "";

  for (const paragraph of paragraphs) {
    if (paragraph.length > max) {
      if (current) {
        output.push(current);
        current = "";
      }

      for (let i = 0; i < paragraph.length; i += max) {
        output.push(paragraph.slice(i, i + max));
      }

      continue;
    }

    if (current.length + paragraph.length > max && current) {
      output.push(current);
      current = "";
    }

    current += (current ? "\n\n" : "") + paragraph;
  }

  if (current) {
    output.push(current);
  }

  return output;
}
