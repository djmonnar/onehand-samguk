"use client";

import { useEffect, useMemo, useState } from "react";
import { PixelButton } from "@/components/ui/pixel-button";
import { PixelFrame } from "@/components/ui/pixel-frame";
import { SHOP_PRODUCT_IDS, getHeroById } from "@/data";
import {
  getNextLocalDay,
  getShopOffers,
  getShopRefreshCost,
  getShopRemainingPurchases,
} from "@/services/shop-service";
import { useGameStore } from "@/stores/game-store";
import type {
  CurrencyId,
  Reward,
  ShopProductDefinition,
  ShopTab,
} from "@/types";

const SHOP_TABS: readonly { id: ShopTab; label: string }[] = [
  { id: "featured", label: "추천" },
  { id: "general", label: "일반" },
  { id: "currency", label: "재화" },
  { id: "package", label: "패키지" },
];

const CURRENCY_LABELS: Record<CurrencyId, string> = {
  gold: "금화",
  jade: "옥패",
  stamina: "체력",
  recruitmentTickets: "등용권",
  souls: "전혼",
  refineStones: "정련석",
  playerExp: "군주 경험치",
};

const BADGE_LABELS = {
  free: "무료",
  discount: "할인",
  limited: "한정",
  popular: "인기",
} as const;

const FAILURE_COPY = {
  "unknown-product": "존재하지 않는 상품입니다.",
  "not-offered": "현재 진열되지 않은 상품입니다.",
  "limit-reached": "이번 구매 기간의 한도에 도달했습니다.",
  "insufficient-currency": "재화가 부족합니다.",
  "inventory-full": "무구 인벤토리가 가득 찼습니다. 먼저 무구를 정리해 주세요.",
  "stamina-capacity": "체력 상한까지 남은 공간이 부족합니다.",
  "hero-selection-required": "조각을 받을 장수를 선택해 주세요.",
  "hero-not-owned": "보유한 장수만 선택할 수 있습니다.",
} as const;

function remainingTime(now: Date): string {
  const remaining = Math.max(0, getNextLocalDay(now).getTime() - now.getTime());
  const hours = Math.floor(remaining / 3_600_000);
  const minutes = Math.floor((remaining % 3_600_000) / 60_000);
  return `${String(hours).padStart(2, "0")}:${String(minutes).padStart(2, "0")}`;
}

function rewardLabel(reward: Reward): string {
  if (reward.kind === "currency") {
    return `${CURRENCY_LABELS[reward.currency]} ${reward.amount.toLocaleString("ko-KR")}`;
  }
  if (reward.kind === "item") {
    const itemName = reward.itemId === "hero-exp-book"
      ? "영웅 경험서"
      : reward.itemId === "random-equipment-chest"
        ? "무작위 무구"
        : reward.itemId === "hero-shard-selector"
          ? "선택 장수 조각"
          : reward.itemId;
    return `${itemName} ${reward.amount}개`;
  }
  return reward.kind === "hero"
    ? `장수 ${reward.heroId}`
    : `무구 ${reward.equipmentId}`;
}

function productGlyph(product: ShopProductDefinition): string {
  if (product.id === SHOP_PRODUCT_IDS.dailyFreeGift) return "禮";
  if (product.id === SHOP_PRODUCT_IDS.heroExpBook10) return "書";
  if (product.id === SHOP_PRODUCT_IDS.refineStone50) return "石";
  if (product.id === SHOP_PRODUCT_IDS.stamina30) return "糧";
  if (product.id === SHOP_PRODUCT_IDS.premiumRecruitTicket) return "券";
  if (product.id === SHOP_PRODUCT_IDS.randomEquipmentChest) return "匣";
  if (product.id === SHOP_PRODUCT_IDS.heroShardSelector) return "魂";
  return "金";
}

