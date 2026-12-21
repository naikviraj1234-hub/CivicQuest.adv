import { useState } from "react";
import { translate } from "./language";

const pageContent = {
  how: {
    eyebrow: "YOUR FIRST RUN · 5 STEPS",
    title: "Spot a problem.\nStart a chain reaction.",
    intro: "CivicQuest turns a real local issue into a clear mission the community can take on together.",
    cards: [
      ["01", "SPOT IT", "Notice a civic issue in your neighbourhood that people can safely help solve.", "👀"],
      ["02", "QUEST IT", "Add a short description, choose a category, attach a photo and confirm the location.", "📍"],
      ["03", "SOLVE IT", "Find an open quest on the live map and take action on the ground.", "⚡"],
      ["04", "PROVE IT", "Submit an after photo from the quest location. AI checks the evidence before completion.", "📸"],
      ["05", "EARN & REPEAT", "Verified work earns XP. Build your reputation, team up and take on another mission.", "🏆"],
    ],
    note: "XP is awarded by the server after the submitted proof passes verification.",
  },
  features: {
    eyebrow: "THE CIVICQUEST TOOLKIT",
    title: "Real-world missions.\nGame-day momentum.",
    intro: "Tools for finding local work, coordinating with citizens and tracking what the community has accomplished.",
    cards: [
      ["01", "LIVE QUEST MAP", "Explore nearby public quests and open a location cluster to choose a specific mission.", "🗺️"],
      ["02", "CIVICQUEST CAMERA", "Capture the issue report and resolution proof with the existing camera and upload flow.", "📷"],
      ["03", "AI-ASSISTED PROOF", "Submitted evidence is checked against the quest and its location before a completion reward is recorded.", "🔎"],
      ["04", "XP & PLAYER RANK", "Earn XP through verified actions, follow your level and compete on citizen and squad boards.", "✨"],
      ["05", "DAILY MISSIONS", "Pick up repeatable civic actions and claim rewards only after the server confirms completion.", "🎯"],
      ["06", "SQUADS & CITIZEN GIGS", "Create a squad, invite teammates to a quest and find citizens by their listed civic skills.", "🤝"],
      ["07", "IMPACT DASHBOARD", "Review aggregate community reports, verified completions and participation from live records.", "📊"],
      ["08", "PUBLIC WORKS TRACKER", "Follow large infrastructure issues, project updates and contractor claims with demo data clearly marked.", "🏗️"],
      ["09", "COMMUNITY VALIDATION", "Nearby citizens can add a separate local validation to a completed quest.", "✅"],
    ],
    note: "AI checks support evidence review; they do not replace local judgement or official inspection.",
  },
  about: {
    eyebrow: "WHY WE’RE HERE",
    title: "A better neighborhood\nstarts with one action.",
    intro: "CivicQuest is a community platform that makes everyday civic work easier to discover, coordinate and recognize.",
    cards: [
      ["01", "THE CHALLENGE", "Small issues can linger when it is unclear who can help, where to begin or whether anyone followed up.", "🌆"],
      ["02", "OUR MISSION", "Turn solvable local problems into visible, location-based quests that citizens can take on together.", "🧭"],
      ["03", "OUR APPROACH", "Combine community participation, proof review, player progression and transparent impact records.", "🧩"],
      ["04", "OUR VISION", "A future where contributing to a cleaner, greener and safer community feels achievable and worth repeating.", "🌱"],
    ],
    note: "CivicQuest is a civic participation platform. It is not a government service, and public works records may include clearly labeled demo data.",
  },
};

const faqItems = [
  ["How do I create a quest?", "Sign in, add a title and description, choose a category, attach a photo and confirm the location. The report is checked before it is published."],
  ["How do I complete a quest?", "Open an active quest, do the work safely, then submit a photo from the reported location. A completion reward is recorded only after proof approval."],
  ["How is XP earned?", "XP comes from eligible actions recorded by CivicQuest’s server, including verified quest activity and supported missions. The profile shows the reward history."],
  ["What does AI verification do?", "The AI service helps review whether submitted images provide evidence for the selected issue or its resolution. It can reject or defer evidence; it is not an official inspection."],
  ["Can I work with a squad?", "Yes. The profile has squad creation and invite-code joining for Duo, Trio and Squad sizes. Citizen Gigs can also help find teammates for public quests."],
  ["What is the difference between public and private quests?", "Public citizen quests can be discovered by the community. Private quests are limited to their creator. Institutional issues use the separate public works workflow."],
  ["Are public works budgets live government data?", "No. The tracker may show illustrative demo projects and rates. Demo records are labeled, and CivicQuest is not connected to government systems or banks."],
];

export default function InfoPage({ page, onBack, onNavigate, onStart, language = "en" }) {
  const t = (text) => translate(text, language);
  const [openFaq, setOpenFaq] = useState(0);
  if (page === "faq") return <main className="info-page story-page"><button onClick={onBack}>{t("← Home")}</button><span className="story-eyebrow">{t("PLAYER HELP DESK")}</span><h1>{t("Questions,")} <span>{t("answered.")}</span></h1><p className="story-intro">{t("A quick guide to quests, proof, rewards and working together.")}</p><section className="faq-list">{faqItems.map(([question, answer], index) => <details key={question} open={openFaq === index} onToggle={(event) => { if (event.currentTarget.open) setOpenFaq(index); }}><summary>{t(question)}<span>＋</span></summary><p>{t(answer)}</p></details>)}</section><button className="story-cta" onClick={onBack}>{t("Back to CivicQuest")}</button></main>;
  const content = pageContent[page] || pageContent.about;
  const title = typeof content.title === "string" ? content.title : "";
  return <main className="info-page story-page">
    <button onClick={onBack}>{t("← Home")}</button>
    <section className="story-hero"><span className="story-eyebrow">{t(content.eyebrow)}</span><h1>{title ? title.split("\n").map((line, i) => <span key={line}>{i > 0 && <br />}<span>{t(line)}</span></span>) : content.title}</h1><p className="story-intro">{t(content.intro)}</p><div className="story-orbit" aria-hidden="true"><span>🌿</span><i>✦</i><b>+XP</b></div></section>
    <section className="story-card-grid">{content.cards.map(([number, cardTitle, description, icon]) => <article className="story-card-premium" key={number}><div className="story-card-top"><span>{number} / {String(content.cards.length).padStart(2, "0")}</span><i>{icon}</i></div><h2>{t(cardTitle)}</h2><p>{t(description)}</p></article>)}</section>
    <aside className="story-note"><span>ⓘ</span>{t(content.note)}</aside>
    <section className="story-bottom-cta"><div><span className="story-eyebrow">{t("GOOD DEEDS. REAL IMPACT.")}</span><h2>{t("Ready to join the next quest?")}</h2></div><button className="story-cta" onClick={onStart || (() => onNavigate?.("dashboard"))}>{t("Explore CivicQuest")} <span>→</span></button></section>
    <footer className="story-footer"><strong>Civic<span>Quest</span></strong><span>{t("Community action, one quest at a time.")}</span><nav><button onClick={() => onNavigate?.("about")}>{t("About")}</button><button onClick={() => onNavigate?.("features")}>{t("Features")}</button><button onClick={() => onNavigate?.("how")}>{t("How it works")}</button><button onClick={() => onNavigate?.("faq")}>{t("FAQ")}</button></nav></footer>
  </main>;
}
