"use client";

import { useGameStore } from "@/stores/game-store";
import { calculateFormationPower } from "@/features/formation/formation-utils";

export type TopBarAction =
  | "gold"
  | "jade"
  | "stamina"
  | "mail"
  | "event"
  | "attendance"
  | "more";

interface TopResourceBarProps {
  onAction?: (action: TopBarAction) => void;
  compact?: boolean;
}

const ACTIONS = [
  { id: "mail", label: "우편", glyph: "✉" },
  { id: "event", label: "이벤트", glyph: "禮" },
  { id: "attendance", label: "출석", glyph: "✓" },
  { id: "more", label: "더보기", glyph: "☰" },
] as const;

function formatNumber(value: number): string {
  return new Intl.NumberFormat("ko-KR").format(value);
}

export function TopResourceBar({
  onAction = () => undefined,
  compact = false,
}: TopResourceBarProps) {
  const save = useGameStore((state) => state.save);
  const power = calculateFormationPower(save.formation, save);
  const { player } = save;

  return (
    <header className={`top-resource-bar${compact ? " top-resource-bar-compact" : ""}`}>
      <div className="player-summary">
        <div className="player-pixel-portrait" aria-hidden="true">
          <i className="portrait-crown" />
          <i className="portrait-face" />
          <i className="portrait-robe" />
        </div>
        <div className="player-copy">
          <strong>{player.nickname}</strong>
          <span className="player-level">Lv.{player.level}</span>
          <span className="player-power">
            전투력 <b>{formatNumber(power)}</b>
          </span>
        </div>
      </div>

      <div className="resource-pills" aria-label="보유 재화">
        <button
          type="button"
          className="resource-pill resource-gold"
          aria-label={`금화 ${formatNumber(player.gold)}`}
          onClick={() => onAction("gold")}
        >
          <span aria-hidden="true">●</span>
          <b>{formatNumber(player.gold)}</b>
          <i aria-hidden="true">＋</i>
        </button>
        <button
          type="button"
          className="resource-pill resource-jade"
          aria-label={`옥패 ${formatNumber(player.jade)}`}
          onClick={() => onAction("jade")}
        >
          <span aria-hidden="true">◆</span>
          <b>{formatNumber(player.jade)}</b>
          <i aria-hidden="true">＋</i>
        </button>
        <button
          type="button"
          className="resource-pill resource-stamina"
          aria-label={`체력 ${player.stamina}/${player.maxStamina}`}
          onClick={() => onAction("stamina")}
        >
          <span aria-hidden="true">♥</span>
          <b>{player.stamina}/{player.maxStamina}</b>
          <i aria-hidden="true">＋</i>
        </button>
      </div>

      {!compact && (
        <nav className="top-quick-actions" aria-label="빠른 메뉴">
          {ACTIONS.map((action) => (
            <button
              type="button"
              key={action.id}
              onClick={() => onAction(action.id)}
              aria-label={action.label}
            >
              <span aria-hidden="true">{action.glyph}</span>
              <small>{action.label}</small>
              {action.id === "mail" && <i className="alert-dot" aria-hidden="true" />}
            </button>
          ))}
        </nav>
      )}
    </header>
  );
}
