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

const MENU_ITEMS = [
  { id: "heroes", label: "장수", glyph: "將", phase: "5단계 장수 성장" },
  { id: "equipment", label: "무구", glyph: "劍", phase: "5단계 무구 성장" },
  { id: "tavern", label: "선술집", glyph: "酒", phase: "6단계 선술집" },
  { id: "shop", label: "상점", glyph: "商", phase: "7단계 상점" },
  { id: "codex", label: "도감", glyph: "冊" },
  { id: "upgrade", label: "강화", glyph: "鍛", phase: "5단계 성장" },
  { id: "guild", label: "군단", glyph: "軍" },
  { id: "arena", label: "연무장", glyph: "武" },
  { id: "mission", label: "임무", glyph: "令" },
  { id: "ranking", label: "순위", glyph: "冠" },
] as const;

const BOTTOM_NAV = [
  { id: "citadel", label: "성지", glyph: "城" },
  { id: "battlefield", label: "전장", glyph: "⚔" },
  { id: "main", label: "메인", glyph: "漢" },
  { id: "bag", label: "가방", glyph: "囊" },
  { id: "strategy", label: "전략", glyph: "策" },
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

function HeroStandee({
  name,
  title,
  variant,
}: {
  name: string;
  title: string;
  variant: "liu" | "guan" | "zhang";
}) {
  return (
    <div className={`hero-standee hero-standee-${variant}`} aria-label={`${name}, ${title}`}>
      <span className="standee-weapon" aria-hidden="true" />
      <span className="standee-head" aria-hidden="true">
        <i />
      </span>
      <span className="standee-body" aria-hidden="true" />
      <strong>{name}</strong>
      <small>{title}</small>
    </div>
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

  const openMenuNotice = (item: (typeof MENU_ITEMS)[number]) => {
    if (
      item.id === "heroes" ||
      item.id === "equipment" ||
      item.id === "tavern" ||
      item.id === "shop"
    ) {
      setScreen(item.id);
      return;
    }
    setNotice({
      title: item.label,
      description: "phase" in item
        ? `${item.phase}에서 실제 기능으로 열립니다. 이번 수직 슬라이스에서는 후속 단계 안내만 제공합니다.`
        : `${item.label} 콘텐츠는 추후 업데이트 예정입니다.`,
    });
  };

  return (
    <main className="home-screen" aria-label="한손삼국지 메인 화면">
      <TopResourceBar onAction={(action) => setNotice(TOP_NOTICE[action])} />

      <section className="home-stage" aria-labelledby="home-logo">
        <div className="home-sun" aria-hidden="true" />
        <div className="home-mountains" aria-hidden="true" />
        <header className="home-logo-lockup">
          <span>세 전선, 한 손의 지략</span>
          <h1 id="home-logo">한손<span>삼국지</span></h1>
          <i aria-hidden="true">義</i>
        </header>

        <div className="hero-lineup">
          <HeroStandee name="관우" title="충의의 칼날" variant="guan" />
          <HeroStandee name="유비" title="인덕의 주군" variant="liu" />
          <HeroStandee name="장비" title="호걸의 포효" variant="zhang" />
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

      <nav className="home-menu-grid" aria-label="주요 게임 메뉴">
        {MENU_ITEMS.map((item) => (
          <button
            type="button"
            key={item.id}
            onClick={() => openMenuNotice(item)}
            aria-label={`${item.label} 메뉴`}
          >
            <span aria-hidden="true">{item.glyph}</span>
            <strong>{item.label}</strong>
            {(item.id === "heroes" || item.id === "mission") && (
              <i className="alert-dot" aria-hidden="true" />
            )}
          </button>
        ))}
      </nav>

      <nav className="bottom-navigation" aria-label="하단 내비게이션">
        {BOTTOM_NAV.map((item) => (
          <button
            type="button"
            key={item.id}
            aria-current={item.id === "main" ? "page" : undefined}
            onClick={() => {
              if (item.id === "battlefield") {
                setScreen("formation");
              } else if (item.id === "bag") {
                setScreen("equipment");
              } else if (item.id !== "main") {
                setNotice({
                  title: item.label,
                  description: `${item.label} 화면은 추후 업데이트 예정입니다.`,
                });
              }
            }}
          >
            <span aria-hidden="true">{item.glyph}</span>
            <small>{item.label}</small>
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
