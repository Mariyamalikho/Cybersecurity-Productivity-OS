import { GoogleGenerativeAI } from "@google/generative-ai";

const cleanApiKey = process.env.GEMINI_API_KEY?.trim().replace(/^["']|["']$/g, "");

const genAI = cleanApiKey
  ? new GoogleGenerativeAI(cleanApiKey)
  : null;

const FALLBACK_MODELS = [
  "gemini-3.5-flash-lite",
  "gemini-flash-lite-latest",
  "gemini-3.1-flash-lite",
  "gemini-3-flash-preview",
  "gemini-4-hydrogen",
];

const MODEL_TIMEOUT_MS = 12000;

export async function generateWithFallback(prompt: string): Promise<string> {
  if (!genAI) {
    throw new Error("GEMINI_API_KEY is not configured in your environment variables.");
  }

  let lastError: any = null;

  for (const modelName of FALLBACK_MODELS) {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(new Error(`Model ${modelName} timed out`)), MODEL_TIMEOUT_MS);
    try {
      const model = genAI.getGenerativeModel({ model: modelName });
      const result = await model.generateContent(prompt, { signal: controller.signal });
      const response = await result.response;
      const text = response.text().trim();
      if (text) {
        return text;
      }
    } catch (err: any) {
      console.warn(`Model ${modelName} failed, trying next fallback:`, err?.message || err);
      lastError = err;
    } finally {
      clearTimeout(timer);
    }
  }

  throw new Error(lastError?.message || "All Gemini models are currently unavailable. Please try again shortly.");
}
