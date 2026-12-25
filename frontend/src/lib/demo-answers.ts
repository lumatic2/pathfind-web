/**
 * 녹화에 없는 답을 **녹화한 조사 결과에서** 골라 짜는 자리 (2026-12-26).
 *
 * 왜: 녹화에 담긴 마디 설명은 세 벌을 합쳐 여섯 개, 끝난 뒤의 대화는 둘뿐이다. 그래서 마인드맵을 누르면 대부분
 * 「담겨 있지 않습니다」가 나오고 끝난 뒤의 질문도 막혀 있었다. 새로 녹화하려면 AI 키가 필요한데 이 사이트는 키 없이 간다.
 * 그래서 화면에 이미 서 있는 조사 결과(단계 설명·찾은 자료·할 일·자료 카드)에서 해당하는 대목을 골라 옮긴다.
 *
 * ⚠ 자료에 없는 말은 보태지 않는다 — 여기서 새로 쓰는 것은 이음말뿐이다.
 * ⚠ 할 일과 메모에 든 `[n]` 은 모델이 본 순서라 자료 목록의 순서와 어긋난다. 떼고, 번호는 여기서 새로 단다.
 */
import { stripMarks } from "@/state/derive"
import type { Finding, OutlineTopic, Stage, Todo } from "@/state/types"

/** 조사가 끝난 뒤 언제나 답할 수 있는 질문. 화면의 기본 칩도 여기서 가져간다. */
export const ASK_FIRST = "이 패스에서 먼저 할 일은?"
export const ASK_MAKE = "직접 만들 것만 순서대로 정리해 줘"
export const ASK_BRING = "가져다 쓸 자료만 모아 줘"
export const GET_PATH = "PATH.md 내려받기"
/** 조사를 막 마쳤을 때의 칩 셋 (4차 step-6, 사용자 확정 H6′ 「이후 대화할 때도 선택지 버튼들은 항상 나와야 함」). */
export const DEFAULT_FOLLOWUPS = [ASK_FIRST, ASK_MAKE, GET_PATH]
/** 단계 안의 할 일에는 차례가 녹화돼 있지 않다 — 「먼저」를 묻지도, 위에서부터 하라고 말하지도 않는다. */
const askStageTodo = (no: number) => `${no}단계에서 할 일은?`
const askStageBring = (no: number) => `${no}단계에서 가져다 쓸 자료는?`
const STAGE_TODO = /^(\d+)단계에서 할 일은\?$/
const STAGE_BRING = /^(\d+)단계에서 가져다 쓸 자료는\?$/

export type ComposedAnswer = { text: string; citationIds: string[]; citationTitles: string[]; followups: string[] }

/** 이 질문에 조사 결과로 답할 수 있나 — 답할 수 없는 칩은 화면이 아예 세우지 않는다. */
export function canCompose(question: string): boolean {
  return [ASK_FIRST, ASK_MAKE, ASK_BRING].includes(question) || STAGE_TODO.test(question) || STAGE_BRING.test(question)
}

const BRING_OWNER = "가져다 씀"
const isBring = (t: Todo) => t.owner === BRING_OWNER

/** 모델이 적은 글을 한 줄로 고른다 — 자료 번호(`[3]`)와 깨진 그림 글자(`??`)를 떼고 빈칸을 하나로 모은다. */
const tidy = (v: unknown): string =>
  stripMarks(String(v ?? ""))
    .replace(/\?{2,}/g, " ")
    .replace(/\s+/g, " ")
    .replace(/ ([.,])/g, "$1")
    .trim()

/** 긴 근거 글을 낱말 사이에서 자른다. */
const clip = (t: string, max: number): string => {
  if (t.length <= max) return t
  const space = t.lastIndexOf(" ", max)
  return `${t.slice(0, space > max / 2 ? space : max).replace(/[\s.,·]+$/, "")}…`
}

/** 본문에 단 번호와 그 번호가 여는 자료를 같이 모은다 — 나온 차례대로 1부터, 같은 자료는 같은 번호다. */
function citations() {
  const ids: string[] = []
  const titles: string[] = []
  const cite = (stage: Stage, i: number): string => {
    const id = `stage-${stage.no}-finding-${i}` // `derive.findingToSourceDoc` 과 같은 규약
    if (!ids.includes(id)) {
      ids.push(id)
      titles.push(tidy(stage.findings?.[i]?.name))
    }
    return `[${ids.indexOf(id) + 1}]`
  }
  return { ids, titles, cite }
}
type Cite = ReturnType<typeof citations>["cite"]

