"use client";

import { useId, useState, type ReactNode } from "react";
import { BANNERS } from "@/data/banners";
import { getEquipmentById } from "@/data/equipment";
import { getHeroById } from "@/data/heroes";
import {
  getRecruitmentPaymentOptions,
  type RecruitmentCount,
  type RecruitmentFailureReason,
  type RecruitmentPayment,
} from "@/services/recruitment-service";
import { useGameStore } from "@/stores/game-store";
import type {
  BannerDefinition,
  Rarity,
  RarityRates,
  RecruitmentHistoryEntry,
} from "@/types";

const RARITY_LABELS: Readonly<Record<Rarity, string>> = {
  common: "일반",
  advanced: "고급",
  rare: "희귀",
  epic: "영웅",
  legendary: "전설",
};

const FAILURE_MESSAGES = {
  "unknown-banner": "선택한 배너를 찾을 수 없습니다.",
  "invalid-count": "올바르지 않은 모집 횟수입니다.",
  "insufficient-tickets": "등용권이 부족합니다. 옥패 결제를 선택해 주세요.",
  "insufficient-jade": "옥패가 부족합니다.",
  "inventory-full": "무구 보관함이 가득 찼습니다. 공간을 확보한 뒤 다시 시도해 주세요.",
  "invalid-pool": "현재 모집 가능한 장수 또는 무구가 없습니다.",
} as const;

function formatNumber(value: number): string {
  return new Intl.NumberFormat("ko-KR").format(value);
}

function formatRate(rate: number): string {
  return `${new Intl.NumberFormat("ko-KR", {
    maximumFractionDigits: 2,
  }).format(rate * 100)}%`;
}

function definitionName(entry: RecruitmentHistoryEntry): string {
  if (entry.kind === "hero") {
    return getHeroById(entry.definitionId)?.name ?? entry.definitionId;
  }
  return getEquipmentById(entry.definitionId)?.name ?? entry.definitionId;
}

function TavernDialog({
  title,
  onClose,
  children,
}: {
  title: string;
  onClose: () => void;
  children: ReactNode;
}) {
  const titleId = useId();

  return (
    <div className="tavern-modal-layer" role="presentation">
      <section
        className="tavern-modal"
        role="dialog"
        aria-modal="true"
        aria-labelledby={titleId}
      >
        <header className="tavern-modal-header">
          <h2 id={titleId}>{title}</h2>
          <button
            type="button"
            className="tavern-modal-close"
            onClick={onClose}
            aria-label={`${title} 닫기`}
          >
            ×
          </button>
        </header>
        {children}
      </section>
    </div>
  );
}

function FeaturedHero({ heroId }: { heroId: string }) {
  const hero = getHeroById(heroId);
  if (hero === undefined) {
    return null;
  }

  return (
    <article className={`tavern-feature-card rarity-${hero.rarity}`}>
      <div className="tavern-feature-sigil" aria-hidden="true">將</div>
      <div>
        <span className="tavern-feature-kind">픽업 장수</span>
        <h3>{hero.name}</h3>
        <p>
          {RARITY_LABELS[hero.rarity]} · {hero.role} · {hero.troopType}
        </p>
        <small>공격 {formatNumber(hero.baseStats.attack)} · 체력 {formatNumber(hero.baseStats.maxHp)}</small>
      </div>
    </article>
  );
}

function FeaturedEquipment({ equipmentId }: { equipmentId: string }) {
  const equipment = getEquipmentById(equipmentId);
  if (equipment === undefined) {
    return null;
  }

  return (
    <article className={`tavern-feature-card rarity-${equipment.rarity}`}>
      <div className="tavern-feature-sigil" aria-hidden="true">器</div>
      <div>
        <span className="tavern-feature-kind">픽업 무구</span>
        <h3>{equipment.name}</h3>
        <p>{RARITY_LABELS[equipment.rarity]} · {equipment.slot}</p>
        <small>{equipment.effects[0]?.description ?? "기본 능력치를 크게 높입니다."}</small>
      </div>
    </article>
  );
}

