import type { Metadata } from "next";

import ConfirmationSurface from "./ConfirmationSurface";

export const dynamic = "force-dynamic";

export const metadata: Metadata = {
  title: "Institutional Entrance — AXPT",
  description: "Secure institutional entrance.",
  referrer: "no-referrer",
  robots: {
    index: false,
    follow: false,
    nocache: true,
  },
};

export default function ConfirmationPage() {
  return <ConfirmationSurface />;
}
