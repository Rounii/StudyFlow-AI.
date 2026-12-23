export async function askAI(
  system: string,
  prompt: string
): Promise<string> {
  const key =
    process.env.GROQ_API_KEY ||
    process.env.OPENAI_API_KEY;

  if (!key) {
    throw new Error(
      "Не найден GROQ_API_KEY или OPENAI_API_KEY в переменных окружения."
    );
  }

  const base = (
    process.env.AI_BASE_URL ||
    (process.env.GROQ_API_KEY
      ? "https://api.groq.com/openai/v1"
      : "https://api.openai.com/v1")
  ).replace(/\/+$/, "");

  const model =
    process.env.AI_MODEL ||
    (process.env.GROQ_API_KEY
      ? "llama-3.3-70b-versatile"
      : "gpt-4o-mini");

  const response = await fetch(
    `${base}/chat/completions`,
    {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Authorization: `Bearer ${key}`,
      },
      body: JSON.stringify({
        model,
        messages: [
          { role: "system", content: system },
          { role: "user", content: prompt },
        ],
        temperature: 0.3,
      }),
      signal: AbortSignal.timeout(120000),
    }
  );

  if (!response.ok) {
    const details = await response.text();

    throw new Error(
      `Ошибка ИИ (${response.status}): ${details.slice(0, 1000)}`
    );
  }

  const data = await response.json();
  const result = data.choices?.[0]?.message?.content;

  if (typeof result !== "string" || !result.trim()) {
    throw new Error("ИИ вернул пустой ответ.");
  }

  return result.trim();
}
