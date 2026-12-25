/**
 * 녹화 한 벌을 **조사가 끝난 세션**으로 바로 세운다 — 앱을 열면 인터뷰와 조사를 기다리지 않고 완성된 패스부터 보인다(2026-12-26).
 * 자료는 재생과 같은 녹화에서 오고, 단계를 채우는 규칙은 `flow.runStage` 와 같다. 새로 쓰는 것은 첫 안내 글뿐이다.
 */
import { ASK_FIRST, ASK_MAKE } from "@/lib/demo-answers"
import { activeScenario, allowedChoices, recorded, recordedCard } from "@/lib/demo-player"
import { groundStageCitations, itemSplit, normalizeChoices, normalizeVerdict } from "@/state/derive"
import { INITIAL_SESSION, type BigPicture, type GrillResponse, type OutlineTopic, type Session, type Stage, type StageSlot } from "@/state/types"
import { CHANNEL_NAME } from "@/state/waiting-lines"

/** 몇 번째로 연 것인가 — 같은 예시를 다시 열어도 새 대화로 읽히게 말풍선 id 에 붙인다. */
let opened = 0

const COUNT_WORD: Record<number, string> = { 2: "두", 3: "세", 4: "네", 5: "다섯", 6: "여섯" }

/** 적은 말이 어떻게 이 결과가 됐는지 — 정한 것, 찾은 곳, 나눈 결과를 차례로 말한다. */
function story(answers: string[], stages: Stage[]): string {
  const found = new Set<string>(stages.flatMap((s) => (s.findings ?? []).map((f) => String(f.channel))))
  const places = Object.entries(CHANNEL_NAME).filter(([channel]) => found.has(channel)).map(([, name]) => name)
  const sum = stages.map(itemSplit).reduce((a, b) => ({ existing: a.existing + b.existing, need: a.need + b.need }))
  return [
    `${COUNT_WORD[answers.length] ?? answers.length} 가지를 여쭤보고 이렇게 정했습니다.`,
    answers.map((a) => `- ${a}`).join("\n"),
    `그다음 ${places.join(", ")}에서 자료를 찾아 **${stages.length}단계**로 나눴습니다. 이미 있어서 **가져다 쓸 것이 ${sum.existing}개**, **직접 만들 것이 ${sum.need}개**입니다.`,
    "마인드맵에서 궁금한 단계를 누르면 설명해 드립니다.",
  ].join("\n\n")
}

/** 지금 고른 녹화의 끝난 세션. 고른 녹화가 없으면 null. */
export function finishedSession(): Session | null {
  const scenario = activeScenario()
  const plan = (recorded("pathfind")[0]?.response as { bigPicture: BigPicture } | undefined)?.bigPicture
  if (!scenario?.opening || !plan) return null

  const byKey = <T,>(endpoint: string, key: number) => recorded(endpoint).find((c) => c.key === String(key))?.response as T | undefined
  const questions = recorded("grill").map((c) => c.response as GrillResponse)
  const picked = allowedChoices()
  const answers = questions.flatMap((q) => normalizeChoices(q.exampleButtons).map((c) => c.label).filter((label) => picked.includes(label)))

  const slots: StageSlot[] = plan.stages.map((base, i) => {
    const got = byKey<{ stage: Stage }>("stage", i)?.stage
    const raw: Stage = { ...base, ...got, verdict: normalizeVerdict(got?.verdict) }
    const { verdictLine, verdictReason } = groundStageCitations(raw)
    return { status: "done", stage: { ...raw, verdictLine, verdictReason }, outline: byKey<{ topics?: OutlineTopic[] }>("outline", base.no)?.topics }
  })
  const stages = slots.map((s) => s.stage)
  const cards = stages.flatMap((s) => (s.findings ?? []).map((f, i) => [`stage-${s.no}-finding-${i}`, recordedCard(f, s)] as const)).filter(([, card]) => card)
  const turn = `${scenario.id}-${++opened}`
  const path = recorded("handoff")[0]?.response as { handoffMarkdown: string; title: string } | undefined

  return {
    ...INITIAL_SESSION,
    phase: "ready",
    summary: questions[questions.length - 1]?.summary ?? "",
    bigPicture: plan,
    stages: slots,
    expandedIds: ["root"],
    sourceCards: Object.fromEntries(cards),
    exportState: { roadmapMarkdown: path?.handoffMarkdown ?? null, title: path?.title ?? null, busy: false },
    messages: [
      { id: `${turn}-said`, role: "user", text: scenario.opening },
      { id: `${turn}-story`, role: "assistant", kind: "chat", text: story(answers, stages), suggestions: [ASK_FIRST, ASK_MAKE] },
    ],
  }
}
