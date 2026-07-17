import { expect, test, type Page } from "@playwright/test";

const SAVE_STORAGE_KEY = "onehand-samguk-save-v1";
const ERROR_OVERLAY_SELECTOR = [
  "[data-nextjs-dialog]",
  ".vite-error-overlay",
  "#webpack-dev-server-client-overlay",
].join(", ");

async function expectHealthyMobilePage(page: Page): Promise<void> {
  await expect(page.locator(ERROR_OVERLAY_SELECTOR)).toHaveCount(0);
  await expect
    .poll(() =>
      page.evaluate(() => ({
        bodyTextLength: document.body.innerText.trim().length,
        viewportWidth: document.documentElement.clientWidth,
        scrollWidth: document.documentElement.scrollWidth,
      })),
    )
    .toMatchObject({
      bodyTextLength: expect.any(Number),
      viewportWidth: 393,
      scrollWidth: 393,
    });

  const bodyTextLength = await page.evaluate(() => document.body.innerText.trim().length);
  expect(bodyTextLength).toBeGreaterThan(0);
}

test("new save completes the mobile home-to-battle victory flow and persists formation", async ({
  page,
}, testInfo) => {
  test.setTimeout(90_000);
  const consoleErrors: string[] = [];
  const pageErrors: string[] = [];
  const failedResponses: string[] = [];

  page.on("console", (message) => {
    if (message.type() === "error") {
      const location = message.location();
      consoleErrors.push(
        `${message.text()} @ ${location.url || "unknown"}:${location.lineNumber}`,
      );
    }
  });
  page.on("pageerror", (error) => pageErrors.push(error.message));
  page.on("response", (response) => {
    if (response.status() >= 400) {
      failedResponses.push(`${response.status()} ${response.url()}`);
    }
  });
  await page.addInitScript(() => {
    const freshSaveMarker = "onehand-e2e-fresh-save";
    if (window.sessionStorage.getItem(freshSaveMarker) === null) {
      window.localStorage.clear();
      window.sessionStorage.setItem(freshSaveMarker, "ready");
    }
  });

  await page.goto("/?debug=1");
  await expect(page.getByRole("heading", { name: "한손삼국지" })).toBeVisible();
  await expect(page.getByRole("button", { name: "체력 120/120" })).toBeVisible();
  await expectHealthyMobilePage(page);
  await page.screenshot({ path: testInfo.outputPath("home.png") });

  await page.getByRole("button", { name: "전투 시작을 위한 편성" }).click();
  await expect(page.getByRole("heading", { name: "삼군 편성" })).toBeVisible();
  await expect(page.getByLabel("배치된 장수 수")).toHaveText("3/3");

  // Swap the left and center heroes so reload validation proves formation persistence.
  await page.getByRole("button", { name: /중군 슬롯 선택, 관우 배치됨/ }).click();
  await page.getByRole("button", { name: /유비, 보병, 중군에 배치/ }).click();
  await page.getByRole("button", { name: /좌군 슬롯 선택, 비어 있음/ }).click();
  await page.getByRole("button", { name: /관우, 기병, 좌군에 배치/ }).click();
  await expect(page.getByLabel("배치된 장수 수")).toHaveText("3/3");
  await expectHealthyMobilePage(page);

  await page.getByRole("button", { name: "전투 시작 · 체력 10" }).click();
  await expect(page.getByRole("heading", { name: "황건 척후대" })).toBeVisible();
  const battleCanvasHost = page.getByRole("img", {
    name: "Phaser로 렌더링된 좌군, 중군, 우군 실제 전투",
  });
  await expect(battleCanvasHost).toBeVisible();
  await expect(battleCanvasHost.locator("canvas")).toHaveCount(1, { timeout: 20_000 });
  await expect
    .poll(() =>
      battleCanvasHost.locator("canvas").evaluate((element) => ({
        width: (element as HTMLCanvasElement).width,
        height: (element as HTMLCanvasElement).height,
      })),
    )
    .toEqual({ width: 360, height: 640 });
  await expectHealthyMobilePage(page);

  await page.getByRole("button", { name: "즉시 승리" }).click();
  await expect(page.getByRole("heading", { name: "전투 승리" })).toBeVisible();
  await expect(page.getByRole("heading", { name: "획득 보상" })).toBeVisible();
  await expect(page.getByText("1전 · 황건 척후대")).toBeVisible();
  await expectHealthyMobilePage(page);

  await page.getByRole("button", { name: "강화 선택" }).click();
  await expect(page.getByRole("heading", { name: "임시 강화" })).toBeVisible();
  const boonChoices = page.getByLabel("임시 강화 선택지").getByRole("button");
  await expect(boonChoices).toHaveCount(3);
  await boonChoices.first().click();
  await expect(page.getByRole("button", { name: "다음 전투" })).toBeVisible();
  await page.getByRole("button", { name: "다음 전투" }).click();
  await expect(page.getByRole("heading", { name: "들판의 봉기" })).toBeVisible();

  await page.getByRole("button", { name: "장각 연습" }).click();
  await expect(page.getByRole("heading", { name: "천공장군 장각" })).toBeVisible();
  await expect(page.getByText("장각 · BOSS")).toBeVisible({ timeout: 20_000 });
  await page.screenshot({ path: testInfo.outputPath("boss-battle.png") });
  await page.getByRole("button", { name: "즉시 승리" }).click();
  await expect(page.getByRole("heading", { name: "전투 승리" })).toBeVisible();
  await expect(page.getByText("10전 · 천공장군 장각")).toBeVisible();
  await page.getByRole("button", { name: "장수 공개" }).click();
  await expect(page.getByRole("heading", { name: "장각" })).toBeVisible();
  await expect(page.getByText("보스 최초 클리어 확정 등용")).toBeVisible();
  await page.getByRole("button", { name: "장수 확인" }).click();
  await expect(page.getByRole("main", { name: "한손삼국지 메인 화면" })).toBeVisible();

  await page.waitForFunction(
    (storageKey) => {
      const raw = window.localStorage.getItem(storageKey);
      if (raw === null) return false;
      const save = JSON.parse(raw) as {
        player?: {
          stamina?: number;
          souls?: number;
          refineStones?: number;
        };
        formation?: { left?: string; center?: string; right?: string };
        heroes?: Record<string, { exp?: number }>;
        items?: Record<string, number>;
        tavernPoolHeroIds?: string[];
      };
      return save.player?.stamina === 110
        && save.player?.souls === 42
        && save.player?.refineStones === 49
        && save.formation?.left === "guan-yu"
        && save.formation?.center === "liu-bei"
        && save.formation?.right === "zhang-fei"
        && save.heroes?.["liu-bei"]?.exp === 178
        && save.heroes?.["guan-yu"]?.exp === 178
        && save.heroes?.["zhang-fei"]?.exp === 178
        && save.heroes?.["zhang-jiao"] !== undefined
        && save.items?.["hero-exp-book"] === 7
        && save.tavernPoolHeroIds?.includes("zhang-jiao") === true;
    },
    SAVE_STORAGE_KEY,
  );

  await page.reload();
  await expect(page.getByRole("main", { name: "한손삼국지 메인 화면" })).toBeVisible();
  await expect(page.getByRole("button", { name: "체력 110/120" })).toBeVisible();
  await page.getByRole("button", { name: "전투 시작을 위한 편성" }).click();
  await expect(page.getByRole("heading", { name: "삼군 편성" })).toBeVisible();
  await expect(page.getByRole("button", { name: /좌군 슬롯 선택, 관우 배치됨/ })).toBeVisible();
  await expect(page.getByRole("button", { name: /중군 슬롯 선택, 유비 배치됨/ })).toBeVisible();
  await expectHealthyMobilePage(page);

  await page.getByRole("button", { name: "메인 화면으로 돌아가기" }).click();
  await page.getByRole("button", { name: "선술집 메뉴" }).click();
  await expect(page.getByRole("heading", { name: "선술집" })).toBeVisible();
  await page.getByRole("button", { name: /1회 등용/ }).click();
  await expect(page.getByRole("dialog", { name: "1회 등용 결제 확인" })).toBeVisible();
  await expect(page.getByRole("radio", { name: /등용권/ })).toBeChecked();
  await page.getByRole("button", { name: "등용 확정" }).click();
  await expect(page.getByRole("heading", { name: "등용 결과" })).toBeVisible();
  const revealAll = page.getByRole("button", { name: "모두 공개" });
  if (await revealAll.isVisible().catch(() => false)) {
    await revealAll.click();
  }
  await expect(page.getByRole("button", { name: "선술집으로" })).toBeVisible();
  await page.waitForFunction(
    (storageKey) => {
      const raw = window.localStorage.getItem(storageKey);
      if (raw === null) return false;
      const save = JSON.parse(raw) as {
        player?: { recruitmentTickets?: number };
        bannerPity?: Record<string, { totalDraws?: number }>;
        tavernState?: { history?: unknown[] };
      };
      return save.player?.recruitmentTickets === 2
        && save.bannerPity?.["hero-recruitment"]?.totalDraws === 1
        && save.tavernState?.history?.length === 1;
    },
    SAVE_STORAGE_KEY,
  );

  await page.getByRole("button", { name: "선술집으로" }).click();
  await page.getByRole("button", { name: "메인 화면으로 돌아가기" }).click();
  await page.getByRole("button", { name: "상점 메뉴" }).click();
  await expect(page.getByRole("heading", { name: "행상인의 상점" })).toBeVisible();
  const goldBeforeGift = await page.evaluate((storageKey) => {
    const raw = window.localStorage.getItem(storageKey);
    return raw === null ? 0 : (JSON.parse(raw) as { player: { gold: number } }).player.gold;
  }, SAVE_STORAGE_KEY);
  await page.getByRole("button", { name: "무료 받기" }).click();
  await expect(page.getByRole("dialog", { name: "일일 무료 선물" })).toBeVisible();
  await page.getByRole("button", { name: "구매 확정" }).click();
  await expect(page.getByText("일일 무료 선물 구매 완료")).toBeVisible();
  await page.waitForFunction(
    ({ storageKey, goldBefore }) => {
      const raw = window.localStorage.getItem(storageKey);
      if (raw === null) return false;
      const save = JSON.parse(raw) as {
        player?: { gold?: number };
        shopState?: { purchases?: Record<string, number> };
      };
      return save.player?.gold === goldBefore + 500
        && save.shopState?.purchases?.["daily-free-gift"] === 1;
    },
    { storageKey: SAVE_STORAGE_KEY, goldBefore: goldBeforeGift },
  );

  await page.getByRole("button", { name: "메인으로 돌아가기" }).click();
  await page.getByRole("button", { name: "무구 메뉴" }).click();
  await expect(page.getByRole("heading", { name: "무구 관리" })).toBeVisible();
  await page.getByRole("button", { name: "장착", exact: true }).click();
  const equipDialog = page.getByRole("dialog", { name: /장착/ });
  await expect(equipDialog).toBeVisible();
  await equipDialog.getByRole("button", { name: /유비/ }).click();
  await expect(page.getByText(/유비에게 .*장착했습니다/)).toBeVisible();
  await page.waitForFunction(
    (storageKey) => {
      const raw = window.localStorage.getItem(storageKey);
      if (raw === null) return false;
      const save = JSON.parse(raw) as {
        heroes?: Record<string, { equipped?: { weaponUid?: string; armorUid?: string } }>;
        equipment?: { equippedToHeroId?: string }[];
      };
      return save.equipment?.some((item) => item.equippedToHeroId === "liu-bei") === true
        && Object.values(save.heroes?.["liu-bei"]?.equipped ?? {}).some(Boolean);
    },
    SAVE_STORAGE_KEY,
  );

  await page.reload();
  await expect(page.getByRole("main", { name: "한손삼국지 메인 화면" })).toBeVisible();
  await page.getByRole("button", { name: "무구 메뉴" }).click();
  await expect(page.getByText("유비 장착 중")).toBeVisible();
  await expectHealthyMobilePage(page);

  expect(consoleErrors, consoleErrors.join("\n")).toEqual([]);
  expect(pageErrors, pageErrors.join("\n")).toEqual([]);
  expect(failedResponses, failedResponses.join("\n")).toEqual([]);
});
