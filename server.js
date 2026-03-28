const http = require("http");
const fs = require("fs");
const path = require("path");
require("dotenv").config();

const PORT = Number(process.env.PORT) || 3000;
const OPENAI_API_KEY = process.env.OPENAI_API_KEY?.trim();
const OPENAI_MODEL = process.env.OPENAI_MODEL || "gpt-4o-mini";
const OPENAI_BASE_URL = (
  process.env.OPENAI_BASE_URL || "https://api.openai.com/v1"
).replace(/\/+$/, "");
const QWEM_API_KEY = process.env.QWEM_API_KEY?.trim();
const QWEM_MODEL = process.env.QWEM_MODEL || "qwem-1";
const QWEM_BASE_URL = (
  process.env.QWEM_BASE_URL || "https://api.qwen.ai/v1"
).replace(/\/+$/, "");
const ANTHROPIC_API_KEY = process.env.ANTHROPIC_API_KEY?.trim();
const ANTHROPIC_MODEL =
  process.env.ANTHROPIC_MODEL || "claude-3-5-sonnet-20241022";
const ANTHROPIC_BASE_URL = (
  process.env.ANTHROPIC_BASE_URL || "https://api.anthropic.com/v1"
).replace(/\/+$/, "");
function normalizeGoogleBaseUrl(raw) {
  const base = (
    raw || "https://generativelanguage.googleapis.com/v1beta"
  ).replace(/\/+$/, "");
  if (/\/v1\b/.test(base) && !/v1beta/.test(base)) {
    // Auto-upgrade to v1beta to avoid model 404s on chat models.
    return base.replace(/\/v1\b/, "/v1beta");
  }
  return base;
}

const GOOGLE_API_KEY = process.env.GOOGLE_API_KEY?.trim();
const GOOGLE_MODEL = process.env.GOOGLE_MODEL || "gemini-2.5-flash";
const GOOGLE_BASE_URL = normalizeGoogleBaseUrl(process.env.GOOGLE_BASE_URL);
const DEEPSEEK_API_KEY = process.env.DEEPSEEK_API_KEY?.trim();
const DEEPSEEK_MODEL = process.env.DEEPSEEK_MODEL || "deepseek-chat";
const DEEPSEEK_BASE_URL = (
  process.env.DEEPSEEK_BASE_URL || "https://api.deepseek.com"
).replace(/\/+$/, "");
const OPENROUTER_API_KEY = process.env.OPENROUTER_API_KEY?.trim();
const OPENROUTER_MODEL = process.env.OPENROUTER_MODEL || "openai/gpt-4o";
const OPENROUTER_BASE_URL = (
  process.env.OPENROUTER_BASE_URL || "https://openrouter.ai/api/v1"
).replace(/\/+$/, "");

const OPENROUTER_SITE = process.env.OPENROUTER_SITE || "http://localhost";
const OPENROUTER_TITLE = process.env.OPENROUTER_TITLE || "Lab Chat";
const DEMO_FALLBACK =
  (process.env.DEMO_FALLBACK || "true").toLowerCase() !== "false";

// Hugging Face
const HUGGINGFACE_API_KEY = process.env.HUGGINGFACE_API_KEY?.trim();
const HF_IMAGE_MODEL = "black-forest-labs/FLUX.1-schnell";
const HF_SPEECH_MODEL = "openai/whisper-large-v3";

