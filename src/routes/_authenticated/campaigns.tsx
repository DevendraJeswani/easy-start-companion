import { createFileRoute } from "@tanstack/react-router";
import { ComingNext } from "@/components/zenith/ui";

export const Route = createFileRoute("/_authenticated/campaigns")({
  head: () => ({
    meta: [
      { title: "Campaigns · ZENITH Growth Center" },
      { name: "description", content: "Campaigns for the ZENITH growth campaign." },
      { property: "og:title", content: "Campaigns · ZENITH Growth Center" },
      { property: "og:description", content: "Campaigns for the ZENITH growth campaign." },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary" },
    ],
  }),
  component: () => <ComingNext title="Campaigns" points={["Sortable, colour-coded campaign table", "Top performer and underperformer cards with reasons", "Campaign detail drawer with trends and history", "Prioritisation ranking and budget reallocation simulator"]} />,
});
