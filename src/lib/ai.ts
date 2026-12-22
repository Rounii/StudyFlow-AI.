
export async function askAI(
  system: string,
  prompt: string
): Promise<string> {
  const key = process.env.OPENAI_API_KEY;

  if (!key) {
    throw new Error("OPENAI_API_KEY is not configured");
  }

  let base =
    process.env.AI_BASE_URL || "https://api.openai.com/v1";

  if (base.endsWith("/")) {
    base = base.slice(0, -1);
  }

  const model = process.env.AI_MODEL || "gpt-4o-mini";

  const response = await fetch(`${base}/chat/completions`, {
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
      temperature: 0.4,
    }),
  });

  if (!response.ok) {
    const details = await response.text();
    throw new Error(
      `AI provider error ${response.status}: ${details}`
    );
  }

  const data = await response.json();

  const result = data.choices?.[0]?.message?.content;

  if (typeof result !== "string" || !result.trim()) {
    throw new Error("AI returned an empty response");
  }

  return result;
}
