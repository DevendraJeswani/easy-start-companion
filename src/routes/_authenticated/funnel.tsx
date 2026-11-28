import { createFileRoute } from "@tanstack/react-router";
import { ComingNext } from "@/components/zenith/ui";

export const Route = createFileRoute("/_authenticated/funnel")({
  head: () => ({
    meta: [
      { title: "Funnel · ZENITH Growth Center" },
      { name: "description", content: "Funnel for the ZENITH growth campaign." },
      { property: "og:title", content: "Funnel · ZENITH Growth Center" },
      { property: "og:description", content: "Funnel for the ZENITH growth campaign." },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary" },
    ],
  }),
  component: () => <ComingNext title="Funnel" points={["Full funnel with conversion at every step, 2025 vs 2027 side by side", "Biggest drop-off highlighted with a plain-English explanation", "Registration pace vs target with gates G1–G5", "Day-1 vs Day-2 attendance, engagement vs show-up, spend timing"]} />,
});
