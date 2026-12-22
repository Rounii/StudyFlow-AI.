export async function askAI(system:string,prompt:string){
 const key=process.env.OPENAI_API_KEY;if(!key)throw new Error('Добавьте OPENAI_API_KEY в настройки окружения');
 const base=(process.env.AI_BASE_URL||'https://api.openai.com/v1').replace(/\\/$/,'');
 const res=await fetch(`${base}/chat/completions`,{method:'POST',headers:{Authorization:`Bearer ${key}`,'Content-Type':'application/json'},body:JSON.stringify({model:process.env.AI_MODEL||'gpt-4.1-mini',temperature:.25,messages:[{role:'system',content:system},{role:'user',content:prompt}]})});
 if(!res.ok)throw new Error(`AI provider error ${res.status}: ${(await res.text()).slice(0,500)}`);
 const data=await res.json();return data.choices?.[0]?.message?.content||'';
}
