"use client";

import { useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { createClient } from "@/lib/supabase/client";
import { BookOpen, Layers, Brain, ChartNoAxesCombined, Settings, Search, FileText, Sparkles, GraduationCap, UploadCloud, LogOut, Plus, RefreshCw } from "lucide-react";

type Lecture = { id:string; title:string; original_name:string; status:string; progress:number; created_at:string; materials?:string[] };

async function apiJson(response:Response) {
  const raw=await response.text();
  let data:any={};
  try { data=raw ? JSON.parse(raw) : {}; } catch { throw new Error(raw.slice(0,200) || "Некорректный ответ сервера"); }
  if(!response.ok) throw new Error(data.error || "Не удалось выполнить запрос");
  return data;
}
function splitText(text:string,maxLength:number) {
  const parts:string[]=[]; let current="";
  for(const paragraph of text.split(/\n\s*\n/)) {
    if(paragraph.length>maxLength) {
      if(current.trim()) parts.push(current.trim());
      current="";
      for(let i=0;i<paragraph.length;i+=maxLength) parts.push(paragraph.slice(i,i+maxLength).trim());
      continue;
    }
    const next=current ? current+"\n\n"+paragraph : paragraph;
    if(next.length>maxLength && current.trim()) { parts.push(current.trim()); current=paragraph; }
    else current=next;
  }
  if(current.trim()) parts.push(current.trim());
  return parts;
}

export default function Home() {
  const router=useRouter(); const supabase=createClient();
  const [lectures,setLectures]=useState<Lecture[]>([]);
  const [tab,setTab]=useState("Обзор");
  const [file,setFile]=useState<File|null>(null);
  const [busy,setBusy]=useState(false);
  const [message,setMessage]=useState("");
  const [query,setQuery]=useState("");
  const [loading,setLoading]=useState(true);

  async function loadLectures() {
    setLoading(true);
    try { const data=await apiJson(await fetch("/api/lectures",{cache:"no-store"})); setLectures(data.lectures||[]); }
    catch(e) { setMessage(e instanceof Error?e.message:"Не удалось загрузить список материалов"); }
    finally { setLoading(false); }
  }
  useEffect(()=>{ loadLectures(); },[]);

  async function upload() {
    if(!file||busy) return;
    setBusy(true); setMessage("Загружаем документ...");
    try {
      const fd=new FormData(); fd.append("file",file);
      const uploaded=await apiJson(await fetch("/api/lectures/upload",{method:"POST",body:fd}));
      const chunks=splitText(uploaded.text||"",2500);
      if(!chunks.length||chunks.length>200) throw new Error("Документ слишком большой для текущего режима обработки.");
      await apiJson(await fetch("/api/process/start",{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify({lectureId:uploaded.lectureId,totalChunks:chunks.length})}));
      for(let i=0;i<chunks.length;i++) {
        setMessage(`Обрабатываем фрагмент ${i+1} из ${chunks.length}...`);
        let ok=false; let last="";
        for(let attempt=1;attempt<=3&&!ok;attempt++) {
          try {
            await apiJson(await fetch("/api/process",{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify({lectureId:uploaded.lectureId,title:uploaded.title||file.name,chunkText:chunks[i],chunkIndex:i,totalChunks:chunks.length})}));
            ok=true;
          } catch(e) { last=e instanceof Error?e.message:"Ошибка обработки"; if(attempt<3) await new Promise(r=>setTimeout(r,attempt*2500)); }
        }
        if(!ok) throw new Error(last);
      }
      setMessage("Сохраняем конспект, карточки и тест...");
      await apiJson(await fetch("/api/process/finalize",{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify({lectureId:uploaded.lectureId})}));
      setFile(null); const input=document.getElementById("lecture-file") as HTMLInputElement|null; if(input) input.value="";
      await loadLectures(); setMessage("Готово! Материал появился в разделе «Мои лекции».");
      router.push(`/lectures/${uploaded.lectureId}`);
    } catch(e) { setMessage(e instanceof Error?e.message:"Не удалось обработать документ."); }
    finally { setBusy(false); }
  }
  async function logout() { await supabase.auth.signOut(); router.replace("/auth"); router.refresh(); }

  const filtered=useMemo(()=>lectures.filter(l=>l.title.toLowerCase().includes(query.toLowerCase())),[lectures,query]);
  const counts={lectures:lectures.length,cards:lectures.filter(l=>l.materials?.includes("flashcards")).length,tests:lectures.filter(l=>l.materials?.includes("quiz")).length};
  const nav=[["Обзор",ChartNoAxesCombined],["Мои лекции",BookOpen],["Карточки",Layers],["Тесты",Brain]] as const;
  const visible=tab==="Карточки"?filtered.filter(l=>l.materials?.includes("flashcards")):tab==="Тесты"?filtered.filter(l=>l.materials?.includes("quiz")):filtered;

  return <main className="shell"><div className="flex gap-7 min-h-screen">
    <aside className="w-60 shrink-0 hidden lg:block"><Link href="/" className="flex items-center gap-3 mb-12"><div className="rounded-2xl bg-violet-500/20 p-3 text-violet-300"><GraduationCap/></div><div><b className="text-xl">studyflow</b><div className="text-xs muted">YOUR STUDY SPACE</div></div></Link>
      <div className="text-xs muted mb-3 px-3">МЕНЮ</div>{nav.map(([name,Icon])=><button key={name} onClick={()=>setTab(name)} className={"navitem w-full mb-1 "+(tab===name?"active":"")}><Icon size={18}/>{name}</button>)}
      <div className="panel p-4 mt-14"><div className="text-sm font-semibold mb-2">Учись в своём темпе</div><p className="text-xs muted leading-5">Все загруженные материалы, конспекты и задания собраны в одном месте.</p></div>
    </aside>
    <section className="flex-1 min-w-0">
      <header className="flex justify-between items-center mb-8"><div><div className="text-sm muted mb-1">Среда обучения / {tab}</div><h1 className="text-3xl font-bold">{tab==="Обзор"?"Добро пожаловать!":tab}</h1></div><div className="flex gap-2"><button onClick={loadLectures} className="btn" title="Обновить"><RefreshCw size={17}/></button><button onClick={logout} className="btn flex gap-2 items-center"><LogOut size={16}/><span className="hidden sm:inline">Выйти</span></button></div></header>
      {tab==="Обзор"&&<div className="grid md:grid-cols-3 gap-4 mb-8">{[{label:"Мои лекции",value:counts.lectures,icon:BookOpen},{label:"Материалы с карточками",value:counts.cards,icon:Layers},{label:"Материалы с тестами",value:counts.tests,icon:Brain}].map(x=><div className="panel p-5" key={x.label}><div className="flex justify-between muted text-sm"><span>{x.label}</span><x.icon size={18}/></div><div className="text-3xl font-bold mt-4">{x.value}</div></div>)}</div>}
      <div className="grid xl:grid-cols-[1.4fr_.8fr] gap-5">
        <div className="space-y-4">
          <div className="flex flex-wrap justify-between items-center gap-3"><h2 className="text-lg font-semibold">{tab==="Обзор"?"Последние материалы":tab}</h2><div className="relative"><Search size={16} className="absolute left-3 top-3 muted"/><input className="field pl-9 w-56" placeholder="Поиск материалов" value={query} onChange={e=>setQuery(e.target.value)}/></div></div>
          {loading?<div className="panel p-8 text-center muted">Загружаем ваши материалы...</div>:visible.length===0?<div className="panel p-8 text-center"><BookOpen size={30} className="mx-auto mb-3 text-violet-300"/><b>Пока здесь пусто</b><p className="muted text-sm mt-2">Загрузите лекцию — после обработки она появится здесь.</p></div>:visible.map(l=><div className="panel p-5" key={l.id}><div className="flex gap-3 items-start"><div className="p-3 rounded-xl bg-white/5 text-violet-300"><FileText/></div><div className="flex-1 min-w-0"><b className="block truncate">{l.title}</b><div className="text-xs muted mt-1">{l.original_name} · {new Date(l.created_at).toLocaleDateString("ru-RU")}</div><div className="flex flex-wrap gap-2 mt-3">{l.materials?.includes("summary")&&<span className="badge">Конспект</span>}{l.materials?.includes("flashcards")&&<span className="badge">Карточки</span>}{l.materials?.includes("quiz")&&<span className="badge">Тест</span>}</div></div><span className="text-xs muted">{l.status==="completed"?"Готово":l.status==="processing"?"Обработка":l.status}</span></div><div className="flex justify-end mt-4"><Link className="btn btn-primary" href={`/lectures/${l.id}`}>Открыть материал →</Link></div></div>)}
        </div>
        <div className="panel p-5 h-fit"><div className="flex items-center gap-2 font-semibold mb-1"><Sparkles size={18} className="text-violet-300"/>Добавить лекцию</div><p className="text-xs muted mb-4">Загрузите документ — StudyFlow подготовит конспект, карточки и тест.</p><label className="drop block cursor-pointer"><UploadCloud className="mx-auto mb-2 text-violet-300"/><div className="text-sm font-medium break-all">{file?file.name:"Выберите файл или перетащите сюда"}</div><div className="text-xs muted mt-2">DOCX, PDF, PPTX, TXT · до 100 МБ</div><input id="lecture-file" type="file" accept=".docx,.pdf,.pptx,.txt" className="hidden" disabled={busy} onChange={e=>{setFile(e.target.files?.[0]||null);setMessage("");}}/></label><button onClick={upload} disabled={!file||busy} className="btn btn-primary w-full mt-3">{busy?"Обработка...": "Загрузить лекцию"}</button>{message&&<p className="text-xs text-amber-300 mt-3 break-words">{message}</p>}</div>
      </div>
      <footer className="text-center text-xs muted py-10">StudyFlow · Учись осознанно, запоминай надолго.</footer>
    </section>
  </div></main>;
}