/** 자료 차례 — 근거 등급이 높은 것부터(E1 법령·통계 → E5 커뮤니티), 같으면 찾은 순서. */
const strongest = (stage: Stage): number[] =>
  (stage.findings ?? [])
    .map((f, i) => ({ i, grade: f.grade ?? "E9" }))
    .sort((a, b) => a.grade.localeCompare(b.grade) || a.i - b.i)
    .map((x) => x.i)

const sourceLine = (cite: Cite, stage: Stage, i: number): string => {
  const f = stage.findings![i]
  const note = tidy(f.note)
  return `- **${tidy(f.name)}**${note ? `: ${note}` : ""} ${cite(stage, i)}`
}
const todoLine = (t: Todo): string => {
  const note = tidy(t.note)
  return `- **${tidy(t.task)}**${note ? `: ${note}` : ""}`
}
const numbered = (todos: Todo[]): string => todos.map((t, i) => todoLine(t).replace(/^-/, `${i + 1}.`)).join("\n")
const block = (title: string, lines: string[]): string => (lines.length ? `**${title}**\n${lines.join("\n")}` : "")
const paragraphs = (parts: string[]): string => parts.filter(Boolean).join("\n\n")

/** 단계 — 무엇을 정하는 자리인지, 있는 것과 만들 것이 무엇인지. 왜 그렇게 갈랐는지는 조사 줄에 이미 서 있어 되풀이하지 않는다. */
function aboutStage(cite: Cite, stage: Stage): string {
  const order = strongest(stage)
  const shown = order.slice(0, 3)
  const todos = stage.todos ?? []
  const bring = [...shown.map((i) => sourceLine(cite, stage, i)), ...todos.filter(isBring).map((t) => `- ${tidy(t.task)}`)]
  return paragraphs([
    `**${stage.no}. ${tidy(stage.title)}** 단계입니다. ${tidy(stage.desc)}`,
    block("가져다 쓸 것", bring) || "이 단계에서 바로 가져다 쓸 것은 찾지 못했습니다.",
    order.length > shown.length ? `자료 ${order.length - shown.length}건은 조사 결과에 더 있습니다.` : "",
    block("직접 만들 것", todos.filter((t) => !isBring(t)).map((t) => `- ${tidy(t.task)}`)),
  ])
}

/** 소주제 — 묶인 항목을 있는 것과 만들 것으로 갈라 적는다. 마디 번호는 `derive.outlineChildren` 의 규약(`-t0`, `-t0-t1`)이다. */
function aboutTopic(cite: Cite, stage: Stage, outline: OutlineTopic[], path: number[], label: string): string {
  let topic: OutlineTopic | undefined
  let level: OutlineTopic[] | undefined = outline
  for (const i of path) {
    topic = level?.[i]
    level = topic?.topics
  }
  const flat = (t: OutlineTopic): string[] => [...(t.items ?? []), ...(t.topics ?? []).flatMap(flat)]
  const refs = topic ? flat(topic) : []
  const at = (kind: string) => refs.filter((r) => r.startsWith(`${kind}-`)).map((r) => Number(r.slice(kind.length + 1)))
  const found = at("finding").filter((i) => stage.findings?.[i])
  const todos = at("todo").map((i) => stage.todos?.[i]).filter((t): t is Todo => !!t)
  const bring = [...found.map((i) => sourceLine(cite, stage, i)), ...todos.filter(isBring).map(todoLine)]
  const make = todos.filter((t) => !isBring(t)).map(todoLine)
  const count = [bring.length ? `가져다 쓸 것 ${bring.length}개` : "", make.length ? `직접 만들 것 ${make.length}개` : ""].filter(Boolean).join("와 ")
  const title = tidy(topic?.title ?? label)
  return paragraphs([
    count ? `「${title}」에는 ${count}가 묶여 있습니다.` : `「${title}」에 묶인 항목이 없습니다.`,
    block("가져다 쓸 것", bring),
    block("직접 만들 것", make),
  ])
}

