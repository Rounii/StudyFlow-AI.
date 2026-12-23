"use client";

import { useEffect, useMemo, useState } from "react";
import type { JSX } from "react";
import Link from "next/link";
import { useParams } from "next/navigation";
import { useI18n, LanguageSwitcher } from "@/lib/i18n";
import { ArrowLeft, BookOpen, Layers, Brain, ChevronLeft, ChevronRight, RotateCw, CheckCircle2 } from "lucide-react";

type Card = { question: string; answer: string; topic?: string };
type Question = { question: string; options: string[]; correctIndex: number; explanation: string };
type Material = { id: string; kind: string; content: any };
type Lecture = { id: string; title: string; original_name: string; status: string };
type CardStatus = "learned" | "need_review" | "not_learned";
type CardFilter = "all" | CardStatus;

async function readJson(response: Response) {
  const data = await response.json().catch(() => ({}));
  if (!response.ok) throw new Error(data.error || "Не удалось выполнить запрос.");
  return data;
}

function parseMarkdownRow(line: string): string[] {
  return line.trim().replace(/^\|/, "").replace(/\|$/, "")
    .split(/(?<!\\)\|/)
    .map(cell => cell.trim().replace(/\\\|/g, "|"));
}

function isTableSeparator(line: string): boolean {
  const cells = parseMarkdownRow(line);
  return cells.length > 0 && cells.every(cell => /^:?-{3,}:?$/.test(cell));
}

