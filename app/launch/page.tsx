import type { Metadata } from "next";
import { LaunchExperience } from "./launch-experience";
import "./launch.css";

export const metadata: Metadata = {
  title: "Launch Gocara",
  description: "Ready to Launch Gocara — UI/UX Audit & Code Engine.",
};

export default function LaunchPage() {
  return <LaunchExperience />;
}
