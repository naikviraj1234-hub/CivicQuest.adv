import { useEffect, useState } from "react";
import { api } from "./api";

const categoryName = (value) => ({ garbage_collection: "Garbage collection", tree_plantation: "Tree plantation", road_damage: "Pothole" }[value] || "Anonymous / other civic issue");

export default function Leaderboard({ onBack }) {
  const [period, setPeriod] = useState("global");
  const [type, setType] = useState("users");
  const [data, setData] = useState([]);
  const [badges, setBadges] = useState(null);
  const [error, setError] = useState("");
  useEffect(() => { api.getLeaderboard(period, type).then((result) => setData(type === "teams" ? result.teams : result.users)).catch((e) => setError(e.message)); }, [period, type]);
  useEffect(() => { api.getLeaderboardBadges().then(setBadges).catch((e) => setError(e.message)); }, []);

  return <main className="info-page leaderboard-page">
    <button onClick={onBack}>← Home</button>
    <span className="mission-kicker">CIVIC REPUTATION</span>
    <h1>Community Leaderboard</h1>
    <p>Rankings use verified civic work. Become the top resolver in an issue and earn its specialist badge. Lead across all issues to claim Civic Conqueror.</p>

    {error && <p className="auth-error">{error}</p>}
    <section className="badge-arena">
      <div className="badge-arena-heading"><span>🏅</span><div><span className="mission-kicker">SPECIALIST TITLES</span><h2>Own your issue</h2><p>Current leaders in verified resolutions</p></div></div>
      <div className="category-badge-grid">
        {(badges?.categories || []).map((item) => <article className="category-badge-card" key={item.category}>
          <span className="category-badge-medal">✦</span><small>{categoryName(item.category)}</small><strong>{item.label}</strong>
          {item.leader ? <span className="category-badge-holder">{item.tied.length > 1 ? item.tied.map((person) => person.name).join(" · ") : item.leader.name}<em>{item.leader.resolved} verified</em></span> : <span className="category-badge-holder badge-unclaimed">Be the first to claim it</span>}
        </article>)}
      </div>
      <article className="conqueror-card"><span className="conqueror-emblem">♛</span><div><span className="mission-kicker">ALL-ISSUE CHAMPION</span><h3>Civic Conqueror</h3><p>Most verified resolutions across the three specialist issue types</p></div>{badges?.overall ? <strong className="conqueror-holder">{badges.overall.tied.map((person) => person.name).join(" · ")}<small>{badges.overall.resolved} quests · {badges.overall.issue_types} issue types</small></strong> : <strong className="conqueror-holder">Waiting for a champion<small>Complete a verified quest to enter the race</small></strong>}</article>
    </section>

    <div className="leaderboard-controls"><select value={period} onChange={(e) => setPeriod(e.target.value)}><option value="global">All time</option><option value="weekly">This week</option><option value="monthly">This month</option></select><select value={type} onChange={(e) => setType(e.target.value)}><option value="users">Citizens</option><option value="teams">Teams</option></select></div>
    {!data.length && !error ? <p>No leaderboard records yet.</p> : data.map((item, index) => <article className="info-card leaderboard-row" key={item.id}><strong>#{index + 1} {item.name}</strong><span>{type === "teams" ? `${item.members} members · ` : `Level ${item.level} · `}⭐ {item.xp} XP{period !== "global" ? ` · +${item.period_xp} XP this ${period === "weekly" ? "week" : "month"}` : ""}</span></article>)}
  </main>;
}
