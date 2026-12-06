export const GEMINI_MODELS = ["gemini-2.5-flash", "gemini-2.5-flash-lite", "gemini-2.0-flash"];

// A validated Gemini API response boundary. Either a parsed success with the typed
// payload, or a failure with an actionable GeminiFailure. Malformed or unexpected
// payloads land on the failure side so they cannot silently become persistence
// instructions.
export type GeminiResult<T> =
  | { success: true; data: T; model: string }
  | { success: false; failure: GeminiFailure };

export interface GeminiFailure {
  status: number;
  kind: string;
  message: string;
  retrySeconds: number;
  quotaId?: string;
  quotaValue?: string;
  model: string;
}

// Parses a raw Gemini generateContent JSON response into a validated boundary result.
// On success the payload is returned as the typed T; on any parse, empty-content or
// structural problem the result is a failure with an actionable GeminiFailure.
export function parseGeminiResponse<T>(
  bodyText: string,
  model: string
): GeminiResult<T> {
  let parsed: any;
  try {
    parsed = JSON.parse(bodyText);
  } catch (e) {
    return {
      success: false,
      failure: {
        status: 200,
        kind: "badJson",
        message: e instanceof Error ? e.message : String(e),
        retrySeconds: 0,
        model,
      },
    };
  }

  const candidate = parsed?.candidates?.[0];
  const parts = candidate?.content?.parts;
  const text = parts?.[0]?.text;

  if (text == null || text.trim() === "") {
    return {
      success: false,
      failure: {
        status: 200,
        kind: "emptyResponse",
        retrySeconds: 0,
        model,
        message: `finishReason: ${candidate ? candidate.finishReason : "none"}`,
      },
    };
  }

  const clean = text
    .replace(/^```json\s*/i, "")
    .replace(/^```\s*/, "")
    .replace(/```$/, "")
    .trim();

  let data: T;
  try {
    data = JSON.parse(clean) as T;
  } catch (e) {
    return {
      success: false,
      failure: {
        status: 200,
        kind: "badJson",
        message: e instanceof Error ? e.message : String(e),
        retrySeconds: 0,
        model,
      },
    };
  }

  return { success: true, data, model };
}

// Classifies a Gemini error response.
export function parseGeminiError(status: number, bodyText: string, model: string): GeminiFailure {
  let message = "";
  let retrySeconds = 0;
  let quotaId: any = "";
  let quotaValue = "";

  try {
    const body = JSON.parse(bodyText);
    const error = body.error || {};
    message = error.message || "";
    const details = Array.isArray(error.details) ? error.details : [];

    for (const detail of details) {
      const type = String(detail["@type"] || "");
      if (type.includes("RetryInfo") && detail.retryDelay) {
        const seconds = String(detail.retryDelay).match(/([\d.]+)\s*s/);
        if (seconds) retrySeconds = Math.ceil(parseFloat(seconds[1]));
      }
      if (type.includes("QuotaFailure") && Array.isArray(detail.violations) && detail.violations.length) {
        quotaId = detail.violations[0].quotaId || "";
        quotaValue = detail.violations[0].quotaValue || "";
      }
    }
  } catch (e) {
    message = String(bodyText || "").slice(0, 200);
  }

  let kind = "unknown";
  if (status === 429) {
    if (/PerDay/i.test(quotaId)) kind = "quotaPerDay";
    else if (/PerMinute/i.test(quotaId)) kind = "quotaPerMinute";
    else if (/Token/i.test(quotaId)) kind = "quotaTokens";
    else kind = retrySeconds > 120 ? "quotaPerDay" : "quotaPerMinute";
  } else if (status === 404) kind = "modelMissing";
  else if (status === 400) kind = "badRequest";
  else if (status === 401 || status === 403) kind = "auth";
  else if (status >= 500) kind = "serverError";

  return { status, kind, message, retrySeconds, quotaId, quotaValue, model };
}

// Free-tier daily quotas reset at midnight Pacific, expressed in local time.
export function describeQuotaReset(): string {
  try {
    const now = new Date();
    const pacific = new Date(now.toLocaleString("en-US", { timeZone: "America/Los_Angeles" }));
    const msUntilReset = ((24 - pacific.getHours()) * 60 - pacific.getMinutes()) * 60 * 1000;
    const resetLocal = new Date(now.getTime() + msUntilReset);
    const hours = Math.max(1, Math.round(msUntilReset / 3600000));
    const clock = resetLocal.toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" });
    return `in about ${hours}h (around ${clock} your time)`;
  } catch (e) {
    return "at midnight Pacific time";
  }
}

// Turns a failure into one plain-language sentence for the Obsidian notice.
export function formatGeminiFailure(failure: GeminiFailure | null | undefined): string {
  if (!failure) return "the request failed";

  switch (failure.kind) {
    case "quotaPerMinute":
      return failure.retrySeconds
        ? `per-minute rate limit hit — Google says retry in about ${failure.retrySeconds}s`
        : "per-minute rate limit hit — wait about a minute and run it again";
    case "quotaPerDay":
      return `daily free-tier quota used up${failure.quotaValue ? ` (limit ${failure.quotaValue} requests/day on ${failure.model})` : ""} — resets ${describeQuotaReset()}, so waiting a few minutes will NOT help`;
    case "quotaTokens":
      return "tokens-per-minute quota hit — wait a minute, or shorten the note";
    case "auth":
      return `API key rejected (HTTP ${failure.status}) — check GEMINI_API_KEY in .env`;
    case "badRequest":
      return `request rejected (400): ${failure.message || "invalid request"}`;
    case "modelMissing":
      return "none of the configured models are available for this key (404)";
    case "serverError":
      return `Google server error (${failure.status}) — try again shortly`;
    case "network":
      return `network error: ${failure.message}`;
    case "emptyResponse":
      return `model returned no content${failure.message ? ` (${failure.message})` : ""}`;
    case "badJson":
      return "model returned text that was not valid JSON";
    case "noKey":
      return "GEMINI_API_KEY is missing from .env";
    default:
      return failure.message || "the request failed";
  }
}

// Unified HTTP request handler that supports both Obsidian requestUrl and Node fetch.
async function postJson(url: string, payload: any): Promise<{ status: number; text: string }> {
  const reqUrl = typeof window !== 'undefined' ? (window as any).requestUrl : (globalThis as any).requestUrl;

  if (typeof reqUrl === 'function') {
    const res = await reqUrl({
      url,
      method: "POST",
      headers: { "Content-Type": "application/json" },
      throw: false,
      body: JSON.stringify(payload)
    });
    return { status: res.status, text: res.text };
  }

  // Node fetch fallback
  const res = await fetch(url, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(payload)
  });
  const text = await res.text();
  return { status: res.status, text };
}

// One Gemini request with model fallback and quota-aware retries.
export async function callGeminiJson(
  apiKey: string,
  systemPrompt: string,
  userPrompt: string,
  label: string,
  temperature?: number
): Promise<GeminiResult<unknown>> {
  let failure: GeminiFailure = { status: 0, kind: "unknown", message: "request failed", retrySeconds: 0, model: "" };

  for (const model of GEMINI_MODELS) {
    for (let attempt = 0; attempt < 2; attempt++) {
      let res: { status: number; text: string } | null = null;

      try {
        res = await postJson(
          `https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent?key=${apiKey}`,
          {
            system_instruction: { parts: [{ text: systemPrompt }] },
            contents: [{ parts: [{ text: userPrompt }] }],
            generationConfig: {
              responseMimeType: "application/json",
              temperature: typeof temperature === "number" ? temperature : 0.6
            }
          }
        );
      } catch (e: any) {
        failure = { status: 0, kind: "network", message: e?.message ? e.message : String(e), retrySeconds: 0, model };
        console.warn(`${label}: ${model} network error — ${failure.message}`);
        break;
      }

      if (res.status === 200) {
        const parsed = parseGeminiResponse<unknown>(res.text, model);
        if (parsed.success === false) {
          failure = parsed.failure;
          console.warn(`${label}: ${model} returned unusable response — ${failure.message}`);
          break;
        }
        return parsed;
      }

      failure = parseGeminiError(res.status, res.text, model);
      console.warn(
        `${label}: ${model} → HTTP ${res.status} [${failure.kind}]${failure.quotaId ? ` quotaId=${failure.quotaId}` : ""}${failure.retrySeconds ? ` retryDelay=${failure.retrySeconds}s` : ""} — ${failure.message}`
      );

      if (failure.kind === "quotaPerMinute" && attempt === 0) {
        const waitSeconds = Math.min(Math.max(failure.retrySeconds || 6, 5), 20);
        console.log(`${label}: waiting ${waitSeconds}s before retrying ${model}`);
        await new Promise(r => setTimeout(r, waitSeconds * 1000));
        continue;
      }
      break;
    }

    if (failure.kind === "auth" || failure.kind === "badRequest") {
      console.warn(`${label}: aborting model fallback — ${failure.kind} affects all models`);
      break;
    }
  }

  console.warn(`${label}: all models failed — ${formatGeminiFailure(failure)}`);
  return { success: false, failure };
}

/** Extract GEMINI_API_KEY from `.env` contents, ignoring template placeholder values. */
export function parseGeminiApiKey(envContent: string): string {
  const match = envContent.match(/GEMINI_API_KEY\s*=\s*([^\s]+)/);
  if (match && !match[1].includes('your_gemini')) {
    return match[1].trim();
  }
  return '';
}

/**
 * Read GEMINI_API_KEY from `.env` via Obsidian's vault adapter.
 * Missing `.env` (ENOENT) degrades silently to ""; unexpected read failures warn.
 */
export async function readGeminiApiKeyFromVault(app: {
  vault?: { adapter?: { read?: (path: string) => Promise<string> } };
}): Promise<string> {
  try {
    const envContent = await app?.vault?.adapter?.read?.('.env');
    if (typeof envContent !== 'string') return '';
    return parseGeminiApiKey(envContent);
  } catch (err) {
    const code = (err as NodeJS.ErrnoException | undefined)?.code;
    const message = err instanceof Error ? err.message : String(err);
    if (code !== 'ENOENT' && !/ENOENT/i.test(message)) {
      console.warn(`gemini: failed to read .env — ${message}`);
    }
    return '';
  }
}
