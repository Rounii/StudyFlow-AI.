import { NextResponse } from "next/server";
import { createClient } from "@/lib/supabase/server-auth";

export const runtime = "nodejs";

export async function GET() {
  try {
    const supabase = await createClient();
    const { data: { user }, error: authError } = await supabase.auth.getUser();
    if (authError || !user) return NextResponse.json({ error: "Необходимо войти в аккаунт." }, { status: 401 });

    const { data: lectures, error } = await supabase
      .from("lectures")
      .select("id,title,original_name,status,progress,created_at")
      .eq("user_id", user.id)
      .order("created_at", { ascending: false });
    if (error) throw error;

    const ids = (lectures || []).map((lecture) => lecture.id);
    let materials: { lecture_id: string; kind: string }[] = [];
    if (ids.length) {
      const { data, error: materialsError } = await supabase
        .from("study_materials")
        .select("lecture_id,kind")
        .in("lecture_id", ids);
      if (materialsError) throw materialsError;
      materials = data || [];
    }

    return NextResponse.json({
      lectures: (lectures || []).map((lecture) => ({
        ...lecture,
        materials: materials.filter((material) => material.lecture_id === lecture.id).map((material) => material.kind),
      })),
    });
  } catch (error) {
    console.error("List lectures error:", error);
    return NextResponse.json({ error: error instanceof Error ? error.message : "Не удалось загрузить лекции." }, { status: 500 });
  }
}
