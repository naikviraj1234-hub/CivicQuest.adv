import { useEffect, useRef, useState } from "react";
import LiveMap from "./LiveMap";
import { api } from "./api";
import { priorityFor } from "./priority";
import Profile from "./Profile";
import Leaderboard from "./Leaderboard";
import InfoPage from "./InfoPage";
import DailyMissions from "./DailyMissions";
import EscalationCenter from "./EscalationCenter";
import Gigs from "./Gigs";
import ImpactDashboard from "./ImpactDashboard";
import { LANGUAGES, translate } from "./language";
import "./App.css";
const categoryLabel = (category = "civic action") => ({ road_damage: "Pothole", garbage_collection: "Garbage collection", tree_plantation: "Tree plantation", anonymous: "Anonymous civic issue" }[category] || "Anonymous civic issue");
function App() {
  const [screen, setScreen] = useState("home");
  const [language, setLanguage] = useState(() => localStorage.getItem("civicquest_language") || "");
  const t = (text) => translate(text, language);
  const chooseLanguage = (code) => { setLanguage(code); localStorage.setItem("civicquest_language", code); };
  const [darkMode, setDarkMode] = useState(() => localStorage.getItem("civicquest_theme") === "dark");
  const [routeInfo, setRouteInfo] = useState(null);
  const [distanceToQuest, setDistanceToQuest] = useState(null);
  const isNearQuest =
  distanceToQuest !== null && distanceToQuest <= 50;
  const [cameraOpen, setCameraOpen] = useState(false);
  const videoRef = useRef(null);
  const streamRef = useRef(null);
  const [capturedPhoto, setCapturedPhoto] = useState(null);
  const [questTitle, setQuestTitle] = useState("");
  const [questDescription, setQuestDescription] = useState("");
  const [questLocation, setQuestLocation] = useState(null);
  const [questCategory, setQuestCategory] = useState("garbage_collection");
  const [questVisibility, setQuestVisibility] = useState("public");
  const [questScope, setQuestScope] = useState("citizen");
  const [selectedQuest, setSelectedQuest] = useState(null);
  const [proofState, setProofState] = useState("");
  const [proofError, setProofError] = useState("");
  const [proofSubmitted, setProofSubmitted] = useState(false);
  const [completionXp, setCompletionXp] = useState(null);
  const [isSavingQuest, setIsSavingQuest] = useState(false);
  const [authOpen, setAuthOpen] = useState(false);
  const [authMode, setAuthMode] = useState("login");
  const [authForm, setAuthForm] = useState({ name: "", email: "", password: "" });
  const [authError, setAuthError] = useState("");
  const [publicData, setPublicData] = useState({ stats: { activeCitizens: 0, completedQuests: 0, activeQuests: 0 }, quests: [] });
  const [backend, setBackend] = useState({ loading: true, online: false, user: null, questCount: 0, quests: [] });
  // Dashboard identity must always follow the authenticated backend user.
  const totalXp = backend.user?.xp ?? 0;
  const currentLevel = backend.user?.level ?? 1;
  const currentUserName = backend.user?.name ?? "Citizen";
  const levelXp = totalXp % 1000;

  useEffect(() => {
    document.documentElement.dataset.theme = darkMode ? "dark" : "light";
    localStorage.setItem("civicquest_theme", darkMode ? "dark" : "light");
  }, [darkMode]);
  const themeSwitch = <button className="theme-toggle" type="button" aria-label={`${t("Switch to")} ${t(darkMode ? "light" : "dark")} ${t("mode")}`} aria-pressed={darkMode} onClick={() => setDarkMode((value) => !value)}><span>{darkMode ? "☀️" : "🌙"}</span><b>{t(darkMode ? "Light" : "Dark")}</b></button>;

  useEffect(() => {
    let active = true;
    Promise.all([api.health(), api.getMe(), api.getQuests()])
      .then(([, user, questData]) => {
        if (active) setBackend({ loading: false, online: true, user, questCount: questData.quests.length, quests: questData.quests });
      })
      .catch(() => {
        if (active) setBackend((current) => ({ ...current, loading: false, online: false }));
      });
    return () => { active = false; };
  }, []);

  useEffect(() => {
    Promise.all([api.getStats(), api.getQuests()]).then(([stats, data]) => setPublicData({ stats, quests: data.quests.filter((quest) => quest.visibility === "public").slice(0, 3) })).catch(() => {});
  }, []);
  useEffect(() => {
    if (screen !== "dashboard" || !localStorage.getItem("civicquest_token")) return;
    Promise.all([api.getMe(), api.getQuests()]).then(([user, data]) => setBackend((current) => ({ ...current, loading: false, online: true, user, quests: data.quests, questCount: data.quests.length }))).catch(() => {});
  }, [screen]);
  useEffect(() => { if (screen === "map" && localStorage.getItem("civicquest_token")) api.completeMapMission().catch(() => {}); }, [screen]);
  
useEffect(() => {
  if (!cameraOpen) return;

  let active = true;

  navigator.mediaDevices
    .getUserMedia({
      video: {
        facingMode: "environment",
      },
      audio: false,
    })
    .then((stream) => {
      if (!active) {
        stream.getTracks().forEach((track) => track.stop());
        return;
      }

      streamRef.current = stream;

      if (videoRef.current) {
        videoRef.current.srcObject = stream;
      }
    })
    .catch((error) => {
      console.error("Camera error:", error);
      alert("Camera permission was denied or the camera is unavailable.");
      setCameraOpen(false);
    });

  return () => {
    active = false;

    if (streamRef.current) {
      streamRef.current
        .getTracks()
        .forEach((track) => track.stop());

      streamRef.current = null;
    }
  };
}, [cameraOpen]);
  const startQuest = () => {
    if (!localStorage.getItem("civicquest_token")) { setAuthOpen(true); return; }
    setScreen("dashboard");
  };

  const submitAuth = async (event) => {
    event.preventDefault();
    setAuthError("");
    try {
      const { token } = await api.authenticate(authMode === "login" ? "login" : "register", authForm);
      localStorage.setItem("civicquest_token", token);
      setAuthOpen(false);
      setScreen("dashboard");
      window.location.reload();
    } catch (error) { setAuthError(error.message); }
  };

  if (!language) return (
    <main className="language-page"><section className="language-card">
      <div className="logo"><div className="logo-mark">CQ</div><div>Civic<span>Quest</span></div></div>
      <span className="language-eyebrow">🌍 CivicQuest</span><h1>Choose your language</h1>
      <p>Use CivicQuest in the language you’re most comfortable with.</p>
      <div className="language-options">{LANGUAGES.map((item) => <button type="button" key={item.code} onClick={() => chooseLanguage(item.code)}><strong>{item.native}</strong><span>{item.label}</span><b>→</b></button>)}</div>
      <small>You can change this anytime from the menu.</small>
    </section></main>
  );

  if (authOpen) return (
    <main className="auth-page">
      <section className="auth-card">
        <div className="logo"><div className="logo-mark">CQ</div><div>Civic<span>Quest</span></div></div>
        <h1>{authMode === "login" ? "Welcome back" : "Join CivicQuest"}</h1>
        <p>{authMode === "login" ? "Sign in to see your own quests, XP and proof history." : "Create your personal civic-action account."}</p>
        <form onSubmit={submitAuth} className="auth-form">
          {authMode === "register" && <input required placeholder="Your name" value={authForm.name} onChange={(e) => setAuthForm({ ...authForm, name: e.target.value })} />}
          <input required type="email" placeholder="Email address" value={authForm.email} onChange={(e) => setAuthForm({ ...authForm, email: e.target.value })} />
          <input required minLength="8" type="password" placeholder="Password (8+ characters)" value={authForm.password} onChange={(e) => setAuthForm({ ...authForm, password: e.target.value })} />
          {authError && <p className="auth-error">{authError}</p>}
          <button className="start-quest-large" type="submit">{authMode === "login" ? "Sign in" : "Create account"}</button>
        </form>
        <button className="auth-switch" onClick={() => { setAuthMode(authMode === "login" ? "register" : "login"); setAuthError(""); }}>
          {authMode === "login" ? "New here? Create an account" : "Already have an account? Sign in"}
        </button>
        <button className="back-button" onClick={() => setAuthOpen(false)}>← Back to home</button>
      </section>
    </main>
  );
  if (screen === "profile") return <Profile onBack={() => setScreen("dashboard")} onSignIn={() => { setAuthOpen(true); setAuthMode("login"); setAuthError(""); }} onLogout={() => { localStorage.removeItem("civicquest_token"); setScreen("home"); }} />;
  if (screen === "leaderboard") return <Leaderboard onBack={() => setScreen("home")} />;
  if (["how", "features", "about", "faq"].includes(screen)) return <InfoPage page={screen} language={language} onBack={() => setScreen("home")} onNavigate={setScreen} onStart={startQuest} />;
  if (screen === "missions") return <DailyMissions onBack={() => setScreen("dashboard")} />;
  if (screen === "escalations") return <EscalationCenter key="escalations" onBack={() => setScreen("dashboard")} onWorkspace={() => setScreen("contractor")} />;
  if (screen === "contractor") return <EscalationCenter key="contractor" workspace onBack={() => setScreen("escalations")} />;
  if (screen === "gigs") return <Gigs onBack={() => setScreen("dashboard")} />;
  if (screen === "impact") return <ImpactDashboard onBack={() => setScreen("dashboard")} />;
  

  /* =========================
     QUEST COMPLETE
  ========================= */
if (screen === "map") {
  return (
    <div className="map-page">

      <header className="dashboard-nav">

        <div className="logo">
          <div className="logo-mark">CQ</div>

          <div>
            Civic<span>Quest</span>
          </div>
        </div>

        <div className="player-info">

          <span>{t("✨ CivicQuest player")}</span>

          <span>⭐ {totalXp} XP</span>

          <button
            onClick={() => setScreen("dashboard")}
          >
            Dashboard
          </button>

        </div>

      </header>

      <main className="map-container">

        <div className="map-top">

          <div>
            <span className="map-label">
              📍 LIVE QUEST MAP
            </span>

            <h1>Quests Near You</h1>

            <p>
              Find real-world civic challenges
              around your location.
            </p>
          </div>

          <div className="location-pill">
            🟢 Live Tracking
          </div>

        </div>

        <LiveMap
          onQuestClick={(quest) => { setSelectedQuest(quest); setScreen("quest"); }}
        />

      </main>

    </div>
  );
}
if (screen === "navigation") {
  return (
    <div className="navigation-page">

      <header className="dashboard-nav">

        <div className="logo">

          <div className="logo-mark">
            CQ
          </div>

          <div>
            Civic<span>Quest</span>
          </div>

        </div>

        <div className="player-info">

          <span>⭐ {totalXp} XP</span>

          <button
            onClick={() => setScreen("quest")}
          >
            ← Quest
          </button>

        </div>

      </header>

      <main className="navigation-container">

        <div className="navigation-header">

          <span className="map-label">
            🧭 CIVICQUEST NAVIGATION
          </span>

          <h1>
            {selectedQuest?.title || "Civic quest"}
          </h1>

          <p>
            Follow the route to reach your civic quest.
          </p>

        </div>

        <div className="navigation-map">

          <LiveMap
  onQuestClick={() => {}}
  onRouteInfo={setRouteInfo}
  onDistanceUpdate={setDistanceToQuest}

/>

          <div className="navigation-overlay">

            <div className="navigation-distance">

              <span>
                📍 QUEST DESTINATION
              </span>

             <strong>
  {distanceToQuest !== null
    ? `${Math.round(distanceToQuest)}m`
    : "Calculating..."}
</strong>
              <small>
  {routeInfo
    ? `Approx. ${Math.ceil(routeInfo.duration / 60)} min`
    : "Calculating..."}
</small>
            </div>

            <div className="navigation-direction">

  <div className="direction-icon">
    🧭
  </div>

  <div>
    <strong>
  {isNearQuest
    ? "🎉 You're near the quest!"
    : "🧭 Follow the highlighted route"}
</strong>

<span>
  {isNearQuest
    ? "You can start the quest now."
    : `${Math.round(distanceToQuest || 0)}m remaining • Continue toward the quest`}
</span>
  </div>

</div>
            <button
  className="navigation-start-button"
  disabled={!isNearQuest}
  onClick={() => setScreen("activeQuest")}
>
  {isNearQuest
    ? "🚀 I've Arrived — Start Quest"
    : "🚶 Keep Navigating"}
</button>
          </div>

        </div>

      </main>

    </div>
  );
}
<button
  className="start-quest-large"
  onClick={() => setScreen("proof")}
>
  📸 Submit Proof
</button>
if (screen === "createQuest" && !cameraOpen) {
  return (
    <div className="quest-details-page">

      <header className="dashboard-nav">

        <div className="logo">
          <div className="logo-mark">CQ</div>

          <div>
            Civic<span>Quest</span>
          </div>
        </div>

        <div className="player-info">
          <span>⭐ {totalXp} XP</span>
        </div>

      </header>

      <main className="quest-details">

        <div className="quest-details-card">

          <div className="big-quest-icon">
            📸
          </div>

          <span className="quest-category">
            CREATE A QUEST
          </span>

          <h1>Report a Civic Problem</h1>

          <p className="quest-description">
            Found something that needs fixing?
            Create a quest and help your community solve it.
          </p>

          <div className="create-quest-form">
<label>
  📸 Proof Photo
</label>

<button
  type="button"
  className="proof-upload-box"
  onClick={() => {
  setCapturedPhoto(null);
  setCameraOpen(true);
}}
>
  <span>📷</span>

  <strong>
    {capturedPhoto
      ? "Photo Captured ✓"
      : "Open CivicQuest Camera"}
  </strong>

  <small>
    {capturedPhoto
      ? "Your proof photo is ready"
      : "Take a photo of the civic problem"}
  </small>
</button>
            <label>
              Quest Title
            </label>

            <input
  type="text"
  placeholder="e.g. Garbage near my street"
  value={questTitle}
  onChange={(e) => setQuestTitle(e.target.value)}
/>
            <label>
              Description
            </label>

            <textarea
  placeholder="Describe the civic problem..."
  rows="4"
  value={questDescription}
  onChange={(e) => setQuestDescription(e.target.value)}
/>
            <label>Quest category</label>
            <select value={questCategory} onChange={(e) => setQuestCategory(e.target.value)}>
              <option value="garbage_collection">Garbage collection</option>
              <option value="road_damage">Pothole</option>
              <option value="tree_plantation">Tree plantation</option>
              <option value="anonymous">Anonymous / other civic issue</option>
            </select>
            <label>Can this be solved by a citizen?</label>
            <select value={questScope} onChange={(e) => setQuestScope(e.target.value)}>
              <option value="citizen">Yes — a person or community can handle it</option>
              <option value="institutional">No — it needs municipal or institutional work</option>
            </select>
            {questScope === "institutional" && <small className="quest-visibility-note">This will go to the public escalation tracker for authority review. It will not appear as a citizen quest.</small>}
            {questScope === "citizen" && <>
            <label>Who can solve this quest?</label>
            <select value={questVisibility} onChange={(e) => setQuestVisibility(e.target.value)}>
              <option value="public">Public — anyone, including me, can solve it</option>
              <option value="private">Private — only I can solve it</option>
            </select>
            <small className="quest-visibility-note">Private quests are only visible to you. Public quests appear on the community dashboard and map.</small>
            </>}
            <label>
              📍 Location
            </label>

            <button
              type="button"
              className="location-button"
              onClick={async () => {
                navigator.geolocation.getCurrentPosition(
                  (position) => {
  setQuestLocation({
    lat: position.coords.latitude,
    lng: position.coords.longitude,
  });

  alert("📍 Location captured!");
},
                  () => {
                    alert("Unable to get your location.");
                  }
                );
              }}
            >
              📍 Use My Current Location
            </button>

            <div className="quest-creator-reward">
              <span>🎁 AI-verified report reward</span>
              <strong>Up to +50 XP</strong>
            </div>

            <button
              className="start-quest-large"
              onClick={async () => {
  if (!capturedPhoto) {
    alert("📸 Please add a photo first.");
    return;
  }

  if (!questTitle.trim()) {
    alert("📝 Please enter a quest title.");
    return;
  }

  if (!questDescription.trim()) {
    alert("📄 Please enter a description.");
    return;
  }

  if (!questLocation) {
    alert("📍 Please add the quest location.");
    return;
  }

  try {
    setIsSavingQuest(true);
    const photoBlob = await fetch(capturedPhoto).then((response) => response.blob());
    const { quest: createdQuest } = await api.createQuest({
      title: questTitle,
      description: questDescription,
      category: questCategory,
      visibility: questVisibility,
      issue_scope: questScope,
      photo: photoBlob,
      location: questLocation,
    });
    setBackend((current) => ({ ...current, quests: [createdQuest, ...current.quests.filter((q) => q.id !== createdQuest.id)], questCount: current.questCount + 1 }));
    setSelectedQuest(createdQuest);
    setQuestTitle("");
    setQuestDescription("");
    setCapturedPhoto(null);
    alert(questScope === "institutional" ? "Issue submitted to the institutional escalation tracker." : "Quest created and published to the live map!");
    setScreen(questScope === "institutional" ? "escalations" : "dashboard");
  } catch (error) {
    alert(`Unable to create quest: ${error.message}`);
  } finally {
    setIsSavingQuest(false);
  }
}}
              disabled={isSavingQuest}
            >
              {isSavingQuest ? "Saving quest..." : "🚀 Create Quest"}
            </button>

          </div>

          <button
            className="back-button"
            onClick={() => setScreen("dashboard")}
          >
            ← Back to Dashboard
          </button>

        </div>

      </main>

    </div>
  );
}

  if (cameraOpen) {
  return (
    <div className="quest-details-page">

      <header className="dashboard-nav">

        <div className="logo">
          <div className="logo-mark">CQ</div>

          <div>
            Civic<span>Quest</span>
          </div>
        </div>

        <div className="player-info">
          <span>📷 Proof Camera</span>
        </div>

      </header>

      <main className="quest-details">

        <div className="quest-details-card camera-card">

          <span className="quest-category">
            📷 CIVICQUEST CAMERA
          </span>

          <h1>Capture Your Proof</h1>

          <p className="quest-description">
            Show that you completed the civic action.
          </p>

          {capturedPhoto ? (
  <div className="camera-preview">

    <img
      src={capturedPhoto}
      alt="Captured proof"
    />

  </div>
) : (
  <div className="camera-preview">

    <video
      ref={videoRef}
      autoPlay
      playsInline
      muted
    />

  </div>
)}
          {capturedPhoto ? (
  <div className="camera-actions">

    <button
      className="camera-capture-button"
      onClick={() => {
        setCapturedPhoto(null);
      }}
    >
      🔄 Retake
    </button>

    <button
      className="start-quest-large"
      onClick={() => {
        setCameraOpen(false);
      }}
    >
      ✓ Use Photo
    </button>

  </div>
) : (
  <button
    className="camera-capture-button"
    onClick={() => {

      const video = videoRef.current;

      if (!video) return;

      const canvas =
        document.createElement("canvas");

      canvas.width = video.videoWidth;
      canvas.height = video.videoHeight;

      const context =
        canvas.getContext("2d");

      context.drawImage(
        video,
        0,
        0,
        canvas.width,
        canvas.height
      );

      const photo =
        canvas.toDataURL("image/jpeg");

      setCapturedPhoto(photo);

      // 🔒 Stop the live camera
      if (streamRef.current) {
        streamRef.current
          .getTracks()
          .forEach((track) => track.stop());

        streamRef.current = null;
      }

    }}
  >
    📸 Capture Proof
  </button>
)}
          <button
            className="back-button"
            onClick={() => setCameraOpen(false)}
          >
            ← Back
          </button>

        </div>

      </main>

    </div>
    );
}

if (screen === "proof") {
  return (
      <div className="quest-details-page">

      <header className="dashboard-nav">

        <div className="logo">
          <div className="logo-mark">CQ</div>

          <div>
            Civic<span>Quest</span>
          </div>
        </div>

        <div className="player-info">
          <span>⭐ {totalXp} XP</span>
        </div>

      </header>

      <main className="quest-details">

        <div className="quest-details-card">

          <div className="big-quest-icon">
            📸
          </div>

          <span className="quest-category">
            PROOF OF ACTION
          </span>

          <h1>Submit Your Proof</h1>

          <p className="quest-description">
            Take a photo showing the completed action for “{selectedQuest?.title || "this quest"}”. We’ll check it against the original report and location before awarding XP.
          </p>

          <div className="proof-upload">

  {!proofSubmitted && <button
    className="proof-upload-box"
    onClick={() => {
      setCapturedPhoto(null);
      setProofError("");
      setProofState(""); setProofSubmitted(false);
      setCameraOpen(true);
}}
  >
    <span>📷</span>

    <strong>
      Open CivicQuest Camera
    </strong>

    <small>
      Capture proof of your completed action
    </small>
  </button>}

  {proofError && <p className="auth-error">{proofError}</p>}
  {proofState && <p className="quest-description">{proofState}</p>}
  {capturedPhoto && <button className="start-quest-large" disabled={Boolean(proofState)} onClick={async () => {
    try {
      if (!selectedQuest) throw new Error("Choose a quest first.");
      setProofError(""); setProofState("Getting your location…");
      const location = await new Promise((resolve, reject) => navigator.geolocation.getCurrentPosition((p) => resolve({ lat: p.coords.latitude, lng: p.coords.longitude }), () => reject(new Error("Allow location access to submit proof.")), { enableHighAccuracy: true, timeout: 15000 }));
      const photo = await fetch(capturedPhoto).then((r) => r.blob());
      setProofState("Submitting photo for verification…");
      let savedProof = null;
      if (!proofSubmitted) {
        savedProof = await api.submitProof({ questId: selectedQuest.id, photo, location });
        setProofSubmitted(true);
      }
      const result = savedProof?.proof?.ai_status === "approved" ? savedProof : await api.verifyProof(selectedQuest.id);
      if (result.proof.ai_status !== "approved") { setProofSubmitted(false); setProofState(`Proof not approved: ${result.proof.ai_reason || "the photo did not verify this quest"}. No XP was awarded. Retake and resubmit a photo to try again.`); return; }
      const completed = await api.completeQuest(selectedQuest.id);
      setCompletionXp(completed.collaborators.find((participant) => participant.id === backend.user?.id)?.xp_awarded ?? selectedQuest.solver_xp);
      setBackend((current) => ({ ...current, user: completed.solver, quests: current.quests.filter((q) => q.id !== selectedQuest.id), questCount: Math.max(0, current.questCount - 1) }));
      setScreen("complete");
    } catch (error) { setProofError(error.message); setProofState(""); }
  }}>{proofSubmitted ? "Retry photo verification" : "Submit photo for verification"}</button>}
</div>
          <button
            className="back-button"
            onClick={() => setScreen("activeQuest")}
          >
            ← Back to Quest
          </button>

        </div>

      </main>

    </div>
  );
}
  if (screen === "complete") {
    return (
      <div className="quest-details-page">

        <header className="dashboard-nav">

          <div className="logo">
            <div className="logo-mark">CQ</div>

            <div>
              Civic<span>Quest</span>
            </div>
          </div>

          <div className="player-info">
            <span>{t("✨ CivicQuest player")}</span>
            <span>⭐ {totalXp} XP</span>
          </div>

        </header>

        <main className="quest-details">

          <div className="quest-details-card complete-card">

            <div className="completion-glow">
              🎉
            </div>

            <div className="complete-badge">
              ✓ QUEST COMPLETE
            </div>

            <h1>Great Job! 🎉</h1>

            <p className="quest-description">
              “{selectedQuest?.title || "Your civic quest"}” passed photo and location verification.
            </p>

            <div className="xp-reward-card">

              <span>XP EARNED</span>

              <strong>+{completionXp ?? selectedQuest?.solver_xp ?? 0} XP</strong>

              <div className="xp-total">
                ⭐ Total XP: {totalXp}
              </div>

            </div>

            <div className="reward-unlocked">

              <div className="reward-icon">
                🏆
              </div>

              <div>
                <strong>Reward Unlocked!</strong>
                <p>{selectedQuest?.title || "Community Contributor"}</p>
              </div>

            </div>

            <button
              className="start-quest-large"
              onClick={() => setScreen("dashboard")}
            >
              ← Back to Dashboard
            </button>

          </div>

        </main>

      </div>
    );
  }

  /* =========================
     ACTIVE QUEST
  ========================= */

  if (screen === "activeQuest") {
    return (
      <div className="quest-details-page">

        <header className="dashboard-nav">

          <div className="logo">
            <div className="logo-mark">CQ</div>

            <div>
              Civic<span>Quest</span>
            </div>
          </div>

          <div className="player-info">
            <span>{t("✨ CivicQuest player")}</span>
            <span>⭐ {totalXp} XP</span>
          </div>

        </header>

        <main className="quest-details">

          <div className="quest-details-card active-quest-card">

            <div className="active-badge">
              🔥 QUEST ACTIVE
            </div>

            <div className="big-quest-icon">
              🗑️
            </div>

            <span className="quest-category">
              {selectedQuest ? categoryLabel(selectedQuest.category) : "COMMUNITY QUEST"}
            </span>

            <h1>{selectedQuest?.title || "Choose a quest"}</h1>

            <p className="quest-description">
              {selectedQuest?.description || "Complete this civic action and submit a photo for verification."}
            </p>

            <div className="live-progress">

              <div className="progress-top">
                <strong>Quest Progress</strong>
                <span>Photo verification required</span>
              </div>

              <div className="big-progress-bar">
                <div className="big-progress"></div>
              </div>

            </div>

            <div className="active-location">
              📍 <strong>250m away</strong>
              <span>•</span>
              Move toward the quest location
            </div>

            <button
  className="start-quest-large"
  onClick={() => setScreen("proof")}
>
  📸 Submit Proof
</button>
          </div>

        </main>

      </div>
    );
  }

  /* =========================
     QUEST DETAILS
  ========================= */

  if (screen === "quest") {
    return (
      <div className="quest-details-page">

        <header className="dashboard-nav">

          <div className="logo">
            <div className="logo-mark">CQ</div>

            <div>
              Civic<span>Quest</span>
            </div>
          </div>

          <button
            className="back-button"
            onClick={() => setScreen("dashboard")}
          >
            ← Dashboard
          </button>

        </header>

        <main className="quest-details">

          <div className="quest-details-card">

            <div className="big-quest-icon">
              🗑️
            </div>

            <span className="quest-category">
              {selectedQuest ? categoryLabel(selectedQuest.category) : "COMMUNITY QUEST"}
            </span>

            <h1>{selectedQuest?.title || "Choose a quest"}</h1>

            <p className="quest-description">
              {selectedQuest?.description || "Select a community quest from the map to see its details."}
            </p>

            <div className="quest-meta">

              <div>
                <span>📍</span>
                <strong>{selectedQuest ? `${selectedQuest.latitude.toFixed(4)}, ${selectedQuest.longitude.toFixed(4)}` : "—"}</strong>
                <small>reported location</small>
              </div>

              <div>
                <span>⚡</span>
                <strong>Easy</strong>
                <small>difficulty</small>
              </div>

              <div>
                <span>🏆</span>
                <strong>+{selectedQuest?.solver_xp ?? 0}</strong>
                <small>XP reward</small>
              </div>

            </div>

            <div className="quest-objective">

              <h2>🎯 Your Objective</h2>

              <div className="objective-progress">

                <div className="objective-number">
                  <strong>📷</strong>
                  <span>proof</span>
                </div>

                <div>
                  <strong>{selectedQuest?.title || "No quest selected"}</strong>
                  <p>{selectedQuest?.description || "Choose a quest from the map."}</p>
                </div>

              </div>

            </div>

            <div className="quest-action-buttons">

  <button
    className="navigate-quest-button"
    onClick={() => selectedQuest && setScreen("navigation")}
  >
    🧭 Navigate to Quest
  </button>

  <button
    className="start-quest-large"
    onClick={() => setScreen(selectedQuest ? "activeQuest" : "map")}
  >
    🚀 Start Quest
  </button>

</div>
          </div>

        </main>

      </div>
    );
  }

  /* =========================
     DASHBOARD
  ========================= */

  if (screen === "dashboard") {
    return (
      <div className="dashboard-page">

        <header className="dashboard-nav">
          <div className="dashboard-nav-inner">
            <button type="button" className="dashboard-brand" onClick={() => setScreen("home")}>
              <span className="dashboard-brand-mark">CQ</span>
              <span>CivicQuest</span>
            </button>
            <nav className="dashboard-links" aria-label={t("Dashboard navigation")}>
              <button type="button" onClick={() => setScreen("profile")}>{t("Profile")}</button>
              <button type="button" onClick={() => setScreen("missions")}>{t("Missions")}</button>
              <button type="button" onClick={() => setScreen("escalations")}>{t("Public works")}</button>
              <button type="button" className="dashboard-workspace-link" onClick={() => setScreen("contractor")}>{t("Contractor workspace")}</button>
            </nav>
            <div className="dashboard-preferences">
              <label className="language-menu" aria-label={t("Select language")}><span aria-hidden="true">🌐</span><select value={language} onChange={(event) => chooseLanguage(event.target.value)}>{LANGUAGES.map((item) => <option key={item.code} value={item.code}>{item.native}</option>)}</select></label>
              {themeSwitch}
            </div>
          </div>
        </header>

        <main className="dashboard">
          <section className="dashboard-overview" aria-labelledby="dashboard-heading">
            <div className="dashboard-intro">
              <h1 id="dashboard-heading">{t("Welcome,")} {currentUserName}</h1>
              <p>{t("Find a civic issue near you or report one that needs attention.")}</p>
              <div className="dashboard-primary-actions">
                <button type="button" className="dashboard-action primary" onClick={() => setScreen("map")}>{t("Explore live map")} <span aria-hidden="true">→</span></button>
                <button type="button" className="dashboard-action" onClick={() => setScreen("createQuest")}>{t("Create a civic quest")}</button>
              </div>
            </div>
            <aside className="dashboard-metrics" aria-label={t("Your activity")}>
              <div className="dashboard-metric"><span>{t("Level")} {currentLevel}</span><strong>{totalXp} XP</strong></div>
              <progress aria-label={t("Progress to next level")} value={levelXp} max={1000}/>
              <p>{levelXp} / 1000 XP {t("to Level")} {currentLevel + 1}</p>
              <div className="dashboard-community-status" aria-live="polite">
                <span className={`backend-dot ${backend.online ? "online" : "offline"}`} aria-hidden="true"/>
                {backend.loading ? t("Loading community activity…") : backend.online ? `${backend.questCount} ${t("live community quests")}` : t("Community activity unavailable")}
              </div>
            </aside>
          </section>

          <nav className="dashboard-shortcuts" aria-label={t("Explore CivicQuest")}>
            <button type="button" onClick={() => setScreen("escalations")}><strong>{t("Public works tracker")}</strong><span>{t("Follow large issues, contractors and demo spending")}</span></button>
            <button type="button" onClick={() => setScreen("gigs")}><strong>{t("Find a teammate")}</strong><span>{t("Connect with other citizens")}</span></button>
            <button type="button" onClick={() => setScreen("impact")}><strong>{t("Civic impact")}</strong><span>{t("See community activity and outcomes")}</span></button>
          </nav>

          <h2 className="section-title">{t("Recent community quests")}</h2>

          {backend.loading ? (
            <div className="dashboard-empty-state">{t("Loading quests from the database…")}</div>
          ) : backend.quests.length === 0 ? (
            <div className="dashboard-empty-state">
              <strong>{t("No live quests yet.")}</strong>
              <span>{t("Be the first to report a civic problem and it will appear here and on the map.")}</span>
              <button className="create-quest-button" onClick={() => setScreen("createQuest")}>{t("➕ Create the first quest")}</button>
            </div>
          ) : (
            <div className="dashboard-grid">
              {backend.quests.map((quest) => {
                const priority = priorityFor(quest);
                return <article className="dashboard-quest" key={quest.id}>
                  <div className="dashboard-quest-meta">
                    <span className={`quest-priority ${priority.className}`}>{t(priority.label)} · {quest.impact_score}/100</span>
                    <strong>+{quest.solver_xp} XP</strong>
                  </div>
                  <h3>{quest.title}</h3>
                  <p>{quest.description}</p>
                  <div className="dashboard-quest-footer">
                    <small>{Number(quest.latitude).toFixed(4)}, {Number(quest.longitude).toFixed(4)}</small>
                    <button type="button" className="dashboard-action" onClick={() => setScreen("map")}>{t("View on map")} <span aria-hidden="true">→</span></button>
                  </div>
                </article>;
              })}
            </div>
          )}

        </main>

      </div>
    );
  }

  /* =========================
     HOME
  ========================= */

  return (
    <div className="app">

      <header className="navbar">

        <div className="logo">
          <div className="logo-mark">
            CQ
          </div>

          <div>
            Civic<span>Quest</span>
          </div>
        </div>

        <nav className="nav-links">

          <a href="#how" onClick={(e) => { e.preventDefault(); setScreen("how"); }}>
            {t("How It Works")}
          </a>

          <a href="#features" onClick={(e) => { e.preventDefault(); setScreen("features"); }}>
            {t("Features")}
          </a>

          <a href="#leaderboard" onClick={(e) => { e.preventDefault(); setScreen("leaderboard"); }}>
            {t("Leaderboard")}
          </a>
          <a href="#public-works" onClick={(e) => { e.preventDefault(); setScreen("escalations"); }}>
            {t("Public Works")}
          </a>

          <a href="#about" onClick={(e) => { e.preventDefault(); setScreen("about"); }}>
            {t("About Us")}
          </a>
          <a href="#faq" onClick={(e) => { e.preventDefault(); setScreen("faq"); }}>FAQ</a>

          <button
            className="nav-cta"
            onClick={startQuest}
          >
            {t("Get Started")}
          </button>
          <label className="language-menu" aria-label="Select language"><span>🌐</span><select value={language} onChange={(event) => chooseLanguage(event.target.value)}>{LANGUAGES.map((item) => <option key={item.code} value={item.code}>{item.native}</option>)}</select></label>
          {themeSwitch}

        </nav>

      </header>

      <main className="hero">

        <section className="hero-left">

          <div className="eyebrow">
            ✦ {t("Good Deeds. Real Impact. Epic Rewards.")}
          </div>

          <h1>
            {t("Level Up.")}
            <br />
            <span>{t("Team Up.")}</span>
            <br />
            {t("Clean Up.")}
          </h1>

          <p className="hero-description">
            {t("Turn everyday civic actions into exciting quests. Earn XP, unlock rewards, build streaks, and compete with your friends to create cleaner, greener, happier neighborhoods.")}
          </p>

          <div className="hero-buttons">

            <button
              className="primary-btn"
              onClick={startQuest}
            >
              <span>🚀</span>
              {t("Start Your Quest")}
            </button>

            <button
              className="secondary-btn"
              onClick={() => setScreen("how")}
            >
              <span>▶</span>
              How It Works
            </button>

          </div>

          <div className="stats">

            <div className="stat-card">

              <div className="stat-icon green-icon">
                👥
              </div>

              <div>
                <strong>{publicData.stats.activeCitizens}</strong>
                <span>{t("Active Citizens")}</span>
              </div>

            </div>

            <div className="stat-card">

              <div className="stat-icon yellow-icon">
                ★
              </div>

              <div>
                <strong>{publicData.stats.completedQuests}</strong>
                <span>{t("Quests Completed")}</span>
              </div>

            </div>

            <div className="stat-card">

              <div className="stat-icon blue-icon">
                ◉
              </div>

              <div>
                <strong>{publicData.stats.activeQuests}</strong>
                <span>{t("Active Quests")}</span>
              </div>

            </div>

          </div>

        </section>

        <section className="hero-right">

          <div className="character-area">

            <div className="glow glow-one"></div>
            <div className="glow glow-two"></div>

            <div className="character">

              <div className="character-shadow"></div>

              <div className="backpack"></div>

              <div className="head">

                <div className="hair"></div>

                <div className="face">
                  <div className="eye left-eye"></div>
                  <div className="eye right-eye"></div>
                  <div className="smile"></div>
                </div>

              </div>

              <div className="body">
                <div className="leaf-badge">
                  ✦
                </div>
              </div>

              <div className="arm left-arm"></div>
              <div className="arm right-arm"></div>

              <div className="leg left-leg"></div>
              <div className="leg right-leg"></div>

            </div>

            <div className="xp-bubble">
              <span>★</span>
              +100 XP
            </div>

          </div>

          <div
            className="quest-panel"
            id="quests"
          >

            <div className="quest-panel-header">

              <div>
                <h2>
                  {t("🔥 Live Quest Preview")}
                </h2>
              </div>

              <span className="near-you">
                {t("📍 Near You")}
              </span>

            </div>

            {publicData.quests.length === 0 ? (
              <div className="quest-empty-preview">No live quests yet. Create the first one to start your community.</div>
            ) : publicData.quests.map((quest) => (
              <div
                className="quest-card"
                key={quest.title}
              >

                <div
                  className={`quest-icon ${quest.type}`}
                >
                  🌱
                </div>

                <div className="quest-info">

                  <h3>
                    {quest.title}
                  </h3>

                  <p>
                    📍 Community quest
                    <span>•</span>
                    <b>Active</b>
                  </p>

                </div>

                <div className="quest-reward">
                  +{quest.solver_xp} XP
                  <span>›</span>
                </div>

              </div>
            ))}

            <div className="quest-footer">

              <span>
                {t("🏆 Complete quests. Earn XP. Unlock rewards.")}
              </span>

              <button onClick={startQuest}>
                {t("View All Quests →")}
              </button>

            </div>

          </div>

        </section>

      </main>

      <div className="hill hill-one"></div>
      <div className="hill hill-two"></div>

      <div className="city-line">
        ▂▃▅▇▆▃▂▅▆▃▇▅▂▃▆
      </div>

      <footer className="landing-footer">
        <strong>Civic<span>Quest</span></strong>
        <small>{t("Real people. Real quests. Real-world impact.")}</small>
        <nav><button onClick={() => setScreen("about")}>About</button><button onClick={() => setScreen("features")}>Features</button><button onClick={() => setScreen("how")}>How it works</button><button onClick={() => setScreen("faq")}>FAQ</button><button onClick={() => setScreen("impact")}>Community impact</button></nav>
      </footer>

    </div>
  );
}

export default App;
