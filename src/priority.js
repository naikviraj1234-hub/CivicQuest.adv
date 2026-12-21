export function priorityFor(input = 0) {
  const impactScore = typeof input === "object" ? Number(input.impact_score) || 0 : Number(input) || 0;
  const configured = typeof input === "object" ? input.priority_level : null;
  if (configured === "critical") return { label: "Critical", className: "priority-high" };
  if (configured === "high") return { label: "High", className: "priority-high" };
  if (configured === "medium") return { label: "Medium", className: "priority-medium" };
  if (configured === "low") return { label: "Low", className: "priority-standard" };
  if (impactScore >= 90) return { label: "Critical", className: "priority-high" };
  if (impactScore >= 75) return { label: "High", className: "priority-high" };
  if (impactScore >= 50) return { label: "Medium", className: "priority-medium" };
  return { label: "Low", className: "priority-standard" };
}
