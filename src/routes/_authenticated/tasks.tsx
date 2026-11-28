import { createFileRoute } from "@tanstack/react-router";
import { ComingNext } from "@/components/zenith/ui";

export const Route = createFileRoute("/_authenticated/tasks")({
  head: () => ({
    meta: [
      { title: "Tasks · ZENITH Growth Center" },
      { name: "description", content: "Tasks for the ZENITH growth campaign." },
      { property: "og:title", content: "Tasks · ZENITH Growth Center" },
      { property: "og:description", content: "Tasks for the ZENITH growth campaign." },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary" },
    ],
  }),
  component: () => <ComingNext title="Tasks" points={["Tasks with owners, deadlines and status", "Linked to campaigns and 2027 bets", "Managers and admins edit; members view"]} />,
});
