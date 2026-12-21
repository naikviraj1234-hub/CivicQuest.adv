import { useCallback, useEffect, useState } from "react";
import { api } from "./api";

const tags = ["garbage_collection","road_damage","tree_plantation","water_leakage","water_accumulation","drainage_blockage","stagnant_water","drain_overflow"];
const label = (tag) => tag.replaceAll("_", " ").replace(/\b\w/g, (c) => c.toUpperCase());

export default function Gigs({ onBack }) {
  const [user, setUser] = useState(null); const [skills, setSkills] = useState([]); const [filter, setFilter] = useState("");
  const [citizens, setCitizens] = useState([]); const [quests, setQuests] = useState([]); const [questId, setQuestId] = useState("");
  const [collaborations, setCollaborations] = useState([]); const [messages, setMessages] = useState({}); const [drafts, setDrafts] = useState({});
  const [notice, setNotice] = useState(""); const [error, setError] = useState("");
  const load = useCallback(async () => {
    try {
      const [me, skillData, directory, collabs, questData] = await Promise.all([api.getMe(), api.getMySkills(), api.getCitizens(filter), api.getCollaborations(), api.getQuests()]);
      setUser(me); setSkills(skillData.skills); setCitizens(directory.citizens); setCollaborations(collabs.collaborations); setQuests(questData.quests.filter((q) => q.creator_id === me.id && q.visibility === "public"));
    } catch (e) { setError(e.message); }
  }, [filter]);
  useEffect(() => { const timer = setTimeout(() => { void load(); }, 0); return () => clearTimeout(timer); }, [load]);
  const act = async (fn, success) => { setError(""); setNotice(""); try { await fn(); if (success) setNotice(success); await load(); } catch (e) { setError(e.message); } };
  const showMessages = async (id) => { try { const data = await api.getCollaborationMessages(id); setMessages((prev) => ({ ...prev, [id]: data.messages })); } catch (e) { setError(e.message); } };
  if (!user) return <main className="info-page"><button onClick={onBack}>← Dashboard</button><h1>Sign in to find a teammate</h1><p>{error || "Loading your collaboration hub…"}</p></main>;
  return <main className="info-page gigs-page">
    <button onClick={onBack}>← Dashboard</button><span className="mission-kicker">CITIZEN GIGS</span><h1>Find a teammate</h1>
    <p>Meet citizens by civic skill, invite them to a public quest, and coordinate in a private in-app conversation. Email and phone details are never shown.</p>
    {error && <p className="auth-error">{error}</p>}{notice && <p className="gig-notice">{notice}</p>}
    <section className="info-card"><h2>Your skill tags</h2><p>Choose the civic work you know how to do. Other citizens can find you by these tags.</p><div className="skill-tags">{tags.map((tag) => <label key={tag}><input type="checkbox" checked={skills.includes(tag)} onChange={(e) => setSkills((old) => e.target.checked ? [...old,tag] : old.filter((x) => x!==tag))}/>{label(tag)}</label>)}</div><button onClick={() => act(() => api.saveMySkills(skills), "Your civic skills are saved.")}>Save my skills</button></section>
    <section className="info-card"><h2>Find citizens by skill</h2><select value={filter} onChange={(e) => setFilter(e.target.value)}><option value="">All citizens</option>{tags.map((tag) => <option key={tag} value={tag}>{label(tag)}</option>)}</select>
      <label>Invite them to your public quest<select value={questId} onChange={(e) => setQuestId(e.target.value)}><option value="">Choose a quest</option>{quests.map((q) => <option key={q.id} value={q.id}>{q.title}</option>)}</select></label>
      <div className="gig-directory">{citizens.length ? citizens.map((citizen) => <article className="info-card gig-citizen" key={citizen.id}><strong>{citizen.name}</strong><span>Level {citizen.level} · ⭐ {citizen.xp} XP · {citizen.successful_verifications} verified completions</span><div className="skill-tags">{citizen.skills.map((tag) => <small key={tag}>{label(tag)}</small>)}</div><button disabled={!questId} onClick={() => act(() => api.inviteCollaborator(questId,citizen.id), `Invitation sent to ${citizen.name}.`)}>Invite to quest</button></article>) : <p>No citizens match yet. Users can add tags from this page.</p>}</div>
    </section>
    <section><h2>Invitations and collaboration</h2>{collaborations.length ? collaborations.map((c) => <article className="info-card collaboration-card" key={c.id}><strong>{c.title}</strong><p>{c.invited_by===user.id?`You invited ${c.invitee_name}`:`${c.inviter_name} invited you`}</p><span className={`collaboration-status ${c.status}`}>{c.status}</span>
      {c.status==="pending"&&c.user_id===user.id&&<div><button onClick={() => act(() => api.respondCollaboration(c.id,"accepted"),"Invite accepted. You can now message your teammate.")}>Accept</button><button onClick={() => act(() => api.respondCollaboration(c.id,"declined"),"Invite declined.")}>Decline</button></div>}
      {c.status==="accepted"&&<div className="gig-chat"><button onClick={() => showMessages(c.id)}>Open conversation</button>{messages[c.id]&&<><div className="gig-messages">{messages[c.id].map((m)=><p key={m.id}><b>{m.sender_name}:</b> {m.body}</p>)}</div><form onSubmit={(e)=>{e.preventDefault();const body=drafts[c.id]||"";act(async()=>{await api.sendCollaborationMessage(c.id,body);setDrafts((d)=>({...d,[c.id]:""}));await showMessages(c.id);},"");}}><input value={drafts[c.id]||""} maxLength="1000" placeholder="Message your teammate" onChange={(e)=>setDrafts((d)=>({...d,[c.id]:e.target.value}))}/><button>Send</button></form></>}</div>}
    </article>) : <p>No gig invitations yet.</p>}</section>
  </main>;
}
