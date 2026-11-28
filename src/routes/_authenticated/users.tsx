import { createFileRoute } from "@tanstack/react-router";
import { ComingNext } from "@/components/zenith/ui";

export const Route = createFileRoute("/_authenticated/users")({
  head: () => ({
    meta: [
      { title: "Users · ZENITH Growth Center" },
      { name: "description", content: "Users for the ZENITH growth campaign." },
      { property: "og:title", content: "Users · ZENITH Growth Center" },
      { property: "og:description", content: "Users for the ZENITH growth campaign." },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary" },
    ],
  }),
  component: () => <ComingNext title="Users" points={["List users and their roles", "Admins change roles"]} />,
});
