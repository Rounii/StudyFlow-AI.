
export async function askAI(
  system: string,
  prompt: string
): Promise<string> {
  const key = process.env.GROQ_API_KEY;

  if (!key) {
    throw new Error("GROQ_API_KEY is not configured");
  }

  const response = await fetch(
    "https://api.groq.com/openai/v1/chat/completions",
    {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Authorization: `Bearer ${key}`,
      },
      body: JSON.stringify({
        model: "llama-3.3-70b-versatile",
        messages: [
          { role: "system", content: system },
          { role: "user", content: prompt },
        ],
        temperature: 0.4,
      }),
      signal: AbortSignal.timeout(120000),
    }
  );

  if (!response.ok) {
    const details = await response.text();
    throw new Error(`Groq API error ${response.status}: ${details}`);
  }

  const data = await response.json();
  const result = data.choices?.[0]?.message?.content;

  if (typeof result !== "string" || !result.trim()) {
    throw new Error("AI returned an empty response");
  }

  return result;
}
