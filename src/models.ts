import {
  existsSync,
  mkdirSync,
  readFileSync,
  rmSync,
  writeFileSync,
} from "node:fs"
import path from "node:path"
import type { Api, Model } from "@earendil-works/pi-ai"
import {
  getAgentDir,
  type ExtensionContext,
} from "@earendil-works/pi-coding-agent"

const CONFIG_PATH = path.join(getAgentDir(), "extensions", "pi-recap.json")
const CONFIG_DIR = path.dirname(CONFIG_PATH)

export const DEFAULT_RECAP_PROMPT = `The user stepped away and is coming back. Recap in under 40 words, 1-2 plain sentences, no markdown. Lead with the overall goal and current task, then the one next action. If there is no concrete task, summarize the recent thread instead of saying the goal is to continue the conversation. If a GitHub PR is central, include its URL or number. Skip root-cause narrative, fix internals, secondary to-dos, and em-dash tangents.`

export interface RecapModelPreference {
  readonly provider: string
  readonly id: string
}

export interface FastModelAuth {
  readonly model: Model<Api>
  readonly apiKey: string
  readonly headers: Record<string, string> | undefined
}

export type RecapModelConfig =
  | { readonly kind: "missing" }
  | { readonly kind: "invalid" }
  | { readonly kind: "configured"; readonly model: RecapModelPreference }

export type RecapPromptConfig = {
  readonly kind: "default" | "configured" | "invalid"
  readonly prompt: string
}

export type ResolvedRecapModelAuth =
  | {
      readonly status: "ok"
      readonly auth: FastModelAuth
      readonly source: "configured" | "default"
    }
  | { readonly status: "invalid-config" }
  | {
      readonly status: "unauthenticated"
      readonly model: RecapModelPreference | undefined
      readonly source: "configured" | "default"
    }

export const DEFAULT_RECAP_MODEL: RecapModelPreference = {
  provider: "openai-codex",
  id: "gpt-5.4-mini",
}

interface RecapConfig extends Record<string, unknown> {
  model?: unknown
  prompt?: unknown
}

export function formatModelPreference(config: RecapModelConfig): string {
  if (config.kind === "configured") return formatRecapModelKey(config.model)
  if (config.kind === "invalid") return "invalid"
  return "default"
}

export function formatPromptPreference(config: RecapPromptConfig): string {
  if (config.kind === "configured") return "custom"
  if (config.kind === "invalid") return "invalid (using default)"
  return "default"
}

export function formatRecapModelKey({
  provider,
  id,
}: RecapModelPreference): string {
  return `${provider}/${id}`
}

export function formatAuthModelKey(auth: FastModelAuth): string {
  return `${auth.model.provider}/${auth.model.id}`
}

export function parseModelSpec(
  value: string,
): RecapModelPreference | undefined {
  const trimmed = value.trim()
  const separator = trimmed.indexOf("/")
  if (separator <= 0 || separator === trimmed.length - 1) return undefined

  return {
    provider: trimmed.slice(0, separator),
    id: trimmed.slice(separator + 1),
  }
}

function readConfig(): RecapConfig {
  const content = readFileSync(CONFIG_PATH, "utf-8")
  const config = JSON.parse(content) as unknown
  return config && typeof config === "object" && !Array.isArray(config)
    ? (config as RecapConfig)
    : {}
}

function writeConfig(config: RecapConfig): void {
  mkdirSync(CONFIG_DIR, { recursive: true })
  writeFileSync(CONFIG_PATH, `${JSON.stringify(config, null, 2)}\n`, "utf-8")
}

function parsePrompt(value: unknown): string | undefined {
  if (typeof value === "string") {
    const prompt = value.trim()
    return prompt || undefined
  }

  if (!Array.isArray(value)) return undefined
  if (!value.every((part) => typeof part === "string")) return undefined

  const prompt = value
    .map((part) => part.trim())
    .filter(Boolean)
    .join("\n")
  return prompt || undefined
}

