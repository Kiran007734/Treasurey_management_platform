const categoryRules: Array<{ category: string; terms: string[] }> = [
  { category: "Travel", terms: ["flight", "train", "travel", "uber", "cab", "hotel", "transport"] },
  { category: "Events", terms: ["event", "venue", "speaker", "supplies", "summit", "workshop"] },
  { category: "Marketing", terms: ["marketing", "design", "poster", "social", "campaign", "printing"] },
  { category: "Operations", terms: ["office", "software", "subscription", "stationery", "cafe", "internet"] },
];

export function suggestCategories(input: { description: string; merchant?: string; eventName?: string; amount?: string; historicalCategories?: string[] }) {
  const text = [input.description, input.merchant, input.eventName].filter(Boolean).join(" ").toLowerCase();
  const matches = categoryRules.map((rule) => ({ category: rule.category, hits: rule.terms.filter((term) => text.includes(term)).length })).filter((match) => match.hits > 0).sort((a, b) => b.hits - a.hits);
  const fallback = input.historicalCategories?.[0] ?? "Operations";
  const suggested = matches[0]?.category ?? fallback;
  const confidence = matches.length ? Math.min(0.96, 0.58 + matches[0].hits * 0.12) : 0.42;
  return { suggestedCategory: suggested, confidence, alternatives: matches.slice(1, 4).map((match) => match.category), explanation: matches.length ? "Matched merchant and description terms from the category rule set." : "No strong merchant signal; using the workspace history fallback.", modelVersion: "rules-v1" };
}
