/**
 * 데모 재생기 (M18 step-4) — **서버 없이** 앱을 완주시킨다.
 *
 * 왜: 대회가 끝나 공개 사이트에서 실 API·키를 걷어냈다. 화면과 흐름(`state/flow.ts`)은 그대로 두고
 * 데이터 진입점만 갈아끼워, 미리 녹화해 둔 응답을 같은 순서로 돌려준다.
 *
 * 매칭 축 — 순번으로 매칭할 수 있는 것은 셋뿐이다:
 *   순서   `grill`(turnCount 우선) · `pathfind` · `handoff`
 *   키     `stage`(stageIndex) · `channel-plan`·`outline`(stage.no) · `explain`(node.id)
 *          · `source-card`(finding.url ?? name) · `chat`(마지막 질문)
 * 단계 조사는 동시 3 상한 풀로 돌아 **전역 호출 순번이 실행마다 달라진다** — 순번으로 맞추면
 * 5단계 결과가 2단계 칸에 들어가도 화면은 「완주」로 보인다(2026-09-20 검증자 지적, 코드 확인).
 *
 * 녹화에 없는 마디 설명과 끝난 뒤의 질문은 `demo-answers.ts` 가 녹화한 조사 결과에서 짜 준다(2026-12-26).
 */
import type { Finding, OutlineTopic, Stage } from "@/state/types"
import { canCompose, composeChat, composeExplain, DEFAULT_FOLLOWUPS, fitCard, GET_PATH, stageFollowups, type ComposedAnswer } from "@/lib/demo-answers"

export type DemoScenario = {
  id: string
  label: string
  hint: string
  opening: string | null
}

type Call = { key: string | null; ms: number; response: unknown }
type Bundle = DemoScenario & { allowed?: string[]; calls: Record<string, Call[]> }

export const DEMO = import.meta.env.VITE_DEMO === "1"

/** 재생 지연 — 실제 소요를 쓰되 기다림이 지루하지 않게 줄인다(하한은 흐름이 보이도록 둔다). */
const MIN_MS = 350
const MAX_MS = 2200
const SPEED = 0.45

let manifest: DemoScenario[] | null = null
let bundle: Bundle | null = null
/** 순서 매칭용 커서 — 엔드포인트마다 몇 번째 응답까지 썼나. */
const cursor: Record<string, number> = {}

export async function loadScenarios(): Promise<DemoScenario[]> {
  if (manifest) return manifest
  const res = await fetch("/demo/manifest.json")
  manifest = (await res.json()) as DemoScenario[]
  return manifest
}

/** 첫 발화로 시나리오를 고른다 — 카드 라벨이 곧 녹화의 첫 답이라 이것으로 갈린다. */
export async function selectScenarioByOpening(text: string): Promise<boolean> {
  const list = await loadScenarios()
  const hit = list.find((s) => s.opening && s.opening.trim() === text.trim())
  if (!hit) return false
  await selectScenario(hit.id)
  return true
}

export async function selectScenario(id: string): Promise<void> {
  if (bundle?.id === id) return
  const missing = new Error("이 예시는 데모에 담겨 있지 않습니다. 첫 화면에서 다른 예시를 골라 주세요.")
  const res = await fetch(`/demo/${encodeURIComponent(id)}.json`)
  if (!res.ok) throw missing
  /* ⚠ 없는 파일에도 **200 이 온다** — 정적 호스팅(vite preview·Vercel)이 SPA 폴백으로 `index.html` 을
     돌려주기 때문이다(2026-09-20 실측). 상태 코드로는 못 가리므로 파싱 실패를 「없음」으로 읽는다. */
  let parsed: unknown
  try {
    parsed = await res.json()
  } catch {
    throw missing
  }
  bundle = parsed as Bundle
  for (const k of Object.keys(cursor)) delete cursor[k]
}

export function activeScenario(): DemoScenario | null {
  return bundle
}

/**
 * 녹화가 실제로 밟은 선택지. 화면은 **이 목록에 없는 칩을 눌리지 않게 죽인다**
 * (2026-09-20 사용자 지시) — 데모는 이 길 하나만 재생할 수 있어서, 다른 칩을 누르면
 * 같은 응답이 나오고 묻는 말과 답이 어긋난다.
 * 화면이 스스로 처리하는 칩(승인·내려받기·다시 시작)은 여기 없고 호출 측이 따로 허용한다.
 */
export function allowedChoices(): string[] {
  return bundle?.allowed ?? []
}

/** 인터뷰 질문 수 — 녹화의 마지막 `grill` 응답은 질문이 아니라 정리라서 하나를 뺀다. */
export function questionCount(): number {
  return Math.max(0, (bundle?.calls.grill?.length ?? 0) - 1)
}

/** 조사가 끝난 뒤 이 질문에 답할 수 있나 — 녹화가 있거나, 조사 결과로 짜 낼 수 있거나. */
export function answerable(question: string): boolean {
  return question === GET_PATH || canCompose(question) || (!!bundle?.calls.chat?.length && allowedChoices().includes(question))
}

export function resetScenario(): void {
  bundle = null
  for (const k of Object.keys(cursor)) delete cursor[k]
}

