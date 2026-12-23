import { NextRequest, NextResponse } from "next/server";
import { createClient } from "@/lib/supabase/server-auth";
import { askAI } from "@/lib/ai";
import { z } from "zod";

export const runtime = "nodejs";
export const maxDuration = 60;

const quizSchema = z.object({
  quiz: z.array(z.object({
    question: z.string().min(1),
    options: z.array(z.string().min(1)).length(4),
    correctIndex: z.number().int().min(0).max(3),
    explanation: z.string().min(1),
  })).min(5).max(15),
});

function parseJson(raw: string): unknown {
  const cleaned = raw.replace(/```json/gi, "").replace(/```/g, "").trim();
  const start = cleaned.indexOf("{");
  const end = cleaned.lastIndexOf("}");
  if (start < 0 || end < start) throw new Error("ИИ вернул некорректный JSON теста.");
  return JSON.parse(cleaned.slice(start, end + 1));
}

export async function POST(_req: NextRequest, context: { params: Promise<{ id: string }> }) {
  try {
    const { id } = await context.params;
    const supabase = await createClient();
    const { data: { user }, error: authError } = await supabase.auth.getUser();
    if (authError || !user) return NextResponse.json({ error: "Необходимо войти в аккаунт." }, { status: 401 });

    const { data: lecture, error: lectureError } = await supabase
      .from("lectures").select("id,title").eq("id", id).eq("user_id", user.id).maybeSingle();
    if (lectureError) throw lectureError;
    if (!lecture) return NextResponse.json({ error: "Лекция не найдена." }, { status: 404 });

    const { data: materials, error } = await supabase
      .from("study_materials").select("id,kind,content").eq("lecture_id", id);
    if (error) throw error;
    const summary = materials?.find(x => x.kind === "summary")?.content?.notes || "";
    const cards = materials?.find(x => x.kind === "flashcards")?.content?.cards || [];
    const quizMaterial = materials?.find(x => x.kind === "quiz");
    if (!summary && !cards.length) return NextResponse.json({ error: "Недостаточно материала для нового теста." }, { status: 422 });

    const previous = Array.isArray(quizMaterial?.content?.quiz) ? quizMaterial.content.quiz : [];
    const { data: pastAttempts, error: attemptsError } = await supabase
      .from("quiz_attempts").select("answers").eq("user_id", user.id).eq("lecture_id", id);
    if (attemptsError) throw attemptsError;
    const pastQuestions = (pastAttempts || []).flatMap(attempt =>
      Array.isArray(attempt.answers) ? attempt.answers.map((answer: any) => answer.question).filter(Boolean) : []
    );
    const excludedQuestions = Array.from(new Set([
      ...previous.map((q: any) => q.question),
      ...pastQuestions,
    ]));

    const raw = await askAI(
      `Ты преподаватель и автор экзаменационных тестов. Создай НОВЫЙ вариант теста строго по учебному материалу.
Верни только JSON без Markdown:
{"quiz":[{"question":"...","options":["...","...","...","..."],"correctIndex":0,"explanation":"..."}]}
Требования:
- Ровно 10 вопросов, если материала достаточно; иначе не менее 5.
- Каждый вопрос проверяет отдельный факт или понимание связи.
- Ровно 4 правдоподобных варианта и ровно один правильный.
- Позицию правильного ответа меняй.
- Не копируй формулировки предыдущего теста; проверяй те же темы другими вопросами.
- Не добавляй сведений, отсутствующих в материале.
- Пиши на русском языке, ясно и без двусмысленности.`,
      `Лекция: ${lecture.title}

УЧЕБНЫЙ МАТЕРИАЛ:
${String(summary).slice(0, 18000)}

КАРТОЧКИ:
${JSON.stringify(cards).slice(0, 12000)}

ВОПРОСЫ ПРЕДЫДУЩЕГО ТЕСТА (НЕ ПОВТОРЯТЬ):
${JSON.stringify(excludedQuestions).slice(0, 10000)}`
    );
    const parsed = quizSchema.safeParse(parseJson(raw));
    if (!parsed.success) throw new Error("ИИ создал тест в неправильном формате. Попробуйте ещё раз.");

    let savedId = quizMaterial?.id;
    if (savedId) {
      const { error: saveError } = await supabase.from("study_materials")
        .update({ content: { quiz: parsed.data.quiz }, created_at: new Date().toISOString() })
        .eq("id", savedId);
      if (saveError) throw saveError;
    } else {
      const { data: inserted, error: saveError } = await supabase.from("study_materials")
        .insert({ lecture_id: id, kind: "quiz", content: { quiz: parsed.data.quiz } })
        .select("id").single();
      if (saveError) throw saveError;
      savedId = inserted.id;
    }

    return NextResponse.json({ success: true, quiz: parsed.data.quiz, materialId: savedId });
  } catch (error) {
    console.error("Generate fresh quiz error:", error);
    return NextResponse.json({ error: error instanceof Error ? error.message : "Не удалось создать новый тест." }, { status: 500 });
  }
}
