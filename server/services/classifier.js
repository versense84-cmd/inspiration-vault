import fs from "node:fs/promises";
import path from "node:path";
import Anthropic from "@anthropic-ai/sdk";

function emptyUsage({ provider = "local", model = "fallback" } = {}) {
  return {
    provider,
    model,
    input_tokens: 0,
    output_tokens: 0,
    total_tokens: 0,
    estimated_cost_cny: 0
  };
}

function estimateCostCny({ inputTokens = 0, outputTokens = 0 }) {
  const inputPricePerMillion = Number(process.env.AI_INPUT_PRICE_PER_1M_CNY || 1.541);
  const outputPricePerMillion = Number(process.env.AI_OUTPUT_PRICE_PER_1M_CNY || 4.624);
  return (inputTokens / 1_000_000) * inputPricePerMillion + (outputTokens / 1_000_000) * outputPricePerMillion;
}

function normalizeUsage(usage, { provider, model }) {
  const inputTokens = Number(usage?.prompt_tokens ?? usage?.input_tokens ?? 0) || 0;
  const outputTokens = Number(usage?.completion_tokens ?? usage?.output_tokens ?? 0) || 0;
  const totalTokens = Number(usage?.total_tokens ?? inputTokens + outputTokens) || 0;
  return {
    provider,
    model,
    input_tokens: inputTokens,
    output_tokens: outputTokens,
    total_tokens: totalTokens,
    estimated_cost_cny: estimateCostCny({ inputTokens, outputTokens })
  };
}

function fallbackClassification(categories, providedName) {
  const uncategorized = categories.find((category) => category.name === "未分类") || categories[0];
  return {
    category: uncategorized?.name || "未分类",
    confidence: 0.2,
    tags: ["灵感", "待整理"],
    suggested_name: providedName || "未命名灵感"
  };
}

function tryParseJson(text) {
  const trimmed = text.trim();
  try {
    return JSON.parse(trimmed);
  } catch {
    const match = trimmed.match(/\{[\s\S]*\}/);
    return match ? JSON.parse(match[0]) : null;
  }
}

function normalizeClassification(parsed, categories, providedName) {
  if (!parsed) return fallbackClassification(categories, providedName);
  return {
    category: parsed.category || "未分类",
    confidence: Number(parsed.confidence || 0),
    tags: Array.isArray(parsed.tags) ? parsed.tags.slice(0, 8) : [],
    suggested_name: parsed.suggested_name || providedName || "未命名灵感"
  };
}

function getImageMedia(imagePath) {
  const ext = path.extname(imagePath).slice(1).toLowerCase();
  const mediaType = ext === "jpg" ? "image/jpeg" : `image/${ext || "png"}`;
  return { ext, mediaType };
}

function classificationPrompt(categories) {
  const categoryNames = categories.map((category) => category.name).join("、");
  return `你是一个设计灵感分类助手。根据图片内容，从已有分类中选择最合适的一个，并生成描述性标签。
已有分类：${categoryNames}
如果没有合适分类，可以建议新分类名称。
返回严格 JSON，不要解释。格式：
{"category":"分类名","confidence":0.92,"tags":["标签"],"suggested_name":"描述性名称"}`;
}

async function classifyWithAnthropic({ imagePath, categories, providedName }) {
  const client = new Anthropic({ apiKey: process.env.ANTHROPIC_API_KEY });
  const imageBuffer = await fs.readFile(imagePath);
  const { mediaType } = getImageMedia(imagePath);

  const message = await client.messages.create({
    model: "claude-sonnet-4-20250514",
    max_tokens: 600,
    system: "你是一个设计灵感分类助手。只返回严格 JSON，不要解释。",
    messages: [
      {
        role: "user",
        content: [
          {
            type: "text",
            text: classificationPrompt(categories)
          },
          {
            type: "image",
            source: {
              type: "base64",
              media_type: mediaType,
              data: imageBuffer.toString("base64")
            }
          }
        ]
      }
    ]
  });

  const text = message.content.find((part) => part.type === "text")?.text || "";
  return {
    ...normalizeClassification(tryParseJson(text), categories, providedName),
    usage: normalizeUsage(message.usage, { provider: "anthropic", model: "claude-sonnet-4-20250514" })
  };
}

async function classifyWithOpenAICompatible({ imagePath, categories, providedName }) {
  const apiKey = process.env.AI_API_KEY || process.env.DASHSCOPE_API_KEY;
  const baseUrl = (process.env.AI_BASE_URL || "https://dashscope.aliyuncs.com/compatible-mode/v1").replace(/\/$/, "");
  const model = process.env.AI_MODEL || "qwen-vl-plus";
  if (!apiKey) {
    return {
      ...fallbackClassification(categories, providedName),
      usage: emptyUsage()
    };
  }

  const imageBuffer = await fs.readFile(imagePath);
  const { mediaType } = getImageMedia(imagePath);
  const response = await fetch(`${baseUrl}/chat/completions`, {
    method: "POST",
    headers: {
      authorization: `Bearer ${apiKey}`,
      "content-type": "application/json"
    },
    body: JSON.stringify({
      model,
      temperature: 0.1,
      max_tokens: 700,
      messages: [
        {
          role: "user",
          content: [
            { type: "text", text: classificationPrompt(categories) },
            {
              type: "image_url",
              image_url: {
                url: `data:${mediaType};base64,${imageBuffer.toString("base64")}`
              }
            }
          ]
        }
      ]
    })
  });

  if (!response.ok) {
    const body = await response.text();
    throw new Error(`AI 分类失败：${response.status} ${body.slice(0, 240)}`);
  }

  const data = await response.json();
  const text = data.choices?.[0]?.message?.content || "";
  return {
    ...normalizeClassification(tryParseJson(text), categories, providedName),
    usage: normalizeUsage(data.usage, { provider: "dashscope", model })
  };
}

export async function classifyImage({ imagePath, categories, providedName }) {
  const provider = (process.env.AI_PROVIDER || "").toLowerCase();
  if (provider === "dashscope" || provider === "openai-compatible" || process.env.DASHSCOPE_API_KEY || process.env.AI_API_KEY) {
    return classifyWithOpenAICompatible({ imagePath, categories, providedName });
  }

  if (process.env.ANTHROPIC_API_KEY) {
    return classifyWithAnthropic({ imagePath, categories, providedName });
  }

  return {
    ...fallbackClassification(categories, providedName),
    usage: emptyUsage()
  };
}
