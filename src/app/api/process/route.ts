import { NextRequest, NextResponse } from "next/server";
import { askAI } from "@/lib/ai";
import { createClient } from "@/lib/supabase/server-auth";
import { z } from "zod";

export const runtime = "nodejs";
export const maxDuration = 60;

const requestSchema = z.object({
  lectureId: z.string().uuid(),
  title: z.string().min(1).max(300),
  chunkText: z.string().min(1).max(6000),
  chunkIndex: z.number().int().min(0).max(199),
  totalChunks: z.number().int().min(1).max(200),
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

const resultSchema = z.object({
  summary: z.string().min(1),
  visualPrompt: z.string().max(1200).default(""),
  flashcards: cardsSchema,
  quiz: quizSchema,
});

export async function POST(req: NextRequest) {
  const supabase = await createClient();
  let lectureId = "";

  try {
    const {
      data: { user },
      error: authError,
    } = await supabase.auth.getUser();

    if (authError || !user) {
      return NextResponse.json({ error: "Необходимо войти в аккаунт." }, { status: 401 });
    }

    const parsed = requestSchema.safeParse(await req.json());

    if (!parsed.success) {
      return NextResponse.json({ error: "Некорректные данные фрагмента." }, { status: 400 });
    }

    const body = parsed.data;
    lectureId = body.lectureId;

    const { data: lecture, error: lectureError } = await supabase
      .from("lectures")
      .select("id")
      .eq("id", body.lectureId)
      .eq("user_id", user.id)
      .maybeSingle();

    if (lectureError) throw lectureError;
    if (!lecture) {
      return NextResponse.json({ error: "Лекция не найдена или нет доступа." }, { status: 404 });
    }

    const { data: chunkRow, error: chunkError } = await supabase
      .from("processing_chunks")
      .select("id,total_chunks,status")
      .eq("lecture_id", body.lectureId)
      .eq("user_id", user.id)
      .eq("chunk_index", body.chunkIndex)
      .maybeSingle();

    if (chunkError) throw chunkError;
    if (!chunkRow || chunkRow.total_chunks !== body.totalChunks) {
      return NextResponse.json({ error: "Задача обработки не найдена. Начните обработку заново." }, { status: 409 });
    }

    if (chunkRow.status === "completed") {
      return NextResponse.json({ success: true, alreadyCompleted: true, chunkIndex: body.chunkIndex });
    }

    await supabase
      .from("processing_chunks")
      .update({ status: "processing", updated_at: new Date().toISOString() })
      .eq("id", chunkRow.id);

    const raw = await askAI(
      `Ты преподаватель университета и методист по подготовке к экзаменам.
Проанализируй только предоставленный фрагмент учебного материала.
Верни один корректный JSON-объект без Markdown и без текста до или после JSON.

Строгая структура:
{
  "summary": "Полный структурированный конспект фрагмента. Используй Markdown-таблицы там, где они делают материал понятнее.",
  "visualPrompt": "Подробный безопасный промпт для одной учебной иллюстрации по этому фрагменту; без надписей и водяных знаков",
  "flashcards": [
    {
      "question": "Самостоятельный и понятный экзаменационный вопрос",
      "answer": "Подробный и точный ответ",
      "topic": "Название темы"
    }
  ],
  "quiz": [
    {
      "question": "Экзаменационный вопрос",
      "options": ["Вариант A", "Вариант B", "Вариант C", "Вариант D"],
      "correctIndex": 0,
      "explanation": "Почему этот вариант правильный"
    }
  ]
}

Правила:
- В конспекте сохраняй определения, классификации, функции, причины, этапы, процессы, числа и важные исключения.
- Если есть классификация, сравнение, этапы, типы, признаки или особенности, оформи их в Markdown-таблицу с понятными заголовками столбцов. Не превращай весь текст в таблицу: используй её только там, где она действительно помогает.\n- Не создавай широкие таблицы: максимум 4 столбца. Если характеристик много, разбей материал на несколько небольших таблиц по смысловым группам или используй список с подзаголовками. Не помещай много разных действий в одну строку с 8–10 столбцами.\n- Каждая строка таблицы должна иметь ровно столько ячеек, сколько заголовков. Не используй символ | внутри ячеек.
- Таблицы должны быть корректными Markdown-таблицами: строка заголовков, строка разделителей с дефисами, затем строки данных. Не используй HTML.
- visualPrompt: составь на русском или английском точный промпт для наглядной учебной иллюстрации по фрагменту (схема, анатомическая/биологическая иллюстрация, карта понятий или инфографика — по теме). Не проси изображение с текстом, подписями, буквами или водяными знаками. Если визуализация неуместна, верни пустую строку.
- Карточки должны проверять конкретные знания. На лицевой стороне — полноценный вопрос, на обратной — развёрнутый ответ.
- В тесте ровно четыре варианта и только один правильный.
- Не дублируй вопросы.
- Не добавляй факты, которых нет в исходном фрагменте.
- Если для какого-либо массива недостаточно материала, верни пустой массив.`,
      `Название лекции: ${body.title}
Фрагмент ${body.chunkIndex + 1} из ${body.totalChunks}:

${body.chunkText}`
    );

    const result = resultSchema.safeParse(parseJsonObject(raw));
    if (!result.success) {
      throw new Error("ИИ вернул неполные или некорректные учебные материалы для этого фрагмента.");
    }

    const { error: saveError } = await supabase
      .from("processing_chunks")
      .update({
        summary: result.data.summary,
        visual_prompt: result.data.visualPrompt,
        flashcards: result.data.flashcards,
        quiz: result.data.quiz,
        status: "completed",
        updated_at: new Date().toISOString(),
      })
      .eq("id", chunkRow.id)
      .eq("user_id", user.id);

    if (saveError) throw saveError;

    const { count, error: countError } = await supabase
      .from("processing_chunks")
      .select("id", { count: "exact", head: true })
      .eq("lecture_id", body.lectureId)
      .eq("user_id", user.id)
      .eq("status", "completed");

    if (countError) throw countError;

    const progress = Math.min(95, Math.floor(((count || 0) / body.totalChunks) * 95));
    const { error: progressError } = await supabase
      .from("lectures")
      .update({ status: "processing", progress, error: null })
      .eq("id", body.lectureId)
      .eq("user_id", user.id);

    if (progressError) throw progressError;

    return NextResponse.json({
      success: true,
      chunkIndex: body.chunkIndex,
      completedChunks: count || 0,
      totalChunks: body.totalChunks,
      progress,
    });
  } catch (error) {
    console.error("StudyFlow chunk processing error:", error);

    if (lectureId) {
      await supabase
        .from("processing_chunks")
        .update({ status: "failed", updated_at: new Date().toISOString() })
        .eq("lecture_id", lectureId)
        .eq("status", "processing");
    }

    return NextResponse.json(
      { error: error instanceof Error ? error.message : "Не удалось обработать фрагмент." },
      { status: 500 }
    );
  }
}

function parseJsonObject(raw: string): unknown {
  const cleaned = raw.replace(/```json/gi, "").replace(/```/g, "").trim();
  const start = cleaned.indexOf("{");
  const end = cleaned.lastIndexOf("}");

  if (start < 0 || end < start) {
    throw new Error("ИИ вернул некорректный JSON.");
  }

  return JSON.parse(cleaned.slice(start, end + 1));
}
