const API_BASE_URL = import.meta.env.VITE_API_BASE_URL || "http://localhost:4000";

async function request(path, options = {}) {
  const token = localStorage.getItem("civicquest_token");
  let response;
  try {
    response = await fetch(`${API_BASE_URL}${path}`, {
      ...options,
      headers: { ...(token ? { Authorization: `Bearer ${token}` } : {}), ...(options.headers || {}) },
    });
  } catch {
    throw new Error("Cannot reach the CivicQuest server. Make sure the API is running with `npm run server` in the CivicQuest folder, then try again.");
  }
  const payload = await response.json().catch(() => ({}));
  if (!response.ok) throw new Error(payload.error || "Something went wrong");
  return payload;
}

export const api = {
  health: () => request("/health"),
  getStats: () => request("/stats"),
  getMe: () => request("/users/me"),
  getQuests: () => request("/quests"),
  getProfile: () => request("/users/me/profile"),
  getLeaderboard: (period = "global", type = "users") => request(`/leaderboard?period=${period}&type=${type}`),
  getLeaderboardBadges: () => request("/leaderboard/badges"),
  getImpact: () => request("/impact"),
  getQuestList: (status = "active") => request(`/quests?status=${status}`),
  getValidationSummary: (id) => request(`/quests/${id}/validation`),
  submitValidation: (id, body) => request(`/quests/${id}/validation`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) }),
  completeMapMission: () => request("/missions/daily/map/complete", { method: "POST" }),
  getMissions: () => request("/missions/daily"),
  getMissionHistory: () => request("/missions/history"),
  claimMission: (key) => request(`/missions/daily/${key}/claim`, { method: "POST" }),
  getMySquads: () => request("/squads/me"),
  createSquad: (name, capacity) => request("/squads", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ name, capacity }) }),
  joinSquad: (inviteCode) => request("/squads/join", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ inviteCode }) }),
  deleteQuest: (id) => request(`/quests/${id}`, { method: "DELETE" }),
  authenticate: (mode, credentials) => request(`/auth/${mode}`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(credentials) }),
  createQuest: ({ title, description, category, visibility, issue_scope, photo, location }) => {
    const form = new FormData();
    form.append("title", title);
    form.append("description", description);
    form.append("category", category);
    form.append("visibility", visibility || "public");
    form.append("issue_scope", issue_scope || "citizen");
    form.append("photo", photo, "quest-photo.jpg");
    form.append("latitude", location.lat);
    form.append("longitude", location.lng);
    return request("/quests", { method: "POST", body: form });
  },
  submitProof: ({ questId, photo, location }) => {
    const form = new FormData();
    form.append("photo", photo, "proof.jpg");
    form.append("latitude", location.lat);
    form.append("longitude", location.lng);
    return request(`/quests/${questId}/proof`, { method: "POST", body: form });
  },
  verifyProof: (questId) => request(`/quests/${questId}/verify`, { method: "POST", headers: { "Content-Type": "application/json" }, body: "{}" }),
  completeQuest: (questId) => request(`/quests/${questId}/complete`, { method: "POST" }),
  getEscalations: () => request("/escalations"),
  getEscalation: (id) => request(`/escalations/${id}`),
  supportEscalation: (id, location) => request(`/escalations/${id}/support`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(location) }),
  getContractors: () => request("/contractors"),
  getContractor: (id) => request(`/contractors/${id}`),
  getContractorWorkspace: () => request("/contractor/workspace"),
  getProjectMessages: (id) => request(`/escalations/${id}/messages`),
  sendProjectMessage: (id, body) => request(`/escalations/${id}/messages`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ body }) }),
  saveFundPlan: (id, amounts) => request(`/escalations/${id}/fund-plan`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ amounts }) }),
  postContractorProgress: (id, progress) => request(`/escalations/${id}/contractor-progress`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(progress) }),
  getCostBenchmarks: (latitude, longitude) => request(`/cost-benchmarks?latitude=${latitude}&longitude=${longitude}`),
  getAuthorityAccess: () => request("/authority/access"),
  createContractor: (body) => request("/authority/contractors", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) }),
  updateEscalation: (id, body) => request(`/authority/escalations/${id}/status`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) }),
  addEscalationExpense: (id, body) => request(`/escalations/${id}/claims`, { method: "POST", body }),
  reviewExpenseClaim: (id, body) => request(`/authority/expense-claims/${id}/review`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) }),
  submitEscalationProgress: (id, photo) => { const form = new FormData(); form.append("photo", photo, photo.name || "daily-progress.jpg"); return request(`/escalations/${id}/progress`, { method: "POST", body: form }); },
  rateContractor: (id, rating, comment) => request(`/escalations/${id}/rate`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ rating, comment }) }),
  getCitizens: (skill) => request(`/citizens${skill ? `?skill=${encodeURIComponent(skill)}` : ""}`),
  getMySkills: () => request("/users/me/skills"),
  saveMySkills: (skills) => request("/users/me/skills", { method: "PUT", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ skills }) }),
  getCollaborations: () => request("/collaborations"),
  inviteCollaborator: (questId, userId) => request(`/quests/${questId}/collaborators`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ user_id: userId }) }),
  respondCollaboration: (id, status) => request(`/collaborations/${id}/respond`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ status }) }),
  getCollaborationMessages: (id) => request(`/collaborations/${id}/messages`),
  sendCollaborationMessage: (id, body) => request(`/collaborations/${id}/messages`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ body }) }),
};