export function saveModelPreference(
  modelPreference: RecapModelPreference,
): void {
  const config: RecapConfig = existsSync(CONFIG_PATH) ? readConfig() : {}
  config.model = formatRecapModelKey(modelPreference)
  writeConfig(config)
}

export function deleteModelPreference(): void {
  if (!existsSync(CONFIG_PATH)) return

  const config = readConfig()
  delete config.model

  if (Object.keys(config).length === 0) {
    rmSync(CONFIG_PATH, { force: true })
    return
  }

  writeConfig(config)
}

export function resolveInitialModelConfig(): RecapModelConfig {
  if (!existsSync(CONFIG_PATH)) return { kind: "missing" }

  try {
    const config = readConfig()
    if (config.model === undefined) return { kind: "missing" }
    if (typeof config.model !== "string") return { kind: "invalid" }

    const model = parseModelSpec(config.model)
    return model ? { kind: "configured", model } : { kind: "invalid" }
  } catch {
    return { kind: "invalid" }
  }
}

export function resolveInitialPromptConfig(): RecapPromptConfig {
  if (!existsSync(CONFIG_PATH)) {
    return { kind: "default", prompt: DEFAULT_RECAP_PROMPT }
  }

  try {
    const config = readConfig()
    if (config.prompt === undefined) {
      return { kind: "default", prompt: DEFAULT_RECAP_PROMPT }
    }

    const prompt = parsePrompt(config.prompt)
    return prompt
      ? { kind: "configured", prompt }
      : { kind: "invalid", prompt: DEFAULT_RECAP_PROMPT }
  } catch {
    return { kind: "invalid", prompt: DEFAULT_RECAP_PROMPT }
  }
}

async function getModelAuth(
  ctx: ExtensionContext,
  modelPreference: RecapModelPreference,
): Promise<FastModelAuth | undefined> {
  const model = ctx.modelRegistry.find(
    modelPreference.provider,
    modelPreference.id,
  )
  if (!model) return undefined

  const auth = await ctx.modelRegistry.getApiKeyAndHeaders(model)
  return auth.ok && auth.apiKey
    ? {
        model,
        apiKey: auth.apiKey,
        headers: auth.headers,
      }
    : undefined
}

export async function getRecapModelAuth(
  ctx: ExtensionContext,
  config: RecapModelConfig,
): Promise<ResolvedRecapModelAuth> {
  if (config.kind === "invalid") return { status: "invalid-config" }

  if (config.kind === "configured") {
    const auth = await getModelAuth(ctx, config.model)
    return auth
      ? { status: "ok", auth, source: "configured" }
      : {
          status: "unauthenticated",
          model: config.model,
          source: "configured",
        }
  }

  const defaultAuth = await getModelAuth(ctx, DEFAULT_RECAP_MODEL)
  if (defaultAuth) {
    return { status: "ok", auth: defaultAuth, source: "default" }
  }

  return {
    status: "unauthenticated",
    model: DEFAULT_RECAP_MODEL,
    source: "default",
  }
}

export async function getAuthenticatedTextModelPreferences(
  ctx: ExtensionContext,
): Promise<RecapModelPreference[]> {
  const models = ctx.modelRegistry
    .getAll()
    .filter((model) => model.input.includes("text"))
  const authenticatedModels = await Promise.all(
    models.map(async (model) => {
      const auth = await ctx.modelRegistry.getApiKeyAndHeaders(model)
      return auth.ok && auth.apiKey ? toModelPreference(model) : undefined
    }),
  )

  return authenticatedModels
    .filter((model): model is RecapModelPreference => model !== undefined)
    .toSorted((left, right) =>
      formatRecapModelKey(left).localeCompare(formatRecapModelKey(right)),
    )
}

function toModelPreference(model: Model<Api>): RecapModelPreference {
  return { provider: model.provider, id: model.id }
}
