import { NextRequest, NextResponse } from "next/server";
import { createClient } from "@/lib/supabase/server-auth";
import { randomUUID } from "crypto";

export const runtime = "nodejs";

const MAX_FILE_SIZE = 100 * 1024 * 1024;
const allowedTypes: Record<string, string> = {
  pdf: "application/pdf",
  docx: "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
  pptx: "application/vnd.openxmlformats-officedocument.presentationml.presentation",
  txt: "text/plain",
};

export async function POST(req: NextRequest) {
  try {
    const supabase = await createClient();
    const { data: { user }, error: authError } = await supabase.auth.getUser();
    if (authError || !user) {
      return NextResponse.json({ error: "Необходимо войти в аккаунт." }, { status: 401 });
    }

    const body = await req.json();
    const fileName = typeof body.fileName === "string" ? body.fileName : "";
    const fileSize = Number(body.fileSize);
    const extension = fileName.split(".").pop()?.toLowerCase();
    if (!fileName || !extension || !allowedTypes[extension]) {
      return NextResponse.json({ error: "Поддерживаются только PDF, DOCX, PPTX и TXT." }, { status: 400 });
    }
    if (!Number.isFinite(fileSize) || fileSize <= 0 || fileSize > MAX_FILE_SIZE) {
      return NextResponse.json({ error: "Размер файла должен быть от 1 байта до 100 МБ." }, { status: 400 });
    }

    const lectureId = randomUUID();
    const safeName = `${randomUUID()}-${fileName.replace(/[^a-zA-Z0-9._-]/g, "_").slice(-120)}`;
    const storagePath = `${user.id}/${lectureId}/${safeName}`;
    const { data, error } = await supabase.storage
      .from("lectures")
      .createSignedUploadUrl(storagePath);

    if (error || !data) throw error || new Error("Не удалось создать ссылку для загрузки.");
    return NextResponse.json({
      lectureId,
      storagePath: data.path,
      token: data.token,
      contentType: allowedTypes[extension],
    });
  } catch (error) {
    console.error("Create upload URL error:", error);
    return NextResponse.json({
      error: error instanceof Error ? error.message : "Не удалось подготовить загрузку файла.",
    }, { status: 500 });
  }
}
