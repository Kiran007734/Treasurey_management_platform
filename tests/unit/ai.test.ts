import assert from "node:assert/strict";
import test from "node:test";
import { suggestCategories } from "@/server/ai/categorization.service";
import { recommendTreasuryActions } from "@/server/ai/recommendation.service";
import { answerFinancialQuestion } from "@/server/ai/query.service";

test("deterministic financial signals do not report uncalibrated confidence scores", () => {
  const category = suggestCategories({ description: "Train travel" });
  const recommendations = recommendTreasuryActions({ balanceMinor: 0n, lowBalanceThresholdMinor: 1n, budgetUtilization: 0, overdueApprovals: 0, outstandingSponsors: 0, missingReceipts: 0 });
  const answer = answerFinancialQuestion("unmatched", []);

  assert.equal("confidence" in category, false);
  assert.equal("confidence" in recommendations[0], false);
  assert.equal("confidence" in answer, false);
});
