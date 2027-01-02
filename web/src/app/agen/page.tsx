"use client";

import { notFound } from "next/navigation";
import { AGENT_LAB } from "@/lib/api/http-client";
import { AgentWorkspace } from "@/components/agent/AgentWorkspace";

export default function AgentPage() {
  if (!AGENT_LAB) notFound();
  return <AgentWorkspace />;
}
