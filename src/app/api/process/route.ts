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

    const result = schema.safeParse(await req.json());

    if (!result.success) {
      return NextResponse.json(
        { error: "Некорректные данные документа." },
        { status: 400 }
      );
    }

    const body = result.data;

    const { data: lecture, error: lectureError } = await supabase
      .from("lectures")
      .select("id")
      .eq("id", body.lectureId)
      .eq("user_id", user.id)
      .maybeSingle();

    if (lectureError) throw lectureError;

    if (!lecture) {
      return NextResponse.json(
        { error: "Лекция не найдена или нет доступа." },
        { status: 404 }
      );
    }

    // Разбиваем документ на небольшие части
    const chunks = splitText(body.text, 2500);

    if (chunks.length === 0 || chunks.length > 80) {
      return NextResponse.json(
        {
          error:
            "Документ слишком большой для текущего режима обработки. Разделите его на несколько файлов.",
        },
        { status: 400 }
      );
    }

    const summaries: string[] = [];
    const allCards: z.infer<typeof cardsSchema> = [];
    const allQuiz: z.infer<typeof quizSchema> = [];

    // Обрабатываем каждый фрагмент отдельно
    for (let i = 0; i < chunks.length; i++) {
      const chunk = chunks[i];

      // 1. Создаём учебный конспект фрагмента
      const summary = await askAI(
        `Ты преподаватель университета.
Составь точный учебный конспект на русском языке.

Сохраняй:
- определения;
- классификации;
- функции;
- причины и последствия;
- этапы и процессы;
- числовые значения;
- важные исключения.

Не придумывай факты и не пропускай важную информацию.
Пиши структурированно и понятно.`,
        `Лекция: ${body.title}
Часть ${i + 1} из ${chunks.length}.

Материал:
${chunk}`
      );

      summaries.push(
        `## Часть ${i + 1}\n\n${summary}`
      );

      // 2. Создаём карточки только по текущей части
      const cardsRaw = await askAI(
        `Создай учебные карточки для экзамена.

Верни исключительно JSON-массив.

Формат:
[
  {
    "question": "Полноценный вопрос",
    "answer": "Подробный ответ",
    "topic": "Тема"
  }
]

Вопрос должен быть понятным без дополнительного контекста.
Ответ должен раскрывать понятие подробно.
Не повторяй вопросы.
Используй только предоставленный материал.`,
        summary
      );

      const parsedCards = cardsSchema.safeParse(
        parseJsonArray(cardsRaw)
      );

      if (!parsedCards.success) {
        throw new Error(
          `Ошибка создания карточек в части ${i + 1}.`
        );
      }

      allCards.push(...parsedCards.data);

      // 3. Создаём тест только по текущей части
      const quizRaw = await askAI(
        `Создай экзаменационные вопросы по материалу.

Верни исключительно JSON-массив.

Формат:
[
  {
    "question": "Вопрос",
    "options": ["Ответ A", "Ответ B", "Ответ C", "Ответ D"],
    "correctIndex": 0,
    "explanation": "Подробное объяснение"
  }
]

Требования:
- Ровно четыре варианта.
- Только один правильный ответ.
- Не придумывай информацию.
- Объясняй правильный ответ.`,
        summary
      );

      const parsedQuiz = quizSchema.safeParse(
        parseJsonArray(quizRaw)
      );

      if (!parsedQuiz.success) {
        throw new Error(
          `Ошибка создания теста в части ${i + 1}.`
        );
      }

      allQuiz.push(...parsedQuiz.data);
    }

    if (allCards.length === 0 || allQuiz.length === 0) {
      throw new Error(
        "ИИ не создал необходимые учебные материалы."
      );
    }

    // Объединяем конспекты без дополнительного запроса к ИИ
    const notes = summaries.join("\n\n");

    // Удаляем предыдущие материалы
    const { error: deleteError } = await supabase
      .from("study_materials")
      .delete()
      .eq("lecture_id", body.lectureId);

    if (deleteError) throw deleteError;

    // Сохраняем результаты
    const materials = [
      {
        lecture_id: body.lectureId,
        kind: "summary",
        content: { notes },
      },
      {
        lecture_id: body.lectureId,
        kind: "flashcards",
        content: { cards: allCards },
      },
      {
        lecture_id: body.lectureId,
        kind: "quiz",
        content: { quiz: allQuiz },
      },
    ];

    const { error: saveError } = await supabase
      .from("study_materials")
      .insert(materials);

    if (saveError) throw saveError;

    // Обновляем статус лекции
    const { error: updateError } = await supabase
      .from("lectures")
      .update({
        status: "completed",
        progress: 100,
        error: null,
      })
      .eq("id", body.lectureId)
      .eq("user_id", user.id);

    if (updateError) throw updateError;

    return NextResponse.json({
      lectureId: body.lectureId,
      notes,
      cards: allCards,
      quiz: allQuiz,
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
    throw new Error("ИИ вернул некорректный JSON.");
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

  if (current) output.push(current);

  return output;
}
