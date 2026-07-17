import type { SkillDefinition } from "@/types";

export const SKILLS = [
  {
    id: "benevolent-resolve",
    name: "인덕의 결의",
    description: "모든 아군을 공격력의 130%만큼 회복하고 6초간 공격력을 15% 높인다.",
    target: "all_allies",
    healMultiplier: 1.3,
    durationMs: 6_000,
    attackBuffRate: 0.15,
  },
  {
    id: "azure-dragon-fury",
    name: "청룡의 분노",
    description: "현재 전선의 모든 적에게 220% 물리 피해를 준다. 빈사 적에게는 피해가 증가한다.",
    damageType: "physical",
    target: "current_lane_enemies",
    damageMultiplier: 2.2,
    executeThreshold: 0.25,
    executeBonusRate: 0.5,
  },
  {
    id: "zhang-fei-roar",
    name: "장비의 포효",
    description: "현재 전선의 적에게 130% 피해와 1.5초 기절을 주고 공격력을 낮춘다.",
    damageType: "physical",
    target: "current_lane_enemies",
    damageMultiplier: 1.3,
    stunMs: 1_500,
    durationMs: 5_000,
    attackDebuffRate: 0.1,
  },
  {
    id: "single-rider-breakthrough",
    name: "단기돌파",
    description: "체력이 가장 낮은 적에게 돌진해 260% 피해를 주고 처치 시 기력을 회복한다.",
    damageType: "physical",
    target: "lowest_hp_enemy",
    damageMultiplier: 2.6,
    energyOnKill: 30,
  },
  {
    id: "linked-fire-stratagem",
    name: "화공연계",
    description: "선택 전선에 6초간 화상 지대를 만들고 매초 45% 전략 피해를 준다.",
    damageType: "strategy",
    target: "selected_lane_enemies",
    durationMs: 6_000,
    damageOverTimeMultiplier: 0.45,
    damageOverTimeTicks: 6,
  },
  {
    id: "yellow-sky-lightning",
    name: "황천의 낙뢰",
    description: "적 전선 하나에 230% 전략 피해와 1초 기절을 준다.",
    damageType: "strategy",
    target: "selected_lane_enemies",
    damageMultiplier: 2.3,
    stunMs: 1_000,
  },
] as const satisfies readonly SkillDefinition[];

export const SKILL_BY_ID = Object.fromEntries(
  SKILLS.map((skill) => [skill.id, skill]),
) as Readonly<Record<string, (typeof SKILLS)[number]>>;

export function getSkillById(id: string): SkillDefinition | undefined {
  return SKILL_BY_ID[id];
}
