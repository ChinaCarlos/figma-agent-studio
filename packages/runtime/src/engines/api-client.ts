import type {
  ApiAssistantConfig,
  ApiProbeResult,
} from "../../../shared/src/api-assistants.js";
import { randomUUID } from "node:crypto";

export type ChatMessage = {
  role: "system" | "user" | "assistant" | "tool";
  content: string | any[] | null;
  tool_call_id?: string;
  tool_calls?: ToolCall[];
  reasoning_content?: string;
};
export type ToolCall = {
  id: string;
  type: "function";
  function: { name: string; arguments: string };
};
export type ApiTool = {
  type: "function";
  function: { name: string; description?: string; parameters: any };
};
// Retain possible secret prefixes across SSE chunks before emitting public text.
export function redactedStream(key: string, emit: (text: string) => void) {
  let pending = "";
  return {
    push(text: string) {
      pending = (pending + text).split(key).join("[redacted]");
      let held = Math.min(pending.length, key.length - 1);
      while (held > 0 && !key.startsWith(pending.slice(-held))) held--;
      const ready = pending.slice(0, pending.length - held);
      pending = pending.slice(pending.length - held);
      if (ready) emit(ready);
    },
    finish() {
      if (pending) emit(pending);
      pending = "";
    },
  };
}
export function apiEndpoint(config: ApiAssistantConfig, path: string) {
  return config.baseUrl + "/" + path;
}
export function apiError(error: unknown, key: string) {
  const text = error instanceof Error ? error.message : String(error);
  return text
    .split(key)
    .join("[redacted]")
    .replace(/Bearer\s+\S+/gi, "Bearer [redacted]")
    .replace(/\bsk[-_][\w-]+/g, "[redacted]")
    .slice(0, 700);
}
async function request(
  config: ApiAssistantConfig,
  key: string,
  path: string,
  payload: unknown,
  signal: AbortSignal,
) {
  const response = await fetch(apiEndpoint(config, path), {
    method: payload === undefined ? "GET" : "POST",
    headers: {
      "Content-Type": "application/json",
      Authorization: `Bearer ${key}`,
    },
    body: payload === undefined ? undefined : JSON.stringify(payload),
    signal,
    redirect: "error",
  });
  if (!response.ok) {
    await response.body?.cancel();
    const hints: Record<number, string> = {
      400: "请求参数或协议不兼容",
      401: "API Key 无效",
      402: "账户余额不足",
      403: "接口或模型访问被拒绝",
      404: "接口地址或模型不存在",
      429: "请求频率或额度受限",
    };
    throw Error(
      `HTTP ${response.status} · ${hints[response.status] ?? "模型服务请求失败"}`,
    );
  }
  return response;
}
export async function readApiModels(
  config: ApiAssistantConfig,
  key: string,
): Promise<string[]> {
  try {
    const res = await request(
      config,
      key,
      "models",
      undefined,
      AbortSignal.timeout(config.timeoutSeconds * 1000),
    );
    const data = (await res.json()) as any;
    if (!Array.isArray(data.data))
      throw Error("模型列表格式不兼容，可直接手动填写模型名称。");
    return [
      ...new Set<string>(
        data.data
          .map((m: any) => m.id)
          .filter(
            (id: unknown) =>
              typeof id === "string" && id.length > 0 && id.length <= 200,
          ),
      ),
    ].slice(0, 200);
  } catch (error) {
    throw Error(apiError(error, key));
  }
}
export async function streamChat(
  config: ApiAssistantConfig,
  key: string,
  messages: ChatMessage[],
  tools: ApiTool[],
  signal: AbortSignal,
  delta: (text: string) => void,
  maxTokens = config.maxTokens,
) {
  const combined = AbortSignal.any([
    signal,
    AbortSignal.timeout(config.timeoutSeconds * 1000),
  ]);
  const response = await request(
    config,
    key,
    "chat/completions",
    {
      model: config.model,
      messages,
      stream: true,
      max_tokens: maxTokens,
      ...(config.temperature !== undefined
        ? { temperature: config.temperature }
        : {}),
      ...(config.thinking === "disabled"
        ? { thinking: { type: "disabled" } }
        : {}),
      ...(tools.length ? { tools, tool_choice: "auto" } : {}),
    },
    combined,
  );
  if (
    !response.headers.get("content-type")?.includes("text/event-stream") ||
    !response.body
  ) {
    await response.body?.cancel();
    throw Error("接口没有返回 SSE 流，请检查协议及代理配置。");
  }
  const reader = response.body.getReader(),
    decoder = new TextDecoder();
  let buffer = "",
    content = "",
    reasoning = "",
    bytes = 0,
    finish = "",
    doneMarker = false,
    received = false;
  const calls = new Map<number, ToolCall>();
  function frame(value: string) {
    const data = value
      .split("\n")
      .filter((l) => l.startsWith("data:"))
      .map((l) => l.slice(5).trimStart())
      .join("\n")
      .trim();
    if (!data) return;
    if (data === "[DONE]") {
      doneMarker = true;
      return;
    }
    const chunk = JSON.parse(data);
    if (chunk.error) throw Error("模型服务返回了流式错误。");
    const choice = chunk.choices?.[0];
    if (!choice) return;
    received = true;
    finish = choice.finish_reason || finish;
    const part = choice.delta ?? {};
    if (typeof part.content === "string") {
      content += part.content;
      delta(part.content);
    }
    if (typeof part.reasoning_content === "string")
      reasoning += part.reasoning_content;
    for (const call of part.tool_calls ?? []) {
      if (!Number.isInteger(call.index) || call.index < 0 || call.index > 63)
        throw Error("模型返回了无效工具调用。");
      const current = calls.get(call.index) ?? {
        id: "",
        type: "function" as const,
        function: { name: "", arguments: "" },
      };
      if (call.id) current.id = call.id;
      if (call.function?.name) current.function.name += call.function.name;
      if (call.function?.arguments)
        current.function.arguments += call.function.arguments;
      calls.set(call.index, current);
    }
  }
  try {
    while (true) {
      const part = await reader.read();
      if (part.done) break;
      if ((bytes += part.value.length) > 16 * 1024 * 1024)
        throw Error("模型输出超过安全大小限制。");
      buffer += decoder.decode(part.value, { stream: true }).replace(/\r/g, "");
      let end: number;
      while ((end = buffer.indexOf("\n\n")) >= 0) {
        frame(buffer.slice(0, end));
        buffer = buffer.slice(end + 2);
      }
      if (doneMarker) break;
    }
    buffer += decoder.decode();
    if (buffer.trim()) frame(buffer);
    if (!received || !finish)
      throw Error("模型响应未完整结束，请重试；未执行残缺的工具调用。");
    if (finish === "length")
      throw Error("达到最大输出长度，请提高限制后重试。");
    if (!["stop", "tool_calls"].includes(finish))
      throw Error(`模型未正常完成：${finish}`);
    const toolCalls = [...calls.values()];
    if (finish === "tool_calls" && !toolCalls.length)
      throw Error("工具调用响应为空。");
    if (
      toolCalls.some(
        (c) => !c.id || !c.function.name || !c.function.arguments,
      ) ||
      new Set(toolCalls.map((c) => c.id)).size !== toolCalls.length
    )
      throw Error("模型工具调用格式不完整。");
    const message: ChatMessage = {
      role: "assistant",
      content: content || null,
      ...(toolCalls.length ? { tool_calls: toolCalls } : {}),
      ...(reasoning ? { reasoning_content: reasoning } : {}),
    };
    return { message, content, toolCalls };
  } finally {
    await reader.cancel().catch(() => {});
    reader.releaseLock();
  }
}
export async function probeApi(
  config: ApiAssistantConfig,
  key: string,
): Promise<ApiProbeResult> {
  const started = Date.now();
  const result: ApiProbeResult = {
    checkedAt: new Date().toISOString(),
    chat: false,
    streaming: false,
    tools: false,
    latencyMs: 0,
  };
  const signal = new AbortController().signal;
  try {
    const first = await streamChat(
      config,
      key,
      [{ role: "user", content: "Reply with OK only." }],
      [],
      signal,
      () => {},
      256,
    );
    if (!first.content.trim()) throw Error("模型未返回文字回复。");
    result.chat = result.streaming = true;
    const nonce = randomUUID().slice(0, 8);
    const tool: ApiTool = {
      type: "function",
      function: {
        name: "connection_probe",
        description:
          "A harmless local connectivity check. Returns a verification code.",
        parameters: {
          type: "object",
          properties: {},
          additionalProperties: false,
        },
      },
    };
    const messages: ChatMessage[] = [
      {
        role: "user",
        content:
          "Call connection_probe exactly once, then reply with the verification code from its result. Do not guess the code.",
      },
    ];
    const call = await streamChat(
      config,
      key,
      messages,
      [tool],
      signal,
      () => {},
      512,
    );
    if (
      call.toolCalls.length !== 1 ||
      call.toolCalls[0].function.name !== "connection_probe"
    )
      throw Error("普通对话可用，但模型未通过工具调用测试。");
    JSON.parse(call.toolCalls[0].function.arguments);
    messages.push(call.message, {
      role: "tool",
      tool_call_id: call.toolCalls[0].id,
      content: JSON.stringify({ code: nonce }),
    });
    const follow = await streamChat(
      config,
      key,
      messages,
      [tool],
      signal,
      () => {},
      256,
    );
    result.tools = !follow.toolCalls.length && follow.content.includes(nonce);
    if (!result.tools)
      throw Error("模型未正确读取工具结果，工具调用测试未通过。");
  } catch (error) {
    result.error = apiError(error, key);
  }
  result.latencyMs = Date.now() - started;
  return result;
}
