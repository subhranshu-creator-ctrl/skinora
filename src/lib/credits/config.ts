import type { AnalysisTierId } from "@/data/glowai4u";

/**
 * Authoritative server-side credit costs per analysis tier.
 * Never accept credit cost or new balance from client requests.
 */
export const ANALYSIS_CREDIT_COSTS: Readonly<Record<AnalysisTierId, number>> = {
  basic: 1,
  advanced: 1,
};

export function getConfiguredAnalysisCreditCost(tier: AnalysisTierId): number {
  return ANALYSIS_CREDIT_COSTS[tier] ?? 1;
}