/** `/api/channel-plan` → `channel-plan` */
function endpointOf(path: string): string {
  return path.replace(/^\/api\//, "").replace(/\/.*$/, "")
}

function keyOf(endpoint: string, body: unknown): string | null {
  const req = (body ?? {}) as Record<string, any>
  switch (endpoint) {
    case "grill":
      return typeof req.turnCount === "number" ? String(req.turnCount) : null
    case "stage":
      return typeof req.stageIndex === "number" ? String(req.stageIndex) : null
    case "channel-plan":
    case "outline":
      return req.stage?.no != null ? String(req.stage.no) : null
    default:
      return null
  }
}

const wait = (ms: number) => new Promise((r) => setTimeout(r, ms))
const pace = (ms: number) => wait(Math.min(MAX_MS, Math.max(MIN_MS, Math.round((ms || 800) * SPEED))))
/** 짜 낸 답이 뜨기까지 — 묻고 답하는 사이로 읽힐 만큼만 쉰다. */
const COMPOSE_MS = 700

type ExplainBody = { node: { id: string; label: string }; stage: Stage | null }
type ChatBody = { stages?: Stage[]; history?: { role: string; text: string }[] }

/** 마디 설명 — 녹화가 있으면 그것, 없거나 흐리게 끝난 녹화면 조사 결과에서 짠다. 이어 물을 칩은 답할 수 있는 것만 세운다. */
async function playExplain(b: Bundle, { node, stage }: ExplainBody) {
  const rec = b.calls.explain?.find((c) => c.key === node.id)
  const said = rec?.response as { explanation: string; followups?: string[]; degraded?: boolean } | undefined
  if (rec && said && !said.degraded) {
    await pace(rec.ms)
    const own = (said.followups ?? []).filter(answerable)
    return { ...said, followups: [...own, ...(stage ? stageFollowups(stage.no) : []), GET_PATH] }
  }
  await wait(COMPOSE_MS)
  if (!stage) throw new Error("단계를 찾지 못했습니다. 마인드맵에서 다른 마디를 눌러 주세요.")
  const outline = (b.calls.outline?.find((c) => c.key === String(stage.no))?.response as { topics?: OutlineTopic[] } | undefined)?.topics ?? []
  const a = composeExplain(node, stage, outline, (f) => cardFor(b, f, stage))
  return { explanation: a.text, citationTitles: a.citationTitles, citationIds: a.citationIds, followups: a.followups, degraded: false }
}

/** 끝난 뒤의 질문 — 녹화 때 실제로 물은 것이면 그 답, 아니면 조사 결과에서 짠다. */
async function playChat(b: Bundle, { stages = [], history = [] }: ChatBody) {
  const question = history[history.length - 1]?.text.trim() ?? ""
  const composed = composeChat(question, stages)
  const rec = !composed && allowedChoices().includes(question) ? b.calls.chat?.[0] : undefined
  if (rec) {
    await pace(rec.ms)
    const said = rec.response as { followups?: string[] }
    return { ...said, followups: [...(said.followups ?? []).filter(answerable), ...DEFAULT_FOLLOWUPS] }
  }
  await wait(COMPOSE_MS)
  const a: ComposedAnswer = composed ?? { text: "이 질문의 답은 데모에 담겨 있지 않습니다. 아래 질문에는 답할 수 있습니다.", citationIds: [], citationTitles: [], followups: DEFAULT_FOLLOWUPS }
  return { answer: a.text, basis: [], citationTitles: a.citationTitles, citationIds: a.citationIds, followups: a.followups, grounded: !!composed, degraded: false }
}

/** 이 자료의 카드 본문. 녹화가 없으면 빈 글이고, 그때 화면은 조사가 남긴 사실 본문을 그대로 쓴다. */
function cardFor(b: Bundle, f: Finding, stage: Stage): string {
  const rec = b.calls["source-card"]?.find((c) => c.key === (f.url || f.name))
  const card = rec?.response as { markdown?: string; degraded?: boolean } | undefined
  return card?.markdown && !card.degraded ? fitCard(card.markdown, f, stage) : ""
}

/**
 * 녹화된 응답 하나를 돌려준다. 네트워크를 타지 않는다.
 * 못 찾으면 그 엔드포인트의 첫 응답으로 떨어지고, 그것도 없으면 사람이 읽을 오류를 던진다.
 */
export async function playback<T>(path: string, body: unknown): Promise<T> {
  if (!bundle) throw new Error("데모에서는 첫 화면의 예시 가운데 하나를 골라 주세요.")

  const endpoint = endpointOf(path)
  if (endpoint === "explain") return (await playExplain(bundle, body as ExplainBody)) as T
  if (endpoint === "chat") return (await playChat(bundle, body as ChatBody)) as T
  if (endpoint === "source-card") {
    /* 자료 카드는 **아무거나 돌려주면 안 된다** — 녹화가 없는데 다른 응답을 주면 A 문서 자리에 B 문서 요약이 굳는다
       (M18 2026-09-20 리뷰 지적 B1). `degraded` 로 돌려주면 화면이 원래 사실 본문을 그대로 둔다(`lib/api.ts` 의 계약). */
    const { finding, stage } = body as { finding: Finding; stage: Stage }
    await wait(MIN_MS)
    const markdown = cardFor(bundle, finding, stage)
    return { markdown, degraded: !markdown } as T
  }
  const calls = bundle.calls[endpoint]
  if (!calls?.length) throw new Error("이 동작은 데모에 담겨 있지 않습니다. 첫 화면의 예시로 돌아가 주세요.")

  const key = keyOf(endpoint, body)
  let hit = key != null ? calls.find((c) => c.key === key) : undefined
  if (!hit) {
    const n = cursor[endpoint] ?? 0
    hit = calls[Math.min(n, calls.length - 1)]
    cursor[endpoint] = n + 1
  }

  await pace(hit.ms)
  return hit.response as T
}
