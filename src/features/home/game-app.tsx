"use client";

import { useEffect } from "react";
import { GameShell } from "@/components/game-shell/game-shell";
import { PixelFrame } from "@/components/ui/pixel-frame";
import { FirebaseAccountPanel } from "@/features/cloud/firebase-account-panel";
import { BattleScreen } from "@/features/battle/battle-screen";
import { BoonScreen } from "@/features/boon/boon-screen";
import { FormationScreen } from "@/features/formation";
import { HeroesScreen } from "@/features/heroes/heroes-screen";
import { EquipmentScreen } from "@/features/equipment/equipment-screen";
import { ResultScreen } from "@/features/result/result-screen";
import { HeroRevealScreen } from "@/features/hero-reveal/hero-reveal-screen";
import { ShopScreen } from "@/features/shop/shop-screen";
import { TavernScreen } from "@/features/tavern/tavern-screen";
import { RecruitResultScreen } from "@/features/tavern/recruit-result-screen";
import { useGameStore } from "@/stores/game-store";
import { HomeScreen } from "./home-screen";

export function GameApp() {
  const hydrate = useGameStore((state) => state.hydrate);
  const hydrated = useGameStore((state) => state.hydrated);
  const screen = useGameStore((state) => state.screen);
  const recoveryNotice = useGameStore((state) => state.saveRecoveryNotice);

  useEffect(() => {
    hydrate();
  }, [hydrate]);

  let content;
  if (!hydrated) {
    content = (
      <main className="foundation-screen" aria-labelledby="loading-title">
        <div className="foundation-sun" aria-hidden="true" />
        <PixelFrame className="foundation-card">
          <p className="eyebrow">의형제가 집결하는 중</p>
          <h1 id="loading-title" className="game-logo">
            한손<span>삼국지</span>
          </h1>
          <div className="loading-march" aria-label="저장 데이터 불러오는 중">
            <i />
            <i />
            <i />
          </div>
        </PixelFrame>
      </main>
    );
  } else if (screen === "formation") {
    content = <FormationScreen />;
  } else if (screen === "battle") {
    content = <BattleScreen />;
  } else if (screen === "result") {
    content = <ResultScreen />;
  } else if (screen === "boon") {
    content = <BoonScreen />;
  } else if (screen === "heroReveal") {
    content = <HeroRevealScreen />;
  } else if (screen === "heroes") {
    content = <HeroesScreen />;
  } else if (screen === "equipment") {
    content = <EquipmentScreen />;
  } else if (screen === "tavern") {
    content = <TavernScreen />;
  } else if (screen === "recruitResult") {
    content = <RecruitResultScreen />;
  } else if (screen === "shop") {
    content = <ShopScreen />;
  } else {
    content = <HomeScreen />;
  }

  return (
    <GameShell>
      {content}
      {hydrated && <FirebaseAccountPanel />}
      {recoveryNotice !== null && (
        <p className="save-recovery-notice" role="status">
          {recoveryNotice}
        </p>
      )}
    </GameShell>
  );
}
