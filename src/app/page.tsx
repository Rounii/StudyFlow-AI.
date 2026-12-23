"use client";

import { useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { createClient } from "@/lib/supabase/client";
import { useI18n, LanguageSwitcher } from "@/lib/i18n";
import {
  BookOpen, Layers, Brain, ChartNoAxesCombined, Search, FileText,
  Sparkles, GraduationCap, UploadCloud, LogOut, RefreshCw, Trash2,
  UserCircle, SlidersHorizontal,
} from "lucide-react";

type Lecture = {
  id: string;
  title: string;
  original_name: string;
  status: string;
  progress: number;
  created_at: string;
  materials?: string[];
};

type StudyProgress = {
  cards: { done: number; total: number; percent: number };
  reading: { done: number; total: number; percent: number };
  quizzes: { attempts: number; average: number; latest: number | null };
};

type NavItem = {
  key: string;
  name: string;
  icon: typeof BookOpen;
};

async function apiJson(response: Response) {
  const raw = await response.text();
  let data: any = {};
  try {
    data = raw ? JSON.parse(raw) : {};
  } catch {
    throw new Error(raw.slice(0, 200) || "Некорректный ответ сервера");
  }
  if (!response.ok) throw new Error(data.error || "Не удалось выполнить запрос");
  return data;
}

function splitText(text: string, maxLength: number) {
  const parts: string[] = [];
  let current = "";

  for (const paragraph of text.split(/\n\s*\n/)) {
    if (paragraph.length > maxLength) {
      if (current.trim()) parts.push(current.trim());
      current = "";
      for (let i = 0; i < paragraph.length; i += maxLength) {
        parts.push(paragraph.slice(i, i + maxLength).trim());
      }
      continue;
    }

    const next = current ? current + "\n\n" + paragraph : paragraph;
    if (next.length > maxLength && current.trim()) {
      parts.push(current.trim());
      current = paragraph;
    } else {
      current = next;
    }
  }

  if (current.trim()) parts.push(current.trim());
  return parts;
}

export default function Home() {
  const router = useRouter();
  const supabase = createClient();
  const { t } = useI18n();

  const [lectures, setLectures] = useState<Lecture[]>([]);
  const [tab, setTab] = useState("overview");
  const [file, setFile] = useState<File | null>(null);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState("");
  const [query, setQuery] = useState("");
  const [loading, setLoading] = useState(true);
  const [progress, setProgress] = useState<StudyProgress | null>(null);
  const [accountEmail, setAccountEmail] = useState("");
  const [deleting, setDeleting] = useState("");

  async function loadLectures() {
    setLoading(true);
    try {
      const data = await apiJson(await fetch("/api/lectures", { cache: "no-store" }));
      setLectures(data.lectures || []);
    } catch (error) {
      setMessage(error instanceof Error ? error.message : "Не удалось загрузить список материалов");
    } finally {
      setLoading(false);
    }
  }

  async function loadProgress() {
    try {
      const data = await apiJson(await fetch("/api/progress", { cache: "no-store" }));
      setProgress(data);
    } catch {
      setProgress(null);
    }
  }

  useEffect(() => {
    loadLectures();
    loadProgress();
    supabase.auth.getUser().then(({ data }) => setAccountEmail(data.user?.email || ""));
  }, []);

  async function upload() {
    if (!file || busy) return;

    setBusy(true);
    setMessage(t("uploading"));

    try {
      // Сначала получаем одноразовую ссылку, затем отправляем файл
      // напрямую в Supabase Storage — без передачи большого тела через Vercel.
      const uploadInfo = await apiJson(await fetch("/api/lectures/upload-url", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ fileName: file.name, fileSize: file.size }),
      }));

      const { error: storageError } = await supabase.storage
        .from("lectures")
        .uploadToSignedUrl(uploadInfo.storagePath, uploadInfo.token, file, {
          contentType: uploadInfo.contentType,
          upsert: false,
        });
      if (storageError) throw storageError;

      const uploaded = await apiJson(await fetch("/api/lectures/upload", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          lectureId: uploadInfo.lectureId,
          storagePath: uploadInfo.storagePath,
          fileName: file.name,
          fileSize: file.size,
        }),
      }));
      const chunks = splitText(uploaded.text || "", 2500);

      if (!chunks.length || chunks.length > 200) throw new Error(t("tooLarge"));

      await apiJson(await fetch("/api/process/start", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ lectureId: uploaded.lectureId, totalChunks: chunks.length }),
      }));

      for (let i = 0; i < chunks.length; i++) {
        setMessage(`Обрабатываем фрагмент ${i + 1} из ${chunks.length}...`);
        let ok = false;
        let lastError = "";

        for (let attempt = 1; attempt <= 3 && !ok; attempt++) {
          try {
            await apiJson(await fetch("/api/process", {
              method: "POST",
              headers: { "Content-Type": "application/json" },
              body: JSON.stringify({
                lectureId: uploaded.lectureId,
                title: uploaded.title || file.name,
                chunkText: chunks[i],
                chunkIndex: i,
                totalChunks: chunks.length,
              }),
            }));
            ok = true;
          } catch (error) {
            lastError = error instanceof Error ? error.message : "Ошибка обработки";
            if (attempt < 3) await new Promise((resolve) => setTimeout(resolve, attempt * 2500));
          }
        }

        if (!ok) throw new Error(lastError);
      }

      setMessage(t("saving"));
      await apiJson(await fetch("/api/process/finalize", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ lectureId: uploaded.lectureId }),
      }));

      setFile(null);
      const input = document.getElementById("lecture-file") as HTMLInputElement | null;
      if (input) input.value = "";

      await loadLectures();
      setMessage(t("generated"));
      router.push(`/lectures/${uploaded.lectureId}`);
    } catch (error) {
      setMessage(error instanceof Error ? error.message : t("uploadError"));
    } finally {
      setBusy(false);
    }
  }

  async function logout() {
    await supabase.auth.signOut();
    router.replace("/auth");
    router.refresh();
  }

  async function deleteLecture(id: string) {
    if (!window.confirm(t("deleteConfirm")) || deleting) return;

    setDeleting(id);
    try {
      await apiJson(await fetch(`/api/lectures/${id}`, { method: "DELETE" }));
      setLectures((items) => items.filter((item) => item.id !== id));
      await loadProgress();
    } catch (error) {
      setMessage(error instanceof Error ? error.message : t("deleteError"));
    } finally {
      setDeleting("");
    }
  }

  const filtered = useMemo(
    () => lectures.filter((lecture) => lecture.title.toLowerCase().includes(query.toLowerCase())),
    [lectures, query]
  );

  const counts = {
    lectures: lectures.length,
    cards: lectures.filter((lecture) => lecture.materials?.includes("flashcards")).length,
    tests: lectures.filter((lecture) => lecture.materials?.includes("quiz")).length,
  };

  const nav: NavItem[] = [
    { key: "overview", name: t("overview"), icon: ChartNoAxesCombined },
    { key: "lectures", name: t("lectures"), icon: BookOpen },
    { key: "flashcards", name: t("flashcards"), icon: Layers },
    { key: "tests", name: t("tests"), icon: Brain },
    { key: "account", name: t("account"), icon: UserCircle },
    { key: "settings", name: t("settings"), icon: SlidersHorizontal },
  ];

  const visible = tab === "flashcards"
    ? filtered.filter((lecture) => lecture.materials?.includes("flashcards"))
    : tab === "tests"
      ? filtered.filter((lecture) => lecture.materials?.includes("quiz"))
      : filtered;

  return (
    <main className="shell study-home">
      <div className="flex gap-6 min-h-screen">
        <aside className="w-[248px] shrink-0 hidden lg:flex lg:flex-col">
          <Link href="/" title="StudyFlow" className="flex items-center gap-3 px-3 mb-9 mt-1"><div className="rounded-2xl bg-violet-500/20 p-3 text-violet-300"><GraduationCap size={23}/></div><div><div className="text-[17px] font-extrabold tracking-tight">StudyFlow</div><div className="text-[10px] muted tracking-[.18em] uppercase mt-0.5">learning space</div></div></Link>

          
          {nav.map((item) => {
            const Icon = item.icon;
            return (
              <button
                key={item.key}
                onClick={() => setTab(item.key)}
                className={"navitem w-full mb-1 " + (tab === item.key ? "active" : "")} title={item.name} aria-label={item.name}
              >
                <Icon size={18} />
                <span>{item.name}</span>
              </button>
            );
          })}
          <div className="mt-auto px-3 pt-5 border-t border-white/10"><div className="text-xs muted mb-1">Ваше пространство</div><div className="text-sm font-semibold truncate">{accountEmail || "StudyFlow account"}</div><div className="text-[11px] muted mt-1">Учитесь в своём темпе</div></div>
        </aside>
        <section className="flex-1 min-w-0">
          <header className="flex justify-between items-center mb-3">
            <div>
              <div className="text-sm muted mb-1">{t("learningSpace")}</div>
              <h1 className="text-2xl font-bold">
                {tab === "overview" ? t("welcome") : tab === "lectures" ? t("lectures") : tab === "flashcards" ? t("flashcards") : tab === "tests" ? t("tests") : tab === "account" ? t("account") : t("settings")}
              </h1>
            </div>
            <div className="flex gap-2">
              <LanguageSwitcher />
              <button onClick={() => { loadLectures(); loadProgress(); }} className="btn" title={t("refresh")}><RefreshCw size={17} /></button>
              <button onClick={logout} className="btn flex gap-2 items-center">
                <LogOut size={16} /><span className="hidden sm:inline">{t("logout")}</span>
              </button>
            </div>
          </header>

          <nav className="lg:hidden grid grid-cols-3 gap-2 mb-6" aria-label="Основная навигация">
            {nav.map((item) => {
              const Icon = item.icon;
              return (
                <button
                  key={item.key}
                  onClick={() => setTab(item.key)}
                  className={"navitem justify-center text-xs " + (tab === item.key ? "active" : "")}
                >
                  <Icon size={16} />
                  <span>{item.name}</span>
                </button>
              );
            })}
          </nav>

          {tab === "overview" && <div className="home-hero">
            <h1>Привет! Что будем изучать сегодня?</h1>
            <p>Загрузи учебные материалы или выбери уже созданный урок — конспекты, карточки и тесты будут собраны в одном месте.</p>
            <div className="quick-actions">
              <button className="quick-action" onClick={() => document.getElementById("lecture-file")?.click()}><UploadCloud className="text-violet-300" size={24}/><span>Загрузить материал</span></button>
              <button className="quick-action" onClick={() => setTab("lectures")}><BookOpen className="text-violet-300" size={24}/><span>Мои уроки</span></button>
              <button className="quick-action" onClick={() => setTab("flashcards")}><Layers className="text-violet-300" size={24}/><span>Повторить карточки</span></button>
            </div>
          </div>}
          {tab === "overview" && (
            <>
              <div className="grid md:grid-cols-3 gap-4 mb-5">
                {[
                  { label: t("lectures"), value: counts.lectures, icon: BookOpen },
                  { label: t("cardsMaterials"), value: counts.cards, icon: Layers },
                  { label: t("quizMaterials"), value: counts.tests, icon: Brain },
                ].map((item) => {
                  const Icon = item.icon;
                  return (
                    <div className="panel p-5" key={item.label}>
                      <div className="flex justify-between muted text-sm"><span>{item.label}</span><Icon size={18} /></div>
                      <div className="text-3xl font-bold mt-4">{item.value}</div>
                    </div>
                  );
                })}
              </div>

              <div className="panel p-5 mb-8">
                <h2 className="font-semibold mb-4">{t("studyProgress")}</h2>
                {progress ? (
                  <div className="grid md:grid-cols-3 gap-6">
                    <div>
                      <div className="flex justify-between text-sm mb-2"><span>{t("cardsProgress")}</span><b>{progress.cards.done}/{progress.cards.total}</b></div>
                      <div className="progress"><i style={{ width: `${progress.cards.percent}%` }} /></div>
                      <div className="text-xs muted mt-2">{progress.cards.percent}%</div>
                    </div>
                    <div>
                      <div className="flex justify-between text-sm mb-2"><span>{t("readingProgress")}</span><b>{progress.reading.percent}%</b></div>
                      <div className="progress"><i style={{ width: `${progress.reading.percent}%` }} /></div>
                      <div className="text-xs muted mt-2">{t("completedLectures")}: {progress.reading.done}</div>
                    </div>
                    <div>
                      <div className="flex justify-between text-sm mb-2"><span>{t("quizProgress")}</span><b>{progress.quizzes.average}%</b></div>
                      <div className="progress"><i style={{ width: `${progress.quizzes.average}%` }} /></div>
                      <div className="text-xs muted mt-2">{t("quizAttempts")}: {progress.quizzes.attempts} · {t("averageScore")}</div>
                    </div>
                  </div>
                ) : (
                  <p className="text-sm muted">{t("noProgress")}</p>
                )}
              </div>
            </>
          )}

          {(tab === "overview" || tab === "lectures" || tab === "flashcards" || tab === "tests") && (
            <div className="grid xl:grid-cols-[1.4fr_.8fr] gap-5">
              <div className="space-y-4">
                <div className="flex flex-wrap justify-between items-center gap-3">
                  <h2 className="text-lg font-semibold">
                    {tab === "overview" ? t("latestMaterials") : tab === "lectures" ? t("lectures") : tab === "flashcards" ? t("flashcards") : t("tests")}
                  </h2>
                  <div className="relative">
                    <Search size={16} className="absolute left-3 top-3 muted" />
                    <input className="field pl-9 w-56" placeholder={t("search")} value={query} onChange={(event) => setQuery(event.target.value)} />
                  </div>
                </div>

                {loading ? (
                  <div className="panel p-8 text-center muted">{t("loadingMaterials")}</div>
                ) : visible.length === 0 ? (
                  <div className="panel p-8 text-center">
                    <BookOpen size={30} className="mx-auto mb-3 text-violet-300" />
                    <b>{t("empty")}</b>
                    <p className="muted text-sm mt-2">{t("uploadHint")}</p>
                  </div>
                ) : (
                  visible.map((lecture) => (
                    <div className="material-row" key={lecture.id}>
                      <div className="flex gap-3 items-start">
                        <div className="p-3 rounded-xl bg-white/5 text-violet-300"><FileText /></div>
                        <div className="flex-1 min-w-0">
                          <b className="block truncate">{lecture.title}</b>
                          <div className="text-xs muted mt-1">{lecture.original_name} · {new Date(lecture.created_at).toLocaleDateString("ru-RU")}</div>
                          <div className="flex flex-wrap gap-2 mt-3">
                            {lecture.materials?.includes("summary") && <span className="badge">{t("notes")}</span>}
                            {lecture.materials?.includes("flashcards") && <span className="badge">{t("flashcards")}</span>}
                            {lecture.materials?.includes("quiz") && <span className="badge">{t("tests")}</span>}
                          </div>
                        </div>
                        <span className="text-xs muted">
                          {lecture.status === "completed" ? t("ready") : lecture.status === "processing" ? t("processingStatus") : lecture.status}
                        </span>
                      </div>
                      <div className="flex justify-end gap-2 mt-4">
                        <button className="btn text-rose-300" disabled={deleting === lecture.id} onClick={() => deleteLecture(lecture.id)} title={t("deleteLecture")}>
                          <Trash2 size={16} />
                        </button>
                        <Link className="btn btn-primary" href={`/lectures/${lecture.id}`}>{t("open")} →</Link>
                      </div>
                    </div>
                  ))
                )}
              </div>

              <div className="panel p-5 h-fit">
                <div className="flex items-center gap-2 font-semibold mb-1"><Sparkles size={18} className="text-violet-300" />{t("addLecture")}</div>
                <p className="text-xs muted mb-4">{t("uploadDescription")}</p>
                <label className="drop block cursor-pointer">
                  <UploadCloud className="mx-auto mb-2 text-violet-300" />
                  <div className="text-sm font-medium break-all">{file ? file.name : t("chooseFile")}</div>
                  <div className="text-xs muted mt-2">{t("formats")}</div>
                  <input
                    id="lecture-file"
                    type="file"
                    accept=".docx,.pdf,.pptx,.txt"
                    className="hidden"
                    disabled={busy}
                    onChange={(event) => { setFile(event.target.files?.[0] || null); setMessage(""); }}
                  />
                </label>
                <button onClick={upload} disabled={!file || busy} className="btn btn-primary w-full mt-3">
                  {busy ? t("processing") : t("upload")}
                </button>
                {message && <p className="text-xs text-amber-300 mt-3 break-words">{message}</p>}
              </div>
            </div>
          )}

          {tab === "account" && (
            <div className="panel p-6 max-w-2xl">
              <div className="flex items-center gap-3 mb-4">
                <UserCircle size={28} className="text-violet-300" />
                <h2 className="text-xl font-semibold">{t("accountDetails")}</h2>
              </div>
              <p className="muted text-sm mb-2">{t("accountDescription")}</p>
              <div className="rounded-xl bg-white/5 p-4">
                <div className="text-xs muted mb-1">{t("signedInAs")}</div>
                <div className="font-medium break-all">{accountEmail || "—"}</div>
              </div>
              <button onClick={logout} className="btn mt-5 flex items-center gap-2"><LogOut size={16} />{t("logout")}</button>
            </div>
          )}

          {tab === "settings" && (
            <div className="panel p-6 max-w-2xl">
              <div className="flex items-center gap-3 mb-4">
                <SlidersHorizontal size={26} className="text-violet-300" />
                <h2 className="text-xl font-semibold">{t("settings")}</h2>
              </div>
              <p className="muted text-sm mb-6">{t("settingsDescription")}</p>
              <div className="flex items-center justify-between gap-4">
                <div>
                  <b>{t("appearanceLanguage")}</b>
                  <p className="text-xs muted mt-1">{t("language")}</p>
                </div>
                <LanguageSwitcher />
              </div>
            </div>
          )}

          <footer className="text-center text-xs muted py-10">{t("footer")}</footer>
        </section>
      </div>
    </main>
  );
}