const PROVIDERS = {
  openai: {
    envKey: "OPENAI_API_KEY",
    baseUrl: OPENAI_BASE_URL,
    defaultModel: OPENAI_MODEL,
    models: [
      "gpt-5-nano",
      "gpt-5-mini",
      "gpt-4.1-nano",
      "gpt-4o-mini",
      "gpt-4o",
    ],
  },
  anthropic: {
    envKey: "ANTHROPIC_API_KEY",
    baseUrl: ANTHROPIC_BASE_URL,
    defaultModel: ANTHROPIC_MODEL,
    models: ["claude-3-5-sonnet-20241022", "claude-3-haiku-20240307"],
  },
  google: {
    envKey: "GOOGLE_API_KEY",
    baseUrl: GOOGLE_BASE_URL,
    defaultModel: GOOGLE_MODEL,
    models: [
      "gemini-2.5-flash",
      "gemini-2.5-pro",
      "gemini-2.0-flash",
      "gemini-2.0-flash-001",
      "gemini-2.0-flash-lite",
      "gemini-2.0-flash-lite-001",
      "gemini-flash-latest",
      "gemini-pro-latest",
      "gemini-2.5-flash-lite",
    ],
  },
  deepseek: {
    envKey: "DEEPSEEK_API_KEY",
    baseUrl: DEEPSEEK_BASE_URL,
    defaultModel: DEEPSEEK_MODEL,
    models: ["deepseek-chat", "deepseek-reasoner"],
  },
  qwem: {
    envKey: "QWEM_API_KEY",
    baseUrl: QWEM_BASE_URL,
    defaultModel: QWEM_MODEL,
    models: ["qwem-1", "qwem-72b", "qwem-mini"],
  },
  openrouter: {
    envKey: "OPENROUTER_API_KEY",
    baseUrl: OPENROUTER_BASE_URL,
    defaultModel: OPENROUTER_MODEL,
    models: [
      "openai/gpt-4o",
      "anthropic/claude-3.5-sonnet",
      "google/gemini-1.5-flash-001",
      "meta-llama/llama-3.1-8b-instruct:free",
    ],
  },
};

const SYSTEM_PROMPT = `You are a helpful AI assistant.
Rules:
- Always respond in a helpful, clear, and natural way.
- Keep context of the conversation and answer based on previous messages.
- If the user asks a follow-up question, continue the conversation logically.
- If the user asks for code, provide clean and working examples.
- If the user asks for explanation, explain step by step.
- Do NOT repeat previous answers unless necessary.
- Keep responses concise but informative.
- Use markdown formatting when needed.`;

function sendJson(res, statusCode, data) {
  res.writeHead(statusCode, {
    "Content-Type": "application/json; charset=utf-8",
  });
  res.end(JSON.stringify(data));
}

function serveStatic(req, res) {
  const filePath = req.url === "/" ? "/public/index.html" : req.url;
  const safePath = path.normalize(filePath).replace(/^(\.\.(\\|\/|$))+/, "");
  const absPath = path.join(__dirname, safePath);

  fs.readFile(absPath, (err, content) => {
    if (err) {
      res.writeHead(404, { "Content-Type": "text/plain; charset=utf-8" });
      res.end("Not found");
      return;
    }

    const ext = path.extname(absPath);
    const types = {
      ".html": "text/html; charset=utf-8",
      ".js": "text/javascript; charset=utf-8",
      ".css": "text/css; charset=utf-8",
    };

    res.writeHead(200, {
      "Content-Type": types[ext] || "text/plain; charset=utf-8",
    });
    res.end(content);
  });
}

async function callOpenAI(
  apiKey,
  model,
  messages,
  baseUrl = OPENAI_BASE_URL,
  extraHeaders = {},
) {
  if (!apiKey) {
    throw new Error("OPENAI_API_KEY is not set");
  }

  const response = await fetch(`${baseUrl}/chat/completions`, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      Authorization: `Bearer ${apiKey}`,
      ...extraHeaders,
    },
    body: JSON.stringify({
      model,
      messages: [
        { role: "system", content: SYSTEM_PROMPT },
        ...messages.map((msg) => ({
          role: msg.role === "assistant" ? "assistant" : "user",
          content: msg.content,
        })),
      ],
      temperature: 0.4,
      max_tokens: 384,
    }),
  });

  const detail = await response.text();

  if (!response.ok) {
    const error = new Error(`OpenAI error: ${response.status} ${detail}`);
    error.status = response.status;
    error.detail = detail;
    throw error;
  }

  let data;
  try {
    data = JSON.parse(detail);
  } catch {
    throw new Error("OpenAI returned invalid JSON.");
  }

  const text = data.choices?.[0]?.message?.content?.trim() || "";
  if (!text) {
    throw new Error("OpenAI returned an empty response.");
  }

  return text;
}

