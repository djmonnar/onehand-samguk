"use client";

import { useState } from "react";
import { TopResourceBar, type TopBarAction } from "@/components/top-resource-bar";
import { NoticeModal } from "@/components/ui/notice-modal";
import { PixelFrame } from "@/components/ui/pixel-frame";
import { useGameStore } from "@/stores/game-store";
import { DebugPanel } from "@/features/debug/debug-panel";

interface Notice {
  title: string;
  description: string;
}

const PUBLIC_BASE_PATH = process.env.NEXT_PUBLIC_BASE_PATH ?? "";

const MENU_ITEMS = [
  { id: "heroes", label: "장수", glyph: "將" },
  { id: "equipment", label: "무구", glyph: "劍" },
  { id: "tavern", label: "선술집", glyph: "酒" },
  { id: "shop", label: "상점", glyph: "商" },
] as const;

const TOP_NOTICE: Record<TopBarAction, Notice> = {
  gold: {
    title: "금화",
    description: "전투와 임무에서 획득하며 장수·무구 성장에 사용합니다.",
  },
  jade: {
    title: "옥패",
    description: "최초 클리어와 업적으로 획득하며 선술집 등용에 사용합니다.",
  },
  stamina: {
    title: "체력",
    description: "챕터 원정 시작 시 체력 10을 사용합니다.",
  },
  mail: {
    title: "우편",
    description: "우편함은 추후 업데이트 예정입니다. 도착한 보상은 이후 이곳에서 확인할 수 있습니다.",
  },
  event: {
    title: "이벤트",
    description: "이벤트 전장은 추후 업데이트 예정입니다.",
  },
  attendance: {
    title: "출석",
    description: "출석 보상은 추후 업데이트 예정입니다.",
  },
  more: {
    title: "더보기",
    description: "설정과 고객지원 메뉴는 추후 업데이트 예정입니다.",
  },
};

function HeroIdleSprite({
  name,
  title,
}: {
  name: string;
  title: string;
}) {
  return (
    <figure
      className="hero-idle-sprite"
      role="img"
      aria-label={`${name}, ${title}`}
    >
      <span className="hero-idle-sprite__viewport" aria-hidden="true">
        <span
          className="hero-idle-sprite__sheet"
          style={{
            backgroundImage: `url("${PUBLIC_BASE_PATH}/assets/heroes/battle/guan-yu.png")`,
          }}
        />
      </span>
      <figcaption>
        <strong>{name}</strong>
        <small>{title}</small>
      </figcaption>
    </figure>
  );
}

export function HomeScreen() {
  const [notice, setNotice] = useState<Notice | null>(null);
  const save = useGameStore((state) => state.save);
  const setScreen = useGameStore((state) => state.setScreen);
  const activeRun = save.currentRun?.status === "active" ? save.currentRun : undefined;
  const clearedInChapter = save.clearedStageIds.filter((id) =>
    id.startsWith("chapter-1-stage-"),
  ).length;
  const completedStages = activeRun === undefined
    ? Math.min(10, clearedInChapter)
    : Math.max(0, activeRun.currentStageIndex - 1);

  const chapterCopy = activeRun !== undefined
    ? activeRun.phase === "boon"
      ? `${activeRun.currentStageIndex}전 승리 · 강화 선택 대기`
      : `${activeRun.currentStageIndex}/10 전투 준비 중`
    : clearedInChapter === 0
      ? "첫 원정을 시작하세요"
      : `${clearedInChapter}/10 정벌 완료`;

  return (
    <main className="home-screen" aria-label="한손삼국지 메인 화면">
      <TopResourceBar compact onAction={(action) => setNotice(TOP_NOTICE[action])} />

      <section className="home-stage" aria-labelledby="home-logo">
        <div className="home-sun" aria-hidden="true" />
        <div className="home-mountains" aria-hidden="true" />
        <header className="home-logo-lockup">
          <span>세 전선, 한 손의 지략</span>
          <h1 id="home-logo">한손<span>삼국지</span></h1>
          <i aria-hidden="true">義</i>
        </header>

        <div className="hero-lineup" aria-label="대표 장수">
          <HeroIdleSprite name="관우" title="충의의 칼날" />
        </div>

        <PixelFrame className="chapter-card">
          <div className="chapter-emblem" aria-hidden="true">黃</div>
          <div className="chapter-copy">
            <span>현재 챕터</span>
            <strong>1장 황건적의 난</strong>
            <small>{chapterCopy}</small>
            <div
              className="chapter-progress"
              role="progressbar"
              aria-label="챕터 진행도"
              aria-valuemin={0}
              aria-valuemax={10}
              aria-valuenow={completedStages}
            >
              <i style={{ width: `${completedStages * 10}%` }} />
            </div>
          </div>
          <button
            type="button"
            className="battle-start-button"
            onClick={() => setScreen(
              activeRun === undefined
                ? "formation"
                : activeRun.phase === "boon"
                  ? "boon"
                  : "battle",
            )}
            aria-label={activeRun === undefined ? "전투 시작을 위한 편성" : "진행 중인 원정 이어하기"}
          >
            <span>{activeRun === undefined ? "전투" : "원정"}</span>
            <strong>{activeRun === undefined ? "시작" : "이어하기"}</strong>
          </button>
        </PixelFrame>
      </section>

      <nav className="home-primary-dock" aria-label="주요 게임 메뉴">
        {MENU_ITEMS.map((item) => (
          <button
            type="button"
            key={item.id}
            onClick={() => setScreen(item.id)}
            aria-label={`${item.label} 메뉴`}
          >
            <span aria-hidden="true">{item.glyph}</span>
            <strong>{item.label}</strong>
          </button>
        ))}
      </nav>

      <NoticeModal
        open={notice !== null}
        title={notice?.title ?? "안내"}
        description={notice?.description ?? ""}
        onClose={() => setNotice(null)}
      />
      <DebugPanel />
    </main>
  );
}
