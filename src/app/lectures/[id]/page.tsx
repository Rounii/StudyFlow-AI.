"use client";

import { useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { useParams } from "next/navigation";
import { useI18n, LanguageSwitcher } from "@/lib/i18n";
import { ArrowLeft, BookOpen, Layers, Brain, ChevronLeft, ChevronRight, RotateCw, CheckCircle2 } from "lucide-react";

type Card={question:string;answer:string;topic?:string};
type Question={question:string;options:string[];correctIndex:number;explanation:string};
type Material={id:string;kind:string;content:any};
type Lecture={id:string;title:string;original_name:string;status:string};

export default function LecturePage() {
  const {id}=useParams<{id:string}>();
  const {t}=useI18n();
  const [lecture,setLecture]=useState<Lecture|null>(null);
  const [materials,setMaterials]=useState<Material[]>([]);
  const [mode,setMode]=useState<"summary"|"flashcards"|"quiz">("summary");
  const [cardIndex,setCardIndex]=useState(0);
  const [flipped,setFlipped]=useState(false);
  const [answers,setAnswers]=useState<Record<number,number>>({});
  const [submitted,setSubmitted]=useState(false);
  const [loading,setLoading]=useState(true);
  const [error,setError]=useState("");

  useEffect(()=>{ if(!id)return; fetch(`/api/lectures/${id}`,{cache:"no-store"}).then(async r=>{const d=await r.json();if(!r.ok)throw new Error(d.error||t("openError"));setLecture(d.lecture);setMaterials(d.materials||[]);}).catch(e=>setError(e.message)).finally(()=>setLoading(false)); },[id]);
  useEffect(()=>{
    if(mode!=="summary") return;
    let timer: ReturnType<typeof setTimeout>;
    const track=()=>{
      const root=document.documentElement;
      const max=root.scrollHeight-window.innerHeight;
      const percent=max<=0?100:Math.min(100,Math.max(0,Math.round(window.scrollY/max*100)));
      clearTimeout(timer);
      timer=setTimeout(()=>{fetch("/api/progress",{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify({kind:"reading",lectureId:id,percent})}).catch(()=>{});},700);
    };
    window.addEventListener("scroll",track,{passive:true});
    track();
    return ()=>{clearTimeout(timer);window.removeEventListener("scroll",track);};
  },[mode,id]);

  const summary=materials.find(m=>m.kind==="summary")?.content?.notes||"";
  const cards:Card[]=materials.find(m=>m.kind==="flashcards")?.content?.cards||[];
  const questions:Question[]=materials.find(m=>m.kind==="quiz")?.content?.quiz||[];
  const current=cards[cardIndex];
  const score=useMemo(()=>questions.reduce((sum,q,i)=>sum+(answers[i]===q.correctIndex?1:0),0),[questions,answers]);

  function restartQuiz(){setAnswers({});setSubmitted(false);}
  async function finishQuiz(){
    setSubmitted(true);
    const resultAnswers=questions.map((q,i)=>({question:q.question,selectedIndex:answers[i]??0,correctIndex:q.correctIndex}));
    try { await fetch(`/api/lectures/${id}`,{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify({score:Math.round((score/questions.length)*100),answers:resultAnswers})}); } catch {}
  }

  if(loading)return <main className="shell"><div className="panel p-8">{t("openLoading")}</div></main>;
  if(error||!lecture)return <main className="shell"><div className="panel p-8"><p className="text-rose-300">{error||t("notFound")}</p><Link href="/" className="btn inline-flex mt-4">{t("back")}</Link></div></main>;

  return <main className="shell max-w-5xl"><div className="flex justify-between items-center mb-6"><Link href="/" className="inline-flex items-center gap-2 muted"><ArrowLeft size={17}/> {t("back")}</Link><LanguageSwitcher/></div>
    <div className="panel p-6 mb-5"><div className="text-xs muted mb-2">{lecture.original_name}</div><h1 className="text-3xl font-bold">{lecture.title}</h1><div className="text-sm muted mt-2">{t("studyMaterials")}</div></div>
    <div className="flex flex-wrap gap-2 mb-5">{([{key:"summary",label:t("notes"),icon:BookOpen},{key:"flashcards",label:`${t("flashcards")} · ${cards.length}`,icon:Layers},{key:"quiz",label:`${t("tests")} · ${questions.length}`,icon:Brain}] as const).map(item=><button key={item.key} onClick={()=>setMode(item.key)} className={"navitem "+(mode===item.key?"active":"")}><item.icon size={17}/>{item.label}</button>)}</div>
    {mode==="summary"&&<section className="panel p-6"><h2 className="text-xl font-semibold mb-5">{t("notes")}</h2>{summary?<article className="prose prose-invert max-w-none whitespace-pre-wrap leading-8">{summary}</article>:<p className="muted">{t("noSummary")}</p>}</section>}
    {mode==="flashcards"&&<section className="panel p-6"><div className="flex justify-between text-sm muted mb-4"><span>{t("flashcards")} {cards.length?cardIndex+1:0} / {cards.length}</span><span>{current?.topic||t("repeat")}</span></div>{current?<><button onClick={()=>{const next=!flipped;setFlipped(next);if(next)fetch("/api/progress",{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify({kind:"card",lectureId:id,cardIndex})}).catch(()=>{});}} className="w-full min-h-64 p-8 rounded-2xl border border-violet-400/30 bg-violet-400/5 text-center flex flex-col justify-center"><div className="text-xs uppercase tracking-widest text-violet-300 mb-4">{flipped?t("answer"):t("question")}</div><div className="text-xl md:text-2xl font-semibold leading-relaxed whitespace-pre-wrap">{flipped?current.answer:current.question}</div><div className="text-xs muted mt-6 flex items-center justify-center gap-2"><RotateCw size={14}/> {t("flip")}</div></button><div className="flex justify-between mt-5"><button className="btn" disabled={cardIndex===0} onClick={()=>{setCardIndex(i=>i-1);setFlipped(false)}}><ChevronLeft size={16} className="inline"/> {t("previous")}</button><button className="btn btn-primary" disabled={cardIndex===cards.length-1} onClick={()=>{setCardIndex(i=>i+1);setFlipped(false)}}>{t("next")} <ChevronRight size={16} className="inline"/></button></div></>:<p className="muted">{t("noCards")}</p>}</section>}
    {mode==="quiz"&&<section className="panel p-6"><div className="flex justify-between items-center mb-5"><h2 className="text-xl font-semibold">{t("knowledgeCheck")}</h2><span className="text-sm muted">{Object.keys(answers).length} / {questions.length} {t("answered")}</span></div>{questions.length===0?<p className="muted">{t("noQuiz")}</p>:<>{questions.map((q,i)=><div key={i} className="py-5 border-t border-white/10"><div className="font-semibold mb-4">{i+1}. {q.question}</div><div className="grid gap-2">{q.options.map((option,j)=>{const chosen=answers[i]===j;const correct=submitted&&q.correctIndex===j;const wrong=submitted&&chosen&&q.correctIndex!==j;return <button key={j} disabled={submitted} onClick={()=>setAnswers(a=>({...a,[i]:j}))} className={"text-left p-3 rounded-xl border "+(correct?"border-emerald-400 bg-emerald-400/10":wrong?"border-rose-400 bg-rose-400/10":chosen?"border-violet-400 bg-violet-400/10":"border-white/10 bg-white/5")}>{option}</button>})}</div>{submitted&&<div className="text-sm muted mt-3"><b className="text-violet-300">{t("explanation")}: </b>{q.explanation}</div>}</div>)}{!submitted?<button className="btn btn-primary w-full mt-4" disabled={Object.keys(answers).length!==questions.length} onClick={finishQuiz}>{t("checkAnswers")}</button>:<div className="panel p-5 mt-5 text-center"><CheckCircle2 className="mx-auto text-emerald-300 mb-2"/><div className="text-2xl font-bold">{score} / {questions.length}</div><p className="muted text-sm mt-1">{t("score")}: {Math.round(score/questions.length*100)}%</p><button className="btn mt-4" onClick={restartQuiz}>{t("retry")}</button></div>}</>}</section>}
  </main>;
}