function PityProgress({
  label,
  current,
  limit,
}: {
  label: string;
  current: number;
  limit: number;
}) {
  const remaining = Math.max(1, limit - current);

  return (
    <div className="tavern-pity-row">
      <div className="tavern-pity-copy">
        <strong>{label}</strong>
        <span>{current}/{limit} · {remaining}회 이내 확정</span>
      </div>
      <div
        className="tavern-pity-bar"
        role="progressbar"
        aria-label={`${label} 진행도`}
        aria-valuemin={0}
        aria-valuemax={limit}
        aria-valuenow={Math.min(current, limit)}
      >
        <i style={{ width: `${Math.min(100, current / limit * 100)}%` }} />
      </div>
    </div>
  );
}

function RateTable({ title, rates }: { title: string; rates: RarityRates }) {
  return (
    <section className="tavern-rate-group" aria-label={title}>
      <h3>{title}</h3>
      <dl>
        {(["legendary", "epic", "rare", "advanced", "common"] as const).map((rarity) => (
          <div key={rarity} className={`rarity-${rarity}`}>
            <dt>{RARITY_LABELS[rarity]}</dt>
            <dd>{formatRate(rates[rarity])}</dd>
          </div>
        ))}
      </dl>
    </section>
  );
}

function ProbabilityDetails({ banner }: { banner: BannerDefinition }) {
  const heroRates = banner.heroRarityRates ?? banner.rarityRates;
  const equipmentRates = banner.equipmentRarityRates ?? banner.rarityRates;

  return (
    <div className="tavern-probability-body">
      <p className="tavern-rate-summary">
        {banner.type === "mixed"
          ? `결과 종류: 장수 ${formatRate(banner.heroResultRate ?? 0.4)} · 무구 ${formatRate(1 - (banner.heroResultRate ?? 0.4))}`
          : banner.type === "hero"
            ? "결과 종류: 장수 100%"
            : "결과 종류: 무구 100%"}
      </p>
      <div className="tavern-rate-columns">
        {(banner.type === "hero" || banner.type === "mixed") && (
          <RateTable title="장수 등용 확률" rates={heroRates} />
        )}
        {(banner.type === "equipment" || banner.type === "mixed") && (
          <RateTable title="무구 획득 확률" rates={equipmentRates} />
        )}
      </div>
      <ul className="tavern-guarantee-notes">
        <li>{banner.rareGuaranteeLimit}회 안에 희귀 이상 1개를 확정 획득합니다.</li>
        <li>{banner.pityLimit}회 안에 전설 1개를 확정 획득합니다.</li>
        <li>픽업 전설이 아닌 전설을 얻으면 다음 전설은 픽업으로 확정됩니다.</li>
      </ul>
    </div>
  );
}

