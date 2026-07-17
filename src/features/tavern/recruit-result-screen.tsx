"use client";

import { useEffect, useMemo, useState } from "react";
import { PixelButton } from "@/components/ui/pixel-button";
import { PixelFrame } from "@/components/ui/pixel-frame";
import { getEquipmentById, getHeroById } from "@/data";
import {
  getRecruitmentPaymentOptions,
  type RecruitmentCount,
  type RecruitmentFailureReason,
} from "@/services/recruitment-service";
import { useGameStore } from "@/stores/game-store";
import type { Rarity, RecruitmentHistoryEntry } from "@/types";

const REVEAL_INTERVAL_MS = 420;

const RARITY_LABELS: Readonly<Record<Rarity, string>> = {
  common: "일반",
  advanced: "고급",
  rare: "희귀",
  epic: "영웅",
  legendary: "전설",
};

const GUARANTEE_LABELS: Readonly<
  Record<Exclude<RecruitmentHistoryEntry["guarantee"], "none">, string>
> = {
  rare: "희귀 이상 보장",
  legendary: "전설 보장",
  featured: "픽업 확정",
};

const FAILURE_MESSAGES: Readonly<Record<RecruitmentFailureReason, string>> = {
  "unknown-banner": "등용 정보를 찾을 수 없습니다.",
  "invalid-count": "지원하지 않는 등용 횟수입니다.",
  "insufficient-tickets": "등용권이 부족합니다.",
  "insufficient-jade": "옥패가 부족합니다.",
  "inventory-full": "무구 보관함이 가득 찼습니다. 공간을 확보해 주세요.",
  "invalid-pool": "현재 등용 가능한 장수 또는 무구가 없습니다.",
};

const NUMBER_FORMATTER = new Intl.NumberFormat("ko-KR");

function getResultName(result: RecruitmentHistoryEntry): string {
  if (result.kind === "hero") {
    return getHeroById(result.definitionId)?.name ?? `장수 (${result.definitionId})`;
  }
  return getEquipmentById(result.definitionId)?.name ?? `무구 (${result.definitionId})`;
}

interface RevealState {
  batchKey: string;
  count: number;
}

function ResultCard({
  result,
  equipmentLocked,
  onToggleEquipmentLock,
}: {
  result: RecruitmentHistoryEntry;
  equipmentLocked: boolean;
  onToggleEquipmentLock: (result: RecruitmentHistoryEntry, nextLocked: boolean) => void;
}) {
  const name = getResultName(result);

  return (
    <article
      className={`recruit-result-card recruit-result-card-${result.rarity}`}
      aria-label={`${RARITY_LABELS[result.rarity]} ${result.kind === "hero" ? "장수" : "무구"} ${name}`}
    >
      <div className="recruit-result-art" aria-hidden="true">
        <span>{result.kind === "hero" ? "將" : "器"}</span>
      </div>

      <div className="recruit-result-card-heading">
        <span className={`recruit-rarity recruit-rarity-${result.rarity}`}>
          {RARITY_LABELS[result.rarity]}
        </span>
        <span>{result.kind === "hero" ? "장수" : "무구"}</span>
      </div>
      <h2>{name}</h2>

      <ul className="recruit-result-badges" aria-label={`${name} 획득 정보`}>
        {result.isNew ? <li className="recruit-badge-new">신규</li> : null}
        {result.convertedShards > 0 ? (
          <li className="recruit-badge-duplicate">
            중복 · 조각 +{NUMBER_FORMATTER.format(result.convertedShards)}
          </li>
        ) : null}
        {result.isFeatured ? <li className="recruit-badge-featured">픽업</li> : null}
        {result.guarantee !== "none" ? (
          <li className="recruit-badge-guarantee">
            {GUARANTEE_LABELS[result.guarantee]}
          </li>
        ) : null}
      </ul>

      {result.kind === "equipment" && result.equipmentUid !== undefined ? (
        <PixelButton
          className="recruit-result-lock"
          variant="ghost"
          aria-pressed={equipmentLocked}
          aria-label={`${name} ${equipmentLocked ? "잠금 해제" : "잠금"}`}
          onClick={() => onToggleEquipmentLock(result, !equipmentLocked)}
        >
          {equipmentLocked ? "🔒 잠금됨" : "🔓 잠금"}
        </PixelButton>
      ) : null}
    </article>
  );
}

