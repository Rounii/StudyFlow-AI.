import { NextRequest, NextResponse } from "next/server";
import { createClient } from "@/lib/supabase/server-auth";
import { z } from "zod";

export const runtime = "nodejs";
export const maxDuration = 30;

const schema = z.object({
  lectureId: z.string().uuid(),
});

export async function POST(req: NextRequest) {
  try {
    const supabase = await createClient();
    const {
      data: { user },
      error: authError,
    } = await supabase.auth.getUser();

    if (authError || !user) {
      return NextResponse.json({ error: "Необходимо войти в аккаунт." }, { status: 401 });
    }

    const parsed = schema.safeParse(await req.json());
    if (!parsed.success) {
      return NextResponse.json({ error: "Некорректный идентификатор лекции." }, { status: 400 });
    }

    const { lectureId } = parsed.data;
    const { data: lecture, error: lectureError } = await supabase
      .from("lectures")
      .select("id")
      .eq("id", lectureId)
      .eq("user_id", user.id)
      .maybeSingle();

    if (lectureError) throw lectureError;
    if (!lecture) {
      return NextResponse.json({ error: "Лекция не найдена или нет доступа." }, { status: 404 });
    }

    const { data: rows, error: rowsError } = await supabase
      .from("processing_chunks")
      .select("chunk_index,total_chunks,summary,visual_prompt,flashcards,quiz,status")
      .eq("lecture_id", lectureId)
      .eq("user_id", user.id)
      .order("chunk_index", { ascending: true });

    if (rowsError) throw rowsError;
    if (!rows?.length) {
      return NextResponse.json({ error: "Не найдены обработанные фрагменты." }, { status: 409 });
    }

    const totalChunks = rows[0].total_chunks;
    const completed = rows.filter((row) => row.status === "completed");

    if (rows.length !== totalChunks || completed.length !== totalChunks) {
      return NextResponse.json(
        {
          error: `Обработаны не все части документа: ${completed.length} из ${totalChunks}. Повторите обработку.`,
          completedChunks: completed.length,
          totalChunks,
        },
        { status: 409 }
      );
    }

    const notes = completed
      .map((row, index) => `## Часть ${index + 1}\n\n${row.summary || ""}`)
      .join("\n\n");

    const cards = completed.flatMap((row) =>
      Array.isArray(row.flashcards) ? row.flashcards : []
    );
    const visualPrompts = completed
      .map((row) => typeof row.visual_prompt === "string" ? row.visual_prompt : "")
      .filter((prompt) => prompt.trim().length > 0)
      .slice(0, 6);
    const quiz = completed.flatMap((row) =>
      Array.isArray(row.quiz) ? row.quiz : []
    );

    if (!notes.trim() || cards.length === 0 || quiz.length === 0) {
      return NextResponse.json(
        { error: "В документе недостаточно материала для создания всех учебных форматов." },
        { status: 422 }
      );
    }

    const { error: deleteError } = await supabase
      .from("study_materials")
      .delete()
      .eq("lecture_id", lectureId);

    if (deleteError) throw deleteError;

    const materials = [
      { lecture_id: lectureId, kind: "summary", content: { notes, visualPrompts } },
      { lecture_id: lectureId, kind: "flashcards", content: { cards } },
      { lecture_id: lectureId, kind: "quiz", content: { quiz } },
    ];

    const { error: saveError } = await supabase
      .from("study_materials")
      .insert(materials);

    if (saveError) throw saveError;

    const { error: updateError } = await supabase
      .from("lectures")
      .update({ status: "completed", progress: 100, error: null })
      .eq("id", lectureId)
      .eq("user_id", user.id);

    if (updateError) throw updateError;

    return NextResponse.json({
      success: true,
      lectureId,
      status: "completed",
      saved: true,
      chunks: totalChunks,
      cardsCount: cards.length,
      quizCount: quiz.length,
      illustrationsAvailable: visualPrompts.length,
    });
  } catch (error) {
    console.error("StudyFlow finalize error:", error);
    return NextResponse.json(
      { error: error instanceof Error ? error.message : "Не удалось собрать учебные материалы." },
      { status: 500 }
    );
  }
}
