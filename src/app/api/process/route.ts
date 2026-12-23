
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

const cardsSchema = z.array(
  z.object({
    question: z.string().min(1),
    answer: z.string().min(1),
    topic: z.string().default("Общее"),
  })
);

const quizSchema = z.array(
  z.object({
    question: z.string().min(1),
    options: z.array(z.string()).length(4),
    correctIndex: z.number().int().min(0).max(3),
    explanation: z.string().min(1),
  })
);

export async function POST(req: NextRequest) {
  try {
    const supabase = await createClient();

    // Проверяем пользователя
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
        { error: "Некорректные данные документа." },
        { status: 400 }
      );
    }

    const body = result.data;

    // Проверяем, что лекция принадлежит текущему пользователю
    const { data: lecture, error: lectureError } = await supabase
      .from("lectures")
      .select("id")
      .eq("id", body.lectureId)
      .eq("user_id", user.id)
      .maybeSingle();

    if (lectureError) {
      throw lectureError;
    }

    if (!lecture) {
      return NextResponse.json(
        { error: "Лекция не найдена или нет доступа." },
        { status: 404 }
      );
    }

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

Сохрани определения, классификации, причины, функции, этапы, числовые значения и исключения. Не теряй важные детали.

${chunks[i]}`
      );

      summaries.push(summary);
    }

    // Этап 2. Подробный конспект
    const notes = await askAI(
      `Ты преподаватель университета.
Создай подробный учебный конспект на русском языке.

Требования:
- Не теряй важные факты из источника.
- Не придумывай информацию.
- Объясняй сложные понятия понятным языком.
- Используй логические заголовки.
- Включай определения и классификации.
- Раскрывай взаимосвязи между понятиями.
- Не заменяй материал поверхностным пересказом.`,
      summaries.join("\n\n---\n\n")
    );

    // Этап 3. Карточки
    const cardsRaw = await askAI(
      `Создай учебные карточки для подготовки к экзамену.

Верни исключительно JSON-массив без Markdown.

Формат:
[
  {
    "question": "Полноценный вопрос",
    "answer": "Подробный ответ",
    "topic": "Название темы"
  }
]

Вопросы должны быть самостоятельными и понятными.
Ответы должны подробно раскрывать тему.
Не используй отрывки текста вместо вопросов.
Не повторяй одинаковые карточки.
Используй только информацию из конспекта.`,
      notes
    );

    const cardsParsed = cardsSchema.safeParse(
      parseJsonArray(cardsRaw)
    );

    if (!cardsParsed.success || cardsParsed.data.length === 0) {
      throw new Error("Не удалось создать корректные карточки.");
    }

    const cards = cardsParsed.data;

    // Этап 4. Экзаменационный тест
    const quizRaw = await askAI(
      `Создай экзаменационный тест строго по конспекту.

Верни исключительно JSON-массив без Markdown.

Формат:
[
  {
    "question": "Полноценный вопрос",
    "options": ["Вариант A", "Вариант B", "Вариант C", "Вариант D"],
    "correctIndex": 0,
    "explanation": "Подробное объяснение"
  }
]

Требования:
- Ровно четыре варианта ответа.
- Только один правильный ответ.
- correctIndex от 0 до 3.
- Не добавляй информацию, которой нет в конспекте.
- Объясняй правильный ответ.`,
      notes
    );

    const quizParsed = quizSchema.safeParse(
      parseJsonArray(quizRaw)
    );

    if (!quizParsed.success || quizParsed.data.length === 0) {
      throw new Error("Не удалось создать корректный тест.");
    }

    const quiz = quizParsed.data;

    // Этап 5. Удаляем предыдущие результаты этой лекции
    const { error: deleteError } = await supabase
      .from("study_materials")
      .delete()
      .eq("lecture_id", body.lectureId);

    if (deleteError) {
      throw deleteError;
    }

    // Этап 6. Сохраняем три вида материалов
    const materials = [
      {
        lecture_id: body.lectureId,
        kind: "summary",
        content: { notes },
      },
      {
        lecture_id: body.lectureId,
        kind: "flashcards",
        content: { cards },
      },
      {
        lecture_id: body.lectureId,
        kind: "quiz",
        content: { quiz },
      },
    ];

    const { error: saveError } = await supabase
      .from("study_materials")
      .insert(materials);

    if (saveError) {
      throw saveError;
    }

    // Этап 7. Обновляем статус лекции
    const { error: updateError } = await supabase
      .from("lectures")
      .update({
        status: "completed",
        progress: 100,
        error: null,
      })
      .eq("id", body.lectureId)
      .eq("user_id", user.id);

    if (updateError) {
      throw updateError;
    }

    return NextResponse.json({
      lectureId: body.lectureId,
      notes,
      cards,
      quiz,
      chunks: chunks.length,
      status: "completed",
      saved: true,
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

function parseJsonArray(raw: string): unknown {
  const cleaned = raw
    .replace(/```json/gi, "")
    .replace(/```/g, "")
    .trim();

  const start = cleaned.indexOf("[");
  const end = cleaned.lastIndexOf("]");

  if (start === -1 || end === -1 || end < start) {
    throw new Error("ИИ вернул некорректный формат данных.");
  }

  return JSON.parse(cleaned.slice(start, end + 1));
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
