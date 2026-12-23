"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import {
  BookOpen,
  Layers,
  Brain,
  ChartNoAxesCombined,
  Settings,
  Search,
  FileText,
  Clock3,
  Sparkles,
  ArrowUpRight,
  GraduationCap,
  UploadCloud,
  LogOut,
} from "lucide-react";
import { createClient } from "@/lib/supabase/client";

const lessons = [
  {
    name: "Анатомия человека",
    meta: "Лекция · 84 страницы · обновлено сегодня",
    progress: 72,
    color: "#a78bfa",
    cards: "42 / 58",
    tests: "86%",
  },
  {
    name: "Микробиология",
    meta: "Лекция · 56 страниц · обновлено вчера",
    progress: 38,
    color: "#67c6b5",
    cards: "18 / 46",
    tests: "74%",
  },
  {
    name: "Физиология",
    meta: "Лекция · 112 страниц · 18 декабря",
    progress: 14,
    color: "#e6a96b",
    cards: "6 / 72",
    tests: "—",
  },
];

async function readApiResponse(response: Response): Promise<any> {
  const raw = await response.text();

  try {
    return raw ? JSON.parse(raw) : {};
  } catch {
    const preview = raw.slice(0, 240).replace(/\s+/g, " ");
    throw new Error(
      `Сервер вернул некорректный ответ (HTTP ${response.status}): ${preview || "пустой ответ"}`
    );
  }
}

function splitText(text: string, maxLength: number): string[] {
  const paragraphs = text.split(/\n\s*\n/);
  const chunks: string[] = [];
  let current = "";

  for (const paragraph of paragraphs) {
    if (paragraph.length > maxLength) {
      if (current.trim()) chunks.push(current.trim());
      current = "";

      for (let offset = 0; offset < paragraph.length; offset += maxLength) {
        const part = paragraph.slice(offset, offset + maxLength).trim();
        if (part) chunks.push(part);
      }
      continue;
    }

    const candidate = current ? current + "\n\n" + paragraph : paragraph;

    if (candidate.length > maxLength && current.trim()) {
      chunks.push(current.trim());
      current = paragraph;
    } else {
      current = candidate;
    }
  }

  if (current.trim()) chunks.push(current.trim());
  return chunks;
}