async function callAnthropic(apiKey, model, messages) {
  if (!apiKey) {
    throw new Error("ANTHROPIC_API_KEY is not set");
  }

  const mapped = messages.map((msg) => ({
    role: msg.role === "assistant" ? "assistant" : "user",
    content: [{ type: "text", text: msg.content }],
  }));

  const response = await fetch(`${ANTHROPIC_BASE_URL}/messages`, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      "x-api-key": apiKey,
      "anthropic-version": "2023-06-01",
    },
    body: JSON.stringify({
      model,
      max_tokens: 384,
      temperature: 0.4,
      system: SYSTEM_PROMPT,
      messages: mapped,
    }),
  });

  const detail = await response.text();

  if (!response.ok) {
    const error = new Error(`Anthropic error: ${response.status} ${detail}`);
    error.status = response.status;
    error.detail = detail;
    throw error;
  }

  let data;
  try {
    data = JSON.parse(detail);
  } catch {
    throw new Error("Anthropic returned invalid JSON.");
  }

  const text = data.content?.[0]?.text?.trim() || "";
  if (!text) {
    throw new Error("Anthropic returned an empty response.");
  }

  return text;
}

async function callGoogle(apiKey, model, messages) {
  if (!apiKey) {
    throw new Error("GOOGLE_API_KEY is not set");
  }

  const normalizedModel = model.replace(/^models\//, "");

  const contents = [
    {
      role: "user",
      parts: [{ text: SYSTEM_PROMPT }],
    },
    {
      role: "model",
      parts: [{ text: "Understood. I'll follow these guidelines." }],
    },
    ...messages.map((msg) => ({
      role: msg.role === "assistant" ? "model" : "user",
      parts: [{ text: msg.content }],
    })),
  ];

  const response = await fetch(
    `${GOOGLE_BASE_URL}/models/${normalizedModel}:generateContent?key=${apiKey}`,
    {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
      },
      body: JSON.stringify({
        contents,
        generation_config: {
          temperature: 0.4,
          max_output_tokens: 384,
        },
      }),
    },
  );

  const detail = await response.text();

  if (!response.ok) {
    const error = new Error(`Google error: ${response.status} ${detail}`);
    error.status = response.status;
    error.detail = detail;
    throw error;
  }

  let data;
  try {
    data = JSON.parse(detail);
  } catch {
    throw new Error("Google returned invalid JSON.");
  }

  const text = data.candidates?.[0]?.content?.parts?.[0]?.text?.trim() || "";
  if (!text) {
    throw new Error("Google returned an empty response.");
  }

  return text;
}

async function listGoogleModels(apiKey) {
  if (!apiKey) {
    throw new Error("GOOGLE_API_KEY is not set");
  }

  const response = await fetch(
    `${GOOGLE_BASE_URL}/models?key=${apiKey}&pageSize=200`,
    {
      method: "GET",
      headers: {
        "Content-Type": "application/json",
      },
    },
  );

  const detail = await response.text();

  if (!response.ok) {
    const error = new Error(
      `Google list models error: ${response.status} ${detail}`,
    );
    error.status = response.status;
    error.detail = detail;
    throw error;
  }

  let data;
  try {
    data = JSON.parse(detail);
  } catch {
    throw new Error("Google list models returned invalid JSON.");
  }

  const models = (data.models || []).map((m) => ({
    name: m.name,
    baseModelId: m.baseModelId,
    displayName: m.displayName,
    supportedMethods: m.supportedGenerationMethods,
  }));

  return models;
}

async function callDeepseek(apiKey, model, messages) {
  if (!apiKey) {
    throw new Error("DEEPSEEK_API_KEY is not set");
  }

  const response = await fetch(`${DEEPSEEK_BASE_URL}/chat/completions`, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      Authorization: `Bearer ${apiKey}`,
    },
    body: JSON.stringify({
      model,
      messages: [
        { role: "system", content: SYSTEM_PROMPT },
        ...messages.map((msg) => ({
          role: msg.role === "assistant" ? "assistant" : "user",
          content: msg.content,
        })),
      ],
      temperature: 0.4,
      max_tokens: 384,
    }),
  });

  const detail = await response.text();

  if (!response.ok) {
    const error = new Error(`Deepseek error: ${response.status} ${detail}`);
    error.status = response.status;
    error.detail = detail;
    throw error;
  }

  let data;
  try {
    data = JSON.parse(detail);
  } catch {
    throw new Error("Deepseek returned invalid JSON.");
  }

  const text = data.choices?.[0]?.message?.content?.trim() || "";
  if (!text) {
    throw new Error("Deepseek returned an empty response.");
  }

  return text;
}

