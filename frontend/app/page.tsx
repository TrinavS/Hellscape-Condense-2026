import OverviewPage from "./OverviewClient";

// This route is a browser-driven control center that restores auth and fleet
// state on the client, so it is allowed to block during navigation.
export const instant = false;

export default function Page() {
  return <OverviewPage />;
}