export default function Home() {
  const router = useRouter();
  const supabase = createClient();

  const [tab, setTab] = useState("Обзор");
  const [file, setFile] = useState<File | null>(null);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState("");
  const [loggingOut, setLoggingOut] = useState(false);

  async function logout() {
    setLoggingOut(true);
    const { error } = await supabase.auth.signOut();

    if (error) {
      setMessage("Не удалось выйти из аккаунта. Попробуйте ещё раз.");
      setLoggingOut(false);
      return;
    }

    router.replace("/auth");
    router.refresh();
  }

  async function upload() {
    if (!file || busy) return;

    if (file.size > 100 * 1024 * 1024) {
      setMessage("Файл превышает допустимый размер 100 МБ.");
      return;
    }

    setBusy(true);
    setMessage("Загружаем документ...");

    try {
      const formData = new FormData();
      formData.append("file", file);

      const uploadResponse = await fetch("/api/lectures/upload", {
        method: "POST",
        body: formData,
      });
      const uploadData = await readApiResponse(uploadResponse);

      if (!uploadResponse.ok) {
        throw new Error(uploadData.error || "Не удалось загрузить документ.");
      }

      if (!uploadData.lectureId || !uploadData.text) {
        throw new Error("Сервер не смог извлечь текст из документа.");
      }

      const chunks = splitText(uploadData.text, 2500);

      if (chunks.length === 0 || chunks.length > 200) {
        throw new Error(
          "Документ слишком большой для обработки за один запуск. Разделите его на несколько файлов."
        );
      }

      setMessage("Подготавливаем документ к обработке...");

      const startResponse = await fetch("/api/process/start", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          lectureId: uploadData.lectureId,
          totalChunks: chunks.length,
        }),
      });
      const startData = await readApiResponse(startResponse);

      if (!startResponse.ok) {
        throw new Error(startData.error || "Не удалось начать обработку.");
      }

      for (let index = 0; index < chunks.length; index++) {
        setMessage(
          `Создаём конспект, карточки и тест: часть ${index + 1} из ${chunks.length}...`
        );

        let chunkResponse: Response | null = null;
        let chunkData: any = null;
        let lastError = "";

        for (let attempt = 1; attempt <= 3; attempt++) {
          try {
            chunkResponse = await fetch("/api/process", {
              method: "POST",
              headers: { "Content-Type": "application/json" },
              body: JSON.stringify({
                lectureId: uploadData.lectureId,
                title: uploadData.title || file.name,
                chunkText: chunks[index],
                chunkIndex: index,
                totalChunks: chunks.length,
              }),
            });
            chunkData = await readApiResponse(chunkResponse);

            if (chunkResponse.ok) break;

            lastError = chunkData.error || `Ошибка части ${index + 1}`;
            if (chunkResponse.status < 500 && chunkResponse.status !== 429) {
              throw new Error(lastError);
            }
          } catch (error) {
            lastError =
              error instanceof Error ? error.message : "Ошибка соединения";
            if (attempt === 3) throw new Error(lastError);
          }

          if (attempt < 3) {
            await new Promise((resolve) =>
              setTimeout(resolve, attempt * 3000)
            );
          }
        }

        if (!chunkResponse?.ok) {
          throw new Error(
            lastError || `Не удалось обработать часть ${index + 1}.`
          );
        }
      }

      setMessage("Собираем готовые учебные материалы...");

      const finalizeResponse = await fetch("/api/process/finalize", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ lectureId: uploadData.lectureId }),
      });
      const finalizeData = await readApiResponse(finalizeResponse);

      if (!finalizeResponse.ok) {
        throw new Error(
          finalizeData.error || "Не удалось сохранить учебные материалы."
        );
      }

      setMessage(
        `Готово! Создано: ${finalizeData.cardsCount} карточек и ${finalizeData.quizCount} вопросов. Конспект сохранён.`
      );
      setFile(null);

      const input = document.getElementById(
        "lecture-file"
      ) as HTMLInputElement | null;
      if (input) input.value = "";
    } catch (error) {
      setMessage(
        error instanceof Error
          ? error.message
          : "Произошла ошибка. Попробуйте ещё раз."
      );
    } finally {
      setBusy(false);
    }
  }

  return (
    <main className="shell">
      <div className="flex gap-7 min-h-screen">
        <aside className="w-60 shrink-0 hidden lg:block">
          <div className="flex items-center gap-3 mb-12">
            <div className="rounded-2xl bg-violet-500/20 p-3 text-violet-300">
              <GraduationCap />
            </div>
            <div>
              <b className="text-xl tracking-tight">studyflow</b>
              <div className="text-xs muted">YOUR STUDY SPACE</div>
            </div>
          </div>

          <div className="text-xs muted mb-3 px-3">МЕНЮ</div>

          {[
            ["Обзор", ChartNoAxesCombined],
            ["Мои лекции", BookOpen],
            ["Карточки", Layers],
            ["Тесты", Brain],
          ].map(([name, Icon]: any) => (
            <button
              key={name}
              onClick={() => setTab(name)}
              className={
                "navitem w-full mb-1 " + (tab === name ? "active" : "")
              }
            >
              <Icon size={18} />
              {name}
            </button>
          ))}

          <div className="mt-10 text-xs muted mb-3 px-3">ПРОЧЕЕ</div>

          <button className="navitem w-full">
            <Settings size={18} />
            Настройки
          </button>

          <div className="panel p-4 mt-14">
            <div className="text-sm font-semibold mb-2">
              Экзамены ближе, чем кажется
            </div>
            <p className="text-xs muted leading-5">
              Повторяйте материал понемногу каждый день.
            </p>
            <div className="mt-3 text-xs text-violet-300">
              Ваш учебный ритм ↗
            </div>
          </div>
        </aside>

        <section className="flex-1 min-w-0">
          <header className="flex justify-between items-center mb-10">
            <div>
              <div className="text-sm muted mb-1">
                Среда обучения / {tab}
              </div>
              <h1 className="text-3xl font-bold tracking-tight">
                {tab === "Обзор" ? "Добро пожаловать!" : tab}
              </h1>
            </div>

            <div className="flex gap-3 items-center">
              <button className="btn hidden sm:flex gap-2">
                <Search size={16} />
                Поиск
              </button>

              <button
                onClick={logout}
                disabled={loggingOut}
                className="btn flex gap-2 items-center"
                title="Выйти из аккаунта"
              >
                <LogOut size={16} />
                <span className="hidden sm:inline">
                  {loggingOut ? "Выход..." : "Выйти"}
                </span>
              </button>

              <div className="w-10 h-10 rounded-full bg-violet-400/20 border border-violet-300/20 flex items-center justify-center text-violet-200 font-bold">
                S
              </div>
            </div>
          </header>

          <div className="grid md:grid-cols-3 gap-4 mb-8">
            {[
              {
                label: "Материалов",
                value: "12",
                hint: "+2 за неделю",
                icon: BookOpen,
              },
              {
                label: "Карточек изучено",
                value: "148",
                hint: "из 236 терминов",
                icon: Layers,
              },
              {
                label: "Средний балл",
                value: "82%",
                hint: "+6% за месяц",
                icon: Brain,
              },
            ].map((item) => (
              <div key={item.label} className="panel p-5">
                <div className="flex justify-between muted text-sm">
                  <span>{item.label}</span>
                  <item.icon size={18} />
                </div>
                <div className="text-3xl font-bold mt-4">{item.value}</div>
                <div className="text-xs text-emerald-300 mt-2">{item.hint}</div>
              </div>
            ))}
          </div>

          <div className="grid xl:grid-cols-[1.4fr_.8fr] gap-5">
            <div className="space-y-5">
              <div className="flex justify-between items-center">
                <h2 className="text-lg font-semibold">Продолжить обучение</h2>
                <button className="text-sm text-violet-300">
                  Все материалы <ArrowUpRight size={14} className="inline" />
                </button>
              </div>

              {lessons.map((lesson) => (
                <div key={lesson.name} className="panel p-5">
                  <div className="flex gap-3 items-start">
                    <div className="p-3 rounded-xl bg-white/5">
                      <FileText color={lesson.color} />
                    </div>
                    <div className="flex-1">
                      <div className="font-semibold">{lesson.name}</div>
                      <div className="text-xs muted mt-1">{lesson.meta}</div>
                    </div>
                    <button className="btn text-xs">Открыть</button>
                  </div>

                  <div className="flex justify-between text-xs mt-5 mb-2">
                    <span className="muted">Общий прогресс</span>
                    <b>{lesson.progress}%</b>
                  </div>
                  <div className="progress">
                    <i
                      style={{
                        width: lesson.progress + "%",
                        background: lesson.color,
                      }}
                    />
                  </div>
                  <div className="flex gap-5 mt-4 text-xs muted">
                    <span>
                      <Layers size={13} className="inline mr-1" />
                      {lesson.cards} карточек
                    </span>
                    <span>
                      <Brain size={13} className="inline mr-1" />
                      Тесты: {lesson.tests}
                    </span>
                  </div>
                </div>
              ))}
            </div>

            <div className="space-y-5">
              <div className="panel p-5">
                <div className="flex items-center gap-2 font-semibold mb-1">
                  <Sparkles size={18} className="text-violet-300" />
                  Добавить лекцию
                </div>
                <p className="text-xs muted mb-4">
                  Загрузите документ — StudyFlow подготовит материалы для обучения.
                </p>

                <label className="drop block cursor-pointer">
                  <UploadCloud className="mx-auto mb-2 text-violet-300" />
                  <div className="text-sm font-medium">
                    {file ? file.name : "Выберите файл или перетащите сюда"}
                  </div>
                  <div className="text-xs muted mt-2">
                    DOCX, PDF, PPTX, TXT · до 100 МБ
                  </div>
                  <input
                    id="lecture-file"
                    type="file"
                    accept=".docx,.pdf,.pptx,.txt"
                    className="hidden"
                    disabled={busy}
                    onChange={(event) => {
                      setFile(event.target.files?.[0] || null);
                      setMessage("");
                    }}
                  />
                </label>

                <button
                  onClick={upload}
                  disabled={!file || busy}
                  className="btn btn-primary w-full mt-3"
                >
                  {busy ? "Обработка..." : "Загрузить лекцию"}
                </button>

                {message && (
                  <p className="text-xs text-amber-300 mt-3 break-words">
                    {message}
                  </p>
                )}
              </div>

              <div className="panel p-5">
                <div className="flex justify-between items-center mb-4">
                  <b>План на сегодня</b>
                  <span className="text-xs muted">2 из 4</span>
                </div>
                <div className="progress mb-4">
                  <i style={{ width: "50%" }} />
                </div>
                {[
                  "Повторить 12 карточек",
                  "Прочитать раздел «Нервная система»",
                  "Пройти тест по микробиологии",
                  "Разобрать ошибки",
                ].map((task, index) => (
                  <label
                    key={task}
                    className="flex gap-3 items-center py-3 border-t border-white/5 text-sm"
                  >
                    <input
                      type="checkbox"
                      defaultChecked={index < 2}
                      className="accent-violet-400"
                    />
                    <span className={index < 2 ? "line-through muted" : ""}>
                      {task}
                    </span>
                  </label>
                ))}
              </div>

              <div className="panel p-5 flex gap-3 items-center">
                <div className="p-3 rounded-xl bg-violet-400/10 text-violet-300">
                  <Clock3 />
                </div>
                <div>
                  <b className="text-sm">Умное повторение</b>
                  <p className="text-xs muted mt-1">
                    Сегодня ждут 18 карточек
                  </p>
                </div>
              </div>
            </div>
          </div>

          <footer className="text-center text-xs muted py-10">
            StudyFlow · Учись осознанно, запоминай надолго.
          </footer>
        </section>
      </div>
    </main>
  );
}