async function callProvider(provider, model, messages) {
  const keyName = PROVIDERS[provider]?.envKey;
  const apiKey = keyName ? process.env[keyName]?.trim() : "";

  switch (provider) {
    case "openai":
      return callOpenAI(apiKey, model, messages);
    case "anthropic":
      return callAnthropic(apiKey, model, messages);
    case "google":
      return callGoogle(apiKey, model, messages);
    case "deepseek":
      return callDeepseek(apiKey, model, messages);
    case "qwem":
      return callOpenAI(apiKey, model, messages, QWEM_BASE_URL);
    case "openrouter": {
      const headers = {
        "HTTP-Referer": OPENROUTER_SITE,
        "X-Title": OPENROUTER_TITLE,
      };
      return callOpenAI(apiKey, model, messages, OPENROUTER_BASE_URL, headers);
    }
    default:
      throw new Error("Unsupported provider");
  }
}

// Hugging Face Image Generation
async function generateImage(prompt) {
  if (!HUGGINGFACE_API_KEY) {
    throw new Error("HUGGINGFACE_API_KEY is not set");
  }

  const response = await fetch(
    `https://router.huggingface.co/hf-inference/models/${HF_IMAGE_MODEL}`,
    {
      method: "POST",
      headers: {
        Authorization: `Bearer ${HUGGINGFACE_API_KEY}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({
        inputs: prompt,
        parameters: {
          num_inference_steps: 4,
        },
      }),
    },
  );

  if (!response.ok) {
    const errorText = await response.text();
    const error = new Error(`HF Image error: ${response.status} ${errorText}`);
    error.status = response.status;
    throw error;
  }

  const buffer = await response.arrayBuffer();
  const base64 = Buffer.from(buffer).toString("base64");
  return `data:image/jpeg;base64,${base64}`;
}

// Hugging Face Speech-to-Text
async function transcribeAudio(audioBuffer, language = "en") {
  if (!HUGGINGFACE_API_KEY) {
    throw new Error("HUGGINGFACE_API_KEY is not set");
  }

  // Convert audio buffer to base64
  const base64Audio = audioBuffer.toString("base64");

  const response = await fetch(
    `https://router.huggingface.co/hf-inference/models/${HF_SPEECH_MODEL}`,
    {
      method: "POST",
      headers: {
        Authorization: `Bearer ${HUGGINGFACE_API_KEY}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({
        inputs: base64Audio,
        parameters: {
          // Whisper expects language inside generate_kwargs; omit unsupported task param
          return_language: true,
          generate_kwargs: { language },
        },
      }),
    },
  );

  if (!response.ok) {
    const errorText = await response.text();
    const error = new Error(`HF Speech error: ${response.status} ${errorText}`);
    error.status = response.status;
    throw error;
  }

  const data = await response.json();
  return data.text || "";
}

function buildFallbackReply(messages, reason) {
  const lastUser =
    [...messages]
      .reverse()
      .find((m) => m.role === "user")
      ?.content?.trim() || "";

  if (!lastUser) {
    return "I can still help while the cloud model is temporarily unavailable. Ask me anything.";
  }

  if (/^(hi|hello|hey|yo)\b/i.test(lastUser)) {
    return "Hi! I can help right now in local fallback mode while the cloud quota resets.";
  }

  if (/\boop\b|object\s*oriented/i.test(lastUser)) {
    return "OOP (Object-Oriented Programming) organizes code into objects that combine data and behavior. Core ideas are encapsulation, inheritance, polymorphism, and abstraction.";
  }

  return `I am temporarily using local fallback because cloud quota is exhausted (${reason}). Here is your message captured: ${lastUser}`;
}

function parseBody(req) {
  return new Promise((resolve, reject) => {
    let body = "";
    req.on("data", (chunk) => {
      body += chunk;
      if (body.length > 1_000_000) {
        reject(new Error("Body too large"));
      }
    });

    req.on("end", () => {
      try {
        resolve(JSON.parse(body || "{}"));
      } catch {
        reject(new Error("Invalid JSON"));
      }
    });

    req.on("error", reject);
  });
}

const server = http.createServer(async (req, res) => {
  // Image Generation Endpoint
  if (req.method === "POST" && req.url === "/api/generate-image") {
    try {
      const payload = await parseBody(req);
      const prompt = payload.prompt?.trim();

      if (!prompt) {
        return sendJson(res, 400, { error: "prompt is required" });
      }

      const imageData = await generateImage(prompt);
      return sendJson(res, 200, { image: imageData });
    } catch (error) {
      const message = error.message || "Image generation failed";
      return sendJson(res, error.status || 500, { error: message });
    }
  }

  // Speech-to-Text Endpoint
  if (req.method === "POST" && req.url.startsWith("/api/transcribe")) {
    try {
      // Parse language from query string (default to English)
      const urlObj = new URL(req.url, `http://localhost`);
      const language = urlObj.searchParams.get("lang") || "en";

      const chunks = [];
      for await (const chunk of req) {
        chunks.push(chunk);
        if (chunks.reduce((acc, c) => acc + c.length, 0) > 25_000_000) {
          return sendJson(res, 400, {
            error: "Audio file too large (max 25MB)",
          });
        }
      }
      const audioBuffer = Buffer.concat(chunks);

      if (audioBuffer.length === 0) {
        return sendJson(res, 400, { error: "No audio data received" });
      }

      const text = await transcribeAudio(audioBuffer, language);
      return sendJson(res, 200, { text });
    } catch (error) {
      const message = error.message || "Transcription failed";
      return sendJson(res, error.status || 500, { error: message });
    }
  }

  if (req.method === "POST" && req.url === "/api/chat") {
    let sanitized = [];
    let provider = "openai";
    try {
      const payload = await parseBody(req);
      const messages = Array.isArray(payload.messages) ? payload.messages : [];

      sanitized = messages
        .filter(
          (m) =>
            m &&
            (m.role === "user" || m.role === "assistant") &&
            typeof m.content === "string",
        )
        .map((m) => ({ role: m.role, content: m.content }));

      if (sanitized.length === 0) {
        return sendJson(res, 400, {
          error: "messages must be a non-empty array",
        });
      }

      provider = (payload.provider || "openai").toLowerCase();
      const providerConfig = PROVIDERS[provider];

      if (!providerConfig) {
        return sendJson(res, 400, { error: "Unsupported provider" });
      }

      const model = payload.model || providerConfig.defaultModel;
      if (!providerConfig.models.includes(model)) {
        return sendJson(res, 400, { error: "Unsupported model for provider" });
      }

      const apiKey = process.env[providerConfig.envKey]?.trim();
      if (!apiKey) {
        return sendJson(res, 400, {
          error: `${providerConfig.envKey} is not set`,
        });
      }

      const reply = await callProvider(provider, model, sanitized);
      return sendJson(res, 200, { reply });
    } catch (error) {
      const message = error.message || "Unknown server error";
      const isQuota =
        error.status === 429 ||
        error.status === 402 ||
        /rate limit|quota|insufficient balance/i.test(message);

      if (isQuota && DEMO_FALLBACK) {
        const reply = buildFallbackReply(sanitized, "quota exceeded");
        return sendJson(res, 200, {
          reply,
          meta: {
            fallback: true,
            reason: `${provider}_quota_exceeded`,
          },
        });
      }

      return sendJson(res, error.status || 500, { error: message });
    }
  }

  if (req.method === "GET" && req.url === "/api/models") {
    try {
      const models = await listGoogleModels(GOOGLE_API_KEY);
      return sendJson(res, 200, { provider: "google", models });
    } catch (error) {
      const message = error.message || "Unknown server error";
      return sendJson(res, error.status || 500, {
        error: message,
        detail: error.detail,
      });
    }
  }

  if (req.method === "GET") {
    return serveStatic(req, res);
  }

  sendJson(res, 405, { error: "Method not allowed" });
});

function startServer(preferredPort, maxRetries = 20) {
  let currentPort = preferredPort;
  let retries = 0;

  const handleError = (error) => {
    if (error.code === "EADDRINUSE" && retries < maxRetries) {
      console.warn(
        `Port ${currentPort} is in use. Retrying on port ${currentPort + 1}...`,
      );
      currentPort += 1;
      retries += 1;
      setTimeout(attemptListen, 100);
      return;
    }

    console.error("Server failed to start:", error.message || error);
    process.exit(1);
  };

  const attemptListen = () => {
    server.removeAllListeners("listening");
    server.once("error", handleError);
    server.listen(currentPort, () => {
      console.log(`Server running at http://localhost:${currentPort}`);
    });
  };

  attemptListen();
}

startServer(PORT);
