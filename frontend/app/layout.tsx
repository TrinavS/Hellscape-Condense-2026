import type { Metadata } from "next";
import "./globals.css";
import "./costing.css";
import { FleetProvider } from "./providers/FleetProvider";
import { AppShell } from "./components/AppShell";

export const metadata: Metadata = {
  title: "Wayfinder | Fleet intelligence",
  description: "A clear view of your fleet, drivers and active journeys.",
};

export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    <html lang="en">
      <body>
        <FleetProvider>
          <AppShell>{children}</AppShell>
        </FleetProvider>
      </body>
    </html>
  );
}
