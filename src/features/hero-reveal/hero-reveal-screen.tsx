"use client";

import { PixelButton } from "@/components/ui/pixel-button";
import { PixelFrame } from "@/components/ui/pixel-frame";
import { getHeroById } from "@/data";
import { useGameStore } from "@/stores/game-store";

export function HeroRevealScreen() {
  const reveal = useGameStore((state) => state.save.pendingHeroReveal);
  const acknowledge = useGameStore((state) => state.acknowledgeHeroReveal);
  const hero = reveal === undefined ? undefined : getHeroById(reveal.heroId);

  return (
    <main className="hero-reveal-screen" aria-labelledby="hero-reveal-title">
      <div className="reveal-rays" aria-hidden="true" />
      <PixelFrame className="hero-reveal-card">
        <p>보스 최초 클리어 확정 등용</p>
        <div className={`reveal-portrait hero-medallion-${hero?.id ?? "unknown"}`} aria-hidden="true">
          <i />
          <b>{hero?.name.slice(0, 1) ?? "將"}</b>
        </div>
        <span>전설 장수 · {hero?.faction === "qun" ? "군웅" : "촉"}</span>
        <h1 id="hero-reveal-title">{hero?.name ?? "새 장수"}</h1>
        <strong>새로운 장수가 주군의 뜻에 따릅니다</strong>
        <p>{hero?.name ?? "장수"}이(가) 1성으로 합류했으며 선술집 등용 목록에도 추가되었습니다.</p>
        <PixelButton variant="primary" fullWidth onClick={acknowledge}>
          장수 확인
        </PixelButton>
      </PixelFrame>
    </main>
  );
}
