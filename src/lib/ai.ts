export async function askAI(
  system: string,
  prompt: string
): Promise<string> {
  const key = process.env.GROQ_API_KEY;

  if (!key) {
    throw new Error("GROQ_API_KEY is not configured");
  }

  // Один повтор: отдельный фрагмент должен укладываться в лимит функции Vercel.
  const maxAttempts = 2;

  for (let attempt = 1; attempt <= maxAttempts; attempt++) {
    const response = await fetch(
      "https://api.groq.com/openai/v1/chat/completions",
      {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${key}`,
        },
        body: JSON.stringify({
          model: "openai/gpt-oss-120b",
          messages: [
            { role: "system", content: system },
            { role: "user", content: prompt },
          ],
          temperature: 0.4,
        }),
        signal: AbortSignal.timeout(45000),
      }
    );

    if (response.status === 429) {
      const details = await response.text();

      if (attempt === maxAttempts) {
        throw new Error(
          `Groq rate limit exceeded. Подождите немного и повторите этот фрагмент: ${details}`
        );
      }

      const match = details.match(/try again in ([\d.]+)s/i);
      const retryAfter = response.headers.get("retry-after");
      const requestedWait = match
        ? Number(match[1])
        : retryAfter
          ? Number(retryAfter)
          : 20;

      const waitMs = Math.max(
        1000,
        Math.min(35000, Math.ceil(requestedWait * 1000) + 1500)
      );

      await new Promise((resolve) => setTimeout(resolve, waitMs));
      continue;
    }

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

  throw new Error("AI processing failed");
}
