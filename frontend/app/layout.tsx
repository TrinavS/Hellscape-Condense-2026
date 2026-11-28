import type { Metadata } from "next";
import "./globals.css";
import "./costing.css";

export const metadata: Metadata = {
  title: "Wayfinder | Fleet intelligence",
  description: "A clear view of your fleet, drivers and active journeys.",
};

export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    <html lang="en">
      <body>{children}</body>
    </html>
  );
}