/** 자료 카드를 절로 나눈다 — `## 제목` 아래 글. */
function sections(card: string): Map<string, string> {
  const out = new Map<string, string>()
  for (const part of card.split(/\n(?=## )/)) {
    const m = /^## (.+)\n([\s\S]*)$/.exec(part)
    if (m) out.set(m[1].trim(), m[2].trim())
  }
  return out
}
const bullets = (body: string | undefined): string[] =>
  (body ?? "")
    .split("\n")
    .map((l) => l.replace(/^\s*[-*]\s+/, "").trim())
    .filter(Boolean)

const SECTION_WHAT = "무엇인가"
const SECTION_USE = "이 패스에서 어떻게 쓰나"
const SECTION_AVOID = "이럴 땐 피한다"
const SECTION_RELATED = "관련"

/** 자료 하나 — 녹화한 카드가 있으면 그 요점을, 없으면 조사가 남긴 메모와 근거를 옮긴다. */
function aboutFinding(cite: Cite, stage: Stage, i: number, card: string): string {
  const f = stage.findings![i]
  const mark = cite(stage, i)
  const open = "번호를 누르면 이 자료의 정리와 원문 주소가 열립니다."
  const part = sections(card)
  const what = part.get(SECTION_WHAT)
  if (what) {
    return paragraphs([
      `${what.replace(/\s+/g, " ").trim()} ${mark}`,
      block("이 패스에서 쓰는 곳", bullets(part.get(SECTION_USE)).slice(0, 3).map((b) => `- ${b}`)),
      block("맞지 않는 경우", bullets(part.get(SECTION_AVOID)).slice(0, 2).map((b) => `- ${b}`)),
      open,
    ])
  }
  const evidence = clip(tidy(f.evidence).replace(/^[#\s]+/, ""), 160)
  return paragraphs([`${tidy(f.kind) || "참고 자료"}입니다. ${tidy(f.note)} ${mark}`, block("자료에서 본 대목", evidence ? [`- ${evidence}`] : []), open])
}

/** 이 할 일과 같이 볼 자료 — 할 일에 이름이 나온 것, 같은 소주제에 묶인 것, 근거 등급이 높은 것 순으로 둘. */
function sourcesFor(stage: Stage, todoAt: number, outline: OutlineTopic[]): number[] {
  const findings = stage.findings ?? []
  const todo = stage.todos![todoAt]
  const text = `${tidy(todo.task)} ${tidy(todo.note)}`
  const named = findings.flatMap((f, i) => {
    const head = tidy(f.name).split(/[\s:(—-]/)[0]
    return head.length >= 3 && text.includes(head) ? [i] : []
  })
  const group = outline.find((t) => t.items?.includes(`todo-${todoAt}`))
  const together = (group?.items ?? []).filter((r) => r.startsWith("finding-")).map((r) => Number(r.slice("finding-".length)))
  return [...new Set([...named, ...together, ...strongest(stage)])].filter((i) => findings[i]).slice(0, 2)
}

function aboutTodo(cite: Cite, stage: Stage, i: number, outline: OutlineTopic[]): string {
  const t = stage.todos![i]
  return paragraphs([
    `${isBring(t) ? "이미 있는 것을 가져다 쓰면 되는 일입니다." : "직접 해야 하는 일입니다."} ${tidy(t.note)}`.trim(),
    block(
      "같이 볼 자료",
      sourcesFor(stage, i, outline).map((k) => sourceLine(cite, stage, k)),
    ),
  ])
}

/**
 * 마인드맵 마디 설명. 마디 id 규약은 `derive.stageToNode` 가 정한다 —
 * `s2` 단계 · `s2-t0` 소주제 · `s2-finding-1` 자료 · `s2-todo-0` 할 일.
 */
export function composeExplain(node: { id: string; label: string }, stage: Stage, outline: OutlineTopic[], cardOf: (f: Finding) => string): ComposedAnswer {
  const { ids, titles, cite } = citations()
  const no = stage.no
  const rest = node.id.replace(/^s\d+-?/, "")
  const item = /^(finding|todo)-(\d+)$/.exec(rest)
  const at = item ? Number(item[2]) : -1
  let text: string
  let followups: string[]
  if (item?.[1] === "finding" && stage.findings?.[at]) {
    text = aboutFinding(cite, stage, at, cardOf(stage.findings[at]))
    followups = [askStageTodo(no), ASK_BRING]
  } else if (item?.[1] === "todo" && stage.todos?.[at]) {
    text = aboutTodo(cite, stage, at, outline)
    followups = [askStageBring(no), ASK_MAKE]
  } else if (/^t\d/.test(rest)) {
    text = aboutTopic(cite, stage, outline, rest.split("-").map((x) => Number(x.slice(1))), node.label)
    followups = stageFollowups(no)
  } else {
    text = aboutStage(cite, stage)
    followups = stageFollowups(no)
  }
  return { text, citationIds: ids, citationTitles: titles, followups: [...followups, GET_PATH] }
}

/** 단계 설명 뒤에 이어 물을 것 — 녹화한 설명 뒤에도 같은 질문을 세운다(녹화가 낸 질문은 답이 없다). */
export const stageFollowups = (no: number): string[] => [askStageTodo(no), askStageBring(no)]

/** 끝난 뒤의 질문에 답한다. 답할 수 없는 질문이면 `null`. */
export function composeChat(question: string, stages: Stage[]): ComposedAnswer | null {
  const { ids, titles, cite } = citations()
  const done = (text: string, followups: string[]): ComposedAnswer => ({ text, citationIds: ids, citationTitles: titles, followups: [...followups, GET_PATH] })
  if (!stages.length) return null

  if (question === ASK_FIRST) {
    const s = stages[0]
    return done(
      paragraphs([
        `${s.no}단계 「${tidy(s.title)}」부터 시작하면 됩니다. ${tidy(s.desc)}`,
        numbered(s.todos ?? []),
        block("먼저 볼 자료", strongest(s).slice(0, 2).map((i) => sourceLine(cite, s, i))),
      ]),
      [ASK_MAKE, askStageBring(s.no)],
    )
  }

  if (question === ASK_MAKE) {
    const make = stages.map((s) => ({ s, todos: (s.todos ?? []).filter((t) => !isBring(t)) })).filter((x) => x.todos.length)
    const total = make.reduce((n, x) => n + x.todos.length, 0)
    return done(
      paragraphs([
        `직접 만들 것은 모두 ${total}가지입니다. 단계 순서대로 적었습니다.`,
        ...make.map(({ s, todos }) => block(`${s.no}단계 · ${tidy(s.title)}`, todos.map((t) => `- ${tidy(t.task)}`))),
      ]),
      [ASK_BRING, ASK_FIRST],
    )
  }

  if (question === ASK_BRING) {
    const total = stages.reduce((n, s) => n + (s.findings?.length ?? 0), 0)
    const picks = stages.flatMap((s) => {
      const i = strongest(s)[0]
      return i === undefined ? [] : [block(`${s.no}단계 · ${tidy(s.title)}`, [sourceLine(cite, s, i)])]
    })
    return done(paragraphs([`찾은 자료는 모두 ${total}건입니다. 단계마다 먼저 볼 것을 하나씩 골랐습니다.`, ...picks, "나머지는 조사 결과에 단계별로 모여 있습니다."]), [ASK_MAKE, ASK_FIRST])
  }

  const todo = STAGE_TODO.exec(question)
  const bring = STAGE_BRING.exec(question)
  const no = Number(todo?.[1] ?? bring?.[1])
  const s = stages.find((x) => x.no === no)
  if (!s) return null
  const next = stages.find((x) => x.no === no + 1)
  if (todo) {
    const todos = s.todos ?? []
    return done(paragraphs([`${no}단계 「${tidy(s.title)}」에서 할 일은 ${todos.length}가지입니다.`, numbered(todos)]), [askStageBring(no), next ? askStageTodo(next.no) : ASK_MAKE])
  }
  const lines = strongest(s).map((i) => sourceLine(cite, s, i))
  return done(
    paragraphs([lines.length ? `${no}단계에서 찾은 자료는 ${lines.length}건입니다. 근거가 단단한 것부터 적었습니다.` : `${no}단계에서는 바로 가져다 쓸 자료를 찾지 못했습니다.`, lines.join("\n")]),
    [askStageTodo(no), next ? askStageBring(next.no) : ASK_BRING],
  )
}

/**
 * 녹화한 자료 카드를 지금 연 자료에 맞춘다. 같은 주소의 자료가 여러 단계에 쓰이면 카드는 처음 쓰인 단계 것 하나만 녹화돼 있어,
 * 6단계 자료를 열었는데 안에는 「3단계」와 다른 제목이 적혀 있었다. 제목과 단계를 바로잡고, 다른 단계를 두고 쓴 절은 이 자료의 메모로 바꾼다.
 */
export function fitCard(card: string, f: Finding, stage: Stage): string {
  const renamed = card.replace(/^# .*$/m, () => `# ${tidy(f.name)}`)
  const recordedNo = Number(/\*\*단계\*\* — (\d+)\./.exec(card)?.[1])
  if (!recordedNo || recordedNo === stage.no) return renamed
  const note = tidy(f.note)
  return renamed
    .replace(/\*\*단계\*\* — .*?(?= · \*\*|\n|$)/, () => `**단계** — ${stage.no}. ${tidy(stage.title)}`)
    .split(/\n(?=## )/)
    .flatMap((part) => {
      if (part.startsWith(`## ${SECTION_RELATED}`)) return []
      if (part.startsWith(`## ${SECTION_USE}`)) return note ? [`## ${SECTION_USE}\n- ${note}\n`] : []
      return [part]
    })
    .join("\n")
}
