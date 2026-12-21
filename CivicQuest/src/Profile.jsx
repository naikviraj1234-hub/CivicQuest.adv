import { useEffect, useState } from "react";
import { api } from "./api";
import { translate } from "./language";

export default function Profile({ onBack, onLogout, onSignIn }) {
  const t = (text) => translate(text, localStorage.getItem("civicquest_language"));
  const [data, setData] = useState(null);
  const [squads, setSquads] = useState([]);
  const [squadName, setSquadName] = useState("");
  const [squadCapacity, setSquadCapacity] = useState("4");
  const [squadId, setSquadId] = useState("");
  const [squadMessage, setSquadMessage] = useState("");
  const [error, setError] = useState("");
  const load = () => { api.getProfile().then(setData).catch((e) => setError(e.message)); api.getMySquads().then((x) => setSquads(x.squads)).catch(() => {}); };
  useEffect(() => { load(); }, []);
  if (error) return <main className="info-page"><button onClick={onBack}>{t("← Back")}</button><h1>{t("Sign in required")}</h1><p>{error}</p><button className="start-quest-large" onClick={onSignIn}>{t("Sign in or create an account")}</button></main>;
  if (!data) return <main className="info-page"><p>{t("Loading your profile…")}</p></main>;
  const { user, raisedQuests, proofs } = data;
  return <main className="info-page"><button onClick={onBack}>{t("← Dashboard")}</button><button className="logout-button" onClick={onLogout}>{t("Log out")}</button>
    <h1>{user.name}'s {t("Profile")}</h1><p>{t("Level")} {user.level} · ⭐ {user.xp} XP · {t("Global rank")} #{data.reputation.rank}</p>
    <div className="reputation-grid"><article>{t("Civic contribution score")} <b>{data.reputation.civicScore}</b></article><article>{t("Created reports")} <b>{data.reputation.created}</b></article><article>{t("Verified completions")} <b>{data.reputation.completed}</b></article><article>{t("Successful proofs")} <b>{data.reputation.verified}</b></article></div>
    <section className="profile-badges"><span className="mission-kicker">{t("YOUR TROPHY CASE")}</span><h2>{t("Badges")}</h2>{data.badges.length?<div className="profile-badge-list">{data.badges.map(b=><span className={`badge-chip ${b === "Civic Conqueror" ? "conqueror-chip" : ""}`} key={b}>🏅 {t(b)}</span>)}</div>:<p>{t("Complete verified civic work to unlock specialist titles and rank badges.")}</p>}</section>
    <h2>{t("XP and reward history")}</h2>{data.transactions.length?data.transactions.map(t=><article className="info-card xp-ledger-row" key={t.id}><strong>+{t.amount} XP</strong><span>{t.details}</span><small>{new Date(t.created_at+"Z").toLocaleString()}</small></article>):<p>{t("No XP transactions yet.")}</p>}
    <h2>{t("Quests you raised")}</h2>{raisedQuests.length ? raisedQuests.map(q => <article className="info-card" key={q.id}><strong>{q.title}</strong><p>{q.description}</p><small>{q.category.replaceAll("_", " ")} · {q.status}</small><button onClick={async () => { await api.deleteQuest(q.id); load(); }}>{t("Delete my quest")}</button></article>) : <p>{t("You have not raised a quest yet.")}</p>}
    <h2>{t("Your proof history")}</h2>{proofs.length ? proofs.map(p => <article className="info-card" key={p.id}><strong>{p.quest_title}</strong><p>{t("Verification:")} {p.ai_status}</p></article>) : <p>{t("No proof submissions yet.")}</p>}
    <section className="squad-hub"><span className="mission-kicker">{t("SQUAD HUB")}</span><h2>{t("Build your team")}</h2><p>{t("Choose Duo, Trio or Squad. Share the unique invite code with players who should join.")}</p><div className="squad-actions"><input value={squadName} placeholder={t("Squad name")} onChange={(e)=>setSquadName(e.target.value)} /><select value={squadCapacity} onChange={(e)=>setSquadCapacity(e.target.value)}><option value="2">{t("Duo — 2 players")}</option><option value="3">{t("Trio — 3 players")}</option><option value="4">{t("Squad — 4 players")}</option></select><button onClick={async()=>{try{const squad=await api.createSquad(squadName,Number(squadCapacity));setSquadName("");setSquadMessage(`Squad created. Share code: ${squad.inviteCode}`);load();}catch(e){setSquadMessage(e.message)}}}>{t("Create squad")}</button><input value={squadId} placeholder={t("Invite code (e.g. CQ-A1B2C3)")} onChange={(e)=>setSquadId(e.target.value)} /><button onClick={async()=>{try{await api.joinSquad(squadId);setSquadMessage("You joined the squad!");load();}catch(e){setSquadMessage(e.message)}}}>{t("Join squad")}</button></div>{squadMessage&&<p>{t(squadMessage)}</p>}{squads.map(s=><article className="squad-card" key={s.id}><strong>{s.name}</strong><span>{t("Invite code:")} <b>{s.invite_code}</b> · {s.member_count}/{s.capacity} {t("players")}</span><div>{s.members.map(m=><small key={m.id}>⚡ {m.name} · Lv {m.level} · {m.xp} XP</small>)}</div></article>)}</section>
  </main>;
}
