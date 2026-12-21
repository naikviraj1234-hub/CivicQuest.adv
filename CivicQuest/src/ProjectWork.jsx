import { useEffect, useState } from "react";
import { api } from "./api";

const dateLabel = (date) => new Date(date.replace(" ", "T") + "Z").toLocaleString();

export function ContractorProfile({ id, onClose, onJob }) {
  const [profile, setProfile] = useState(null);
  const [error, setError] = useState("");
  useEffect(() => {
    let active = true;
    api.getContractor(id).then(result => { if (active) setProfile(result); })
      .catch(problem => { if (active) setError(problem.message); });
    return () => { active = false; };
  }, [id]);
  return <section className="info-card project-work-card">
    <button type="button" onClick={onClose}>Close contractor record</button>
    <h2>{profile ? profile.name + " · " + profile.company : "Contractor record"}</h2>
    {error && <p role="alert">{error}</p>}
    {!profile && !error && <p>Loading record…</p>}
    {profile && <>
      {profile.is_demo ? <p>Demo contractor profile</p> : null}
      <p>{profile.specialties}</p>
      <h3>Previous work and references</h3>
      <p className="project-message-body">{profile.submitted_record || "No external work record has been entered."}</p>
      <h3>Projects tracked in CivicQuest</h3>
      {profile.jobs.length ? <ul>{profile.jobs.map(job => <li key={job.id}>
        {onJob ? <button type="button" onClick={() => { onClose(); onJob(job.id); }}>{job.title}</button> : job.title}
        {" · "}{job.status.replaceAll("_", " ")}{job.is_demo ? " · Demo" : ""}
      </li>)}</ul> : <p>No tracked projects yet.</p>}
    </>}
  </section>;
}

export function ProjectFunding({ details, categories, money }) {
  const rows = categories.map(category => {
    const claims = details.expenses.filter(expense => expense.category === category);
    return {
      category,
      planned: details.fund_plan[category] || 0,
      claimed: claims.reduce((sum, claim) => sum + Number(claim.amount || 0), 0),
      approved: claims.reduce((sum, claim) => sum + Number(claim.approved_amount || 0), 0),
      paid: claims.reduce((sum, claim) => sum + Number(claim.paid_amount || 0), 0),
    };
  });
  if (!rows.length) return null;
  return <section className="project-work-card">
    <h3>Demo fund distribution</h3>
    <div className="project-funding-table"><table>
      <thead><tr><th scope="col">Category</th><th scope="col">Planned</th><th scope="col">Claimed</th><th scope="col">Approved</th><th scope="col">Paid (demo)</th></tr></thead>
      <tbody>{rows.map(row => <tr key={row.category}><th scope="row">{row.category}</th><td>{money(row.planned)}</td><td>{money(row.claimed)}</td><td>{money(row.approved)}</td><td>{money(row.paid)}</td></tr>)}</tbody>
    </table></div>
  </section>;
}

export function ContractorWork({ details, categories, run }) {
  const [amounts, setAmounts] = useState(details.fund_plan);
  const [percent, setPercent] = useState("");
  const [note, setNote] = useState("");
  const [pending, setPending] = useState(false);
  const [confirmation, setConfirmation] = useState("");
  async function save(event, action, confirmationText) {
    event.preventDefault();
    setPending(true);
    setConfirmation("");
    try {
      const result = await run(action);
      if (result) setConfirmation(confirmationText);
      return result;
    } finally {
      setPending(false);
    }
  }
  return <section className="project-work-card">
    <h3>Manage assigned work</h3>
    {confirmation && <p role="status">{confirmation}</p>}
    {categories.length > 0 && <form onSubmit={event => save(event, () => api.saveFundPlan(details.issue.id, amounts), "Demo fund plan saved.")}>
      <h4>Plan the demo allocation</h4>
      <div className="project-fund-inputs">{categories.map(category => <label key={category}>{category} (INR)
        <input type="number" min="0" step="0.01" value={amounts[category] ?? ""} onChange={event => setAmounts({ ...amounts, [category]: event.target.value })}/>
      </label>)}</div>
      <button disabled={pending || details.issue.budget_amount == null}>Save fund plan</button>
      {details.issue.budget_amount == null && <small>Ask the authority to set a demo allocation.</small>}
    </form>}
    <form onSubmit={async event => {
      const result = await save(event, () => api.postContractorProgress(details.issue.id, { percent: Number(percent), note }), "Public progress update posted.");
      if (result) { setPercent(""); setNote(""); }
    }}>
      <h4>Post a public progress update</h4>
      <label>Work completed (%)<input type="number" required min="0" max="100" step="1" value={percent} onChange={event => setPercent(event.target.value)}/></label>
      <label>Work done and next steps<textarea required maxLength="1000" value={note} onChange={event => setNote(event.target.value)}/></label>
      <button disabled={pending}>Publish progress</button>
    </form>
  </section>;
}

export function ProjectConversation({ issueId }) {
  const [messages, setMessages] = useState([]);
  const [body, setBody] = useState("");
  const [error, setError] = useState("");
  const [sending, setSending] = useState(false);
  useEffect(() => {
    let active = true;
    const refresh = async () => {
      try {
        const result = await api.getProjectMessages(issueId);
        if (active) { setMessages(result.messages); setError(""); }
      } catch (problem) {
        if (active) { setMessages([]); setError(problem.message); }
      }
    };
    void refresh();
    const timer = setInterval(refresh, 5000);
    return () => { active = false; clearInterval(timer); };
  }, [issueId]);

  async function sendMessage(event) {
    event.preventDefault();
    setSending(true);
    setError("");
    try {
      await api.sendProjectMessage(issueId, body);
      setBody("");
      setMessages((await api.getProjectMessages(issueId)).messages);
    } catch (problem) {
      setError(problem.message);
    } finally {
      setSending(false);
    }
  }

  return <section className="project-work-card">
    <h3>Private project conversation</h3>
    <p>Visible to the reporter, assigned contractor and authorized reviewers.</p>
    {error && <p role="alert">{error}</p>}
    {messages.length ? <ol className="project-messages">{messages.map(message => <li key={message.id}>
      <b>{message.sender} · {message.sender_role}</b><p className="project-message-body">{message.body}</p><small>{dateLabel(message.created_at)}</small>
    </li>)}</ol> : <p>No messages yet.</p>}
    <form onSubmit={sendMessage}>
      <label>Message<textarea required maxLength="2000" value={body} onChange={event => setBody(event.target.value)}/></label>
      <button disabled={sending || !body.trim()}>Send message</button>
    </form>
  </section>;
}
