import { createFileRoute } from "@tanstack/react-router";
import { ComingNext } from "@/components/zenith/ui";

export const Route = createFileRoute("/_authenticated/assistant")({
  head: () => ({
    meta: [
      { title: "AI Assistant · ZENITH Growth Center" },
      { name: "description", content: "AI Assistant for the ZENITH growth campaign." },
      { property: "og:title", content: "AI Assistant · ZENITH Growth Center" },
      { property: "og:description", content: "AI Assistant for the ZENITH growth campaign." },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary" },
    ],
  }),
  component: () => <ComingNext title="AI Assistant" points={["Chat history on the left", "Suggestion cards above the input", "Answers grounded in the metric layer"]} />,
});
