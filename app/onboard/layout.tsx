import type { Metadata } from "next";
import "./onboard.css";

export const metadata: Metadata = {
  title: "Client Onboarding | Strategic Visibility",
  description: "Your Strategic Visibility onboarding portal.",
  robots: { index: false, follow: false },
};

export default function OnboardLayout({ children }: Readonly<{ children: React.ReactNode }>) {
  return children;
}
