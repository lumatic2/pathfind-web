/**
 * 데모의 머리 줄 (2026-12-26 사용자 선택 「완성된 패스부터」).
 * 예시 셋을 오가고, 완성된 패스와 처음부터 해 보기를 오간다. 한 일을 보관하지 않으므로 「새 패스」와 「목록」은 서지 않는다.
 */
import { Download, Play, SkipForward } from "lucide-react"
import type { DemoScenario } from "@/lib/demo-player"
import { cn } from "@/lib/utils"

/** 단추에 서는 짧은 이름. 없으면 녹화의 이름을 쓴다. */
const SHORT_NAME: Record<string, string> = { woodwork: "목공 클래스", lease: "전세 계약", indie: "앱 수익" }

type ExamplesProps = { examples: DemoScenario[]; activeId: string | null; onPick: (id: string) => void }

/** 예시 고르기. 좁은 화면(`row`)에서는 머리 줄 아래에 따로 서고, 바로 밑의 칸 고르기와 헷갈리지 않게 테두리 모양이 된다. */
export function DemoExamples({ examples, activeId, onPick, row = false }: ExamplesProps & { row?: boolean }) {
  return (
    <div role="group" aria-label="예시 고르기" data-demo-examples className={cn("flex shrink-0 items-center", row ? "gap-2 px-4 pb-3" : "gap-3")}>
      <span aria-hidden className="text-sm text-muted-foreground">예시</span>
      <div className={cn("flex items-center", row ? "gap-2" : "gap-1 rounded-full bg-foreground/5 p-1")}>
        {examples.map((e) => {
          const active = e.id === activeId
          return (
            <button
              key={e.id}
              type="button"
              aria-pressed={active}
              title={e.label}
              onClick={() => onPick(e.id)}
              className={cn(
                "whitespace-nowrap rounded-full text-sm outline-none ring-ring focus-visible:ring-2",
                row ? "h-10 border px-3" : "h-8 px-4",
                active ? "bg-card font-medium text-foreground" : "text-muted-foreground hover:text-foreground",
                row && (active ? "border-foreground" : "border-foreground/15"),
              )}
            >
              {SHORT_NAME[e.id] ?? e.label}
            </button>
          )
        })}
      </div>
    </div>
  )
}

export function DemoTopbar({ title, narrow, replaying, ready, onReplay, onFinish, onPath, ...examples }: ExamplesProps & {
  /** 화면에는 마인드맵 칸이 보여 준다 — 여기서는 화면 낭독기에게만 들린다 */
  title: string
  narrow: boolean
  /** 처음부터 해 보는 중인가 */
  replaying: boolean
  /** 끝난 패스가 서 있나 — PATH.md 는 그때만 받을 수 있다 */
  ready: boolean
  onReplay: () => void
  onFinish: () => void
  onPath: () => void
}) {
  return (
    <div className="flex w-full items-center gap-4 px-4">
      <h1 className="sr-only">{title}</h1>
      {/* 랜딩에서 넘어온 사람이 같은 자리에서 같은 로고를 만난다 — 크롬은 이 요소를 이어서 움직인다
          (`[data-app-logo]` ↔ 랜딩 `.nav__logo`, 이름 `pathfinder-logo`). 누르면 랜딩으로 돌아간다. */}
      <a href="/" aria-label="Pathfinder 홈" data-app-logo className="flex shrink-0 items-center gap-2">
        <img src="/pathfinder-mark.png" alt="" aria-hidden className="h-7 w-auto" />
        <img src="/pathfinder-wordmark.png" alt="Pathfinder" className="h-4 w-auto max-md:hidden" />
      </a>
      {!narrow && <DemoExamples {...examples} />}
      <div className="ml-auto flex shrink-0 items-center gap-3 max-md:gap-2">
        <button
          type="button"
          data-demo-replay={replaying ? "finish" : "start"}
          disabled={!examples.activeId}
          // 두 일이 같은 자리에 번갈아 선다 — 두 번 눌러도 시작하자마자 끝나 버리지 않게 이어 눌린 것은 흘린다.
          onClick={(e) => {
            if (e.detail < 2) (replaying ? onFinish : onReplay)()
          }}
          className="inline-flex h-8 items-center gap-1.5 whitespace-nowrap rounded-full border border-border pl-2 pr-3 text-sm font-medium outline-none ring-ring ring-offset-2 ring-offset-background enabled:hover:bg-foreground/8 focus-visible:ring-2 disabled:opacity-50 max-md:h-10 max-md:pl-3 max-md:pr-4 [&>svg]:size-4"
        >
          {replaying ? <SkipForward aria-hidden /> : <Play aria-hidden />}
          {replaying ? "결과 바로 보기" : "처음부터 해 보기"}
        </button>
        {/* 폰에서도 이름을 보인다 — 그림만 있으면 지도 구석의 이미지 받기 단추와 똑같아 무엇을 받는지 알 수 없다. 자리가 정말 없을 때만 접는다. */}
        <button
          type="button"
          onClick={onPath}
          disabled={!ready}
          className="inline-flex h-8 items-center gap-1.5 whitespace-nowrap rounded-full bg-primary pl-3 pr-4 text-sm text-primary-foreground outline-none ring-ring ring-offset-2 ring-offset-background hover:bg-primary/90 focus-visible:ring-2 active:scale-[0.98] motion-safe:transition-[background-color,transform] disabled:pointer-events-none disabled:opacity-40 max-md:h-10 max-[350px]:w-10 max-[350px]:justify-center max-[350px]:px-0 [&>svg]:size-4"
        >
          <Download aria-hidden />
          <span className="max-[350px]:sr-only">PATH.md</span>
        </button>
      </div>
    </div>
  )
}
