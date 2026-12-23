import { NextRequest, NextResponse } from "next/server";
import { createClient } from "@/lib/supabase/server-auth";
import { z } from "zod";

export const runtime = "nodejs";

const attemptSchema = z.object({
  score: z.number().min(0).max(100),
  answers: z.array(z.object({ question: z.string(), selectedIndex: z.number().int().min(0).max(3), correctIndex: z.number().int().min(0).max(3) })),
});

export async function GET(_req: NextRequest, context: { params: Promise<{ id: string }> }) {
  try {
    const { id } = await context.params;
    const supabase = await createClient();
    const { data: { user }, error: authError } = await supabase.auth.getUser();
    if (authError || !user) return NextResponse.json({ error: "Необходимо войти в аккаунт." }, { status: 401 });

    const { data: lecture, error: lectureError } = await supabase
      .from("lectures").select("id,title,original_name,status,progress,created_at")
      .eq("id", id).eq("user_id", user.id).maybeSingle();
    if (lectureError) throw lectureError;
    if (!lecture) return NextResponse.json({ error: "Материал не найден." }, { status: 404 });

    const { data: materials, error: materialsError } = await supabase
      .from("study_materials").select("id,kind,content,created_at")
      .eq("lecture_id", id).order("created_at", { ascending: true });
    if (materialsError) throw materialsError;

    return NextResponse.json({ lecture, materials: materials || [] });
  } catch (error) {
    console.error("Get lecture error:", error);
    return NextResponse.json({ error: error instanceof Error ? error.message : "Не удалось открыть материал." }, { status: 500 });
  }
}

export async function POST(req: NextRequest, context: { params: Promise<{ id: string }> }) {
  try {
    const { id } = await context.params;
    const supabase = await createClient();
    const { data: { user }, error: authError } = await supabase.auth.getUser();
    if (authError || !user) return NextResponse.json({ error: "Необходимо войти в аккаунт." }, { status: 401 });
    const parsed = attemptSchema.safeParse(await req.json());
    if (!parsed.success) return NextResponse.json({ error: "Некорректные результаты теста." }, { status: 400 });

    const { data: lecture } = await supabase.from("lectures").select("id").eq("id", id).eq("user_id", user.id).maybeSingle();
    if (!lecture) return NextResponse.json({ error: "Материал не найден." }, { status: 404 });

    const { error } = await supabase.from("quiz_attempts").insert({
      user_id: user.id, lecture_id: id, score: parsed.data.score, answers: parsed.data.answers,
    });
    if (error) throw error;
    return NextResponse.json({ success: true });
  } catch (error) {
    console.error("Save quiz attempt error:", error);
    return NextResponse.json({ error: error instanceof Error ? error.message : "Не удалось сохранить результат теста." }, { status: 500 });
  }
}


export async function DELETE(_req: NextRequest, context: { params: Promise<{ id: string }> }) {
  try {
    const { id } = await context.params;
    const supabase = await createClient();
    const { data: { user }, error: authError } = await supabase.auth.getUser();
    if (authError || !user) return NextResponse.json({ error: "Необходимо войти в аккаунт." }, { status: 401 });

    const { data: lecture, error: lectureError } = await supabase
      .from("lectures").select("id,storage_path").eq("id", id).eq("user_id", user.id).maybeSingle();
    if (lectureError) throw lectureError;
    if (!lecture) return NextResponse.json({ error: "Лекция не найдена." }, { status: 404 });

    const { error: storageError } = await supabase.storage.from("lectures").remove([lecture.storage_path]);
    if (storageError) throw storageError;

    const { error: deleteError } = await supabase.from("lectures").delete().eq("id", id).eq("user_id", user.id);
    if (deleteError) throw deleteError;

    return NextResponse.json({ success: true });
  } catch (error) {
    console.error("Delete lecture error:", error);
    return NextResponse.json({ error: error instanceof Error ? error.message : "Не удалось удалить лекцию." }, { status: 500 });
  }
}
