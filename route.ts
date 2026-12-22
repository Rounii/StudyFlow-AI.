import {NextRequest,NextResponse} from 'next/server';import {askAI} from '@/lib/ai';import {z} from 'zod';
export const runtime='nodejs';export const maxDuration=300;
const schema=z.object({lectureId:z.string().uuid(),text:z.string().min(100),title:z.string().min(1)});
/** Processes one bounded chunk. A production worker calls this repeatedly and persists each stage. */
export async function POST(req:NextRequest){try{const body=schema.parse(await req.json());const chunks=splitText(body.text,9000);const summaries:string[]=[];
for(let i=0;i<chunks.length;i++){summaries.push(await askAI('Ты методист вуза. Составляй точный учебный материал на русском, не добавляй факты вне источника.',`Лекция: ${body.title}. Фрагмент ${i+1}/${chunks.length}. Сохрани определения, классификации, причины, функции, этапы, числовые значения и исключения. Не теряй важные детали.\n\n${chunks[i]}`));}
const notes=await askAI('Объедини фрагменты в подробный, логичный конспект для экзамена. Не дублируй, не теряй факты. Используй заголовки, определения и списки.',summaries.join('\n\n---\n\n'));
const cards=await askAI('Верни только JSON-массив объектов {"question":"полноценный вопрос","answer":"подробный ответ","topic":"раздел"}. Создай карточки по ключевым понятиям.',notes);
const quiz=await askAI('Верни только JSON-массив объектов {"question":"вопрос","options":["A","B","C","D"],"correctIndex":0,"explanation":"объяснение"}. Составь экзаменационный тест строго по конспекту.',notes);
return NextResponse.json({lectureId:body.lectureId,notes,cards:JSON.parse(cards),quiz:JSON.parse(quiz),chunks:chunks.length,status:'completed'});}
catch(e){return NextResponse.json({error:e instanceof Error?e.message:'Processing failed'},{status:400});}}
function splitText(text:string,max:number){const paras=text.split(/\n\s*\n/);const out:string[]=[];let cur='';for(const p of paras){if(cur.length+p.length>max&&cur){out.push(cur);cur='';}if(p.length>max){for(let i=0;i<p.length;i+=max)out.push(p.slice(i,i+max));}else cur+=(cur?'\n\n':'')+p;}if(cur)out.push(cur);return out;}