export function ShopScreen() {
  const save = useGameStore((state) => state.save);
  const setScreen = useGameStore((state) => state.setScreen);
  const syncShop = useGameStore((state) => state.syncShop);
  const refreshShop = useGameStore((state) => state.refreshShop);
  const purchaseShopProduct = useGameStore((state) => state.purchaseShopProduct);
  const [tab, setTab] = useState<ShopTab>("featured");
  const [selectedProduct, setSelectedProduct] = useState<ShopProductDefinition | null>(null);
  const [selectedHeroId, setSelectedHeroId] = useState<string>("");
  const [confirmRefresh, setConfirmRefresh] = useState(false);
  const [feedback, setFeedback] = useState("매일 자정에 진열과 일일 구매 한도가 갱신됩니다.");
  const [now, setNow] = useState(() => new Date());

  useEffect(() => {
    syncShop();
  }, [syncShop]);

  useEffect(() => {
    const timer = window.setInterval(() => setNow(new Date()), 30_000);
    return () => window.clearInterval(timer);
  }, []);

  const offers = useMemo(() => getShopOffers(save, now), [save, now]);
  const visibleOffers = offers.filter((product) => product.tab === tab);
  const refreshCost = getShopRefreshCost(save);
  const ownedHeroes = Object.values(save.heroes);

  const openPurchase = (product: ShopProductDefinition) => {
    setSelectedProduct(product);
    setSelectedHeroId(
      product.id === SHOP_PRODUCT_IDS.heroShardSelector
        ? ownedHeroes[0]?.heroId ?? ""
        : "",
    );
  };

  const confirmPurchase = () => {
    if (selectedProduct === null) return;
    const result = purchaseShopProduct(
      selectedProduct.id,
      selectedProduct.id === SHOP_PRODUCT_IDS.heroShardSelector
        ? selectedHeroId || undefined
        : undefined,
      now,
    );
    if (!result.ok) {
      const detail = result.reason === "insufficient-currency"
        ? ` 필요 ${result.required?.toLocaleString("ko-KR") ?? 0} / 보유 ${result.available?.toLocaleString("ko-KR") ?? 0}`
        : result.reason === "stamina-capacity"
          ? ` 필요 공간 ${result.required?.toLocaleString("ko-KR") ?? 0} / 남은 공간 ${result.available?.toLocaleString("ko-KR") ?? 0}`
          : "";
      setFeedback(`${FAILURE_COPY[result.reason]}${detail}`);
      return;
    }

    const bonus = result.grantedEquipmentId !== undefined
      ? ` · 무구 ${result.grantedEquipmentId} 획득`
      : result.grantedHeroId !== undefined
        ? ` · ${getHeroById(result.grantedHeroId)?.name ?? result.grantedHeroId} 조각 ${result.grantedHeroShards ?? 0}개 획득`
        : "";
    setFeedback(`${result.product.name} 구매 완료${bonus}`);
    setSelectedProduct(null);
  };

  const confirmRefreshAction = () => {
    const result = refreshShop(now);
    if (!result.ok) {
      setFeedback(`금화가 부족합니다. 필요 ${result.required.toLocaleString("ko-KR")} / 보유 ${result.available.toLocaleString("ko-KR")}`);
      setConfirmRefresh(false);
      return;
    }
    setFeedback(result.free ? "무료로 상품을 새로 진열했습니다." : `금화 ${result.paidGold.toLocaleString("ko-KR")}를 사용해 상품을 갱신했습니다.`);
    setConfirmRefresh(false);
  };

  return (
    <main className="shop-screen" aria-labelledby="shop-title">
      <header className="shop-header">
        <button type="button" onClick={() => setScreen("home")} aria-label="메인으로 돌아가기">‹</button>
        <div>
          <span>난세의 보급처</span>
          <h1 id="shop-title">행상인의 상점</h1>
        </div>
        <div className="shop-header-wallet" aria-label="상점 주요 재화">
          <b>금 {save.player.gold.toLocaleString("ko-KR")}</b>
          <b>옥 {save.player.jade.toLocaleString("ko-KR")}</b>
        </div>
      </header>

      <section className="shop-merchant" aria-label="상점 주인과 갱신 정보">
        <div className="merchant-portrait" aria-hidden="true"><i>商</i></div>
        <div>
          <strong>서주 행상인 미부</strong>
          <p>“주공께 필요한 물자는 빠짐없이 챙겨 두었습니다.”</p>
          <small>일일 갱신까지 {remainingTime(now)}</small>
        </div>
        <button type="button" className="shop-refresh-button" onClick={() => setConfirmRefresh(true)}>
          <span>↻ 새로고침</span>
          <b>{refreshCost === 0 ? "오늘 1회 무료" : `금화 ${refreshCost.toLocaleString("ko-KR")}`}</b>
        </button>
      </section>

      <nav className="shop-tabs" aria-label="상점 분류">
        {SHOP_TABS.map((candidate) => (
          <button
            type="button"
            key={candidate.id}
            className={tab === candidate.id ? "is-active" : ""}
            aria-current={tab === candidate.id ? "page" : undefined}
            onClick={() => setTab(candidate.id)}
          >
            {candidate.label}
          </button>
        ))}
      </nav>

      <section className="shop-offer-area" aria-label={`${SHOP_TABS.find((candidate) => candidate.id === tab)?.label ?? ""} 상품`}>
        <div className="shop-grid">
          {visibleOffers.map((product) => {
            const remaining = getShopRemainingPurchases(save, product.id, now);
            const soldOut = remaining <= 0;
            return (
              <PixelFrame className={`shop-product-card${soldOut ? " is-sold-out" : ""}`} key={product.id}>
                {product.badge !== undefined && (
                  <span className={`shop-badge badge-${product.badge}`}>{BADGE_LABELS[product.badge]}</span>
                )}
                <div className="shop-product-icon" aria-hidden="true">{productGlyph(product)}</div>
                <strong>{product.name}</strong>
                <p>{product.description}</p>
                <small>{rewardLabel(product.rewards[0])}</small>
                <span className="shop-limit">
                  {product.limitPeriod === "daily" ? "일일" : product.limitPeriod === "weekly" ? "주간" : "영구"}
                  {" "}{remaining}/{product.purchaseLimit}
                </span>
                <button type="button" disabled={soldOut} onClick={() => openPurchase(product)}>
                  {soldOut ? "품절" : product.price.amount === 0 ? "무료 받기" : `${CURRENCY_LABELS[product.price.currency]} ${product.price.amount.toLocaleString("ko-KR")}`}
                </button>
              </PixelFrame>
            );
          })}
        </div>
        {visibleOffers.length === 0 && <p className="shop-empty">이번 진열에는 해당 분류 상품이 없습니다. 새로고침으로 구성을 바꿀 수 있습니다.</p>}
      </section>

      <p className="shop-feedback" role="status">{feedback}</p>

      {selectedProduct !== null && (
        <div className="shop-modal-backdrop" role="presentation">
          <PixelFrame className="shop-modal" role="dialog" aria-modal="true" aria-labelledby="purchase-title">
            <span className="shop-modal-kicker">구매 확인</span>
            <h2 id="purchase-title">{selectedProduct.name}</h2>
            <p>{selectedProduct.description}</p>
            <ul>
              {selectedProduct.rewards.map((reward, index) => <li key={`${reward.kind}-${index}`}>{rewardLabel(reward)}</li>)}
            </ul>
            {selectedProduct.id === SHOP_PRODUCT_IDS.heroShardSelector && (
              <label className="shop-hero-select">
                <span>조각을 받을 장수</span>
                <select value={selectedHeroId} onChange={(event) => setSelectedHeroId(event.target.value)}>
                  {ownedHeroes.map((hero) => (
                    <option key={hero.heroId} value={hero.heroId}>
                      {getHeroById(hero.heroId)?.name ?? hero.heroId} · 현재 {hero.shards}조각
                    </option>
                  ))}
                </select>
              </label>
            )}
            <div className="shop-payment-summary">
              <span>결제</span>
              <strong>{selectedProduct.price.amount === 0 ? "무료" : `${CURRENCY_LABELS[selectedProduct.price.currency]} ${selectedProduct.price.amount.toLocaleString("ko-KR")}`}</strong>
            </div>
            <div className="shop-modal-actions">
              <button type="button" onClick={() => setSelectedProduct(null)}>취소</button>
              <PixelButton type="button" onClick={confirmPurchase}>구매 확정</PixelButton>
            </div>
          </PixelFrame>
        </div>
      )}

      {confirmRefresh && (
        <div className="shop-modal-backdrop" role="presentation">
          <PixelFrame className="shop-modal" role="dialog" aria-modal="true" aria-labelledby="refresh-title">
            <span className="shop-modal-kicker">상품 갱신</span>
            <h2 id="refresh-title">진열을 새로 구성할까요?</h2>
            <p>seed 기반으로 추천 상품이 교체됩니다. 구매 제한은 초기화되지 않습니다.</p>
            <div className="shop-payment-summary">
              <span>비용</span>
              <strong>{refreshCost === 0 ? "오늘 첫 갱신 무료" : `금화 ${refreshCost.toLocaleString("ko-KR")}`}</strong>
            </div>
            <div className="shop-modal-actions">
              <button type="button" onClick={() => setConfirmRefresh(false)}>취소</button>
              <PixelButton type="button" onClick={confirmRefreshAction}>갱신 확정</PixelButton>
            </div>
          </PixelFrame>
        </div>
      )}
    </main>
  );
}
