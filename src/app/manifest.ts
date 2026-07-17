import type { MetadataRoute } from "next";

export const dynamic = "force-static";

export default function manifest(): MetadataRoute.Manifest {
  return {
    name: "한손삼국지",
    short_name: "한손삼국지",
    description: "세 전선을 한 손으로 지휘하는 세로형 전략 RPG",
    start_url: "./",
    scope: "./",
    display: "standalone",
    background_color: "#08111f",
    theme_color: "#08111f",
    orientation: "portrait-primary",
    lang: "ko-KR",
    categories: ["games", "entertainment"]
  };
}
