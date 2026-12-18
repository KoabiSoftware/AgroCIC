type Input = {
  instructions: string;
  data: unknown;
  schema: object;
  photos?: Buffer[];
  timeoutMs: number;
};

export function geminiConfigured() {
  return !!process.env.GEMINI_API_KEY?.trim();
}

// Keep private media links and authentication on the server. Only image bytes
// and the selected observation fields belong in the model request.
export async function geminiJson(input: Input, request = fetch) {
  const key = process.env.GEMINI_API_KEY?.trim();
  if (!key) return null;
  const models = new Set([
    process.env.GEMINI_MODEL?.trim() || 'gemini-3.5-flash-lite',
    'gemini-3.1-flash-lite',
  ]);
  const body = JSON.stringify({
    systemInstruction: { parts: [{ text: input.instructions }] },
    contents: [{ role: 'user', parts: [
      { text: JSON.stringify(input.data) },
      ...(input.photos ?? []).map(photo => ({
        inlineData: { mimeType: 'image/webp', data: photo.toString('base64') },
      })),
    ] }],
    generationConfig: {
      maxOutputTokens: 1024,
      thinkingConfig: { thinkingLevel: 'low' },
      responseMimeType: 'application/json',
      responseJsonSchema: input.schema,
    },
  });
  const deadline = AbortSignal.timeout(input.timeoutMs);
  for (const model of models) {
    if (deadline.aborted || !/^gemini-[a-z0-9.-]+$/.test(model)) continue;
    try {
      const response = await request('https://generativelanguage.googleapis.com/v1beta/models/' + model + ':generateContent', {
        method: 'POST', redirect: 'error',
        headers: { 'Content-Type': 'application/json', 'x-goog-api-key': key },
        body,
        signal: AbortSignal.any([deadline, AbortSignal.timeout(Math.ceil(input.timeoutMs * 0.6))]),
      });
      if (!response.ok) {
        if ([404, 408, 429].includes(response.status) || response.status >= 500) continue;
        return null;
      }
      const result = await response.json() as {
        candidates?: { finishReason?: string; content?: { parts?: { thought?: boolean; text?: string }[] } }[];
      };
      const candidate = result.candidates?.[0];
      if (candidate?.finishReason !== 'STOP') return null;
      const text = candidate.content?.parts?.filter(part => !part.thought).map(part => part.text).join('');
      return text ? JSON.parse(text) : null;
    } catch (error) {
      if (error instanceof SyntaxError) return null;
    }
  }
  return null;
}
