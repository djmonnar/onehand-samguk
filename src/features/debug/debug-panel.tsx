"use client";

import { useState } from "react";
import { PixelButton } from "@/components/ui/pixel-button";
import { PixelFrame } from "@/components/ui/pixel-frame";
import { DEFAULT_BATTLE_SEED } from "@/game/battle/config";
import { useDebugQuery } from "@/hooks/use-debug-query";
import { exportSaveJson, importSaveJson } from "@/services/save-service";
import { useGameStore } from "@/stores/game-store";

export function DebugPanel() {
  const debug = useDebugQuery();
  const save = useGameStore((state) => state.save);
  const adjustCurrency = useGameStore((state) => state.adjustCurrency);
  const flushSave = useGameStore((state) => state.flushSave);
  const loadHighLevelDebugSave = useGameStore((state) => state.loadHighLevelDebugSave);
  const resetGame = useGameStore((state) => state.resetGame);
  const setBattleStage = useGameStore((state) => state.setBattleStage);
  const setDebugSeed = useGameStore((state) => state.setDebugSeed);
  const setScreen = useGameStore((state) => state.setScreen);
  const updateSave = useGameStore((state) => state.updateSave);
  const [open, setOpen] = useState(false);
  const [confirmReset, setConfirmReset] = useState(false);
  const [jsonDraft, setJsonDraft] = useState("");
  const [message, setMessage] = useState("테스트 도구는 이 기기의 저장 데이터에만 적용됩니다.");

  if (!debug) {
    return null;
  }

  const grantDebugResources = () => {
    adjustCurrency("gold", 10_000);
    adjustCurrency("jade", 2_000);
    adjustCurrency("stamina", save.player.maxStamina);
    adjustCurrency("souls", 500);
    adjustCurrency("refineStones", 500);
    setMessage("테스트 재화를 지급하고 체력을 회복했습니다.");
  };

  const importDraft = () => {
    try {
      const imported = importSaveJson(jsonDraft);
      updateSave(() => imported);
      flushSave();
      setMessage("JSON 저장 데이터를 검증해 불러왔습니다.");
    } catch {
      setMessage("JSON을 불러오지 못했습니다. 형식과 저장 버전을 확인하세요.");
    }
  };

  return (
    <>
      <button
        type="button"
        className="debug-launcher"
        onClick={() => setOpen(true)}
        aria-label="개발 도구 열기"
      >
        DEV
      </button>
      {open && (
        <div className="debug-overlay" role="presentation">
          <PixelFrame className="debug-dialog" role="dialog" aria-modal="true" aria-labelledby="debug-title">
            <header>
              <div>
                <span>?debug=1</span>
                <h2 id="debug-title">개발·테스트 도구</h2>
              </div>
              <button type="button" onClick={() => setOpen(false)} aria-label="개발 도구 닫기">×</button>
            </header>

            <p className="debug-message" role="status">{message}</p>
            <dl className="debug-summary">
              <div><dt>레벨</dt><dd>{save.player.level}</dd></div>
              <div><dt>고정 seed</dt><dd>{save.debugRngSeed ?? "미설정"}</dd></div>
            </dl>

            <div className="debug-action-grid">
              <button type="button" onClick={() => {
                loadHighLevelDebugSave(DEFAULT_BATTLE_SEED);
                setMessage("고레벨 테스트 저장을 불러왔습니다.");
              }}>
                고레벨 저장 불러오기
              </button>
              <button type="button" onClick={grantDebugResources}>재화 보급</button>
              <button type="button" onClick={() => {
                setDebugSeed(DEFAULT_BATTLE_SEED);
                setMessage(`전투 seed를 ${DEFAULT_BATTLE_SEED}로 고정했습니다.`);
              }}>
                전투 seed 고정
              </button>
              <button type="button" onClick={() => {
                setBattleStage("chapter-1-stage-10");
                setScreen("battle");
              }}>
                장각 전투 바로가기
              </button>
            </div>

            <label className="debug-json-field">
              <span>저장 JSON</span>
              <textarea
                value={jsonDraft}
                onChange={(event) => setJsonDraft(event.target.value)}
                spellCheck={false}
                placeholder="내보낸 저장 JSON을 확인하거나 붙여넣으세요."
              />
            </label>
            <div className="debug-json-actions">
              <PixelButton variant="secondary" onClick={() => {
                setJsonDraft(exportSaveJson(save));
                setMessage("현재 저장을 JSON으로 내보냈습니다.");
              }}>
                JSON 내보내기
              </PixelButton>
              <PixelButton variant="secondary" disabled={jsonDraft.trim() === ""} onClick={importDraft}>
                JSON 불러오기
              </PixelButton>
            </div>

            {confirmReset ? (
              <div className="debug-reset-confirm">
                <span>현재 저장을 정말 초기화합니까?</span>
                <PixelButton variant="secondary" onClick={() => setConfirmReset(false)}>취소</PixelButton>
                <PixelButton variant="primary" onClick={() => {
                  resetGame();
                  setConfirmReset(false);
                  setMessage("신규 저장 상태로 초기화했습니다.");
                }}>
                  초기화 확인
                </PixelButton>
              </div>
            ) : (
              <PixelButton variant="ghost" fullWidth onClick={() => setConfirmReset(true)}>
                저장 초기화
              </PixelButton>
            )}
          </PixelFrame>
        </div>
      )}
    </>
  );
}
