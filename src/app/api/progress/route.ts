import { NextRequest, NextResponse } from "next/server";
import { createClient } from "@/lib/supabase/server-auth";
import { z } from "zod";

export const runtime = "nodejs";

const updateSchema = z.discriminatedUnion("kind", [
  z.object({ kind: z.literal("reading"), lectureId: z.string().uuid(), percent: z.number().int().min(0).max(100) }),
  z.object({ kind: z.literal("card"), lectureId: z.string().uuid(), cardIndex: z.number().int().min(0) }),
]);

export async function GET() {
  try {
    const supabase = await createClient();
    const { data: { user }, error: authError } = await supabase.auth.getUser();
    if (authError || !user) return NextResponse.json({ error: "Необходимо войти в аккаунт." }, { status: 401 });

    const { data: lectures, error: lecturesError } = await supabase.from("lectures").select("id").eq("user_id", user.id);
    if (lecturesError) throw lecturesError;
    const lectureIds = (lectures || []).map(item => item.id);
    const [readingResult, attemptsResult, cardsResult, materialsResult] = await Promise.all([
      supabase.from("reading_progress").select("lecture_id,percent").eq("user_id", user.id),
      supabase.from("quiz_attempts").select("score,lecture_id,created_at").eq("user_id", user.id).order("created_at", { ascending: false }),
      supabase.from("flashcard_progress").select("card_id,review_count").eq("user_id", user.id),
      lectureIds.length
        ? supabase.from("study_materials").select("id,content").eq("kind", "flashcards").in("lecture_id", lectureIds)
        : Promise.resolve({ data: [], error: null }),
    ]);
    const { data: reading, error: readingError } = readingResult;
    const { data: attempts, error: attemptsError } = attemptsResult;
    const { data: cardProgress, error: cardsError } = cardsResult;
    const { data: cardMaterials, error: materialsError } = materialsResult;
    if (readingError) throw readingError;
    if (attemptsError) throw attemptsError;
    if (cardsError) throw cardsError;
    if (materialsError) throw materialsError;

    const totalCards = (cardMaterials || []).reduce((sum, item) => sum + (Array.isArray(item.content?.cards) ? item.content.cards.length : 0), 0);
    const reviewedCards = (cardProgress || []).reduce((sum, item) => {
      const material = (cardMaterials || []).find(x => x.id === item.card_id);
      const count = Array.isArray(material?.content?.cards) ? material.content.cards.length : 0;
      return sum + Math.min(item.review_count || 0, count);
    }, 0);
    const averageReading = reading?.length ? Math.round(reading.reduce((sum, x) => sum + x.percent, 0) / reading.length) : 0;
    const averageQuiz = attempts?.length ? Math.round(attempts.reduce((sum, x) => sum + Number(x.score), 0) / attempts.length) : 0;

    return NextResponse.json({
      cards: { done: reviewedCards, total: totalCards, percent: totalCards ? Math.round(reviewedCards / totalCards * 100) : 0 },
      reading: { done: reading?.filter(x => x.percent >= 100).length || 0, total: reading?.length || 0, percent: averageReading },
      quizzes: { attempts: attempts?.length || 0, average: averageQuiz, latest: attempts?.[0]?.score ?? null },
    });
  } catch (error) {
    console.error("Progress summary error:", error);
    return NextResponse.json({ error: error instanceof Error ? error.message : "Не удалось загрузить прогресс." }, { status: 500 });
  }
}

export async function POST(req: NextRequest) {
  try {
    const supabase = await createClient();
    const { data: { user }, error: authError } = await supabase.auth.getUser();
    if (authError || !user) return NextResponse.json({ error: "Необходимо войти в аккаунт." }, { status: 401 });
    const parsed = updateSchema.safeParse(await req.json());
    if (!parsed.success) return NextResponse.json({ error: "Некорректные данные прогресса." }, { status: 400 });
    const data = parsed.data;

    const { data: lecture } = await supabase.from("lectures").select("id").eq("id", data.lectureId).eq("user_id", user.id).maybeSingle();
    if (!lecture) return NextResponse.json({ error: "Лекция не найдена." }, { status: 404 });

    if (data.kind === "reading") {
      const { error } = await supabase.from("reading_progress").upsert({
        user_id: user.id, lecture_id: data.lectureId, percent: data.percent, updated_at: new Date().toISOString(),
      }, { onConflict: "user_id,lecture_id" });
      if (error) throw error;
    } else {
      const { data: material, error: materialError } = await supabase.from("study_materials").select("id,content").eq("lecture_id", data.lectureId).eq("kind", "flashcards").maybeSingle();
      if (materialError) throw materialError;
      const total = Array.isArray(material?.content?.cards) ? material.content.cards.length : 0;
      if (!material || data.cardIndex >= total) return NextResponse.json({ error: "Карточка не найдена." }, { status: 404 });
      const { data: existing, error: existingError } = await supabase.from("flashcard_progress").select("review_count").eq("user_id", user.id).eq("card_id", material.id).maybeSingle();
      if (existingError) throw existingError;
      const { error } = await supabase.from("flashcard_progress").upsert({
        user_id: user.id, card_id: material.id, level: "learning",
        review_count: Math.max(existing?.review_count || 0, data.cardIndex + 1),
        last_reviewed_at: new Date().toISOString(), due_at: null,
      }, { onConflict: "user_id,card_id" });
      if (error) throw error;
    }
    return NextResponse.json({ success: true });
  } catch (error) {
    console.error("Update progress error:", error);
    return NextResponse.json({ error: error instanceof Error ? error.message : "Не удалось сохранить прогресс." }, { status: 500 });
  }
}
