
import { NextRequest, NextResponse } from "next/server";
import { createClient } from "@/lib/supabase/server-auth";
import mammoth from "mammoth";
import pdfParse from "pdf-parse";
import JSZip from "jszip";
import { XMLParser } from "fast-xml-parser";
import { randomUUID } from "crypto";

export const runtime = "nodejs";
export const maxDuration = 60;

const MAX_FILE_SIZE = 100 * 1024 * 1024;

const allowedTypes: Record<string, string> = {
  pdf: "application/pdf",
  docx: "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
  pptx: "application/vnd.openxmlformats-officedocument.presentationml.presentation",
  txt: "text/plain",
};

export async function POST(req: NextRequest) {
  let uploadedPath: string | null = null;
  let supabase: Awaited<ReturnType<typeof createClient>> | null = null;

  try {
    supabase = await createClient();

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

    const payload = await req.json();
    const storagePath = typeof payload.storagePath === "string" ? payload.storagePath : "";
    const fileName = typeof payload.fileName === "string" ? payload.fileName : "";
    const fileSize = Number(payload.fileSize);
    const lectureId = typeof payload.lectureId === "string" ? payload.lectureId : "";

    if (!storagePath || !fileName || !lectureId || !Number.isFinite(fileSize)) {
      return NextResponse.json({ error: "Не хватает данных загруженного файла." }, { status: 400 });
    }
    if (!storagePath.startsWith(`${user.id}/${lectureId}/`)) {
      return NextResponse.json({ error: "Недопустимый путь файла." }, { status: 403 });
    }
    if (fileSize <= 0 || fileSize > MAX_FILE_SIZE) {
      return NextResponse.json(
        { error: "Размер файла должен быть от 1 байта до 100 МБ." },
        { status: 400 }
      );
    }

    const extension = fileName.split(".").pop()?.toLowerCase();

    if (!extension || !allowedTypes[extension]) {
      return NextResponse.json(
        { error: "Поддерживаются только PDF, DOCX, PPTX и TXT." },
        { status: 400 }
      );
    }

    const mimeType = allowedTypes[extension];

    // Файл загружается браузером напрямую в Supabase Storage,
    // минуя ограничение размера тела запроса Vercel Functions.
    const { data: storedFile, error: downloadError } = await supabase.storage
      .from("lectures")
      .download(storagePath);
    if (downloadError || !storedFile) throw downloadError || new Error("Не удалось получить загруженный файл.");
    const buffer = Buffer.from(await storedFile.arrayBuffer());

    // Извлечение текста
    let extractedText = "";

    if (extension === "pdf") {
      const result = await pdfParse(buffer);
      extractedText = result.text;
    }

    if (extension === "docx") {
      const result = await mammoth.extractRawText({ buffer });
      extractedText = result.value;
    }

    if (extension === "txt") {
      extractedText = new TextDecoder("utf-8").decode(buffer);
    }

    if (extension === "pptx") {
      let zip: JSZip;
      try {
        zip = await JSZip.loadAsync(buffer);
      } catch {
        return NextResponse.json(
          { error: "Файл PPTX повреждён или не является презентацией PowerPoint." },
          { status: 422 }
        );
      }

      if (!zip.file("ppt/presentation.xml")) {
        return NextResponse.json(
          { error: "В файле не найдена структура презентации PowerPoint. Проверьте, что это настоящий файл .pptx." },
          { status: 422 }
        );
      }

      const parser = new XMLParser({
        ignoreAttributes: false,
        parseTagValue: false,
        trimValues: true,
      });

      const slideFiles = Object.keys(zip.files)
        .filter((name) =>
          /^ppt\/slides\/slide\d+\.xml$/.test(name)
        )
        .sort((a, b) => {
          const numberA = Number(a.match(/slide(\d+)/)?.[1] || 0);
          const numberB = Number(b.match(/slide(\d+)/)?.[1] || 0);
          return numberA - numberB;
        });

      if (slideFiles.length === 0) {
        return NextResponse.json(
          { error: "В презентации не найдены слайды. Возможно, файл пустой или повреждён." },
          { status: 422 }
        );
      }

      const slideTexts: string[] = [];

      for (const slidePath of slideFiles) {
        const slideFile = zip.file(slidePath);

        if (!slideFile) continue;

        const xml = await slideFile.async("string");
        const parsed = parser.parse(xml);
        const parts: string[] = [];

        collectSlideText(parsed, parts);

        slideTexts.push(parts.join(" "));
      }

      extractedText = slideTexts.join("\n\n");
    }

    extractedText = extractedText
      .replace(/\u0000/g, "")
      .replace(/[ \t]+/g, " ")
      .replace(/\n{3,}/g, "\n\n")
      .trim();

    if (extractedText.length < 100) {
      return NextResponse.json(
        {
          error:
            "Не удалось извлечь достаточно текста. Возможно, документ состоит из сканов или изображений.",
        },
        { status: 422 }
      );
    }

    if (extractedText.length > 500000) {
      return NextResponse.json(
        {
          error:
            "В документе слишком много текста для текущего режима обработки.",
        },
        { status: 413 }
      );
    }

    uploadedPath = storagePath;

    // Сохраняем информацию о лекции
    const title = fileName.replace(/\\.[^.]+$/, "");

    const { error: insertError } = await supabase
      .from("lectures")
      .insert({
        id: lectureId,
        user_id: user.id,
        title,
        storage_path: storagePath,
        original_name: fileName,
        mime_type: mimeType,
        file_size: fileSize,
        status: "uploaded",
        progress: 0,
      });

    if (insertError) {
      throw insertError;
    }

    return NextResponse.json({
      success: true,
      lectureId,
      title,
      fileName,
      text: extractedText,
      textLength: extractedText.length,
      status: "uploaded",
    });
  } catch (error) {
    console.error("Document upload error:", error);

    if (uploadedPath && supabase) {
      await supabase.storage
        .from("lectures")
        .remove([uploadedPath]);
    }

    return NextResponse.json(
      {
        error:
          error instanceof Error
            ? error.message
            : "Не удалось загрузить документ.",
      },
      { status: 500 }
    );
  }
}

function collectSlideText(
  value: unknown,
  output: string[]
): void {
  if (Array.isArray(value)) {
    for (const item of value) collectSlideText(item, output);
    return;
  }

  if (!value || typeof value !== "object") return;

  for (const [key, child] of Object.entries(value)) {
    if (key === "a:t") {
      collectTextValue(child, output);
    } else {
      collectSlideText(child, output);
    }
  }
}

function collectTextValue(value: unknown, output: string[]): void {
  if (typeof value === "string" || typeof value === "number") {
    const text = String(value).trim();
    if (text) output.push(text);
    return;
  }

  if (Array.isArray(value)) {
    for (const item of value) collectTextValue(item, output);
    return;
  }

  if (value && typeof value === "object") {
    for (const child of Object.values(value)) collectTextValue(child, output);
  }
}
