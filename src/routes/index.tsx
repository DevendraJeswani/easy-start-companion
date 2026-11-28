import { createFileRoute, redirect } from "@tanstack/react-router";

export const Route = createFileRoute("/")({
  ssr: false,
  head: () => ({
    meta: [
      { title: "ZENITH Growth Center" },
      { name: "description", content: "Measure, diagnose and run the ZENITH attendee-growth campaign." },
      { property: "og:title", content: "ZENITH Growth Center" },
      { property: "og:description", content: "Measure, diagnose and run the ZENITH attendee-growth campaign." },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary_large_image" },
    ],
  }),
  beforeLoad: () => {
    throw redirect({ to: "/overview" });
  },
});
