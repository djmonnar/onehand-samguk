import type { ChapterDefinition } from "@/types";
import { HERO_IDS } from "./heroes";
import { STAGES } from "./stages";

export const CHAPTERS = [
  {
    id: "chapter-1",
    index: 1,
    title: "1장 황건적의 난",
    subtitle: "누런 하늘이 일어나다",
    description: "의형제와 함께 황건의 봉기를 진압하고 천공장군 장각에게 맞서세요.",
    stageIds: STAGES.map((stage) => stage.id),
    bossHeroId: HERO_IDS.zhangJiao,
    firstClearHeroId: HERO_IDS.zhangJiao,
    bannerAsset: "/assets/backgrounds/chapter-1.webp",
  },
] as const satisfies readonly ChapterDefinition[];

export const CHAPTER_BY_ID = Object.fromEntries(
  CHAPTERS.map((chapter) => [chapter.id, chapter]),
) as Readonly<Record<string, (typeof CHAPTERS)[number]>>;

export function getChapterById(id: string): ChapterDefinition | undefined {
  return CHAPTER_BY_ID[id];
}