function SummaryContent({ text }: { text: string }) {
  const lines = text.split(/\r?\n/);
  const blocks: JSX.Element[] = [];
  let i = 0;

  while (i < lines.length) {
    const isTable = lines[i].includes("|") && i + 1 < lines.length && isTableSeparator(lines[i + 1]);
    if (isTable) {
      const header = parseMarkdownRow(lines[i]);
      i += 2;
      const rows: string[][] = [];
      while (i < lines.length && lines[i].includes("|") && lines[i].trim()) {
        const cells = parseMarkdownRow(lines[i]);
        if (cells.length) rows.push(Array.from({ length: header.length }, (_, j) => cells[j] || "—"));
        i++;
      }

      if (header.length > 4) {
        blocks.push(<div key={blocks.length} className="grid gap-3 my-5">
          {rows.map((row, ri) => <div key={ri} className="rounded-xl border border-white/10 bg-white/[0.03] p-4">
            <h4 className="font-semibold text-violet-200 mb-3 break-words">{row[0] || ("Строка " + (ri + 1))}</h4>
            <dl className="grid sm:grid-cols-2 gap-x-5 gap-y-3">
              {header.slice(1).map((label, j) => <div key={j} className="min-w-0">
                <dt className="text-xs muted mb-1">{label}</dt>
                <dd className="text-sm leading-6 break-words">{row[j + 1] || "—"}</dd>
              </div>)}
            </dl>
          </div>)}
        </div>);
      } else {
        blocks.push(<div key={blocks.length} className="overflow-x-auto my-5 rounded-xl border border-white/10">
          <table className="w-full min-w-[520px] text-sm border-collapse table-fixed">
            <thead><tr>{header.map((cell, j) => <th key={j} className="text-left p-3 bg-violet-500/15 border-b border-white/10 font-semibold break-words">{cell}</th>)}</tr></thead>
            <tbody>{rows.map((row, ri) => <tr key={ri} className="odd:bg-white/[0.03]">
              {header.map((_, j) => <td key={j} className="p-3 align-top border-b border-white/5 leading-6 break-words">{row[j] || "—"}</td>)}
            </tr>)}</tbody>
          </table>
        </div>);
      }
      continue;
    }

    const paragraph: string[] = [];
    while (i < lines.length && !(lines[i].includes("|") && i + 1 < lines.length && isTableSeparator(lines[i + 1]))) {
      paragraph.push(lines[i]);
      i++;
    }
    const value = paragraph.join("\n").trim();
    if (value) blocks.push(<p key={blocks.length} className="whitespace-pre-wrap leading-8 mb-4">{value}</p>);
  }
  return <div>{blocks}</div>;
}
export default function LecturePage() {
  const { id } = useParams<{ id: string }>();
  const { t } = useI18n();
  const [lecture, setLecture] = useState<Lecture | null>(null);
  const [materials, setMaterials] = useState<Material[]>([]);
  const [mode, setMode] = useState<"summary" | "flashcards" | "quiz">("summary");
  const [cardIndex, setCardIndex] = useState(0);
  const [cardFilter, setCardFilter] = useState<CardFilter>("all");
  const [flipped, setFlipped] = useState(false);
  const [answers, setAnswers] = useState<Record<number, number>>({});
  const [submitted, setSubmitted] = useState(false);
  const [loading, setLoading] = useState(true);
  const [savingStatus, setSavingStatus] = useState(false);
  const [generatingQuiz, setGeneratingQuiz] = useState(false);
  const [error, setError] = useState("");
  const [cardStates, setCardStates] = useState<Record<number, CardStatus>>({});
  const [readingPercent, setReadingPercent] = useState(0);
  const [quizStats, setQuizStats] = useState({ attempts: 0, average: 0 });
  const [shownIllustrations, setShownIllustrations] = useState<Record<number, number>>({});
  const [failedIllustrations, setFailedIllustrations] = useState<Record<number, boolean>>({});
  const [imageCooldown, setImageCooldown] = useState(0);

  useEffect(() => {
    const updateCooldown = () => {
      const until = Number(localStorage.getItem("studyflow-image-cooldown-until") || 0);
      setImageCooldown(Math.max(0, Math.ceil((until - Date.now()) / 1000)));
    };
    updateCooldown();
    const timer = setInterval(updateCooldown, 1000);
    return () => clearInterval(timer);
  }, []);

  useEffect(() => {
    if (!id) return;
    Promise.all([
      fetch(`/api/lectures/${id}`, { cache: "no-store" }).then(readJson),
      fetch(`/api/progress?lectureId=${id}`, { cache: "no-store" }).then(readJson),
    ]).then(([data, progress]) => {
      setLecture(data.lecture);
      setMaterials(data.materials || []);
      setReadingPercent(progress.lecture?.reading?.percent || 0);
      setQuizStats({ attempts: progress.lecture?.quizzes?.attempts || 0, average: progress.lecture?.quizzes?.average || 0 });
      const states: Record<number, CardStatus> = {};
      for (const item of progress.lecture?.cardStates || []) states[item.cardIndex] = item.status;
      setCardStates(states);
    }).catch(e => setError(e.message)).finally(() => setLoading(false));
  }, [id]);

  useEffect(() => {
    if (mode !== "summary" || !id) return;
    let timer: ReturnType<typeof setTimeout>;
    const track = () => {
      const root = document.documentElement;
      const max = root.scrollHeight - window.innerHeight;
      const percent = max <= 0 ? 100 : Math.min(100, Math.max(0, Math.round(window.scrollY / max * 100)));
      setReadingPercent(percent);
      clearTimeout(timer);
      timer = setTimeout(() => {
        fetch("/api/progress", {
          method: "POST", headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ kind: "reading", lectureId: id, percent }),
        }).catch(() => {});
      }, 700);
    };
    window.addEventListener("scroll", track, { passive: true });
    track();
    return () => { clearTimeout(timer); window.removeEventListener("scroll", track); };
  }, [mode, id, materials]);

  const summaryMaterial = materials.find(m => m.kind === "summary");
  const summary = summaryMaterial?.content?.notes || "";
  const savedVisualPrompts: string[] = Array.isArray(summaryMaterial?.content?.visualPrompts) ? summaryMaterial.content.visualPrompts : [];
  const visualPrompts = savedVisualPrompts.length ? savedVisualPrompts : (summary ? ["Educational study illustration about: " + (lecture?.title || "the lecture") + ". Source context: " + String(summary).replace(/[#*|]/g, " ").slice(0, 900) + ". Create a clear, accurate visual diagram, no text, no labels, no watermark."] : []);
  const cards: Card[] = materials.find(m => m.kind === "flashcards")?.content?.cards || [];
  const questions: Question[] = materials.find(m => m.kind === "quiz")?.content?.quiz || [];
  const visibleCardIndexes = useMemo(() => cards.map((_, index) => index).filter(index => cardFilter === "all" || (cardFilter === "not_learned" ? !cardStates[index] || cardStates[index] === "not_learned" : cardStates[index] === cardFilter)), [cards, cardFilter, cardStates]);
  const currentPosition = Math.max(0, visibleCardIndexes.indexOf(cardIndex));
  const current = cards[cardIndex];
  const score = useMemo(() => questions.reduce((sum, q, i) => sum + (answers[i] === q.correctIndex ? 1 : 0), 0), [questions, answers]);
  const statusCounts = {
    learned: Object.values(cardStates).filter(x => x === "learned").length,
    need_review: Object.values(cardStates).filter(x => x === "need_review").length,
    not_learned: Math.max(0, cards.length - Object.values(cardStates).filter(x => x === "learned").length - Object.values(cardStates).filter(x => x === "need_review").length),
  };

  async function setCardStatus(status: CardStatus) {
    setSavingStatus(true);
    try {
      await readJson(await fetch("/api/progress", {
        method: "POST", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ kind: "card", lectureId: id, cardIndex, status }),
      }));
      setCardStates(old => ({ ...old, [cardIndex]: status }));
    } catch (e) {
      setError(e instanceof Error ? e.message : "Не удалось сохранить статус карточки.");
    } finally {
      setSavingStatus(false);
    }
  }

  async function finishQuiz() {
    if (!questions.length) return;
    setSubmitted(true);
    const resultAnswers = questions.map((q, i) => ({
      question: q.question, selectedIndex: answers[i] ?? 0, correctIndex: q.correctIndex,
    }));
    try {
      await readJson(await fetch(`/api/lectures/${id}`, {
        method: "POST", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ score: Math.round((score / questions.length) * 100), answers: resultAnswers }),
      }));
    } catch (e) {
      setError(e instanceof Error ? e.message : "Не удалось сохранить результат теста.");
    }
  }

  async function generateNewQuiz() {
    setGeneratingQuiz(true);
    setError("");
    try {
      const data = await readJson(await fetch(`/api/lectures/${id}/quiz`, { method: "POST" }));
      setMaterials(old => old.map(item => item.kind === "quiz" ? { ...item, content: { ...item.content, quiz: data.quiz } } : item));
      setAnswers({});
      setSubmitted(false);
      window.scrollTo({ top: 0, behavior: "smooth" });
    } catch (e) {
      setError(e instanceof Error ? e.message : "Не удалось создать новый тест.");
    } finally {
      setGeneratingQuiz(false);
    }
  }

  if (loading) return <main className="shell"><div className="panel p-8">{t("openLoading")}</div></main>;
  if (error && !lecture) return <main className="shell"><div className="panel p-8"><p className="text-rose-300">{error}</p><Link href="/" className="btn inline-flex mt-4">{t("back")}</Link></div></main>;
  if (!lecture) return <main className="shell"><div className="panel p-8"><p className="text-rose-300">{t("notFound")}</p><Link href="/" className="btn inline-flex mt-4">{t("back")}</Link></div></main>;

  return <main className="shell max-w-7xl lecture-workspace">
    <div className="flex justify-between items-center mb-6 lecture-topbar"><Link href="/" className="inline-flex items-center gap-2 muted"><ArrowLeft size={17}/> {t("back")}</Link><div className="flex items-center gap-3"><span className="hidden sm:inline text-xs muted tracking-widest uppercase">StudyFlow / Workspace</span><LanguageSwitcher /></div></div>
    <div className="panel lecture-header mb-5">
      <div className="text-xs muted mb-2">{lecture.original_name}</div><h1 className="text-3xl font-bold">{lecture.title}</h1>
      <div className="text-sm muted mt-2">{t("studyMaterials")}</div>
      <div className="grid sm:grid-cols-2 lg:grid-cols-4 gap-3 mt-5 text-sm">
        <div className="rounded-xl bg-white/5 p-3"><span className="muted">Чтение</span><b className="block mt-1">{readingPercent}%</b></div>
        <div className="rounded-xl bg-white/5 p-3"><span className="muted">Изучено карточек</span><b className="block mt-1">{statusCounts.learned} / {cards.length}</b></div>
        <div className="rounded-xl bg-white/5 p-3"><span className="muted">Нужно повторить</span><b className="block mt-1">{statusCounts.need_review}</b></div>
      </div>
    </div>
    <div className="section-tabs mb-5">
      {([{ key: "summary", label: t("notes"), icon: BookOpen }, { key: "flashcards", label: `${t("flashcards")} · ${cards.length}`, icon: Layers }, { key: "quiz", label: `${t("tests")} · ${questions.length}`, icon: Brain }] as const).map(item =>
        <button key={item.key} onClick={() => setMode(item.key)} className={"navitem " + (mode === item.key ? "active" : "")}><item.icon size={17}/>{item.label}</button>
      )}
    </div>
    {error && <div className="panel p-3 mb-4 text-sm text-rose-300">{error}</div>}
    {mode === "summary" && <section className="panel lecture-content">
      <div className="flex justify-between items-center mb-5"><h2 className="text-xl font-semibold">{t("notes")}</h2><span className="badge">Прочитано: {readingPercent}%</span></div>
      {summary ? <article className="prose prose-invert max-w-none"><SummaryContent text={summary}/></article> : <p className="muted">{t("noSummary")}</p>}
      {visualPrompts.length > 0 && <div className="mt-8 pt-6 border-t border-white/10">
        <h3 className="text-lg font-semibold mb-2">Иллюстрации по теме</h3>
        <p className="text-sm muted mb-4">Изображения создаются по содержанию лекции. Бесплатный сервис может ограничивать частоту запросов.</p>
        <div className="grid gap-5">{visualPrompts.map((prompt, index) => {
          const imageUrl = "https://image.pollinations.ai/prompt/" + encodeURIComponent(prompt) + "?width=768&height=768&seed=" + (4200 + index) + "&nologo=true&safe=true";
          return <div key={index} className="rounded-xl border border-white/10 p-4">
            <div className="flex items-center justify-between gap-3">
              <span className="font-medium">Иллюстрация {index + 1}</span>
              <button className="btn btn-primary text-sm" disabled={imageCooldown > 0} onClick={() => {
                const until = Date.now() + 46000;
                localStorage.setItem("studyflow-image-cooldown-until", String(until));
                setImageCooldown(46);
                setFailedIllustrations(old => ({ ...old, [index]: false }));
                setShownIllustrations(old => ({ ...old, [index]: (old[index] || 0) + 1 }));
              }}>
                {imageCooldown > 0 ? `Повтор через ${imageCooldown} с` : shownIllustrations[index] ? "Обновить изображение" : "Сгенерировать изображение"}
              </button>
            </div>
            {shownIllustrations[index] > 0 && <img src={imageUrl + "&v=" + shownIllustrations[index]} alt={"Учебная иллюстрация " + (index + 1)} onLoad={() => setFailedIllustrations(old => ({ ...old, [index]: false }))} onError={() => setFailedIllustrations(old => ({ ...old, [index]: true }))} className="w-full max-h-[560px] object-contain rounded-lg mt-4 bg-white" loading="lazy"/>}
            {failedIllustrations[index] && <p className="text-sm text-rose-300 mt-3">Сервис генерации не вернул изображение. Бесплатный режим Pollinations ограничен одной генерацией на IP примерно каждые 45 секунд. Подожди окончания таймера и попробуй снова. Если ошибка повторится, сервис может быть временно недоступен.</p>}
          </div>;
        })}</div>
      </div>}
    </section>}
    {mode === "flashcards" && <section className="panel lecture-content">
      <div className="mb-5">
        <div className="h-2 rounded-full bg-white/10 overflow-hidden mb-3"><div className="h-full rounded-full bg-violet-500 transition-all" style={{width: `${cards.length ? Math.round(statusCounts.learned / cards.length * 100) : 0}%`}} /></div>
        <div className="grid grid-cols-3 gap-2 mb-5">
          <div className="card-status status-unknown border text-center py-2 text-sm font-semibold rounded-xl">{statusCounts.not_learned} Не знаю</div>
          <div className="card-status status-review border text-center py-2 text-sm font-semibold rounded-xl">{statusCounts.need_review} Изучаю</div>
          <div className="card-status status-learned border text-center py-2 text-sm font-semibold rounded-xl">{statusCounts.learned} Выучено</div>
        </div>
      </div>
      <div className="flex flex-wrap gap-2 mb-4">
        {([
          { key: "all", label: "Все карточки · " + cards.length },
          { key: "learned", label: "Изученные · " + statusCounts.learned },
          { key: "need_review", label: "Нужно повторить · " + statusCounts.need_review },
          { key: "not_learned", label: "Не выучил · " + statusCounts.not_learned },
        ] as const).map(item => (
          <button key={item.key} onClick={() => {
            setCardFilter(item.key);
            const nextIndexes = cards.map((_, index) => index).filter(index => item.key === "all" || (item.key === "not_learned" ? !cardStates[index] || cardStates[index] === "not_learned" : cardStates[index] === item.key));
            setCardIndex(nextIndexes[0] ?? 0);
            setFlipped(false);
          }} className={"btn text-xs " + (cardFilter === item.key ? "border-violet-400 bg-violet-500/20" : "")}>{item.label}</button>
        ))}
      </div>
      <div className="flex justify-between text-sm muted mb-4"><span>{visibleCardIndexes.length ? currentPosition + 1 : 0} / {visibleCardIndexes.length}</span><span>{current?.topic || t("repeat")}</span></div>
      {current && visibleCardIndexes.includes(cardIndex) ? <>
        <button onClick={() => setFlipped(v => !v)} className="card-study w-full text-center flex flex-col justify-center">
          <div className="text-xs uppercase tracking-widest text-violet-300 mb-4">{flipped ? t("answer") : t("question")}</div>
          <div className="text-xl md:text-2xl font-semibold leading-relaxed whitespace-pre-wrap">{flipped ? current.answer : current.question}</div>
          <div className="text-xs muted mt-6 flex items-center justify-center gap-2"><RotateCw size={14}/> {t("flip")}</div>
        </button>
        <div className="mt-5">
          <p className="text-sm font-semibold mb-3">Оцени карточку:</p>
          <div className="grid sm:grid-cols-3 gap-2">
            <button disabled={savingStatus} onClick={() => setCardStatus("learned")} className={"btn " + (cardStates[cardIndex] === "learned" ? "border-emerald-400 bg-emerald-500/20 text-emerald-200" : "")}>✓ Изучено</button>
            <button disabled={savingStatus} onClick={() => setCardStatus("need_review")} className={"btn " + (cardStates[cardIndex] === "need_review" ? "border-amber-400 bg-amber-500/20 text-amber-200" : "")}>↻ Нужно повторить</button>
            <button disabled={savingStatus} onClick={() => setCardStatus("not_learned")} className={"btn " + (cardStates[cardIndex] === "not_learned" ? "border-rose-400 bg-rose-500/20 text-rose-200" : "")}>Не выучил</button>
          </div>
          <p className="text-xs muted mt-2">{savingStatus ? "Сохраняем..." : cardStates[cardIndex] ? "Статус карточки сохранён." : "Выбери статус после изучения ответа."}</p>
        </div>
        <div className="flex justify-between mt-5"><button className="btn" disabled={currentPosition <= 0} onClick={() => { setCardIndex(visibleCardIndexes[currentPosition - 1]); setFlipped(false); }}><ChevronLeft size={16} className="inline"/> {t("previous")}</button><button className="btn btn-primary" disabled={currentPosition >= visibleCardIndexes.length - 1} onClick={() => { setCardIndex(visibleCardIndexes[currentPosition + 1]); setFlipped(false); }}>{t("next")} <ChevronRight size={16} className="inline"/></button></div>
      </> : <p className="muted">{visibleCardIndexes.length ? t("noCards") : "В этой категории пока нет карточек."}</p>}
    </section>}
    {mode === "quiz" && <section className="panel p-6">
      <div className="flex justify-between items-center mb-5"><div><h2 className="text-xl font-semibold">{t("knowledgeCheck")}</h2><p className="text-sm muted mt-1">{lecture.title}</p></div><span className="text-sm muted">{Object.keys(answers).length} / {questions.length} {t("answered")}</span></div>
      {questions.length === 0 ? <p className="muted">{t("noQuiz")}</p> : <>
        {questions.map((q, i) => <div key={i} className="quiz-question">
          <div className="font-semibold mb-4">{i + 1}. {q.question}</div>
          <div className="grid gap-2">{q.options.map((option, j) => {
            const chosen = answers[i] === j;
            const correct = submitted && q.correctIndex === j;
            const wrong = submitted && chosen && q.correctIndex !== j;
            return <button key={j} disabled={submitted} onClick={() => setAnswers(a => ({ ...a, [i]: j }))} className={"quiz-option w-full text-left " + (correct ? "border-emerald-400 bg-emerald-400/10" : wrong ? "border-rose-400 bg-rose-400/10" : chosen ? "border-violet-400 bg-violet-400/10" : "")}>{option}</button>;
          })}</div>
          {submitted && <div className="text-sm muted mt-3"><b className="text-violet-300">{t("explanation")}: </b>{q.explanation}</div>}
        </div>)}
        {!submitted ? <button className="btn btn-primary w-full mt-4" disabled={Object.keys(answers).length !== questions.length} onClick={finishQuiz}>{t("checkAnswers")}</button> :
          <div className="panel p-5 mt-5 text-center"><CheckCircle2 className="mx-auto text-emerald-300 mb-2"/><div className="text-2xl font-bold">{score} / {questions.length}</div><p className="muted text-sm mt-1">{t("score")}: {Math.round(score / questions.length * 100)}%</p><button className="btn btn-primary mt-4" disabled={generatingQuiz} onClick={generateNewQuiz}>{generatingQuiz ? "Создаём новый вариант..." : "Пройти новый тест"}</button></div>
        }
      </>}
    </section>}
  </main>;
}
