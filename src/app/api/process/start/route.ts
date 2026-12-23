import { NextRequest, NextResponse } from "next/server";
import { createClient } from "@/lib/supabase/server-auth";
import { z } from "zod";

export const runtime = "nodejs";
export const maxDuration = 30;

const schema = z.object({
  lectureId: z.string().uuid(),
  totalChunks: z.number().int().min(1).max(200),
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
      return NextResponse.json({ error: "Некорректные параметры обработки." }, { status: 400 });
    }

    const { lectureId, totalChunks } = parsed.data;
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

    const { error: deleteError } = await supabase
      .from("processing_chunks")
      .delete()
      .eq("lecture_id", lectureId)
      .eq("user_id", user.id);

    if (deleteError) throw deleteError;

    const rows = Array.from({ length: totalChunks }, (_, index) => ({
      lecture_id: lectureId,
      user_id: user.id,
      chunk_index: index,
      total_chunks: totalChunks,
      summary: null,
      visual_prompt: "",
      flashcards: [],
      quiz: [],
      status: "pending",
      updated_at: new Date().toISOString(),
    }));

    const { error: insertError } = await supabase
      .from("processing_chunks")
      .insert(rows);

    if (insertError) throw insertError;

    const { error: updateError } = await supabase
      .from("lectures")
      .update({ status: "processing", progress: 0, error: null })
      .eq("id", lectureId)
      .eq("user_id", user.id);

    if (updateError) throw updateError;

    return NextResponse.json({ success: true, lectureId, totalChunks });
  } catch (error) {
    console.error("StudyFlow processing start error:", error);
    return NextResponse.json(
      { error: error instanceof Error ? error.message : "Не удалось начать обработку." },
      { status: 500 }
    );
  }
}
