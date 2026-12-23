import { NextRequest, NextResponse } from "next/server";
import { createClient } from "@/lib/supabase/server-auth";
import { z } from "zod";

export const runtime = "nodejs";

const updateSchema = z.discriminatedUnion("kind", [
  z.object({ kind: z.literal("reading"), lectureId: z.string().uuid(), percent: z.number().int().min(0).max(100) }),
  z.object({ kind: z.literal("card"), lectureId: z.string().uuid(), cardIndex: z.number().int().min(0), status: z.enum(["learned", "need_review", "not_learned"]) }),
]);

export async function GET(req: NextRequest) {
  try {
    const supabase = await createClient();
    const { data: { user }, error: authError } = await supabase.auth.getUser();
    if (authError || !user) return NextResponse.json({ error: "Необходимо войти в аккаунт." }, { status: 401 });

    const lectureId = req.nextUrl.searchParams.get("lectureId");
    let lectureQuery = supabase.from("lectures").select("id").eq("user_id", user.id);
    if (lectureId) lectureQuery = lectureQuery.eq("id", lectureId);
    const { data: lectures, error: lecturesError } = await lectureQuery;
    if (lecturesError) throw lecturesError;
    const ids = (lectures || []).map(x => x.id);
    if (lectureId && !ids.includes(lectureId)) return NextResponse.json({ error: "Лекция не найдена." }, { status: 404 });

    if (!ids.length) {
      return NextResponse.json({
        cards: { done: 0, total: 0, percent: 0, learned: 0, needReview: 0, notLearned: 0 },
        reading: { done: 0, total: 0, percent: 0 },
        quizzes: { attempts: 0, average: 0, latest: null },
        byLecture: [],
      });
    }

    const [readingResult, attemptsResult, cardsResult, materialsResult] = await Promise.all([
      supabase.from("reading_progress").select("lecture_id,percent").eq("user_id", user.id).in("lecture_id", ids),
      supabase.from("quiz_attempts").select("score,lecture_id,created_at").eq("user_id", user.id).in("lecture_id", ids).order("created_at", { ascending: false }),
      supabase.from("flashcard_progress").select("card_id,card_index,status").eq("user_id", user.id),
      supabase.from("study_materials").select("id,lecture_id,content").eq("kind", "flashcards").in("lecture_id", ids),
    ]);
    if (readingResult.error) throw readingResult.error;
    if (attemptsResult.error) throw attemptsResult.error;
    if (cardsResult.error) throw cardsResult.error;
    if (materialsResult.error) throw materialsResult.error;

    const reading = readingResult.data || [];
    const attempts = attemptsResult.data || [];
    const cardRows = cardsResult.data || [];
    const cardMaterials = materialsResult.data || [];
    const materialById = new Map(cardMaterials.map(m => [m.id, m]));
    const byLecture = ids.map(id => {
      const material = cardMaterials.find(m => m.lecture_id === id);
      const total = Array.isArray(material?.content?.cards) ? material.content.cards.length : 0;
      const rows = cardRows.filter(row => materialById.get(row.card_id)?.lecture_id === id);
      const learned = rows.filter(row => row.status === "learned").length;
      const needReview = rows.filter(row => row.status === "need_review").length;
      const notLearned = rows.filter(row => row.status === "not_learned").length;
      const read = reading.find(row => row.lecture_id === id);
      const quiz = attempts.filter(row => row.lecture_id === id);
      return {
        lectureId: id,
        cardStates: rows.map(row => ({ cardIndex: row.card_index, status: row.status })),
        cards: { total, learned, needReview, notLearned, done: learned, percent: total ? Math.round(learned / total * 100) : 0 },
        reading: { percent: read?.percent || 0, done: (read?.percent || 0) >= 100 },
        quizzes: { attempts: quiz.length, average: quiz.length ? Math.round(quiz.reduce((s, x) => s + Number(x.score), 0) / quiz.length) : 0, latest: quiz[0]?.score ?? null },
      };
    });

    const totalCards = byLecture.reduce((s, x) => s + x.cards.total, 0);
    const learnedCards = byLecture.reduce((s, x) => s + x.cards.learned, 0);
    const averageReading = reading.length ? Math.round(reading.reduce((s, x) => s + x.percent, 0) / reading.length) : 0;
    const averageQuiz = attempts.length ? Math.round(attempts.reduce((s, x) => s + Number(x.score), 0) / attempts.length) : 0;

    return NextResponse.json({
      cards: {
        done: learnedCards, total: totalCards,
        percent: totalCards ? Math.round(learnedCards / totalCards * 100) : 0,
        learned: byLecture.reduce((s, x) => s + x.cards.learned, 0),
        needReview: byLecture.reduce((s, x) => s + x.cards.needReview, 0),
        notLearned: byLecture.reduce((s, x) => s + x.cards.notLearned, 0),
      },
      reading: { done: reading.filter(x => x.percent >= 100).length, total: reading.length, percent: averageReading },
      quizzes: { attempts: attempts.length, average: averageQuiz, latest: attempts[0]?.score ?? null },
      byLecture,
      ...(lectureId ? { lecture: byLecture[0] } : {}),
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
      const { error } = await supabase.from("flashcard_progress").upsert({
        user_id: user.id, card_id: material.id, card_index: data.cardIndex, status: data.status,
        level: data.status, review_count: 1, last_reviewed_at: new Date().toISOString(), due_at: null,
      }, { onConflict: "user_id,card_id,card_index" });
      if (error) throw error;
    }
    return NextResponse.json({ success: true });
  } catch (error) {
    console.error("Update progress error:", error);
    return NextResponse.json({ error: error instanceof Error ? error.message : "Не удалось сохранить прогресс." }, { status: 500 });
  }
}
