import { createFileRoute } from "@tanstack/react-router";
import { ComingNext } from "@/components/zenith/ui";

export const Route = createFileRoute("/_authenticated/gates")({
  head: () => ({
    meta: [
      { title: "Gates & Decisions · ZENITH Growth Center" },
      { name: "description", content: "Gates & Decisions for the ZENITH growth campaign." },
      { property: "og:title", content: "Gates & Decisions · ZENITH Growth Center" },
      { property: "og:description", content: "Gates & Decisions for the ZENITH growth campaign." },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary" },
    ],
  }),
  component: () => <ComingNext title="Gates & Decisions" points={["Gates G1–G5 with live progress against thresholds", "Scale / Change / Stop recommendations", "Decision log"]} />,
});