export function RecruitResultScreen() {
  const results = useGameStore((state) => state.lastRecruitmentResults);
  const bannerIdFromStore = useGameStore((state) => state.lastRecruitmentBannerId);
  const save = useGameStore((state) => state.save);
  const setScreen = useGameStore((state) => state.setScreen);
  const setItemLocked = useGameStore((state) => state.setItemLocked);
  const recruit = useGameStore((state) => state.recruit);
  const [notice, setNotice] = useState<string | null>(null);
  const [inventoryFull, setInventoryFull] = useState(false);
  const [revealState, setRevealState] = useState<RevealState>({
    batchKey: "",
    count: 0,
  });

  const batchKey = results.map((result) => result.id).join("|");
  const motionDisabled =
    save.settings.skipRecruitAnimation || save.settings.reducedMotion;
  const revealedCount = motionDisabled
    ? results.length
    : revealState.batchKey === batchKey
      ? Math.min(revealState.count, results.length)
      : 0;
  const allRevealed = revealedCount >= results.length;
  const bannerId = bannerIdFromStore ?? results[0]?.bannerId ?? null;

  const lockedEquipmentUids = useMemo(
    () => new Set(save.equipment.filter((item) => item.locked).map((item) => item.uid)),
    [save.equipment],
  );

  useEffect(() => {
    if (motionDisabled || results.length === 0 || allRevealed) {
      return;
    }

    const timer = window.setTimeout(() => {
      setRevealState((current) => {
        const nextCount = current.batchKey === batchKey ? current.count + 1 : 1;
        return { batchKey, count: Math.min(results.length, nextCount) };
      });
    }, REVEAL_INTERVAL_MS);

    return () => window.clearTimeout(timer);
  }, [allRevealed, batchKey, motionDisabled, results.length]);

  function revealAll(): void {
    setRevealState({ batchKey, count: results.length });
  }

  function toggleEquipmentLock(
    result: RecruitmentHistoryEntry,
    nextLocked: boolean,
  ): void {
    if (result.equipmentUid === undefined) {
      return;
    }
    const changed = setItemLocked(result.equipmentUid, nextLocked);
    setNotice(
      changed
        ? `${getResultName(result)} ${nextLocked ? "잠금을 설정했습니다" : "잠금을 해제했습니다"}.`
        : "무구 잠금 상태를 변경하지 못했습니다.",
    );
  }

  function recruitAgain(count: RecruitmentCount): void {
    if (bannerId === null) {
      setNotice("다시 등용할 모집 정보를 찾을 수 없습니다.");
      return;
    }

    const quotes = getRecruitmentPaymentOptions(save, bannerId, count);
    const payment = quotes.find(
      (quote) => quote.payment === "tickets" && quote.available,
    ) ?? quotes.find((quote) => quote.payment === "jade" && quote.available);

    if (payment === undefined) {
      setInventoryFull(false);
      const ticketQuote = quotes.find((quote) => quote.payment === "tickets");
      const jadeQuote = quotes.find((quote) => quote.payment === "jade");
      const requirements = [
        ticketQuote === undefined ? null : `등용권 ${NUMBER_FORMATTER.format(ticketQuote.cost)}장`,
        jadeQuote === undefined ? null : `옥패 ${NUMBER_FORMATTER.format(jadeQuote.cost)}개`,
      ].filter((value): value is string => value !== null);
      setNotice(
        requirements.length > 0
          ? `재화가 부족합니다. ${requirements.join(" 또는 ")}가 필요합니다.`
          : "결제 정보를 불러오지 못했습니다.",
      );
      return;
    }

    const outcome = recruit(bannerId, count, payment.payment);
    setInventoryFull(!outcome.ok && outcome.reason === "inventory-full");
    setNotice(outcome.ok ? null : FAILURE_MESSAGES[outcome.reason]);
  }

  if (results.length === 0) {
    return (
      <main className="recruit-result-screen recruit-result-empty" aria-labelledby="recruit-result-title">
        <PixelFrame className="recruit-result-empty-card">
          <span className="recruit-result-empty-mark" aria-hidden="true">
            ?
          </span>
          <h1 id="recruit-result-title">등용 결과가 없습니다</h1>
          <p>새로운 인연을 맺으려면 선술집에서 등용을 진행해 주세요.</p>
          <div className="recruit-result-navigation">
            <PixelButton variant="secondary" onClick={() => setScreen("home")}>
              메인으로
            </PixelButton>
            <PixelButton variant="primary" onClick={() => setScreen("tavern")}>
              선술집으로
            </PixelButton>
          </div>
        </PixelFrame>
      </main>
    );
  }

  return (
    <main className="recruit-result-screen" aria-labelledby="recruit-result-title">
      <header className="recruit-result-header">
        <p>새로운 인연</p>
        <h1 id="recruit-result-title">등용 결과</h1>
        <p role="status" aria-live="polite">
          {revealedCount} / {results.length} 공개
        </p>
      </header>

      <ol className="recruit-result-grid" aria-label="등용 결과 목록">
        {results.map((result, index) => (
          <li key={result.id} className="recruit-result-slot">
            {index < revealedCount ? (
              <ResultCard
                result={result}
                equipmentLocked={
                  result.equipmentUid !== undefined &&
                  lockedEquipmentUids.has(result.equipmentUid)
                }
                onToggleEquipmentLock={toggleEquipmentLock}
              />
            ) : (
              <div className="recruit-result-card recruit-result-card-hidden" aria-hidden="true">
                <span>?</span>
              </div>
            )}
          </li>
        ))}
      </ol>

      {!allRevealed ? (
        <div className="recruit-result-skip">
          <PixelButton variant="primary" onClick={revealAll}>
            모두 공개
          </PixelButton>
        </div>
      ) : (
        <PixelFrame className="recruit-result-actions">
          <div className="recruit-result-repeat-actions" aria-label="다시 등용">
            <PixelButton variant="secondary" onClick={() => recruitAgain(1)}>
              다시 1회 등용
            </PixelButton>
            <PixelButton variant="primary" onClick={() => recruitAgain(10)}>
              다시 10회 등용
            </PixelButton>
          </div>
          <div className="recruit-result-navigation">
            <PixelButton variant="ghost" onClick={() => setScreen("home")}>
              메인으로
            </PixelButton>
            <PixelButton variant="secondary" onClick={() => setScreen("tavern")}>
              선술집으로
            </PixelButton>
          </div>
        </PixelFrame>
      )}

      {notice === null ? null : (
        <div className="recruit-result-notice" role="status" aria-live="polite">
          <p>{notice}</p>
          {inventoryFull && (
            <PixelButton variant="secondary" onClick={() => setScreen("equipment")}>
              무구 정리하기
            </PixelButton>
          )}
        </div>
      )}
    </main>
  );
}