export function TavernScreen() {
  const save = useGameStore((state) => state.save);
  const setScreen = useGameStore((state) => state.setScreen);
  const recruit = useGameStore((state) => state.recruit);
  const updateSave = useGameStore((state) => state.updateSave);
  const [activeBannerId, setActiveBannerId] = useState<string>(BANNERS[0].id);
  const [pendingCount, setPendingCount] = useState<RecruitmentCount | null>(null);
  const [payment, setPayment] = useState<RecruitmentPayment>("tickets");
  const [showRates, setShowRates] = useState(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [errorReason, setErrorReason] = useState<RecruitmentFailureReason | null>(null);
  const activeBanner = BANNERS.find((banner) => banner.id === activeBannerId) ?? BANNERS[0];
  const pity = save.bannerPity[activeBanner.id] ?? {
    drawsSinceLegendary: 0,
    drawsSinceRare: 0,
    featuredGuaranteed: false,
    totalDraws: 0,
  };
  const paymentOptions = pendingCount === null
    ? []
    : getRecruitmentPaymentOptions(save, activeBanner.id, pendingCount);
  const selectedQuote = paymentOptions.find((option) => option.payment === payment);
  const recentHistory = [...save.tavernState.history].reverse().slice(0, 8);

  const selectBanner = (bannerId: string) => {
    setActiveBannerId(bannerId);
    setPendingCount(null);
    setShowRates(false);
    setErrorMessage(null);
    setErrorReason(null);
  };

  const openPayment = (count: RecruitmentCount) => {
    const options = getRecruitmentPaymentOptions(save, activeBanner.id, count);
    const ticket = options.find((option) => option.payment === "tickets");
    const jade = options.find((option) => option.payment === "jade");
    setPayment(ticket?.available === true ? "tickets" : jade?.available === true ? "jade" : "tickets");
    setErrorMessage(null);
    setErrorReason(null);
    setPendingCount(count);
  };

  const confirmRecruitment = () => {
    if (pendingCount === null) {
      return;
    }
    const result = recruit(activeBanner.id, pendingCount, payment);
    if (!result.ok) {
      setErrorMessage(FAILURE_MESSAGES[result.reason]);
      setErrorReason(result.reason);
      return;
    }
    setPendingCount(null);
    setErrorMessage(null);
    setErrorReason(null);
  };

  const toggleRecruitAnimation = () => {
    updateSave((current) => ({
      ...current,
      settings: {
        ...current.settings,
        skipRecruitAnimation: !current.settings.skipRecruitAnimation,
      },
    }));
  };

  return (
    <main className={`tavern-screen tavern-banner-${activeBanner.type}`} aria-label="선술집 모집 화면">
      <header className="tavern-header">
        <button
          type="button"
          className="tavern-back-button"
          onClick={() => setScreen("home")}
          aria-label="메인 화면으로 돌아가기"
        >
          ‹
        </button>
        <div>
          <span>인연이 모이는 곳</span>
          <h1>선술집</h1>
        </div>
        <div className="tavern-wallet" aria-label="모집 재화">
          <span aria-label={`등용권 ${formatNumber(save.player.recruitmentTickets)}장`}>
            <i aria-hidden="true">券</i>
            <b>{formatNumber(save.player.recruitmentTickets)}</b>
          </span>
          <span aria-label={`옥패 ${formatNumber(save.player.jade)}개`}>
            <i aria-hidden="true">◆</i>
            <b>{formatNumber(save.player.jade)}</b>
          </span>
        </div>
      </header>

      <nav className="tavern-banner-tabs" role="tablist" aria-label="모집 배너">
        {BANNERS.map((banner) => (
          <button
            type="button"
            role="tab"
            id={`tavern-tab-${banner.id}`}
            aria-controls={`tavern-panel-${banner.id}`}
            aria-selected={activeBanner.id === banner.id}
            tabIndex={activeBanner.id === banner.id ? 0 : -1}
            key={banner.id}
            onClick={() => selectBanner(banner.id)}
          >
            <span aria-hidden="true">
              {banner.type === "hero" ? "將" : banner.type === "equipment" ? "器" : "緣"}
            </span>
            <strong>{banner.title}</strong>
          </button>
        ))}
      </nav>

      <section
        className="tavern-banner-panel"
        role="tabpanel"
        id={`tavern-panel-${activeBanner.id}`}
        aria-labelledby={`tavern-tab-${activeBanner.id}`}
      >
        <div className="tavern-banner-art" aria-hidden="true">
          <span className="tavern-lantern tavern-lantern-left" />
          <span className="tavern-lantern tavern-lantern-right" />
          <i>{activeBanner.type === "hero" ? "英" : activeBanner.type === "equipment" ? "神" : "緣"}</i>
        </div>

        <div className="tavern-banner-copy">
          <span className="tavern-eyebrow">기간 제한 없음 · 상시 모집</span>
          <h2>{activeBanner.title}</h2>
          <p>{activeBanner.subtitle}</p>
        </div>

        <div className="tavern-feature-grid" aria-label="픽업 대상">
          {activeBanner.featuredHeroIds.map((heroId) => (
            <FeaturedHero key={heroId} heroId={heroId} />
          ))}
          {activeBanner.featuredEquipmentIds.map((equipmentId) => (
            <FeaturedEquipment key={equipmentId} equipmentId={equipmentId} />
          ))}
        </div>

        <section className="tavern-pity-card" aria-label="천장 진행 상황">
          <PityProgress
            label="희귀 이상 확정"
            current={pity.drawsSinceRare}
            limit={activeBanner.rareGuaranteeLimit}
          />
          <PityProgress
            label="전설 확정"
            current={pity.drawsSinceLegendary}
            limit={activeBanner.pityLimit}
          />
          <div className={`tavern-feature-guarantee${pity.featuredGuaranteed ? " is-active" : ""}`}>
            <span aria-hidden="true">印</span>
            <div>
              <strong>픽업 전설 확정</strong>
              <small>{pity.featuredGuaranteed ? "다음 전설은 픽업 대상 확정" : "비픽업 전설 획득 시 활성화"}</small>
            </div>
          </div>
        </section>

        <button
          type="button"
          className="tavern-animation-toggle"
          aria-pressed={save.settings.skipRecruitAnimation}
          onClick={toggleRecruitAnimation}
        >
          등용 연출 건너뛰기 {save.settings.skipRecruitAnimation ? "ON" : "OFF"}
        </button>

        <div className="tavern-actions">
          <button type="button" className="tavern-rate-button" onClick={() => setShowRates(true)}>
            확률 상세
          </button>
          <button type="button" className="tavern-recruit-button" onClick={() => openPayment(1)}>
            <span>1회 등용</span>
            <small>등용권 1장 / 옥패 {formatNumber(activeBanner.costSingle)}개</small>
          </button>
          <button type="button" className="tavern-recruit-button is-ten" onClick={() => openPayment(10)}>
            <span>10회 등용</span>
            <small>등용권 10장 / 옥패 {formatNumber(activeBanner.costTen)}개</small>
          </button>
        </div>
      </section>

      <section className="tavern-history" aria-labelledby="tavern-history-title">
        <div className="tavern-section-heading">
          <h2 id="tavern-history-title">최근 모집 기록</h2>
          <span>최대 8건 표시</span>
        </div>
        {recentHistory.length === 0 ? (
          <p className="tavern-history-empty">아직 모집 기록이 없습니다.</p>
        ) : (
          <ol>
            {recentHistory.map((entry) => (
              <li key={entry.id} className={`rarity-${entry.rarity}`}>
                <span aria-hidden="true">{entry.kind === "hero" ? "將" : "器"}</span>
                <div>
                  <strong>{definitionName(entry)}</strong>
                  <small>
                    {entry.kind === "hero" ? "장수" : "무구"} · {RARITY_LABELS[entry.rarity]}
                  </small>
                </div>
                <em>
                  {entry.isNew
                    ? "신규"
                    : entry.convertedShards > 0
                      ? `조각 +${entry.convertedShards}`
                      : "중복"}
                </em>
              </li>
            ))}
          </ol>
        )}
      </section>

      {errorMessage !== null && pendingCount === null && (
        <p className="tavern-error" role="status">{errorMessage}</p>
      )}

      {pendingCount !== null && (
        <TavernDialog title={`${pendingCount}회 등용 결제 확인`} onClose={() => setPendingCount(null)}>
          <div className="tavern-payment-body">
            <p>
              <strong>{activeBanner.title}</strong>에서 {pendingCount}회 모집합니다.
              결제 수단을 선택해 주세요.
            </p>
            <fieldset className="tavern-payment-options">
              <legend>결제 수단</legend>
              {paymentOptions.map((option) => (
                <label key={option.payment} className={option.available ? "" : "is-disabled"}>
                  <input
                    type="radio"
                    name="recruitment-payment"
                    value={option.payment}
                    checked={payment === option.payment}
                    disabled={!option.available}
                    onChange={() => setPayment(option.payment)}
                  />
                  <span aria-hidden="true">{option.payment === "tickets" ? "券" : "◆"}</span>
                  <div>
                    <strong>{option.payment === "tickets" ? "등용권" : "옥패"}</strong>
                    <small>
                      {formatNumber(option.cost)}{option.payment === "tickets" ? "장" : "개"}
                      {" · "}보유 {formatNumber(option.balance)}
                    </small>
                  </div>
                  <em>{option.available ? "사용 가능" : "부족"}</em>
                </label>
              ))}
            </fieldset>
            {errorMessage !== null && <p className="tavern-error" role="status">{errorMessage}</p>}
            <div className="tavern-modal-actions">
              {errorReason === "inventory-full" && (
                <button
                  type="button"
                  onClick={() => {
                    setPendingCount(null);
                    setErrorReason(null);
                    setScreen("equipment");
                  }}
                >
                  무구 정리하기
                </button>
              )}
              <button type="button" onClick={() => setPendingCount(null)}>취소</button>
              <button
                type="button"
                className="is-primary"
                onClick={confirmRecruitment}
                disabled={selectedQuote?.available !== true}
              >
                등용 확정
              </button>
            </div>
          </div>
        </TavernDialog>
      )}

      {showRates && (
        <TavernDialog title={`${activeBanner.title} 확률 상세`} onClose={() => setShowRates(false)}>
          <ProbabilityDetails banner={activeBanner} />
        </TavernDialog>
      )}
    </main>
  );
}
