/* global process, Buffer */
import "dotenv/config";
import cors from "cors";
import express from "express";
import multer from "multer";
import Database from "better-sqlite3";
import fs from "node:fs";
import path from "node:path";
import { createServer } from "node:net";
import { fileURLToPath } from "node:url";
import crypto from "node:crypto";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const rootDir = path.resolve(__dirname, "..");
const dataDir = path.join(rootDir, "data");
const uploadDir = path.join(rootDir, "uploads");
fs.mkdirSync(dataDir, { recursive: true });
fs.mkdirSync(uploadDir, { recursive: true });

const db = new Database(path.join(dataDir, "civicquest.db"));
db.pragma("foreign_keys = ON");
db.exec(`
  CREATE TABLE IF NOT EXISTS users (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    name TEXT NOT NULL,
    email TEXT NOT NULL UNIQUE,
    avatar TEXT,
    xp INTEGER NOT NULL DEFAULT 0 CHECK (xp >= 0),
    level INTEGER NOT NULL DEFAULT 1,
    skills TEXT NOT NULL DEFAULT '',
    created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
  );
  CREATE TABLE IF NOT EXISTS quests (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    creator_id INTEGER NOT NULL REFERENCES users(id),
    title TEXT NOT NULL,
    description TEXT NOT NULL,
    photo_url TEXT NOT NULL,
    photo_hash TEXT,
    latitude REAL NOT NULL CHECK (latitude BETWEEN -90 AND 90),
    longitude REAL NOT NULL CHECK (longitude BETWEEN -180 AND 180),
    creator_xp INTEGER NOT NULL DEFAULT 50,
    solver_xp INTEGER NOT NULL DEFAULT 100,
    status TEXT NOT NULL DEFAULT 'active' CHECK (status IN ('pending', 'active', 'completed', 'rejected')),
    visibility TEXT NOT NULL DEFAULT 'public' CHECK (visibility IN ('private', 'public')),
    report_verified INTEGER NOT NULL DEFAULT 0,
    created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
  );
  CREATE TABLE IF NOT EXISTS proof_submissions (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    quest_id INTEGER NOT NULL REFERENCES quests(id),
    solver_id INTEGER NOT NULL REFERENCES users(id),
    photo_url TEXT NOT NULL,
    photo_hash TEXT,
    latitude REAL NOT NULL CHECK (latitude BETWEEN -90 AND 90),
    longitude REAL NOT NULL CHECK (longitude BETWEEN -180 AND 180),
    ai_status TEXT NOT NULL DEFAULT 'pending' CHECK (ai_status IN ('pending', 'approved', 'rejected')),
    ai_reason TEXT,
    submitted_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
    verified_at TEXT,
    UNIQUE (quest_id, solver_id)
  );
  CREATE TABLE IF NOT EXISTS xp_transactions (id INTEGER PRIMARY KEY AUTOINCREMENT, user_id INTEGER NOT NULL REFERENCES users(id), quest_id INTEGER REFERENCES quests(id), source_type TEXT NOT NULL, source_id TEXT NOT NULL, amount INTEGER NOT NULL CHECK(amount>=0), status TEXT NOT NULL DEFAULT 'awarded', details TEXT NOT NULL, created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP, UNIQUE(user_id,source_type,source_id));
  CREATE TABLE IF NOT EXISTS mission_progress (id INTEGER PRIMARY KEY AUTOINCREMENT, user_id INTEGER NOT NULL REFERENCES users(id), mission_key TEXT NOT NULL, completed_on TEXT NOT NULL DEFAULT (date('now')), completed_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP, UNIQUE(user_id,mission_key,completed_on));
  CREATE TABLE IF NOT EXISTS community_validations (id INTEGER PRIMARY KEY AUTOINCREMENT, quest_id INTEGER NOT NULL REFERENCES quests(id) ON DELETE CASCADE, validator_id INTEGER NOT NULL REFERENCES users(id), resolved INTEGER NOT NULL CHECK(resolved IN (0,1)), latitude REAL NOT NULL, longitude REAL NOT NULL, comment TEXT, created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP, UNIQUE(quest_id,validator_id));
  CREATE TABLE IF NOT EXISTS quest_collaborators (id INTEGER PRIMARY KEY AUTOINCREMENT, quest_id INTEGER NOT NULL REFERENCES quests(id) ON DELETE CASCADE, user_id INTEGER NOT NULL REFERENCES users(id), invited_by INTEGER NOT NULL REFERENCES users(id), status TEXT NOT NULL DEFAULT 'pending' CHECK(status IN ('pending','accepted','declined')), created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP, responded_at TEXT, UNIQUE(quest_id,user_id));
  CREATE TABLE IF NOT EXISTS collaboration_messages (id INTEGER PRIMARY KEY AUTOINCREMENT, collaboration_id INTEGER NOT NULL REFERENCES quest_collaborators(id) ON DELETE CASCADE, sender_id INTEGER NOT NULL REFERENCES users(id), body TEXT NOT NULL, created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP);
  CREATE TABLE IF NOT EXISTS contractors (id INTEGER PRIMARY KEY AUTOINCREMENT, name TEXT NOT NULL, company TEXT NOT NULL, specialties TEXT NOT NULL, is_demo INTEGER NOT NULL DEFAULT 0, created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP);
  CREATE TABLE IF NOT EXISTS escalations (id INTEGER PRIMARY KEY AUTOINCREMENT, quest_id INTEGER NOT NULL UNIQUE REFERENCES quests(id) ON DELETE CASCADE, severity TEXT NOT NULL DEFAULT 'high', status TEXT NOT NULL DEFAULT 'submitted', authority_user_id INTEGER REFERENCES users(id), contractor_id INTEGER REFERENCES contractors(id), budget_amount REAL, is_demo INTEGER NOT NULL DEFAULT 0, created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP, updated_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP);
  CREATE TABLE IF NOT EXISTS escalation_support_votes (id INTEGER PRIMARY KEY AUTOINCREMENT, escalation_id INTEGER NOT NULL REFERENCES escalations(id) ON DELETE CASCADE, user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE, latitude REAL NOT NULL CHECK(latitude BETWEEN -90 AND 90), longitude REAL NOT NULL CHECK(longitude BETWEEN -180 AND 180), created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP, UNIQUE(escalation_id,user_id));
  CREATE TABLE IF NOT EXISTS escalation_updates (id INTEGER PRIMARY KEY AUTOINCREMENT, escalation_id INTEGER NOT NULL REFERENCES escalations(id) ON DELETE CASCADE, author_id INTEGER NOT NULL REFERENCES users(id), message TEXT NOT NULL, created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP);
  CREATE TABLE IF NOT EXISTS escalation_progress (id INTEGER PRIMARY KEY AUTOINCREMENT, escalation_id INTEGER NOT NULL REFERENCES escalations(id) ON DELETE CASCADE, user_id INTEGER NOT NULL REFERENCES users(id), photo_url TEXT NOT NULL, progress_percent INTEGER NOT NULL CHECK(progress_percent BETWEEN 0 AND 100), scene_similarity REAL NOT NULL, consistency_rate REAL NOT NULL, expected_completion TEXT, created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP);
  CREATE TABLE IF NOT EXISTS escalation_expenses (id INTEGER PRIMARY KEY AUTOINCREMENT, escalation_id INTEGER NOT NULL REFERENCES escalations(id) ON DELETE CASCADE, contractor_id INTEGER REFERENCES contractors(id), category TEXT NOT NULL, description TEXT NOT NULL, amount REAL NOT NULL CHECK(amount >= 0), receipt_url TEXT, entered_by INTEGER NOT NULL REFERENCES users(id), created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP);
  CREATE TABLE IF NOT EXISTS cost_benchmarks (id INTEGER PRIMARY KEY AUTOINCREMENT, region TEXT NOT NULL, latitude REAL NOT NULL, longitude REAL NOT NULL, category TEXT NOT NULL, item_key TEXT NOT NULL, item_label TEXT NOT NULL, unit TEXT NOT NULL, low_rate REAL NOT NULL, average_rate REAL NOT NULL, high_rate REAL NOT NULL, source TEXT NOT NULL, is_demo INTEGER NOT NULL DEFAULT 1, updated_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP, UNIQUE(region,category,item_key,unit));
  CREATE TABLE IF NOT EXISTS escalation_expense_reviews (id INTEGER PRIMARY KEY AUTOINCREMENT, expense_id INTEGER NOT NULL REFERENCES escalation_expenses(id) ON DELETE CASCADE, authority_user_id INTEGER NOT NULL REFERENCES users(id), decision TEXT NOT NULL, approved_amount REAL, paid_amount REAL NOT NULL DEFAULT 0, review_note TEXT NOT NULL, payment_reference TEXT, created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP);
  CREATE TABLE IF NOT EXISTS contractor_ratings (id INTEGER PRIMARY KEY AUTOINCREMENT, escalation_id INTEGER NOT NULL REFERENCES escalations(id) ON DELETE CASCADE, contractor_id INTEGER NOT NULL REFERENCES contractors(id), user_id INTEGER NOT NULL REFERENCES users(id), rating INTEGER NOT NULL CHECK(rating BETWEEN 1 AND 5), comment TEXT, created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP, UNIQUE(escalation_id,user_id));
  CREATE TABLE IF NOT EXISTS mission_claims (
    id INTEGER PRIMARY KEY AUTOINCREMENT, user_id INTEGER NOT NULL REFERENCES users(id), mission_key TEXT NOT NULL,
    claimed_on TEXT NOT NULL DEFAULT (date('now')), UNIQUE(user_id, mission_key, claimed_on)
  );
  CREATE TABLE IF NOT EXISTS squads (id INTEGER PRIMARY KEY AUTOINCREMENT, owner_id INTEGER NOT NULL REFERENCES users(id), name TEXT NOT NULL, created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP);
  CREATE TABLE IF NOT EXISTS squad_members (squad_id INTEGER NOT NULL REFERENCES squads(id) ON DELETE CASCADE, user_id INTEGER NOT NULL REFERENCES users(id), joined_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP, PRIMARY KEY(squad_id,user_id));
  CREATE TABLE IF NOT EXISTS tree_records (id INTEGER PRIMARY KEY AUTOINCREMENT, tree_code TEXT UNIQUE NOT NULL, quest_id INTEGER REFERENCES quests(id), creator_id INTEGER NOT NULL REFERENCES users(id), initial_photo_url TEXT NOT NULL, latitude REAL NOT NULL, longitude REAL NOT NULL, planted_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP, status TEXT NOT NULL DEFAULT 'PLANTED');
  CREATE TABLE IF NOT EXISTS tree_verifications (id INTEGER PRIMARY KEY AUTOINCREMENT, tree_id INTEGER NOT NULL REFERENCES tree_records(id), photo_url TEXT NOT NULL, latitude REAL NOT NULL, longitude REAL NOT NULL, similarity REAL, gps_distance_meters REAL, verification_status TEXT NOT NULL, condition TEXT, submitted_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP);
  CREATE TABLE IF NOT EXISTS water_observations (id INTEGER PRIMARY KEY AUTOINCREMENT, quest_id INTEGER REFERENCES quests(id), photo_url TEXT NOT NULL, latitude REAL NOT NULL, longitude REAL NOT NULL, issue_type TEXT NOT NULL, confidence REAL NOT NULL, observed_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP);
`);
db.exec("CREATE INDEX IF NOT EXISTS community_validations_rate_limit ON community_validations(validator_id, created_at)");
try { db.exec("ALTER TABLE users ADD COLUMN password_hash TEXT"); } catch { /* migrated database */ }
try { db.exec("ALTER TABLE users ADD COLUMN skills TEXT NOT NULL DEFAULT ''"); } catch { /* migrated database */ }
try { db.exec("ALTER TABLE proof_submissions ADD COLUMN photo_hash TEXT"); } catch { /* migrated database */ }
db.prepare("CREATE UNIQUE INDEX IF NOT EXISTS proof_photo_hash_unique ON proof_submissions(photo_hash) WHERE photo_hash IS NOT NULL").run();
try { db.exec("ALTER TABLE quests ADD COLUMN category TEXT NOT NULL DEFAULT 'anonymous'"); } catch { /* migrated database */ }
try { db.exec("ALTER TABLE squads ADD COLUMN invite_code TEXT"); } catch { /* migrated database */ }
try { db.exec("ALTER TABLE squads ADD COLUMN capacity INTEGER NOT NULL DEFAULT 4"); } catch { /* migrated database */ }
try { db.exec("ALTER TABLE quests ADD COLUMN impact_score INTEGER NOT NULL DEFAULT 0"); } catch { /* migrated database */ }
try { db.exec("ALTER TABLE quests ADD COLUMN visibility TEXT NOT NULL DEFAULT 'public'"); } catch { /* migrated database */ }
try { db.exec("ALTER TABLE quests ADD COLUMN issue_scope TEXT NOT NULL DEFAULT 'citizen'"); } catch { /* migrated database */ }
try { db.exec("ALTER TABLE quests ADD COLUMN report_verified INTEGER NOT NULL DEFAULT 0"); } catch { /* migrated database */ }
try { db.exec("ALTER TABLE quests ADD COLUMN photo_hash TEXT"); } catch { /* migrated database */ }
db.prepare("CREATE UNIQUE INDEX IF NOT EXISTS quest_report_photo_hash_unique ON quests(photo_hash) WHERE photo_hash IS NOT NULL").run();
try { db.exec("ALTER TABLE escalations ADD COLUMN budget_amount REAL"); } catch { /* migrated database */ }
try { db.exec("ALTER TABLE escalations ADD COLUMN authority_user_id INTEGER REFERENCES users(id)"); } catch { /* migrated database */ }
try { db.exec("ALTER TABLE contractors ADD COLUMN is_demo INTEGER NOT NULL DEFAULT 0"); } catch { /* migrated database */ }
try { db.exec("ALTER TABLE escalations ADD COLUMN is_demo INTEGER NOT NULL DEFAULT 0"); } catch { /* migrated database */ }
for (const [column, definition] of [["quantity", "REAL NOT NULL DEFAULT 1"], ["unit", "TEXT NOT NULL DEFAULT 'item'"], ["unit_rate", "REAL NOT NULL DEFAULT 0"], ["item_key", "TEXT"], ["benchmark_low_rate", "REAL"], ["benchmark_unit_rate", "REAL"], ["benchmark_high_rate", "REAL"], ["benchmark_region", "TEXT"], ["benchmark_source", "TEXT"], ["benchmark_comparables", "INTEGER NOT NULL DEFAULT 0"], ["approved_amount", "REAL"], ["paid_amount", "REAL NOT NULL DEFAULT 0"], ["review_status", "TEXT NOT NULL DEFAULT 'submitted'"], ["review_note", "TEXT"], ["evidence_photo_url", "TEXT"], ["metadata_json", "TEXT NOT NULL DEFAULT '{}'"], ["ai_review_json", "TEXT"], ["payment_reference", "TEXT"]]) {
  try { db.exec(`ALTER TABLE escalation_expenses ADD COLUMN ${column} ${definition}`); } catch { /* migrated database */ }
}
try { db.exec("ALTER TABLE escalations ADD COLUMN scope_quantity REAL"); } catch { /* migrated database */ }
try { db.exec("ALTER TABLE escalations ADD COLUMN scope_unit TEXT"); } catch { /* migrated database */ }
try { db.exec("ALTER TABLE escalations ADD COLUMN target_days INTEGER NOT NULL DEFAULT 30"); } catch { /* migrated database */ }
try { db.exec("ALTER TABLE escalations ADD COLUMN work_started_at TEXT"); } catch { /* migrated database */ }
db.prepare("UPDATE escalations SET work_started_at=created_at WHERE work_started_at IS NULL").run();
try { db.exec("ALTER TABLE contractors ADD COLUMN base_latitude REAL"); } catch { /* migrated database */ }
try { db.exec("ALTER TABLE contractors ADD COLUMN base_longitude REAL"); } catch { /* migrated database */ }
try { db.exec("ALTER TABLE contractors ADD COLUMN user_id INTEGER REFERENCES users(id)"); } catch { /* migrated database */ }
db.prepare("UPDATE escalations SET scope_quantity=CASE WHEN quest_id=(SELECT id FROM quests WHERE title='DEMO · Ward 12 drainage rebuild') THEN 80 WHEN quest_id=(SELECT id FROM quests WHERE title='DEMO · Lake Road pothole resurfacing') THEN 250 ELSE 110 END,scope_unit='m' WHERE is_demo=1 AND scope_quantity IS NULL").run();
db.prepare("UPDATE contractors SET base_latitude=18.34,base_longitude=73.8567 WHERE is_demo=1 AND base_latitude IS NULL AND base_longitude IS NULL").run();
db.prepare("CREATE UNIQUE INDEX IF NOT EXISTS squads_invite_code_unique ON squads(invite_code) WHERE invite_code IS NOT NULL").run();
db.prepare("CREATE UNIQUE INDEX IF NOT EXISTS contractors_user_unique ON contractors(user_id) WHERE user_id IS NOT NULL").run();

const costBenchmarkSeed = [
  ["Labour", "skilled-worker", "Skilled worker", "person-day", 850, 1100, 1500],
  ["Labour", "helper", "Construction helper", "person-day", 550, 700, 950],
  ["Labour", "mason", "Mason", "person-day", 900, 1250, 1700],
  ["Materials", "cement", "Cement (standard bag)", "bag", 340, 390, 460],
  ["Materials", "tmt-steel", "TMT steel", "kg", 60, 72, 88],
  ["Materials", "ready-mix-concrete", "Ready-mix concrete", "m3", 5500, 6500, 7800],
  ["Materials", "drain-cover", "Precast drain cover", "piece", 1800, 2500, 3600],
  ["Materials", "drain-pipe", "Drainage pipe", "m", 450, 700, 1000],
  ["Travel", "truck", "Truck travel", "vehicle-km", 35, 55, 80],
  ["Travel", "pickup", "Pickup travel", "vehicle-km", 20, 32, 48],
  ["Travel", "diesel", "Diesel fuel", "litre", 90, 100, 120],
  ["Equipment", "excavator", "Excavator hire", "machine-hour", 1800, 2500, 3600],
  ["Equipment", "road-roller", "Road roller hire", "machine-day", 9000, 14000, 22000],
  ["Equipment", "concrete-mixer", "Concrete mixer hire", "machine-day", 900, 1400, 2000],
  ["Equipment", "water-pump", "Construction water pump hire", "machine-hour", 250, 500, 900],
  ["Equipment", "plate-compactor", "Plate compactor hire", "machine-day", 1200, 1800, 2600],
];
db.prepare("UPDATE escalation_expenses SET approved_amount=amount,paid_amount=amount,review_status='paid',review_note='Illustrative demo record; not an audited payment' WHERE escalation_id IN (SELECT id FROM escalations WHERE is_demo=1) AND review_status='submitted'").run();
const insertBenchmark = db.prepare("INSERT OR IGNORE INTO cost_benchmarks(region,latitude,longitude,category,item_key,item_label,unit,low_rate,average_rate,high_rate,source,is_demo) VALUES(?,?,?,?,?,?,?,?,?,?,?,1)");
for (const [category,itemKey,itemLabel,unit,low,average,high] of costBenchmarkSeed) insertBenchmark.run("Pune metro (demo)",18.5204,73.8567,category,itemKey,itemLabel,unit,low,average,high,"Illustrative prototype baseline — not a live quote");
const migrateDemoClaim=db.prepare("UPDATE escalation_expenses SET quantity=?,unit=?,unit_rate=?,item_key=?,benchmark_low_rate=?,benchmark_unit_rate=?,benchmark_high_rate=?,benchmark_region='Pune metro (demo)',benchmark_source='Illustrative prototype baseline — not a live quote',benchmark_comparables=0,approved_amount=amount,paid_amount=amount,review_status='paid',review_note='Illustrative demo claim and payment record; not audited',evidence_photo_url=CASE WHEN ?='Materials' THEN '/demo/demo-work.svg' ELSE evidence_photo_url END,metadata_json=?,ai_review_json=CASE WHEN ?='Materials' THEN '{\"status\":\"demo_sample\",\"note\":\"Illustrative sample only; not an AI assessment.\"}' ELSE ai_review_json END WHERE description LIKE ? AND unit='item' AND escalation_id IN (SELECT id FROM escalations WHERE is_demo=1)");
const demoClaimRows=[[80,"person-day",1850,"mason",900,1250,1700,"Labour",JSON.stringify({workers:8,work_days:10}),"%Masonry crew%"],[250,"bag",850,"cement",340,390,460,"Materials",JSON.stringify({brand:"SampleBuild",grade:"OPC 53 demo label"}),"%Concrete, rebar and drain covers%"],[250,"vehicle-km",74,"truck",35,55,80,"Travel",JSON.stringify({route_km:250,trip_count:4,fuel_litres:90}),"%Excavator and truck transport%"],[40,"person-day",1850,"mason",900,1250,1700,"Labour",JSON.stringify({workers:5,work_days:8}),"%Pipe repair crew%"],[180,"m",700,"drain-pipe",450,700,1000,"Materials",JSON.stringify({brand:"SampleFlow",grade:"Demo PVC pipe"}),"%Replacement pipe and valves%"],[190,"vehicle-km",50,"truck",35,55,80,"Travel",JSON.stringify({route_km:190,trip_count:3,fuel_litres:68}),"%Crew and equipment travel%"]];
const expenseCatalog = {
  Labour: [{key:"skilled-worker",label:"Skilled worker",unit:"person-day"},{key:"helper",label:"Construction helper",unit:"person-day"},{key:"mason",label:"Mason",unit:"person-day"}],
  Materials: [{key:"cement",label:"Cement",unit:"bag"},{key:"tmt-steel",label:"TMT steel",unit:"kg"},{key:"ready-mix-concrete",label:"Ready-mix concrete",unit:"m3"},{key:"drain-cover",label:"Precast drain cover",unit:"piece"},{key:"drain-pipe",label:"Drainage pipe",unit:"m"}],
  Travel: [{key:"truck",label:"Truck travel",unit:"vehicle-km"},{key:"pickup",label:"Pickup travel",unit:"vehicle-km"},{key:"diesel",label:"Diesel fuel",unit:"litre"}],
  Equipment: [{key:"excavator",label:"Excavator hire",unit:"machine-hour"},{key:"road-roller",label:"Road roller hire",unit:"machine-day"},{key:"concrete-mixer",label:"Concrete mixer hire",unit:"machine-day"},{key:"water-pump",label:"Water pump hire",unit:"machine-hour"},{key:"plate-compactor",label:"Plate compactor hire",unit:"machine-day"}],
};
const distanceKm = (lat1,lon1,lat2,lon2) => {const rad=x=>x*Math.PI/180;const dlat=rad(lat2-lat1),dlon=rad(lon2-lon1);return 12742*Math.asin(Math.sqrt(Math.sin(dlat/2)**2+Math.cos(rad(lat1))*Math.cos(rad(lat2))*Math.sin(dlon/2)**2));};
const benchmarkFor = (issue,category,itemKey,unit,brand="") => {
  const sql="SELECT COALESCE(x.approved_amount/x.quantity,x.unit_rate) unit_rate,q.latitude,q.longitude FROM escalation_expenses x JOIN escalations e ON e.id=x.escalation_id JOIN quests q ON q.id=e.quest_id WHERE e.is_demo=0 AND x.category=? AND x.item_key=? AND x.unit=? AND x.unit_rate>0 AND x.review_status IN ('approved','partially_paid','paid')"+(brand?" AND LOWER(json_extract(x.metadata_json,'$.brand'))=LOWER(?)":"");
  const approved = db.prepare(sql).all(...(brand?[category,itemKey,unit,brand]:[category,itemKey,unit])).filter(row=>distanceKm(issue.latitude,issue.longitude,row.latitude,row.longitude)<=25);
  if(approved.length>=3){const rates=approved.map(row=>row.unit_rate);return {region:"Nearby approved project records (25 km)",low_rate:Math.min(...rates),average_rate:rates.reduce((a,b)=>a+b,0)/rates.length,high_rate:Math.max(...rates),source:`Average of ${approved.length} reviewed local ${brand?`${brand} `:""}claims`,is_demo:0,comparables_count:approved.length};}
  const rows=db.prepare("SELECT * FROM cost_benchmarks WHERE category=? AND item_key=? AND unit=?").all(category,itemKey,unit).map(row=>({...row,distance_km:distanceKm(issue.latitude,issue.longitude,row.latitude,row.longitude)})).sort((a,b)=>a.distance_km-b.distance_km);
  if(rows[0]&&rows[0].distance_km<=100)return {...rows[0],comparables_count:0};
  return null;
};
const estimateWorkforce = (issue) => {
  const quantity=Number(issue.scope_quantity),unit=issue.scope_unit;if(!Number.isFinite(quantity)||quantity<=0||!unit)return null;
  const category=issue.category;const crew={road_damage:8,drainage_blockage:8,drain_overflow:8,water_leakage:5,water_accumulation:5,stagnant_water:5}[category]||6;
  const throughput={m:20,m2:35,m3:8,job:1}[unit];if(!throughput)return null;
  const crewDays=Math.max(1,Math.ceil(quantity/throughput));return {basis:"Planning estimate from declared work quantity; an engineer must confirm the scope.",crew_size:crew,estimated_crew_days:crewDays,estimated_person_days:crew*crewDays,scope_quantity:quantity,scope_unit:unit};
};
const analyzeMaterialPhoto = async (file,expected={}) => {
  if(!process.env.OPENAI_API_KEY)return {status:"not_configured",message:"Material image stored. Configure OPENAI_API_KEY for visual label/condition review."};
  const bytes=fs.readFileSync(path.join(uploadDir,file.filename));const image=`data:${file.mimetype||"image/jpeg"};base64,${bytes.toString("base64")}`;
  const prompt=`Review this construction-material evidence image for a public-works cost claim. User says item: ${expected.item||"unspecified"}; claimed brand: ${expected.brand||"unspecified"}; claimed grade: ${expected.grade||"unspecified"}. Read brand, product type, or grade only when clearly visible on packaging/label. Describe only visible condition and packaging evidence. Never claim authenticity, laboratory quality, exact market price, or certification from a photo. Use unknown where unreadable. Return only JSON: {"status":"reviewed","visible_product":"","visible_brand":"","visible_grade":"","visible_condition":"","label_legibility":"clear|partial|unreadable","matches_claim":true,"confidence":"low|medium|high","note":""}.`;
  try{const response=await fetch("https://api.openai.com/v1/responses",{method:"POST",headers:{Authorization:`Bearer ${process.env.OPENAI_API_KEY}`,"Content-Type":"application/json"},body:JSON.stringify({model:process.env.VISION_MODEL||"gpt-5.6-luna",input:[{role:"user",content:[{type:"input_text",text:prompt},{type:"input_image",image_url:image,detail:"high"}]}]})});if(!response.ok)throw new Error("Vision provider rejected the request");const result=await response.json();return JSON.parse((result.output_text||"{}").match(/\{[\s\S]*\}/)?.[0]||"{}");}catch(error){return {status:"analysis_unavailable",message:error.message||"Could not review material image"};}
};

const app = express();
const port = Number(process.env.PORT || 4000);
const municipalUserIds = new Set((process.env.MUNICIPAL_USER_IDS || "").split(",").map((id) => Number(id.trim())).filter(Number.isInteger));
const isMunicipalUser = (request) => municipalUserIds.has(currentUserId(request));
app.use(cors({ origin: process.env.CORS_ORIGIN?.split(",") || true }));
app.use(express.json({ limit: "1mb" }));
app.use("/uploads", express.static(uploadDir));
app.use("/demo", express.static(path.join(rootDir, "public", "demo")));

const storage = multer.diskStorage({
  destination: (_request, _file, callback) => callback(null, uploadDir),
  filename: (_request, file, callback) => {
    const safeExtension = path.extname(file.originalname || "").toLowerCase() || ".jpg";
    callback(null, `${Date.now()}-${Math.round(Math.random() * 1e9)}${safeExtension}`);
  },
});
const upload = multer({
  storage,
  limits: { fileSize: 10 * 1024 * 1024 },
  fileFilter: (_request, file, callback) => callback(null, file.mimetype.startsWith("image/")),
});

const number = (value) => Number(value);
const validCoordinates = (latitude, longitude) =>
  Number.isFinite(latitude) && Number.isFinite(longitude) && latitude >= -90 && latitude <= 90 && longitude >= -180 && longitude <= 180;
const hashPassword = (password, salt = crypto.randomBytes(16).toString("hex")) => {
  const hash = crypto.scryptSync(password, salt, 64).toString("hex");
  return `${salt}:${hash}`;
};
const validPassword = (password, saved) => {
  if (!saved) return false;
  const [salt, expected] = saved.split(":");
  const actual = crypto.scryptSync(password, salt, 64).toString("hex");
  return crypto.timingSafeEqual(Buffer.from(actual, "hex"), Buffer.from(expected, "hex"));
};
const tokenSecret = process.env.AUTH_SECRET || "change-this-local-development-secret";
const createToken = (id) => {
  const body = Buffer.from(JSON.stringify({ id, exp: Date.now() + 7 * 24 * 60 * 60 * 1000 })).toString("base64url");
  const signature = crypto.createHmac("sha256", tokenSecret).update(body).digest("base64url");
  return `${body}.${signature}`;
};
const currentUserId = (request) => {
  const token = request.header("authorization")?.replace(/^Bearer\s+/i, "");
  if (!token) return null;
  const [body, signature] = token.split(".");
  const expected = crypto.createHmac("sha256", tokenSecret).update(body || "").digest("base64url");
  if (!body || !signature || !crypto.timingSafeEqual(Buffer.from(signature), Buffer.from(expected))) return null;
  try { const payload = JSON.parse(Buffer.from(body, "base64url").toString()); return payload.exp > Date.now() ? number(payload.id) : null; } catch { return null; }
};
const getUser = (id) => db.prepare("SELECT * FROM users WHERE id = ?").get(id);
const seedDemoWork = () => {
  const user = db.prepare("SELECT id FROM users ORDER BY id LIMIT 1").get();
  if (!user || db.prepare("SELECT 1 FROM escalations WHERE is_demo=1 LIMIT 1").get()) return;
  const tx = db.transaction(() => {
    const contractorId = db.prepare("INSERT INTO contractors(name,company,specialties,is_demo) VALUES(?,?,?,1)").run("Aarav Infra Demo Team", "WardWorks Demo Pvt Ltd", "Drainage, road repair, public infrastructure").lastInsertRowid;
    const examples = [
      { title: "DEMO · Ward 12 drainage rebuild", description: "Replace the damaged roadside drain and restore water flow.", category: "drainage_blockage", severity: "critical", status: "in_progress", budget: 650000, spent: [["Labour", "Masonry crew · 8 shifts", 148000], ["Materials", "Concrete, rebar and drain covers", 212500], ["Travel", "Excavator and truck transport", 18500]] },
      { title: "DEMO · Lake Road pothole resurfacing", description: "Repair a long damaged stretch that is unsafe for two-wheelers.", category: "road_damage", severity: "high", status: "under_review", budget: null, spent: [] },
      { title: "DEMO · Market Street pipeline repair", description: "Repair a public water line leak and restore the pavement.", category: "water_leakage", severity: "high", status: "completed", budget: 285000, spent: [["Labour", "Pipe repair crew", 74000], ["Materials", "Replacement pipe and valves", 126000], ["Travel", "Crew and equipment travel", 9500]] },
    ];
    for (let i=0;i<examples.length;i++) {
      const item=examples[i];
      const questId=db.prepare("INSERT INTO quests(creator_id,title,description,photo_url,latitude,longitude,category,impact_score,status,visibility,issue_scope) VALUES(?,?,?,?,?,?,?,?,?,?,?)").run(user.id,item.title,item.description,"/demo/demo-work.svg",18.5204+i*.003,73.8567+i*.002,item.category,item.severity==="critical"?90:72,item.status==="completed"?"completed":"active","public","institutional").lastInsertRowid;
      const contractor=item.status==="under_review"?null:contractorId;
      const escId=db.prepare("INSERT INTO escalations(quest_id,severity,status,authority_user_id,contractor_id,budget_amount,is_demo) VALUES(?,?,?,?,?,?,1)").run(questId,item.severity,item.status==="under_review"?"under_review":item.status,user.id,contractor,item.budget).lastInsertRowid;
      item.spent.forEach(([category,description,amount])=>db.prepare("INSERT INTO escalation_expenses(escalation_id,contractor_id,category,description,amount,entered_by) VALUES(?,?,?,?,?,?)").run(escId,contractorId,category,description,amount,user.id));
      db.prepare("INSERT INTO escalation_updates(escalation_id,author_id,message,created_at) VALUES(?,?,?,datetime('now',?))").run(escId,user.id,item.status==="under_review"?"Demo report received and queued for engineering review.":item.status==="completed"?"Demo works inspected and marked complete.":"Demo contractor mobilized; drain excavation and material delivery are underway.",i===0?"-2 days":i===1?"-1 day":"-8 days");
      if(i===0){db.prepare("INSERT INTO escalation_progress(escalation_id,user_id,photo_url,progress_percent,scene_similarity,consistency_rate,expected_completion,created_at) VALUES(?,?,?,?,?,?,?,datetime('now','-2 days'))").run(escId,user.id,"/demo/demo-work.svg",35,.82,82,new Date(Date.now()+10*86400000).toISOString().slice(0,10));db.prepare("INSERT INTO escalation_progress(escalation_id,user_id,photo_url,progress_percent,scene_similarity,consistency_rate,expected_completion,created_at) VALUES(?,?,?,?,?,?,?,datetime('now','-1 day'))").run(escId,user.id,"/demo/demo-work.svg",48,.86,84,new Date(Date.now()+8*86400000).toISOString().slice(0,10));}
      if(i===2) db.prepare("INSERT INTO contractor_ratings(escalation_id,contractor_id,user_id,rating,comment) VALUES(?,?,?,?,?)").run(escId,contractorId,user.id,5,"Demo rating: completed on schedule and kept the site clean.");
    }
  });
  tx();
};
const publicUser = (user) => {
  const result = { ...user };
  delete result.password_hash;
  return result;
};
const thresholdSetting=(key,fallback)=>{const value=Number(process.env[key]);return Number.isFinite(value)?Math.max(0,Math.min(100,value)):fallback;};
const priorityThresholds={critical:thresholdSetting("CIVIC_PRIORITY_CRITICAL",90),high:thresholdSetting("CIVIC_PRIORITY_HIGH",75),medium:thresholdSetting("CIVIC_PRIORITY_MEDIUM",50)};
const priorityLevel=(score)=>score>=priorityThresholds.critical?"critical":score>=priorityThresholds.high?"high":score>=priorityThresholds.medium?"medium":"low";
const serializeQuest = (quest) => ({ ...quest, priority_level:priorityLevel(Number(quest.impact_score)||0), latitude: Number(quest.latitude), longitude: Number(quest.longitude) });
const photoUrl = (request, file) => `${request.protocol}://${request.get("host")}/uploads/${file.filename}`;
const impactFor = ({ category, title = "", description = "", detection = null }) => {
  let weights={road_damage:90,garbage_collection:75,tree_plantation:60,water_leakage:85,water_accumulation:80,drainage_blockage:85,stagnant_water:80,drain_overflow:90,anonymous:40};
  try { weights={...weights,...JSON.parse(process.env.CIVIC_PRIORITY_WEIGHTS||"{}")}; } catch { /* Keep defaults for invalid configuration. */ }
  const base = Number(weights[category]) || 40;
  const context = `${title} ${description}`.toLowerCase();
  const critical = /school|hospital|children|accident|danger|hazard|main road|highway|flood|drain/.test(context) ? 15 : 0;
  const community = /public|market|park|bus stop|playground|many|large|community|crowded|residents/.test(context) ? 10 : 0;
  const confidence = Number(detection?.confidence) || 0;
  const confidencePercent = confidence <= 1 ? confidence * 100 : confidence;
  const aiEvidence = detection?.valid ? (confidencePercent >= 85 ? 5 : confidencePercent >= 60 ? 3 : 0) : 0;
  const evidenceCount = detection?.valid ? Math.min(4, Math.max(0, (detection.detections?.length || 1) - 1)) : 0;
  return Math.max(0, Math.min(100, base + critical + community + aiEvidence + evidenceCount));
};
const xpSetting=(key,fallback)=>{const parsed=Number(process.env[key]);return Number.isInteger(parsed)&&parsed>=0?parsed:fallback;};
const creatorQuestXp=xpSetting("QUEST_CREATOR_XP",50);
const completionQuestXp=xpSetting("QUEST_COMPLETION_XP",100);
const resolverSharePct=Math.max(0,Math.min(100,xpSetting("QUEST_RESOLVER_SHARE_PCT",80)));
db.prepare(`UPDATE quests SET impact_score = CASE category
  WHEN 'road_damage' THEN 90 WHEN 'garbage_collection' THEN 75 WHEN 'tree_plantation' THEN 60 ELSE 40 END
  WHERE impact_score = 0`).run();
const yoloUrl = process.env.YOLO_SERVICE_URL || "http://127.0.0.1:8001";
const civicDetection = async (file, issueType) => {
  const image = fs.readFileSync(path.join(uploadDir, file.filename));
  const form = new FormData();
  form.append("photo", new Blob([image], { type: file.mimetype || "image/jpeg" }), file.originalname || file.filename);
  let detectorResponse;
  try {
    detectorResponse = await fetch(`${yoloUrl}${issueType === "pothole" ? "/detect" : `/analyze/${issueType}`}`, { method: "POST", body: form, signal: AbortSignal.timeout(30_000) });
  } catch {
    throw new Error("Civic AI service is unavailable. Start it with npm run ai");
  }
  const result = await detectorResponse.json().catch(() => ({}));
  if (!detectorResponse.ok) throw new Error(result.detail || "Pothole detection failed");
  return result;
};
const issueTypeForCategory = (category) => ({ road_damage: "pothole", garbage_collection: "garbage", tree_plantation: "tree", water_leakage: "drainage", water_accumulation: "drainage", drainage_blockage: "drainage", stagnant_water: "drainage", drain_overflow: "drainage" }[category]);
const categoryEvidenceMatches = (category, detection) => {
  const evidence = new Set((detection.detections || []).map((item) => item.class_name));
  const expected = { road_damage: ["pothole"], garbage_collection: ["garbage"], tree_plantation: ["tree", "trees", "sapling"], stagnant_water: ["stagnant_water"], water_accumulation: ["water_accumulation"], water_leakage: ["water_leakage", "pipe_leak"], drainage_blockage: ["drain_blockage", "garbage_blocking_drain"], drain_overflow: ["drain_overflow"] }[category] || [];
  return expected.some((className) => evidence.has(className));
};
const nearbyWaterObservations = (latitude, longitude, issueType) => db.prepare("SELECT * FROM water_observations WHERE issue_type = ? AND latitude BETWEEN ? AND ? AND longitude BETWEEN ? AND ? AND observed_at >= datetime('now', '-7 days') ORDER BY observed_at ASC").all(issueType, latitude - .00045, latitude + .00045, longitude - .00045, longitude + .00045);
const treeVerification = async (tree, newFile, latitude, longitude) => {
  const originalPath = path.join(uploadDir, path.basename(new URL(tree.initial_photo_url).pathname));
  const form = new FormData();
  form.append("original_photo", new Blob([fs.readFileSync(originalPath)], { type: "image/jpeg" }), "original.jpg");
  form.append("new_photo", new Blob([fs.readFileSync(path.join(uploadDir, newFile.filename))], { type: newFile.mimetype || "image/jpeg" }), newFile.originalname || newFile.filename);
  for (const [key, value] of Object.entries({ original_latitude: tree.latitude, original_longitude: tree.longitude, new_latitude: latitude, new_longitude: longitude })) form.append(key, String(value));
  const result = await fetch(`${yoloUrl}/tree/verify`, { method: "POST", body: form, signal: AbortSignal.timeout(30_000) });
  const body = await result.json().catch(() => ({}));
  if (!result.ok) throw new Error(body.detail || "Tree verification failed");
  return body;
};
const verifyImage = async (proof, quest) => {
  const proofFile = path.join(uploadDir, path.basename(new URL(proof.photo_url).pathname));
  const originalFile = path.join(uploadDir, path.basename(new URL(quest.photo_url).pathname));
  const localIssue = ({ garbage_collection: "garbage", road_damage: "pothole" })[quest.category];
  if (localIssue) {
    const form = new FormData();
    form.append("original_photo", new Blob([fs.readFileSync(originalFile)], { type: "image/jpeg" }), "before.jpg");
    form.append("new_photo", new Blob([fs.readFileSync(proofFile)], { type: "image/jpeg" }), "after.jpg");
    let result;
    try {
      const verified = await fetch(`${yoloUrl}/verify-completion/${localIssue}`, { method: "POST", body: form, signal: AbortSignal.timeout(90_000) });
      result = await verified.json().catch(() => ({}));
      if (!verified.ok) throw new Error(result.detail || "Local photo verification failed");
      return result;
    } catch (error) {
      if (!process.env.OPENAI_API_KEY) throw new Error(error.message.includes("fetch failed") ? "Local AI service is unavailable. Start it with npm run ai, then retry verification." : error.message, { cause: error });
    }
  }
  if (!process.env.OPENAI_API_KEY) throw new Error("This quest category needs an image verification API key. Add OPENAI_API_KEY to the server .env file.");
  const dataUrl = (file) => `data:image/jpeg;base64,${fs.readFileSync(file).toString("base64")}`;
  const prompt = `Compare before and after photos for a civic quest. Category: ${quest.category}; title: ${quest.title}; task: ${quest.description}. The first image is the original report; the second image is the completion proof. Approve only if both depict the same place/issue, the requested work is visibly completed or materially improved (for cleanup the reported garbage is gone; for potholes the road damage is visibly repaired), and neither is an unrelated scene. If the images are ambiguous, reject. Return only JSON: {"approved":boolean,"reason":"short reason"}.`;
  const apiResponse = await fetch("https://api.openai.com/v1/responses", { method: "POST", headers: { Authorization: `Bearer ${process.env.OPENAI_API_KEY}`, "Content-Type": "application/json" }, body: JSON.stringify({ model: process.env.VISION_MODEL || "gpt-5.6-luna", input: [{ role: "user", content: [{ type: "input_text", text: prompt }, { type: "input_image", image_url: dataUrl(originalFile), detail: "high" }, { type: "input_image", image_url: dataUrl(proofFile), detail: "high" }] }] }) });
  if (!apiResponse.ok) throw new Error("Image verification service failed");
  const result = await apiResponse.json();
  const text = result.output_text || "{}";
  return JSON.parse(text.match(/\{[\s\S]*\}/)?.[0] || "{}");
};

app.get("/health", (_request, response) => response.json({ status: "ok" }));
app.get("/stats", (_request, response) => {
  const activeCitizens = db.prepare("SELECT COUNT(*) AS count FROM users WHERE created_at >= datetime('now', '-30 days')").get().count;
  const completedQuests = db.prepare("SELECT COUNT(*) AS count FROM quests WHERE status = 'completed'").get().count;
  const activeQuests = db.prepare("SELECT COUNT(*) AS count FROM quests WHERE status = 'active' AND issue_scope = 'citizen'").get().count;
  const activeEscalations = db.prepare("SELECT COUNT(*) AS count FROM escalations WHERE status <> 'completed'").get().count;
  return response.json({ activeCitizens, completedQuests, activeQuests, activeEscalations });
});
app.get("/impact",(_request,response)=>{const created=db.prepare("SELECT COUNT(*) count FROM quests WHERE issue_scope='citizen'").get().count;const completed=db.prepare("SELECT COUNT(*) count FROM quests WHERE status='completed' AND issue_scope='citizen'").get().count;const proofs=db.prepare("SELECT COUNT(*) total,SUM(CASE WHEN p.ai_status='approved' THEN 1 ELSE 0 END) approved FROM proof_submissions p JOIN quests q ON q.id=p.quest_id WHERE q.issue_scope='citizen'").get();const participants=db.prepare("SELECT COUNT(DISTINCT p.solver_id) count FROM proof_submissions p JOIN quests q ON q.id=p.quest_id WHERE p.ai_status='approved' AND q.issue_scope='citizen'").get().count;const activeTeams=db.prepare("SELECT COUNT(DISTINCT s.id) count FROM squads s JOIN squad_members m ON m.squad_id=s.id WHERE (SELECT COUNT(*) FROM squad_members sm WHERE sm.squad_id=s.id)>1").get().count;const garbage=db.prepare("SELECT COUNT(*) count FROM quests WHERE status='completed' AND category='garbage_collection' AND issue_scope='citizen'").get().count;const drainage=db.prepare("SELECT COUNT(*) count FROM quests WHERE status='completed' AND category IN ('drainage_blockage','stagnant_water','drain_overflow','water_accumulation') AND issue_scope='citizen'").get().count;const trees=db.prepare("SELECT COUNT(*) count FROM tree_records t JOIN quests q ON q.id=t.quest_id WHERE t.status='SURVIVING' AND q.issue_scope='citizen'").get().count;const xp=db.prepare("SELECT COALESCE(SUM(amount),0) total FROM xp_transactions WHERE quest_id IS NULL OR quest_id IN (SELECT id FROM quests WHERE issue_scope='citizen')").get().total;const areas=db.prepare("SELECT ROUND(latitude,2) latitude,ROUND(longitude,2) longitude,COUNT(*) quests,COUNT(DISTINCT creator_id) citizens FROM quests WHERE issue_scope='citizen' GROUP BY ROUND(latitude,2),ROUND(longitude,2) ORDER BY quests DESC LIMIT 12").all();return response.json({created,completed,verificationRate:proofs.total?Math.round((proofs.approved||0)*100/proofs.total):0,totalProofs:proofs.total||0,participants,activeTeams,garbageResolved:garbage,drainageResolved:drainage,treesVerified:trees,communityXp:xp,activeEscalations:db.prepare("SELECT COUNT(*) count FROM escalations WHERE status!='completed' AND is_demo=0").get().count,areas});});
app.get("/leaderboard", (request, response) => {const period=["global","weekly","monthly"].includes(request.query.period)?request.query.period:"global";const range=period==="weekly"?"datetime('now','-7 days')":period==="monthly"?"datetime('now','-30 days')":null;if(request.query.type==="teams"){const rows=db.prepare(`SELECT s.id,s.name,COUNT(sm.user_id) members,COALESCE(SUM(u.xp),0) xp,COALESCE(SUM((SELECT COALESCE(SUM(t.amount),0) FROM xp_transactions t WHERE t.user_id=u.id ${range?`AND t.created_at>=${range}`:""})),0) period_xp FROM squads s JOIN squad_members sm ON sm.squad_id=s.id JOIN users u ON u.id=sm.user_id GROUP BY s.id ORDER BY period_xp DESC,xp DESC LIMIT 50`).all();return response.json({teams:rows,period});}const rows=range?db.prepare("SELECT u.id,u.name,u.avatar,u.xp,u.level,COALESCE(SUM(t.amount),0) AS period_xp FROM users u LEFT JOIN xp_transactions t ON t.user_id=u.id AND t.created_at>=? GROUP BY u.id ORDER BY period_xp DESC,u.level DESC,u.xp DESC LIMIT 50").all(range):db.prepare("SELECT id,name,avatar,xp,level,xp AS period_xp FROM users ORDER BY level DESC,xp DESC,created_at ASC LIMIT 50").all();return response.json({users:rows,period});});
const civicCategories = ["garbage_collection","tree_plantation","road_damage"];
const categoryNames = {garbage_collection:"Waste Warrior",tree_plantation:"Green Guardian",road_damage:"Pothole Patrol"};
const categoryLeaderboard = () => {
  const counts = db.prepare(`SELECT q.category,u.id,u.name,COUNT(DISTINCT p.quest_id) AS resolved FROM proof_submissions p JOIN quests q ON q.id=p.quest_id JOIN users u ON u.id=p.solver_id WHERE p.ai_status='approved' AND q.issue_scope='citizen' AND q.category IN (${civicCategories.map(()=>"?").join(",")}) GROUP BY q.category,u.id ORDER BY q.category,resolved DESC,u.xp DESC,u.name ASC`).all(...civicCategories);
  const leaders = civicCategories.map(category => {
    const rows = counts.filter(row=>row.category===category); const top=rows[0];
    return {category,label:categoryNames[category],leader:top?{id:top.id,name:top.name,resolved:top.resolved}:null,tied:top?rows.filter(row=>row.resolved===top.resolved).map(row=>({id:row.id,name:row.name,resolved:row.resolved})):[]};
  });
  const overallRows=db.prepare(`SELECT u.id,u.name,COUNT(DISTINCT p.quest_id) AS resolved,COUNT(DISTINCT q.category) AS issue_types FROM proof_submissions p JOIN quests q ON q.id=p.quest_id JOIN users u ON u.id=p.solver_id WHERE p.ai_status='approved' AND q.issue_scope='citizen' AND q.category IN (${civicCategories.map(()=>"?").join(",")}) GROUP BY u.id ORDER BY resolved DESC,issue_types DESC,u.xp DESC,u.name ASC`).all(...civicCategories);
  const overall=overallRows[0];
  return {categories:leaders,overall:overall?{...overall,tied:overallRows.filter(row=>row.resolved===overall.resolved).map(row=>({id:row.id,name:row.name,resolved:row.resolved,issue_types:row.issue_types}))}:null};
};
app.get("/leaderboard/badges",(_request,response)=>response.json(categoryLeaderboard()));
const dailyMissions = [{ key: "map", title: "Scout the map", detail: "Explore live civic quests near you.", xp: 15 }, { key: "join", title: "Team up", detail: "Accept an invitation and join a citizen quest team.", xp: 25 }, { key: "create", title: "Raise awareness", detail: "Create a report that passes issue verification.", xp: 50 }, { key: "proof", title: "Complete an impact", detail: "Complete a quest with approved before-and-after proof.", xp: 100 }, { key: "validate", title: "Confirm a civic impact", detail: "Validate whether a completed nearby quest was resolved.", xp: 20 }];
db.prepare(`INSERT OR IGNORE INTO xp_transactions(user_id,quest_id,source_type,source_id,amount,details,created_at) SELECT q.creator_id,q.id,'legacy_report',CAST(q.id AS TEXT),q.creator_xp,'Legacy creator reward for completed verified quest',q.created_at FROM quests q WHERE q.status='completed' AND EXISTS(SELECT 1 FROM proof_submissions p WHERE p.quest_id=q.id AND p.ai_status='approved')`).run();
db.prepare(`INSERT OR IGNORE INTO xp_transactions(user_id,quest_id,source_type,source_id,amount,details,created_at) SELECT p.solver_id,q.id,'legacy_resolution',CAST(q.id AS TEXT),q.solver_xp,'Legacy solver reward for approved proof',COALESCE(p.verified_at,p.submitted_at) FROM quests q JOIN proof_submissions p ON p.quest_id=q.id WHERE q.status='completed' AND p.ai_status='approved'`).run();
db.prepare(`INSERT OR IGNORE INTO xp_transactions(user_id,source_type,source_id,amount,details,created_at) SELECT c.user_id,'daily_mission',c.mission_key||':'||c.claimed_on,CASE c.mission_key WHEN 'map' THEN 15 WHEN 'create' THEN 50 WHEN 'proof' THEN 100 ELSE 0 END,'Legacy claimed daily mission: '||c.mission_key,c.claimed_on||' 12:00:00' FROM mission_claims c`).run();
const markMissionProgress=(userId,key)=>{if(dailyMissions.some(m=>m.key===key))db.prepare("INSERT OR IGNORE INTO mission_progress(user_id,mission_key) VALUES(?,?)").run(userId,key);};
app.get("/missions/daily", (request, response) => { const userId = currentUserId(request); if (!userId) return response.status(401).json({ error: "Sign in required" }); const claimed = new Set(db.prepare("SELECT mission_key FROM mission_claims WHERE user_id=? AND claimed_on=date('now')").all(userId).map(x => x.mission_key)); const progress=new Set(db.prepare("SELECT mission_key FROM mission_progress WHERE user_id=? AND completed_on=date('now')").all(userId).map(x=>x.mission_key));return response.json({ missions: dailyMissions.map(m => ({ ...m, completed:progress.has(m.key),claimed: claimed.has(m.key) })) }); });
app.get("/missions/history",(request,response)=>{const userId=currentUserId(request);if(!userId)return response.status(401).json({error:"Sign in required"});const history=db.prepare("SELECT p.mission_key,p.completed_on,p.completed_at,c.claimed_on AS reward_claimed_on FROM mission_progress p LEFT JOIN mission_claims c ON c.user_id=p.user_id AND c.mission_key=p.mission_key AND c.claimed_on=p.completed_on WHERE p.user_id=? ORDER BY p.completed_at DESC LIMIT 100").all(userId);return response.json({history});});
app.post("/missions/daily/:key/claim", (request, response) => { const userId=currentUserId(request); const mission=dailyMissions.find(m=>m.key===request.params.key); if(!userId) return response.status(401).json({error:"Sign in required"}); if(!mission) return response.status(404).json({error:"Mission not found"});if(!db.prepare("SELECT 1 FROM mission_progress WHERE user_id=? AND mission_key=? AND completed_on=date('now')").get(userId,mission.key))return response.status(409).json({error:"Complete this daily mission before claiming its XP"});try{const claim=db.transaction(()=>{db.prepare("INSERT INTO mission_claims(user_id,mission_key) VALUES(?,?)").run(userId,mission.key);db.prepare("UPDATE users SET xp=xp+?,level=CAST((xp+?)/1000 AS INTEGER)+1 WHERE id=?").run(mission.xp,mission.xp,userId);db.prepare("INSERT INTO xp_transactions(user_id,source_type,source_id,amount,details) VALUES(?,?,?,?,?)").run(userId,"daily_mission",`${mission.key}:${new Date().toISOString().slice(0,10)}`,mission.xp,`Daily mission: ${mission.title}`);});claim();return response.json({mission,user:publicUser(getUser(userId))});}catch{return response.status(409).json({error:"This daily mission is already claimed"});} });
app.post("/missions/daily/map/complete",(request,response)=>{const userId=currentUserId(request);if(!userId)return response.status(401).json({error:"Sign in required"});markMissionProgress(userId,"map");return response.json({completed:true});});
const newInviteCode = () => `CQ-${crypto.randomBytes(3).toString("hex").toUpperCase()}`;
app.post("/squads", (request,response)=>{const userId=currentUserId(request); const capacity=number(request.body.capacity); if(!userId)return response.status(401).json({error:"Sign in required"}); if(!request.body.name?.trim() || ![2,3,4].includes(capacity))return response.status(400).json({error:"Squad name and capacity of 2, 3 or 4 are required"}); let code=newInviteCode(); while(db.prepare("SELECT 1 FROM squads WHERE invite_code=?").get(code))code=newInviteCode(); const r=db.prepare("INSERT INTO squads(owner_id,name,invite_code,capacity) VALUES(?,?,?,?)").run(userId,request.body.name.trim(),code,capacity); db.prepare("INSERT INTO squad_members(squad_id,user_id) VALUES(?,?)").run(r.lastInsertRowid,userId); return response.status(201).json({id:r.lastInsertRowid,name:request.body.name.trim(),inviteCode:code,capacity});});
app.post("/squads/join", (request,response)=>{const userId=currentUserId(request);if(!userId)return response.status(401).json({error:"Sign in required"}); const squad=db.prepare("SELECT s.*, COUNT(sm.user_id) member_count FROM squads s LEFT JOIN squad_members sm ON sm.squad_id=s.id WHERE s.invite_code=? GROUP BY s.id").get(String(request.body.inviteCode||"").trim().toUpperCase()); if(!squad)return response.status(404).json({error:"Squad code not found"});if(squad.member_count>=squad.capacity)return response.status(409).json({error:"This squad is already full"});try{db.prepare("INSERT INTO squad_members(squad_id,user_id) VALUES(?,?)").run(squad.id,userId);return response.json({message:"Squad joined"});}catch{return response.status(409).json({error:"You are already in this squad"});}});
app.get("/squads/me", (request, response) => { const userId = currentUserId(request); if (!userId) return response.status(401).json({ error: "Sign in required" }); const squads = db.prepare(`SELECT s.id,s.name,s.owner_id,s.invite_code,s.capacity,COUNT(sm2.user_id) AS member_count FROM squads s JOIN squad_members sm ON sm.squad_id=s.id JOIN squad_members sm2 ON sm2.squad_id=s.id WHERE sm.user_id=? GROUP BY s.id ORDER BY s.created_at DESC`).all(userId); const members = db.prepare(`SELECT sm.squad_id, u.id, u.name, u.level, u.xp FROM squad_members sm JOIN users u ON u.id=sm.user_id WHERE sm.squad_id IN (SELECT squad_id FROM squad_members WHERE user_id=?) ORDER BY u.level DESC,u.xp DESC`).all(userId); return response.json({ squads: squads.map(s => ({ ...s, members: members.filter(m => m.squad_id === s.id) })) }); });

const escalationSelect = `SELECT e.*, q.title, q.description, q.category, q.latitude, q.longitude, q.photo_url, q.impact_score, q.created_at AS reported_at, (SELECT COUNT(*) FROM escalation_support_votes v WHERE v.escalation_id=e.id) AS support_count, MIN(100, q.impact_score + MIN(25, (SELECT COUNT(*) FROM escalation_support_votes v WHERE v.escalation_id=e.id) * 3)) AS community_priority_score, CASE WHEN MIN(100, q.impact_score + MIN(25, (SELECT COUNT(*) FROM escalation_support_votes v WHERE v.escalation_id=e.id) * 3)) >= 85 THEN 'critical' WHEN MIN(100, q.impact_score + MIN(25, (SELECT COUNT(*) FROM escalation_support_votes v WHERE v.escalation_id=e.id) * 3)) >= 65 THEN 'high' WHEN MIN(100, q.impact_score + MIN(25, (SELECT COUNT(*) FROM escalation_support_votes v WHERE v.escalation_id=e.id) * 3)) >= 40 THEN 'medium' ELSE 'low' END AS community_priority, CASE WHEN e.is_demo=1 THEN 'Demo Citizen' ELSE u.name END AS reporter_name, CASE WHEN e.is_demo=1 THEN 'Demo Municipal Works Dept' ELSE a.name END AS authority_name, c.name AS contractor_name, c.company AS contractor_company, c.specialties AS contractor_specialties,c.base_latitude AS contractor_base_latitude,c.base_longitude AS contractor_base_longitude, (SELECT COUNT(*) FROM contractor_ratings r WHERE r.contractor_id=c.id) AS rating_count, (SELECT ROUND(AVG(rating),1) FROM contractor_ratings r WHERE r.contractor_id=c.id) AS contractor_rating, (SELECT COUNT(*) FROM escalations done WHERE done.contractor_id=c.id AND done.status='completed') AS contractor_completed_jobs, (SELECT COALESCE(SUM(amount),0) FROM escalation_expenses x WHERE x.escalation_id=e.id) AS total_claimed, (SELECT COALESCE(SUM(COALESCE(approved_amount,0)),0) FROM escalation_expenses x WHERE x.escalation_id=e.id) AS total_approved, (SELECT COALESCE(SUM(paid_amount),0) FROM escalation_expenses x WHERE x.escalation_id=e.id) AS total_spent FROM escalations e JOIN quests q ON q.id=e.quest_id JOIN users u ON u.id=q.creator_id LEFT JOIN users a ON a.id=e.authority_user_id LEFT JOIN contractors c ON c.id=e.contractor_id`;
const getEscalation = (id) => db.prepare(`${escalationSelect} WHERE e.id=?`).get(id);
db.exec(`
  CREATE TABLE IF NOT EXISTS contractor_work_records (
    contractor_id INTEGER PRIMARY KEY REFERENCES contractors(id),
    summary TEXT NOT NULL
  );
  CREATE TABLE IF NOT EXISTS escalation_assignments (
    id INTEGER PRIMARY KEY,
    escalation_id INTEGER NOT NULL REFERENCES escalations(id) ON DELETE CASCADE,
    contractor_id INTEGER NOT NULL REFERENCES contractors(id),
    authority_id INTEGER NOT NULL REFERENCES users(id),
    reason TEXT NOT NULL,
    budget_amount REAL NOT NULL,
    created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
  );
  CREATE TABLE IF NOT EXISTS escalation_messages (
    id INTEGER PRIMARY KEY,
    escalation_id INTEGER NOT NULL REFERENCES escalations(id) ON DELETE CASCADE,
    contractor_id INTEGER NOT NULL REFERENCES contractors(id),
    sender_id INTEGER NOT NULL REFERENCES users(id),
    sender_role TEXT NOT NULL,
    body TEXT NOT NULL,
    created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
  );
  CREATE TABLE IF NOT EXISTS escalation_fund_plans (
    escalation_id INTEGER PRIMARY KEY REFERENCES escalations(id) ON DELETE CASCADE,
    contractor_id INTEGER NOT NULL REFERENCES contractors(id),
    amounts TEXT NOT NULL
  );
  CREATE TABLE IF NOT EXISTS contractor_progress (
    id INTEGER PRIMARY KEY,
    escalation_id INTEGER NOT NULL REFERENCES escalations(id) ON DELETE CASCADE,
    contractor_id INTEGER NOT NULL REFERENCES contractors(id),
    percent INTEGER NOT NULL CHECK(percent BETWEEN 0 AND 100),
    note TEXT NOT NULL,
    created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
  );
  CREATE INDEX IF NOT EXISTS escalation_messages_thread ON escalation_messages(escalation_id, contractor_id, id);
`);

const projectRoles = (issue, userId) => db.prepare(`
  SELECT q.creator_id = ? AS reporter, c.user_id = ? AS contractor
  FROM escalations e JOIN quests q ON q.id=e.quest_id
  LEFT JOIN contractors c ON c.id=e.contractor_id WHERE e.id=?
`).get(userId, userId, issue.id);

const contractorJobActive = (issue) => ["contractor_assigned", "in_progress"].includes(issue.status);

app.get("/contractor/workspace", (request, response) => {
  const userId = currentUserId(request);
  if (!userId) return response.status(401).json({ error: "Sign in required" });
  const contractor = db.prepare("SELECT id,name,company FROM contractors WHERE user_id=?").get(userId);
  if (!contractor) return response.status(403).json({ error: "A linked contractor account is required" });
  const jobs = db.prepare("SELECT id FROM escalations WHERE contractor_id=? ORDER BY updated_at DESC").all(contractor.id);
  return response.json({ contractor, job_ids: jobs.map(job => job.id) });
});

app.get("/contractors/:id", (request, response) => {
  const contractor = db.prepare(`
    SELECT c.id,c.name,c.company,c.specialties,c.is_demo,r.summary AS submitted_record
    FROM contractors c LEFT JOIN contractor_work_records r ON r.contractor_id=c.id WHERE c.id=?
  `).get(number(request.params.id));
  if (!contractor) return response.status(404).json({ error: "Contractor not found" });
  const jobs = db.prepare(`
    SELECT e.id,q.title,e.status,e.is_demo,e.updated_at
    FROM escalations e JOIN quests q ON q.id=e.quest_id
    WHERE e.contractor_id=? ORDER BY e.updated_at DESC
  `).all(contractor.id);
  return response.json({ ...contractor, jobs });
});

function projectConversation(request, response, next) {
  const userId = currentUserId(request);
  if (!userId) return response.status(401).json({ error: "Sign in required" });
  const issue = getEscalation(number(request.params.id));
  if (!issue) return response.status(404).json({ error: "Project not found" });
  const roles = projectRoles(issue, userId);
  const role = roles.contractor ? "Contractor" : roles.reporter ? "Reporter" : isMunicipalUser(request) ? "Authority" : null;
  if (!issue.contractor_id || !role) return response.status(403).json({ error: "This conversation is for the reporter, assigned contractor and authority" });
  request.projectConversation = { issue, userId, role };
  next();
}

app.get("/escalations/:id/messages", projectConversation, (request, response) => {
  const { issue } = request.projectConversation;
  const messages = db.prepare(`
    SELECT m.id,u.name AS sender,m.sender_role,m.body,m.created_at
    FROM escalation_messages m JOIN users u ON u.id=m.sender_id
    WHERE m.escalation_id=? AND m.contractor_id=? ORDER BY m.id DESC LIMIT 100
  `).all(issue.id, issue.contractor_id).reverse();
  return response.json({ messages });
});

app.post("/escalations/:id/messages", projectConversation, (request, response) => {
  const { issue, userId, role } = request.projectConversation;
  const body = String(request.body.body || "").trim();
  if (!body || body.length > 2000) return response.status(400).json({ error: "Write a message between 1 and 2,000 characters" });
  db.prepare("INSERT INTO escalation_messages(escalation_id,contractor_id,sender_id,sender_role,body) VALUES(?,?,?,?,?)")
    .run(issue.id, issue.contractor_id, userId, role, body);
  return response.status(201).json({ ok: true });
});

function assignedContractorWork(request, response, next) {
  const userId = currentUserId(request);
  if (!userId) return response.status(401).json({ error: "Sign in required" });
  const issue = getEscalation(number(request.params.id));
  if (!issue) return response.status(404).json({ error: "Project not found" });
  if (!projectRoles(issue, userId).contractor) return response.status(403).json({ error: "Only the assigned contractor can edit this workspace" });
  if (!contractorJobActive(issue)) return response.status(409).json({ error: "This assignment is not active" });
  request.contractorIssue = issue;
  next();
}

app.post("/escalations/:id/fund-plan", assignedContractorWork, (request, response) => {
  const issue = request.contractorIssue;
  const amounts = Object.fromEntries(Object.keys(expenseCatalog).map(category => [category, Number(request.body.amounts?.[category] ?? 0)]));
  const values = Object.values(amounts);
  if (values.some(value => !Number.isFinite(value) || value < 0)) return response.status(400).json({ error: "Enter non-negative category amounts" });
  const rounded = Object.fromEntries(Object.entries(amounts).map(([category, value]) => [category, Math.round(value * 100) / 100]));
  const total = Object.values(rounded).reduce((sum, amount) => sum + Math.round(amount * 100), 0);
  if (issue.budget_amount == null || total > Math.round(issue.budget_amount * 100)) return response.status(409).json({ error: "The plan must fit within the authority's demo allocation" });
  db.prepare(`INSERT INTO escalation_fund_plans(escalation_id,contractor_id,amounts) VALUES(?,?,?)
    ON CONFLICT(escalation_id) DO UPDATE SET contractor_id=excluded.contractor_id,amounts=excluded.amounts`)
    .run(issue.id, issue.contractor_id, JSON.stringify(rounded));
  return response.json({ amounts: rounded });
});

app.post("/escalations/:id/contractor-progress", assignedContractorWork, (request, response) => {
  const issue = request.contractorIssue;
  const { percent } = request.body;
  const note = String(request.body.note || "").trim();
  if (!Number.isInteger(percent) || percent < 0 || percent > 100 || !note || note.length > 1000)
    return response.status(400).json({ error: "Enter an integer from 0 to 100 and a note up to 1,000 characters" });
  db.prepare("INSERT INTO contractor_progress(escalation_id,contractor_id,percent,note) VALUES(?,?,?,?)").run(issue.id,issue.contractor_id,percent,note);
  return response.status(201).json({ ok: true });
});

app.get("/cost-benchmarks",(request,response)=>{const latitude=Number(request.query.latitude),longitude=Number(request.query.longitude);if(!validCoordinates(latitude,longitude))return response.status(400).json({error:"Valid latitude and longitude are required"});const benchmarks=db.prepare("SELECT * FROM cost_benchmarks").all().map(row=>{const distance=distanceKm(latitude,longitude,row.latitude,row.longitude);const local=benchmarkFor({latitude,longitude},row.category,row.item_key,row.unit);return {...row,...(local||{}),distance_km:Number(distance.toFixed(1))};}).filter(row=>row.distance_km<=100).sort((a,b)=>a.distance_km-b.distance_km);return response.json({benchmarks,source_note:"Illustrative demo rates are used until at least three approved claims for the same item (and brand, when recorded) exist within 25 km; then the nearby reviewed average is shown.",catalog:expenseCatalog});});
app.get("/authority/access", (request,response)=>{if(!currentUserId(request))return response.status(401).json({error:"Sign in required"});return response.json({canManage:isMunicipalUser(request), isContractor:Boolean(db.prepare("SELECT 1 FROM contractors WHERE user_id=?").get(currentUserId(request)))});});
app.get("/escalations", (request,response)=>{const userId=currentUserId(request);const issues=db.prepare(`${escalationSelect} ORDER BY CASE e.status WHEN 'submitted' THEN 0 WHEN 'under_review' THEN 1 WHEN 'contractor_assigned' THEN 2 WHEN 'in_progress' THEN 3 ELSE 4 END, support_count DESC, community_priority_score DESC, e.created_at DESC`).all().map(issue=>({...issue,has_supported:userId?Boolean(db.prepare("SELECT 1 FROM escalation_support_votes WHERE escalation_id=? AND user_id=?").get(issue.id,userId)):false}));return response.json({issues});});
app.post("/escalations/:id/support",(request,response)=>{const userId=currentUserId(request);if(!userId)return response.status(401).json({error:"Sign in to confirm this issue affects you"});const issue=getEscalation(number(request.params.id));if(!issue)return response.status(404).json({error:"Escalated issue not found"});if(issue.is_demo)return response.status(403).json({error:"Demo issues cannot receive community votes"});if(db.prepare("SELECT creator_id FROM quests WHERE id=?").get(issue.quest_id)?.creator_id===userId)return response.status(403).json({error:"Reporters cannot vote on their own issue"});const latitude=number(request.body.latitude),longitude=number(request.body.longitude);if(!validCoordinates(latitude,longitude))return response.status(400).json({error:"Current location is required to confirm a nearby issue"});if(distanceKm(latitude,longitude,issue.latitude,issue.longitude)>5)return response.status(403).json({error:"Community support is limited to people within 5 km of the reported issue"});try{db.prepare("INSERT INTO escalation_support_votes(escalation_id,user_id,latitude,longitude) VALUES(?,?,?,?)").run(issue.id,userId,latitude,longitude);}catch{return response.status(409).json({error:"You have already confirmed this issue"});}return response.status(201).json({support_count:db.prepare("SELECT COUNT(*) count FROM escalation_support_votes WHERE escalation_id=?").get(issue.id).count});});
app.get("/escalations/:id", (request,response)=>{const issue=getEscalation(number(request.params.id));if(!issue)return response.status(404).json({error:"Escalated issue not found"});const contractorUserId=issue.contractor_id?db.prepare("SELECT user_id FROM contractors WHERE id=?").get(issue.contractor_id)?.user_id:null;const workforce=estimateWorkforce(issue);const expenses=db.prepare("SELECT x.*,c.name AS contractor_name,u.name AS recorded_by FROM escalation_expenses x LEFT JOIN contractors c ON c.id=x.contractor_id JOIN users u ON u.id=x.entered_by WHERE x.escalation_id=? ORDER BY x.created_at DESC").all(issue.id).map(x=>{let metadata={},aiReview=null;try{metadata=JSON.parse(x.metadata_json||"{}");}catch(error){void error;}try{aiReview=x.ai_review_json?JSON.parse(x.ai_review_json):null;}catch(error){void error;}const benchmark=x.benchmark_unit_rate?{region:x.benchmark_region,low_rate:x.benchmark_low_rate,average_rate:x.benchmark_unit_rate,high_rate:x.benchmark_high_rate,source:x.benchmark_source,is_demo:x.benchmark_source?.includes("Illustrative")?1:0,comparables_count:x.benchmark_comparables}:null;const flags=[];if(benchmark&&x.unit_rate>benchmark.average_rate*1.25)flags.push("Claimed unit rate is over 25% above the nearby reference average.");if(x.category==="Labour"&&workforce&&x.unit==="person-day"&&x.quantity>workforce.estimated_person_days*1.2)flags.push("Claimed labour days exceed the preliminary work-scope estimate.");let travelEstimate=null;if(x.category==="Travel"){if(issue.contractor_base_latitude==null)flags.push("Contractor base location is missing; route distance cannot be checked.");else{const trips=Math.max(1,Number(metadata.trip_count)||1);const oneWay=distanceKm(issue.contractor_base_latitude,issue.contractor_base_longitude,issue.latitude,issue.longitude);travelEstimate={one_way_straight_km:Number(oneWay.toFixed(1)),estimated_round_trip_km:Number((oneWay*2*1.3*trips).toFixed(1)),trips,method:"Straight-line distance × 1.3 road factor × round trip × claimed trips; check against route logs."};const claimed=Number(metadata.route_km)||x.quantity;if(claimed>travelEstimate.estimated_round_trip_km*1.5)flags.push("Claimed travel distance is over 50% above the route proxy; check trip logs and odometer evidence.");}if(!metadata.trip_count)flags.push("Trip count is missing; travel reasonableness cannot be fully compared.");}const scope=Number(issue.scope_quantity);const drainJob=issue.category.includes("drain")||["drain_overflow","stagnant_water","water_accumulation"].includes(issue.category);const machineJustified=x.item_key==="road-roller"?issue.category==="road_damage"&&scope>=20:x.item_key==="excavator"?drainJob&&scope>=10:x.item_key==="concrete-mixer"?(drainJob||issue.category==="road_damage")&&scope>=10:x.item_key==="water-pump"?drainJob&&scope>=5:x.item_key==="plate-compactor"?(drainJob||issue.category==="road_damage")&&scope>=20:false;if(x.category==="Equipment"&&!machineJustified)flags.push("Equipment need is not established by the declared scope; authority review required.");if(x.category==="Equipment"&&!metadata.justification)flags.push("No written reason was entered for this machine hire.");if(aiReview?.matches_claim===false)flags.push("Image review found a possible mismatch with the claimed material label.");const itemLabel=(expenseCatalog[x.category]||[]).find(item=>item.key===x.item_key)?.label||x.description;return {...x,item_label:itemLabel,metadata,ai_review:aiReview,benchmark,travel_estimate:travelEstimate,expected_cost:benchmark?Number((x.quantity*benchmark.average_rate).toFixed(2)):null,variance_percent:benchmark?Number(((x.unit_rate/benchmark.average_rate-1)*100).toFixed(1)):null,risk_flags:flags};});const reviews=db.prepare("SELECT r.*,u.name AS authority_name FROM escalation_expense_reviews r JOIN users u ON u.id=r.authority_user_id WHERE r.expense_id IN (SELECT id FROM escalation_expenses WHERE escalation_id=?) ORDER BY r.created_at DESC").all(issue.id);for(const expense of expenses)expense.review_history=reviews.filter(review=>review.expense_id===expense.id);const updates=db.prepare("SELECT id,message,created_at FROM escalation_updates WHERE escalation_id=? ORDER BY created_at DESC").all(issue.id);const progress=db.prepare("SELECT p.id,p.user_id,u.name AS citizen_name,p.photo_url,p.progress_percent,p.scene_similarity,p.consistency_rate,p.expected_completion,p.created_at FROM escalation_progress p JOIN users u ON u.id=p.user_id WHERE p.escalation_id=? ORDER BY p.created_at DESC").all(issue.id);const ratings=issue.contractor_id?db.prepare("SELECT rating,comment,created_at FROM contractor_ratings WHERE contractor_id=? ORDER BY created_at DESC").all(issue.contractor_id):[];const userId=currentUserId(request);
const roles=projectRoles(issue,userId);
const canSubmit=Boolean(issue.contractor_id&&contractorJobActive(issue)&&(isMunicipalUser(request)||contractorUserId===userId));
const assignments=db.prepare(`SELECT x.id,x.reason,x.budget_amount,x.created_at,c.name AS contractor_name,u.name AS authority_name
  FROM escalation_assignments x JOIN contractors c ON c.id=x.contractor_id JOIN users u ON u.id=x.authority_id
  WHERE x.escalation_id=? ORDER BY x.id DESC`).all(issue.id);
const fundPlan=db.prepare("SELECT amounts FROM escalation_fund_plans WHERE escalation_id=? AND contractor_id=?").get(issue.id,issue.contractor_id);
const contractorProgress=db.prepare(`SELECT p.id,p.percent,p.note,p.created_at,c.name AS contractor_name
  FROM contractor_progress p JOIN contractors c ON c.id=p.contractor_id WHERE escalation_id=? ORDER BY p.id DESC`).all(issue.id);
return response.json({issue,workforce,expenses,reviews,can_submit_claim:canSubmit,can_manage_work:Boolean(roles.contractor&&contractorJobActive(issue)),can_message:Boolean(userId&&issue.contractor_id&&(roles.contractor||roles.reporter||isMunicipalUser(request))),assignments,fund_plan:fundPlan?JSON.parse(fundPlan.amounts):{},contractor_progress:contractorProgress,updates,progress,ratings});});
app.get("/contractors",(_request,response)=>response.json({contractors:db.prepare(`SELECT c.id,c.name,c.company,c.specialties,c.base_latitude,c.base_longitude,c.is_demo,c.created_at,c.user_id IS NOT NULL AS account_linked,COUNT(DISTINCT e.id) AS assigned_jobs,(SELECT COUNT(*) FROM escalations e2 WHERE e2.contractor_id=c.id AND e2.status='completed') AS completed_jobs,COUNT(DISTINCT r.id) AS rating_count,ROUND(AVG(r.rating),1) AS rating FROM contractors c LEFT JOIN escalations e ON e.contractor_id=c.id LEFT JOIN contractor_ratings r ON r.contractor_id=c.id GROUP BY c.id ORDER BY rating DESC,completed_jobs DESC`).all()}));
app.post("/authority/contractors",(request,response)=>{if(!isMunicipalUser(request))return response.status(403).json({error:"Municipal authority access required"});const {name,company,specialties}=request.body;const latitude=request.body.base_latitude===""?null:Number(request.body.base_latitude),longitude=request.body.base_longitude===""?null:Number(request.body.base_longitude);const email=String(request.body.user_email||"").trim().toLowerCase();const linkedUser=email?db.prepare("SELECT id FROM users WHERE email=?").get(email):null;if(!name?.trim()||!company?.trim()||!specialties?.trim())return response.status(400).json({error:"Contractor name, company, and specialties are required"});if((latitude===null)!==(longitude===null)||(latitude!==null&&!validCoordinates(latitude,longitude)))return response.status(400).json({error:"Enter both valid contractor base coordinates or leave both blank"});if(email&&!linkedUser)return response.status(404).json({error:"Ask the contractor to create a CivicQuest account first, then link its registered email"});try{const result=db.transaction(()=>{
 const inserted=db.prepare("INSERT INTO contractors(name,company,specialties,base_latitude,base_longitude,user_id) VALUES(?,?,?,?,?,?)").run(name.trim(),company.trim(),specialties.trim(),latitude,longitude,linkedUser?.id??null);
 const record=String(request.body.work_record||"").trim().slice(0,2000);
 if(record)db.prepare("INSERT INTO contractor_work_records(contractor_id,summary) VALUES(?,?)").run(inserted.lastInsertRowid,record);
 return inserted;
})();return response.status(201).json({contractor:db.prepare("SELECT id,name,company,specialties,base_latitude,base_longitude,user_id FROM contractors WHERE id=?").get(result.lastInsertRowid)});}catch{return response.status(409).json({error:"This user is already linked to another contractor record"});}});
app.post("/authority/escalations/:id/status", (request, response) => {
  if (!isMunicipalUser(request)) return response.status(403).json({ error: "Municipal authority access required" });
  const issue = getEscalation(number(request.params.id));
  if (!issue) return response.status(404).json({ error: "Escalated issue not found" });
  const { status, message, contractor_id } = request.body;
  const budget = request.body.budget_amount === "" || request.body.budget_amount === undefined ? issue.budget_amount : Number(request.body.budget_amount);
  const scopeQuantity = request.body.scope_quantity === "" || request.body.scope_quantity === undefined ? issue.scope_quantity : Number(request.body.scope_quantity);
  const scopeUnit = request.body.scope_unit || issue.scope_unit;
  const targetDays = request.body.target_days === "" || request.body.target_days === undefined ? Number(issue.target_days || 30) : Number(request.body.target_days);
  const allowed = ["under_review", "contractor_assigned", "in_progress", "completed", "on_hold"];
  if (!allowed.includes(status) || !message?.trim()) return response.status(400).json({ error: "A valid status and public update message are required" });
  const nextContractor = contractor_id ? number(contractor_id) : issue.contractor_id;
  const assigning = nextContractor != null && (nextContractor !== issue.contractor_id || status === "contractor_assigned");
  const reason = String(request.body.assignment_reason || "").trim();
  if (["contractor_assigned", "in_progress"].includes(status) && !nextContractor) return response.status(400).json({ error: "Select a contractor first" });
  if (assigning && status !== "contractor_assigned") return response.status(400).json({ error: "Use Contractor assigned when changing the contractor" });
  if (assigning) {
    const contractor = db.prepare("SELECT user_id FROM contractors WHERE id=?").get(nextContractor);
    if (!contractor) return response.status(404).json({ error: "Contractor not found" });
    if (!contractor.user_id) return response.status(400).json({ error: "Link a registered contractor account before assigning work" });
    if (!reason || reason.length > 1000 || budget == null) return response.status(400).json({ error: "Enter a demo budget and public selection reason (up to 1,000 characters)" });
  }
  if (budget !== null && (!Number.isFinite(budget) || budget < 0 || budget > 1e9)) return response.status(400).json({ error: "Enter a demo budget between 0 and 1,000,000,000 INR" });
  const savedPlan = db.prepare("SELECT amounts FROM escalation_fund_plans WHERE escalation_id=? AND contractor_id=?").get(issue.id, nextContractor);
  if (savedPlan && Math.round(Object.values(JSON.parse(savedPlan.amounts)).reduce((a,b)=>a+b,0)*100) > Math.round(budget*100)) return response.status(409).json({error:"Budget cannot be lower than the contractor's existing fund plan"});
  if (scopeQuantity !== null && (!Number.isFinite(scopeQuantity) || scopeQuantity <= 0 || !["m", "m2", "m3", "job"].includes(scopeUnit))) return response.status(400).json({ error: "Enter a positive work quantity using m, m2, m3, or job" });
  if (!Number.isInteger(targetDays) || targetDays < 1 || targetDays > 3650) return response.status(400).json({ error: "Target duration must be between 1 and 3650 days" });
  if (budget !== null && budget < issue.total_claimed) return response.status(409).json({ error: "Budget cannot be lower than contractor claims already recorded" });
  const authorityId = currentUserId(request);
  db.transaction(() => {
    db.prepare("UPDATE escalations SET status=?,authority_user_id=?,contractor_id=?,budget_amount=?,scope_quantity=?,scope_unit=?,target_days=?,work_started_at=COALESCE(work_started_at,created_at),updated_at=CURRENT_TIMESTAMP WHERE id=?")
      .run(status, authorityId, nextContractor, budget, scopeQuantity, scopeUnit, targetDays, issue.id);
    if (assigning) {
      db.prepare("INSERT INTO escalation_assignments(escalation_id,contractor_id,authority_id,reason,budget_amount) VALUES(?,?,?,?,?)")
        .run(issue.id,nextContractor,authorityId,reason,budget);
      if (nextContractor !== issue.contractor_id) db.prepare("DELETE FROM escalation_fund_plans WHERE escalation_id=?").run(issue.id);
    }
    db.prepare("INSERT INTO escalation_updates(escalation_id,author_id,message) VALUES(?,?,?)").run(issue.id,authorityId,message.trim());
  })();
  return response.json({ issue: getEscalation(issue.id) });
});
app.post("/escalations/:id/claims",(request,response,next)=>{const userId=currentUserId(request);if(!userId)return response.status(401).json({error:"Sign in required"});const issue=getEscalation(number(request.params.id));if(!issue)return response.status(404).json({error:"Escalated issue not found"});if(!issue.contractor_id)return response.status(409).json({error:"Assign a contractor before recording its claim"});if(!["contractor_assigned","in_progress"].includes(issue.status))return response.status(409).json({error:"Claims can only be submitted while assigned work is active"});const contractorUserId=db.prepare("SELECT user_id FROM contractors WHERE id=?").get(issue.contractor_id)?.user_id;if(!isMunicipalUser(request)&&contractorUserId!==userId)return response.status(403).json({error:"Only the assigned contractor or municipal authority can submit claims"});request.expenseSubmitIssue=issue;next();},upload.fields([{name:"evidence",maxCount:1},{name:"receipt",maxCount:1}]),async(request,response)=>{
  const userId=currentUserId(request);const issue=request.expenseSubmitIssue;const discardUploads=()=>Object.values(request.files||{}).flat().forEach(file=>{try{fs.unlinkSync(path.join(uploadDir,file.filename));}catch(error){void error;}});
  const category=String(request.body.category||"");const itemKey=String(request.body.item_key||"");const item=(expenseCatalog[category]||[]).find(x=>x.key===itemKey);const quantity=Number(request.body.quantity),unitRate=Number(request.body.unit_rate);const description=String(request.body.description||"").trim();const evidence=request.files?.evidence?.[0],receipt=request.files?.receipt?.[0];
  if(!item||!Number.isFinite(quantity*unitRate)||quantity*unitRate>1e9||!Number.isFinite(quantity)||quantity<=0||!Number.isFinite(unitRate)||unitRate<=0||unitRate>1e8||!description||description.length>500){discardUploads();return response.status(400).json({error:"Choose a valid claim category/item and enter a positive quantity, rate, and short description"});}
  if(category==="Materials"&&!evidence){discardUploads();return response.status(400).json({error:"Upload a photo of the material or its labelled packaging"});}
  const amount=Number((quantity*unitRate).toFixed(2));const metadata={brand:String(request.body.brand||"").trim().slice(0,100),grade:String(request.body.grade||"").trim().slice(0,100),workers:Number(request.body.workers)||null,work_days:Number(request.body.work_days)||null,route_km:Number(request.body.route_km)||null,trip_count:Number(request.body.trip_count)||null,fuel_litres:Number(request.body.fuel_litres)||null,machine_hours:Number(request.body.machine_hours)||null,machine_days:Number(request.body.machine_days)||null,justification:String(request.body.justification||"").trim().slice(0,500)};const benchmark=benchmarkFor(issue,category,itemKey,item.unit,metadata.brand);
  let aiReview=null;if(category==="Materials"&&evidence)aiReview=await analyzeMaterialPhoto(evidence,{item:item.label,brand:metadata.brand,grade:metadata.grade});
  const currentIssue=getEscalation(issue.id);
  if (!currentIssue || currentIssue.contractor_id !== issue.contractor_id || !contractorJobActive(currentIssue)) {
    discardUploads();
    return response.status(409).json({error:"The contractor assignment changed while the claim was being processed"});
  }
  const result=db.prepare("INSERT INTO escalation_expenses(escalation_id,contractor_id,category,description,amount,receipt_url,entered_by,quantity,unit,unit_rate,item_key,benchmark_low_rate,benchmark_unit_rate,benchmark_high_rate,benchmark_region,benchmark_source,benchmark_comparables,review_status,evidence_photo_url,metadata_json,ai_review_json) VALUES(?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,'submitted',?,?,?)").run(issue.id,issue.contractor_id,category,description,amount,receipt?photoUrl(request,receipt):null,userId,quantity,item.unit,unitRate,itemKey,benchmark?.low_rate??null,benchmark?.average_rate??null,benchmark?.high_rate??null,benchmark?.region??null,benchmark?.source??null,benchmark?.comparables_count??0,evidence?photoUrl(request,evidence):null,JSON.stringify(metadata),aiReview?JSON.stringify(aiReview):null);
  return response.status(201).json({claim:db.prepare("SELECT * FROM escalation_expenses WHERE id=?").get(result.lastInsertRowid),benchmark,ai_review:aiReview});
});
app.post("/authority/expense-claims/:id/review",(request,response)=>{
  if(!isMunicipalUser(request))return response.status(403).json({error:"Municipal authority access required"});
  const expense=db.prepare("SELECT x.*,e.budget_amount,(SELECT COALESCE(SUM(paid_amount),0) FROM escalation_expenses y WHERE y.escalation_id=x.escalation_id) AS already_paid FROM escalation_expenses x JOIN escalations e ON e.id=x.escalation_id WHERE x.id=?").get(number(request.params.id));if(!expense)return response.status(404).json({error:"Expense claim not found"});
  const decision=String(request.body.decision||"");const note=String(request.body.review_note||"").trim().slice(0,500);const actor=currentUserId(request);let approved=expense.approved_amount,paid=expense.paid_amount,paymentRef=null;
  if(decision==="approve"){approved=Number(request.body.approved_amount);if(!Number.isFinite(approved)||approved<0||approved>expense.amount)return response.status(400).json({error:"Approved amount must be between zero and the claimed amount"});if(approved<expense.paid_amount)return response.status(409).json({error:"Approved amount cannot be lower than a payment already recorded"});if(!note)return response.status(400).json({error:"Add a short audit note explaining the decision"});const otherApproved=db.prepare("SELECT COALESCE(SUM(COALESCE(approved_amount,0)),0) amount FROM escalation_expenses WHERE escalation_id=? AND id<>?").get(expense.escalation_id,expense.id).amount;if(expense.budget_amount!==null&&otherApproved+approved>expense.budget_amount)return response.status(409).json({error:"Approved claims would exceed the project budget"});}
  else if(decision==="flag"||decision==="reject"){if(!note)return response.status(400).json({error:"Add a review note for flagged or rejected claims"});if(expense.paid_amount>0)return response.status(409).json({error:"A claim with recorded payment cannot be flagged or rejected; add a follow-up audit note instead"});if(decision==="flag")approved=null;else approved=0;}
  else if(decision==="pay"){const payment=Number(request.body.payment_amount);paymentRef=String(request.body.payment_reference||"").trim().slice(0,100);if(!["approved","partially_paid"].includes(expense.review_status)||expense.approved_amount===null||!Number.isFinite(payment)||payment<=0||expense.paid_amount+payment>expense.approved_amount)return response.status(409).json({error:"Record payment only after approval, and keep cumulative payment within the approved amount"});if(!paymentRef)return response.status(400).json({error:"Enter a transfer or voucher reference to record payment"});paid=Number((expense.paid_amount+payment).toFixed(2));}
  else return response.status(400).json({error:"Choose approve, flag, reject, or pay"});
  const reviewStatus=decision==="flag"?"flagged":decision==="reject"?"rejected":decision==="pay"?(paid>=approved?"paid":"partially_paid"):"approved";
  const save=db.transaction(()=>{db.prepare("UPDATE escalation_expenses SET approved_amount=?,paid_amount=?,review_status=?,review_note=?,payment_reference=COALESCE(?,payment_reference) WHERE id=?").run(approved,paid,reviewStatus,note||expense.review_note,paymentRef,expense.id);db.prepare("INSERT INTO escalation_expense_reviews(expense_id,authority_user_id,decision,approved_amount,paid_amount,review_note,payment_reference) VALUES(?,?,?,?,?,?,?)").run(expense.id,actor,decision,decision==="pay"?approved:Number(request.body.approved_amount)||0,decision==="pay"?Number(request.body.payment_amount):0,note||"Payment recorded",paymentRef);});
  try{save();}catch{return response.status(409).json({error:"Could not save this claim review"});}return response.json({claim:db.prepare("SELECT * FROM escalation_expenses WHERE id=?").get(expense.id)});
});
app.post("/escalations/:id/progress", upload.single("photo"), async (request, response) => {
  const userId = currentUserId(request);
  if (!userId) return response.status(401).json({ error: "Sign in to post a progress update" });
  const issue = getEscalation(number(request.params.id));
  if (!issue) return response.status(404).json({ error: "Issue not found" });
  if (issue.status === "completed") return response.status(409).json({ error: "This project is already marked complete" });
  if (!request.file) return response.status(400).json({ error: "Take a live site photo before posting the daily check-in" });
  const today = db.prepare("SELECT id FROM escalation_progress WHERE escalation_id=? AND user_id=? AND date(created_at)=date('now')").get(issue.id, userId);
  if (today) {
    fs.unlinkSync(path.join(uploadDir, request.file.filename));
    return response.status(409).json({ error: "You have already posted today's progress update" });
  }
  const previous = db.prepare("SELECT * FROM escalation_progress WHERE escalation_id=? ORDER BY created_at DESC LIMIT 1").get(issue.id);
  const localPhotoPath = (url) => {
    const photoPath = new URL(url, "http://localhost").pathname;
    return photoPath.startsWith("/demo/")
      ? path.join(rootDir, "public", "demo", path.basename(photoPath))
      : path.join(uploadDir, path.basename(photoPath));
  };
  const previousPath = localPhotoPath(previous?.photo_url || issue.photo_url);
  const form = new FormData();
  form.append("previous_photo", new Blob([fs.readFileSync(previousPath)], { type: "image/jpeg" }), "previous.jpg");
  form.append("today_photo", new Blob([fs.readFileSync(path.join(uploadDir, request.file.filename))], { type: request.file.mimetype || "image/jpeg" }), request.file.originalname || "today.jpg");
  let comparison;
  try {
    const result = await fetch(`${yoloUrl}/compare-progress`, { method: "POST", body: form, signal: AbortSignal.timeout(90000) });
    comparison = await result.json().catch(() => ({}));
    if (!result.ok) throw new Error(comparison.detail || "AI comparison failed");
  } catch (error) {
    fs.unlinkSync(path.join(uploadDir, request.file.filename));
    return response.status(503).json({ error: error.message.includes("fetch failed") ? "AI progress comparison is unavailable. Start the AI service and retry." : error.message });
  }
  const targetDays = Math.max(1, Number(issue.target_days) || 30);
  const scheduleStart = issue.work_started_at || issue.created_at;
  const startAt = new Date(`${scheduleStart.replace(" ", "T")}Z`);
  const elapsedDays = Math.min(targetDays, Math.max(1, Math.ceil((Date.now() - startAt.getTime()) / 86400000)));
  const percent = Math.min(100, Math.max(1, Math.round(elapsedDays / targetDays * 100)));
  const eta = new Date(startAt.getTime() + targetDays * 86400000).toISOString().slice(0, 10);
  const priorScores = db.prepare("SELECT scene_similarity FROM escalation_progress WHERE escalation_id=? ORDER BY created_at DESC LIMIT 6").all(issue.id).map(x => x.scene_similarity);
  const consistency = Number((((priorScores.reduce((sum, value) => sum + value, comparison.scene_similarity)) / (priorScores.length + 1)) * 100).toFixed(1));
  const saved = db.prepare("INSERT INTO escalation_progress(escalation_id,user_id,photo_url,progress_percent,scene_similarity,consistency_rate,expected_completion) VALUES(?,?,?,?,?,?,?)").run(issue.id, userId, photoUrl(request, request.file), percent, comparison.scene_similarity, consistency, eta);
  return response.status(201).json({ progress: db.prepare("SELECT * FROM escalation_progress WHERE id=?").get(saved.lastInsertRowid), comparison: { ...comparison, consistency_rate: consistency, expected_completion: eta, elapsed_days: elapsedDays, target_days: targetDays, schedule_percent: percent, estimate_note: "Schedule progress is elapsed project days divided by the authority-set target duration; it is not an AI measurement of physical construction." } });
});
app.post("/escalations/:id/rate",(request,response)=>{const userId=currentUserId(request);if(!userId)return response.status(401).json({error:"Sign in required"});const issue=getEscalation(number(request.params.id));const rating=Number(request.body.rating);if(!issue||issue.status!=="completed"||!issue.contractor_id)return response.status(409).json({error:"Only completed contractor work can be rated"});if(!Number.isInteger(rating)||rating<1||rating>5)return response.status(400).json({error:"Rating must be from 1 to 5"});try{db.prepare("INSERT INTO contractor_ratings(escalation_id,contractor_id,user_id,rating,comment) VALUES(?,?,?,?,?)").run(issue.id,issue.contractor_id,userId,rating,String(request.body.comment||"").trim()||null);return response.status(201).json({message:"Thanks for rating this completed work"});}catch{return response.status(409).json({error:"You have already rated this issue"});}});
const supportedSkills = ["garbage_collection","road_damage","tree_plantation","water_leakage","water_accumulation","drainage_blockage","stagnant_water","drain_overflow"];
app.get("/users/me/skills",(request,response)=>{const user=getUser(currentUserId(request));if(!user)return response.status(401).json({error:"Sign in required"});return response.json({skills:user.skills?user.skills.split(",").filter(Boolean):[]});});
app.put("/users/me/skills",(request,response)=>{const user=getUser(currentUserId(request));if(!user)return response.status(401).json({error:"Sign in required"});const skills=request.body.skills;if(!Array.isArray(skills)||skills.length>8||skills.some(tag=>!supportedSkills.includes(tag)))return response.status(400).json({error:"Choose up to eight supported civic skills"});db.prepare("UPDATE users SET skills=? WHERE id=?").run([...new Set(skills)].join(","),user.id);return response.json({skills:[...new Set(skills)]});});
app.get("/citizens",(request,response)=>{const skill=String(request.query.skill||"");if(skill&&!supportedSkills.includes(skill))return response.status(400).json({error:"Unsupported skill tag"});const condition=skill?"AND instr(','||u.skills||',', ','||?||',')>0":"";const values=skill?[skill]:[];const citizens=db.prepare(`SELECT u.id,u.name,u.xp,u.level,u.skills,(SELECT COUNT(*) FROM proof_submissions p WHERE p.solver_id=u.id AND p.ai_status='approved') AS successful_verifications,(SELECT COUNT(*) FROM quests q WHERE q.creator_id=u.id) AS created_quests FROM users u WHERE u.id != ? ${condition} ORDER BY u.level DESC,u.xp DESC LIMIT 50`).all(currentUserId(request)||-1,...values).map(u=>({...u,skills:u.skills?u.skills.split(",").filter(Boolean):[]}));return response.json({citizens,skills:supportedSkills});});
app.post("/quests/:id/collaborators",(request,response)=>{const user=getUser(currentUserId(request));const quest=db.prepare("SELECT * FROM quests WHERE id=?").get(number(request.params.id));const collaboratorId=number(request.body.user_id);if(!user)return response.status(401).json({error:"Sign in required"});if(!quest||quest.status!=="active"||quest.visibility!=="public"||quest.issue_scope!=="citizen")return response.status(404).json({error:"Public citizen quest not found"});if(quest.creator_id!==user.id)return response.status(403).json({error:"Only the quest creator can invite collaborators"});if(collaboratorId===user.id||!getUser(collaboratorId))return response.status(400).json({error:"Choose another registered citizen"});if(db.prepare("SELECT COUNT(*) AS count FROM quest_collaborators WHERE quest_id=? AND status IN ('pending','accepted')").get(quest.id).count>=3)return response.status(409).json({error:"A quest can have up to three invited teammates plus its creator"});try{const result=db.prepare("INSERT INTO quest_collaborators(quest_id,user_id,invited_by) VALUES(?,?,?)").run(quest.id,collaboratorId,user.id);return response.status(201).json({id:result.lastInsertRowid,status:"pending"});}catch{return response.status(409).json({error:"This citizen already has an invitation for the quest"});}});
app.get("/collaborations",(request,response)=>{const userId=currentUserId(request);if(!userId)return response.status(401).json({error:"Sign in required"});const rows=db.prepare(`SELECT c.id,c.quest_id,c.user_id,c.invited_by,c.status,c.created_at,c.responded_at,q.title,q.description,q.solver_xp,q.status AS quest_status,inv.name AS inviter_name,invitee.name AS invitee_name FROM quest_collaborators c JOIN quests q ON q.id=c.quest_id JOIN users inv ON inv.id=c.invited_by JOIN users invitee ON invitee.id=c.user_id WHERE c.user_id=? OR c.invited_by=? ORDER BY c.created_at DESC`).all(userId,userId);return response.json({collaborations:rows});});
app.post("/collaborations/:id/respond",(request,response)=>{const userId=currentUserId(request);if(!userId)return response.status(401).json({error:"Sign in required"});const collaboration=db.prepare("SELECT c.*,q.status AS quest_status FROM quest_collaborators c JOIN quests q ON q.id=c.quest_id WHERE c.id=?").get(number(request.params.id));if(!collaboration)return response.status(404).json({error:"Invitation not found"});if(collaboration.user_id!==userId)return response.status(403).json({error:"Only the invited citizen can respond"});if(collaboration.quest_status!=="active")return response.status(409).json({error:"This quest is no longer accepting collaborators"});if(collaboration.status!=="pending")return response.status(409).json({error:"Invitation already answered"});if(!["accepted","declined"].includes(request.body.status))return response.status(400).json({error:"Choose accepted or declined"});db.prepare("UPDATE quest_collaborators SET status=?,responded_at=CURRENT_TIMESTAMP WHERE id=?").run(request.body.status,collaboration.id);if(request.body.status==="accepted")markMissionProgress(userId,"join");return response.json({status:request.body.status});});
app.get("/collaborations/:id/messages",(request,response)=>{const userId=currentUserId(request);if(!userId)return response.status(401).json({error:"Sign in required"});const c=db.prepare("SELECT * FROM quest_collaborators WHERE id=? AND status='accepted'").get(number(request.params.id));if(!c||![c.user_id,c.invited_by].includes(userId))return response.status(403).json({error:"Accept the invite before messaging"});return response.json({messages:db.prepare("SELECT m.id,m.body,m.created_at,u.name AS sender_name FROM collaboration_messages m JOIN users u ON u.id=m.sender_id WHERE m.collaboration_id=? ORDER BY m.created_at ASC").all(c.id)});});
app.post("/collaborations/:id/messages",(request,response)=>{const userId=currentUserId(request);if(!userId)return response.status(401).json({error:"Sign in required"});const c=db.prepare("SELECT * FROM quest_collaborators WHERE id=? AND status='accepted'").get(number(request.params.id));const body=String(request.body.body||"").trim();if(!c||![c.user_id,c.invited_by].includes(userId))return response.status(403).json({error:"Accept the invite before messaging"});if(!body||body.length>1000)return response.status(400).json({error:"Message must be between 1 and 1000 characters"});const r=db.prepare("INSERT INTO collaboration_messages(collaboration_id,sender_id,body) VALUES(?,?,?)").run(c.id,userId,body);return response.status(201).json({message:db.prepare("SELECT m.id,m.body,m.created_at,u.name AS sender_name FROM collaboration_messages m JOIN users u ON u.id=m.sender_id WHERE m.id=?").get(r.lastInsertRowid)});});
app.get("/quests/:id/collaborators",(request,response)=>{const userId=currentUserId(request);if(!userId)return response.status(401).json({error:"Sign in required"});const quest=db.prepare("SELECT creator_id FROM quests WHERE id=?").get(number(request.params.id));if(!quest)return response.status(404).json({error:"Quest not found"});const member=db.prepare("SELECT 1 FROM quest_collaborators WHERE quest_id=? AND user_id=? AND status='accepted'").get(number(request.params.id),userId);if(quest.creator_id!==userId&&!member)return response.status(403).json({error:"Only the quest creator and accepted teammates can view collaborators"});const rows=db.prepare("SELECT c.id,c.status,c.user_id,u.name,u.level,u.xp,u.skills FROM quest_collaborators c JOIN users u ON u.id=c.user_id WHERE c.quest_id=? ORDER BY c.created_at").all(number(request.params.id));return response.json({collaborators:rows.map(r=>({...r,skills:r.skills?r.skills.split(",").filter(Boolean):[]}))});});

app.post("/auth/register", (request, response) => {
  const { name, email, password, avatar = null } = request.body;
  if (!name?.trim() || !email?.trim() || typeof password !== "string" || password.length < 8) return response.status(400).json({ error: "name, email, and a password of at least 8 characters are required" });
  try {
    const result = db.prepare("INSERT INTO users (name, email, avatar, password_hash) VALUES (?, ?, ?, ?)").run(name.trim(), email.trim().toLowerCase(), avatar, hashPassword(password));
    const user = getUser(result.lastInsertRowid);
    seedDemoWork();
    return response.status(201).json({ token: createToken(user.id), user: publicUser(user) });
  } catch {
    return response.status(409).json({ error: "An account with this email already exists" });
  }
});

app.post("/auth/login", (request, response) => {
  const { email, password } = request.body;
  const user = db.prepare("SELECT * FROM users WHERE email = ?").get(email?.trim().toLowerCase());
  if (!user || !validPassword(password || "", user.password_hash)) return response.status(401).json({ error: "Incorrect email or password" });
  return response.json({ token: createToken(user.id), user: publicUser(user) });
});

app.get("/users/me", (request, response) => {
  const user = getUser(currentUserId(request));
  return user ? response.json(publicUser(user)) : response.status(401).json({ error: "Sign in required" });
});
app.get("/users/me/profile", (request, response) => {
  const user = getUser(currentUserId(request));
  if (!user) return response.status(401).json({ error: "Sign in required" });
  const raisedQuests = db.prepare("SELECT * FROM quests WHERE creator_id = ? ORDER BY created_at DESC").all(user.id).map(serializeQuest);
  const proofs = db.prepare("SELECT p.*, q.title AS quest_title FROM proof_submissions p JOIN quests q ON q.id = p.quest_id WHERE p.solver_id = ? ORDER BY p.submitted_at DESC").all(user.id);
  const transactions=db.prepare("SELECT id,quest_id,source_type,amount,status,details,created_at FROM xp_transactions WHERE user_id=? ORDER BY created_at DESC LIMIT 100").all(user.id);
  const reputation={created:db.prepare("SELECT COUNT(*) count FROM quests WHERE creator_id=?").get(user.id).count,completed:db.prepare("SELECT COUNT(DISTINCT quest_id) count FROM proof_submissions WHERE solver_id=? AND ai_status='approved'").get(user.id).count,verified:db.prepare("SELECT COUNT(*) count FROM proof_submissions WHERE solver_id=? AND ai_status='approved'").get(user.id).count,civicScore:db.prepare("SELECT (SELECT COUNT(*)*50 FROM quests WHERE creator_id=? AND report_verified=1)+(SELECT COUNT(*)*100 FROM proof_submissions WHERE solver_id=? AND ai_status='approved')+(SELECT COUNT(*)*10 FROM community_validations WHERE validator_id=?) score").get(user.id,user.id,user.id).score,rank:db.prepare("SELECT 1+COUNT(*) rank FROM users WHERE level>? OR (level=? AND xp>?)").get(user.level,user.level,user.xp).rank};
  const leaders=categoryLeaderboard();
  const civicBadges=leaders.categories.filter(item=>item.tied.some(person=>person.id===user.id)).map(item=>item.label);
  if(leaders.overall?.tied.some(person=>person.id===user.id)) civicBadges.push("Civic Conqueror");
  return response.json({ user: publicUser(user), raisedQuests, proofs, transactions, reputation, badges:[...(reputation.completed>=1?["First Impact"]:[]),...(reputation.completed>=10?["Civic Champion"]:[]),...(user.level>=5?["Level 5"]:[]),...civicBadges] });
});

app.post("/quests", upload.single("photo"), async (request, response) => {
  const user = getUser(currentUserId(request));
  const { title, description, category } = request.body;
  const visibility = request.body.visibility || "public";
  const issueScope = request.body.issue_scope || "citizen";
  const latitude = number(request.body.latitude);
  const longitude = number(request.body.longitude);
  if (!user) return response.status(401).json({ error: "Unknown user" });
  if (!title?.trim() || !description?.trim() || ![...civicCategories, "anonymous"].includes(category) || !["private", "public"].includes(visibility) || !["citizen", "institutional"].includes(issueScope) || !request.file || !validCoordinates(latitude, longitude)) {
    return response.status(400).json({ error: "title, description, valid category, public/private visibility, image photo, and valid latitude/longitude are required" });
  }
  let detection = null;
  const issueType = issueTypeForCategory(category);
  if (issueType) {
    try {
      detection = await civicDetection(request.file, issueType);
      detection.location = { latitude, longitude };
      // Match pothole behavior: untrained models must not create a report that
      // looks AI-verified. The client can retry only after weights are ready.
      if (detection.verification_status === "model_unavailable") {
        fs.unlinkSync(path.join(uploadDir, request.file.filename));
        return response.status(503).json({ error: `The ${category.replaceAll("_", " ")} detector is still being trained. Please try again after the model is installed.`, detection });
      }
      if (detection.valid && !categoryEvidenceMatches(category, detection)) {
        fs.unlinkSync(path.join(uploadDir, request.file.filename));
        return response.status(422).json({ error: `The image does not contain evidence for ${category.replaceAll("_", " ")}.`, detection });
      }
      if (detection.verification_status !== "model_unavailable" && !detection.valid && !detection.detected) {
        fs.unlinkSync(path.join(uploadDir, request.file.filename));
        return response.status(422).json({ error: detection.message || "The image does not provide evidence for this civic category.", detection });
      }
    } catch (error) {
      fs.unlinkSync(path.join(uploadDir, request.file.filename));
      return response.status(503).json({ error: error.message });
    }
  }
  const impactScore = impactFor({ category, title, description, detection });
  const status = "active";
  const imageHash=crypto.createHash("sha256").update(fs.readFileSync(path.join(uploadDir,request.file.filename))).digest("hex");
  if(db.prepare("SELECT id FROM quests WHERE photo_hash=?").get(imageHash)){fs.unlinkSync(path.join(uploadDir,request.file.filename));return response.status(409).json({error:"This photo has already been used to report an issue. Use original evidence for a new report."});}
  const reportVerified = Boolean(detection?.valid);
  const result = db.prepare(`INSERT INTO quests (creator_id, title, description, photo_url, photo_hash, latitude, longitude, category, impact_score, status, visibility, issue_scope, creator_xp, solver_xp, report_verified) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`)
    .run(user.id, title.trim(), description.trim(), photoUrl(request, request.file),imageHash, latitude, longitude, category, impactScore, status, issueScope === "institutional" ? "public" : visibility, issueScope, creatorQuestXp, completionQuestXp, reportVerified ? 1 : 0);
  if (reportVerified) {
    const award = db.transaction(() => {
      db.prepare("UPDATE users SET xp=xp+?,level=CAST((xp+?)/1000 AS INTEGER)+1 WHERE id=?").run(creatorQuestXp,creatorQuestXp,user.id);
      db.prepare("INSERT INTO xp_transactions(user_id,quest_id,source_type,source_id,amount,details) VALUES(?,?,?,?,?,?)").run(user.id,result.lastInsertRowid,"quest_report",String(result.lastInsertRowid),creatorQuestXp,"AI-verified civic issue report");
    });
    award(); markMissionProgress(user.id,"create");
  }
  const quest = serializeQuest(db.prepare("SELECT * FROM quests WHERE id = ?").get(result.lastInsertRowid));
  if (issueScope === "institutional") db.prepare("INSERT INTO escalations (quest_id,severity) VALUES (?,?)").run(quest.id, impactScore >= 75 ? "critical" : impactScore >= 55 ? "high" : "medium");
  if (category === "tree_plantation" && detection?.valid) {
    const treeCode = `TREE_${String(result.lastInsertRowid).padStart(6, "0")}`;
    db.prepare("INSERT INTO tree_records (tree_code, quest_id, creator_id, initial_photo_url, latitude, longitude) VALUES (?, ?, ?, ?, ?, ?)").run(treeCode, quest.id, user.id, quest.photo_url, latitude, longitude);
    detection.tree_id = treeCode;
  }
  if (["stagnant_water", "water_accumulation", "drainage_blockage", "drain_overflow", "water_leakage"].includes(category) && detection?.valid) {
    const previous = nearbyWaterObservations(latitude, longitude, category);
    db.prepare("INSERT INTO water_observations (quest_id, photo_url, latitude, longitude, issue_type, confidence) VALUES (?, ?, ?, ?, ?, ?)").run(quest.id, quest.photo_url, latitude, longitude, category, detection.confidence || 0);
    const observationCount = previous.length + 1;
    detection.stagnation_status = category === "stagnant_water" ? (observationCount >= 3 ? "CONFIRMED_PERSISTENT_STAGNATION" : observationCount === 2 ? "PERSISTENCE_2" : "SUSPECTED") : detection.stagnation_status;
    detection.observation_count = observationCount;
  }
  return response.status(status === "pending" ? 202 : 201).json({ quest, detection });
});

app.get("/water/persistence", (request, response) => {
  const latitude = number(request.query.latitude), longitude = number(request.query.longitude);
  if (!validCoordinates(latitude, longitude)) return response.status(400).json({ error: "valid latitude and longitude are required" });
  const observations = nearbyWaterObservations(latitude, longitude, "stagnant_water");
  const count = observations.length;
  const persistence_status = count >= 3 ? "CONFIRMED_PERSISTENT_STAGNATION" : count === 2 ? "PERSISTENCE_2" : count === 1 ? "SUSPECTED" : "NO_OBSERVATIONS";
  return response.json({ issue: "stagnant_water", persistence_status, observation_count: count, location_match: count > 0, observations });
});

app.delete("/quests/:id", (request, response) => {
  const userId = currentUserId(request);
  const quest = db.prepare("SELECT * FROM quests WHERE id = ?").get(number(request.params.id));
  if (!userId) return response.status(401).json({ error: "Sign in required" });
  if (!quest) return response.status(404).json({ error: "Quest not found" });
  if (quest.creator_id !== userId) return response.status(403).json({ error: "Only the quest creator can delete this quest" });
  db.prepare("DELETE FROM quests WHERE id = ?").run(quest.id);
  return response.status(204).end();
});

app.get("/quests", (request, response) => {
  const status = request.query.status || "active";
  const statuses = String(status).split(",");
  const allowed = ["pending", "active", "completed", "rejected"];
  if (statuses.some((item) => !allowed.includes(item))) return response.status(400).json({ error: "Invalid quest status" });
  const placeholders = statuses.map(() => "?").join(",");
  const userId = currentUserId(request);
  const quests = db.prepare(`SELECT q.*, u.name AS creator_name FROM quests q JOIN users u ON u.id = q.creator_id
    WHERE q.status IN (${placeholders}) AND q.issue_scope = 'citizen' AND (q.visibility = 'public' OR q.creator_id = ?) ORDER BY q.created_at DESC, q.impact_score DESC`).all(...statuses, userId || -1).map(serializeQuest);
  return response.json({ quests });
});

app.get("/quests/:id", (request, response) => {
  const quest = db.prepare(`SELECT q.*, u.name AS creator_name FROM quests q JOIN users u ON u.id = q.creator_id WHERE q.id = ?`).get(number(request.params.id));
  if (!quest) return response.status(404).json({ error: "Quest not found" });
  if (quest.issue_scope === "institutional") return response.status(404).json({ error: "This issue is tracked through the escalation center" });
  const viewerId = currentUserId(request);
  if (quest.visibility === "private" && quest.creator_id !== viewerId) return response.status(404).json({ error: "Quest not found" });
  return response.json({ quest: serializeQuest(quest) });
});
const validationSummary=(questId)=>{const row=db.prepare("SELECT COUNT(*) total,SUM(CASE WHEN resolved=1 THEN 1 ELSE 0 END) yes,SUM(CASE WHEN resolved=0 THEN 1 ELSE 0 END) no FROM community_validations WHERE quest_id=?").get(questId);const yes=row.yes||0,no=row.no||0;const status=row.total<3?"awaiting_more_validations":yes>=2&&no>=2?"manual_review":yes/Math.max(1,row.total)>=.67?"community_resolved":no/Math.max(1,row.total)>=.67?"community_unresolved":"manual_review";return {status,total:row.total,resolved:yes,notResolved:no};};
app.get("/quests/:id/validation",(request,response)=>{const quest=db.prepare("SELECT id,status FROM quests WHERE id=?").get(number(request.params.id));if(!quest)return response.status(404).json({error:"Quest not found"});return response.json(validationSummary(quest.id));});
app.post("/quests/:id/validation",(request,response)=>{const userId=currentUserId(request);if(!userId)return response.status(401).json({error:"Sign in to validate a nearby completed quest"});const quest=db.prepare("SELECT * FROM quests WHERE id=? AND status='completed'").get(number(request.params.id));const latitude=Number(request.body.latitude),longitude=Number(request.body.longitude),resolved=request.body.resolved;if(!quest)return response.status(404).json({error:"Completed quest not found"});if(!validCoordinates(latitude,longitude)||typeof resolved!=="boolean")return response.status(400).json({error:"Current location and a yes/no validation are required"});if(quest.creator_id===userId||db.prepare("SELECT 1 FROM proof_submissions WHERE quest_id=? AND solver_id=?").get(quest.id,userId))return response.status(403).json({error:"Quest creators and solvers cannot validate their own work"});const recentValidations=db.prepare("SELECT COUNT(*) count FROM community_validations WHERE validator_id=? AND created_at>=datetime('now','-1 hour')").get(userId).count;if(recentValidations>=10)return response.status(429).json({error:"Validation limit reached. Try again later."});const rad=x=>x*Math.PI/180;const dlat=rad(latitude-quest.latitude),dlon=rad(longitude-quest.longitude);const dist=12742000*Math.asin(Math.sqrt(Math.sin(dlat/2)**2+Math.cos(rad(quest.latitude))*Math.cos(rad(latitude))*Math.sin(dlon/2)**2));if(dist>5000)return response.status(403).json({error:"Community validation is limited to citizens within 5 km"});try{db.prepare("INSERT INTO community_validations(quest_id,validator_id,resolved,latitude,longitude,comment) VALUES(?,?,?,?,?,?)").run(quest.id,userId,resolved?1:0,latitude,longitude,String(request.body.comment||"").trim().slice(0,300)||null);markMissionProgress(userId,"validate");return response.status(201).json(validationSummary(quest.id));}catch{return response.status(409).json({error:"You have already validated this completed quest"});}});

app.get("/trees/:treeCode", (request, response) => {
  const tree = db.prepare("SELECT * FROM tree_records WHERE tree_code = ?").get(request.params.treeCode);
  if (!tree) return response.status(404).json({ error: "Tree record not found" });
  const verifications = db.prepare("SELECT * FROM tree_verifications WHERE tree_id = ? ORDER BY submitted_at ASC").all(tree.id);
  return response.json({ tree, verifications });
});

app.post("/trees/:treeCode/verify", upload.single("photo"), async (request, response) => {
  const tree = db.prepare("SELECT * FROM tree_records WHERE tree_code = ?").get(request.params.treeCode);
  const latitude = number(request.body.latitude), longitude = number(request.body.longitude);
  if (!tree) return response.status(404).json({ error: "Tree record not found" });
  if (!request.file || !validCoordinates(latitude, longitude)) return response.status(400).json({ error: "image photo and valid latitude/longitude are required" });
  try {
    const verification = await treeVerification(tree, request.file, latitude, longitude);
    db.prepare("INSERT INTO tree_verifications (tree_id, photo_url, latitude, longitude, similarity, gps_distance_meters, verification_status, condition) VALUES (?, ?, ?, ?, ?, ?, ?, ?)").run(tree.id, photoUrl(request, request.file), latitude, longitude, verification.visual_similarity, verification.gps_distance_meters, verification.verification_status, verification.condition);
    db.prepare("UPDATE tree_records SET status = ? WHERE id = ?").run(verification.current_status, tree.id);
    return response.status(201).json({ tree_code: tree.tree_code, verification });
  } catch (error) {
    fs.unlinkSync(path.join(uploadDir, request.file.filename));
    return response.status(503).json({ error: error.message });
  }
});

app.post("/quests/:id/proof", upload.single("photo"), (request, response) => {
  const quest = db.prepare("SELECT * FROM quests WHERE id = ?").get(number(request.params.id));
  const solver = getUser(currentUserId(request));
  const latitude = number(request.body.latitude);
  const longitude = number(request.body.longitude);
  if (!quest || quest.status !== "active") return response.status(404).json({ error: "Active quest not found" });
  if (quest.issue_scope !== "citizen") return response.status(403).json({ error: "Institutional issues are tracked through the escalation center" });
  if (!solver) return response.status(401).json({ error: "Unknown user" });
  if (quest.visibility === "private" && quest.creator_id !== solver.id) return response.status(403).json({ error: "This private quest can only be solved by its creator" });
  if (!request.file || !validCoordinates(latitude, longitude)) return response.status(400).json({ error: "image photo and valid latitude/longitude are required" });
  try {
    const existing = db.prepare("SELECT * FROM proof_submissions WHERE quest_id = ? AND solver_id = ?").get(quest.id, solver.id);
    if (existing && existing.ai_status !== "rejected") return response.json({ proof: existing, existing: true });
    const imageHash=crypto.createHash("sha256").update(fs.readFileSync(path.join(uploadDir,request.file.filename))).digest("hex");
    const originalHash=crypto.createHash("sha256").update(fs.readFileSync(path.join(uploadDir,path.basename(new URL(quest.photo_url).pathname)))).digest("hex");
    if(imageHash===originalHash||db.prepare("SELECT id FROM proof_submissions WHERE photo_hash=?").get(imageHash)){fs.unlinkSync(path.join(uploadDir,request.file.filename));return response.status(409).json({error:"This photo has already been used as quest evidence. Take a new photo at the work site."});}
    if (existing) {
      db.prepare("UPDATE proof_submissions SET photo_url=?,photo_hash=?,latitude=?,longitude=?,ai_status='pending',ai_reason=NULL,submitted_at=CURRENT_TIMESTAMP,verified_at=NULL WHERE id=?").run(photoUrl(request, request.file),imageHash,latitude,longitude,existing.id);
      return response.status(201).json({ proof: db.prepare("SELECT * FROM proof_submissions WHERE id = ?").get(existing.id) });
    }
    const result = db.prepare(`INSERT INTO proof_submissions (quest_id, solver_id, photo_url, photo_hash, latitude, longitude)
      VALUES (?, ?, ?, ?, ?, ?)`)
      .run(quest.id, solver.id, photoUrl(request, request.file),imageHash, latitude, longitude);
    return response.status(201).json({ proof: db.prepare("SELECT * FROM proof_submissions WHERE id = ?").get(result.lastInsertRowid) });
  } catch {
    return response.status(409).json({ error: "You have already submitted proof for this quest" });
  }
});

app.post("/quests/:id/verify", async (request, response) => {
  const user = getUser(currentUserId(request));
  if (!user) return response.status(401).json({ error: "Sign in required" });
  const proof = db.prepare("SELECT * FROM proof_submissions WHERE quest_id = ? ORDER BY submitted_at DESC LIMIT 1").get(number(request.params.id));
  const quest = db.prepare("SELECT * FROM quests WHERE id = ?").get(number(request.params.id));
  if (!quest) return response.status(404).json({ error: "Quest not found" });
  if (!proof) return response.status(404).json({ error: "No proof has been submitted" });
  if (proof.solver_id !== user.id) return response.status(403).json({ error: "Only the person who submitted proof can request verification" });
  if (proof.ai_status !== "pending") return response.status(409).json({ error: "This proof has already been reviewed" });
  let decision;
  let reason;
  const distance = (a, b, c, d) => { const r = 6371000, rad = (x) => x * Math.PI / 180, x = rad(c-a), y = rad(d-b); return 2*r*Math.asin(Math.sqrt(Math.sin(x/2)**2 + Math.cos(rad(a))*Math.cos(rad(c))*Math.sin(y/2)**2)); };
  const gpsDistance = distance(quest.latitude, quest.longitude, proof.latitude, proof.longitude);
  if (gpsDistance > 30) { decision = "rejected"; reason = `Proof location is ${Math.round(gpsDistance)}m from the reported location (maximum 30m).`; }
  else try { const result = await verifyImage(proof, quest); decision = result.approved ? "approved" : "rejected"; reason = result.reason || "Before and after photos did not verify the completed work"; } catch (error) { return response.status(503).json({ error: error.message }); }
  db.prepare("UPDATE proof_submissions SET ai_status = ?, ai_reason = ?, verified_at = CURRENT_TIMESTAMP WHERE id = ?")
    .run(decision, reason, proof.id);
  return response.json({ proof: db.prepare("SELECT * FROM proof_submissions WHERE id = ?").get(proof.id), verification_mode: request.body.decision ? "manual" : "ai" });
});

app.post("/quests/:id/complete", (request, response) => {
  const user = getUser(currentUserId(request));
  if (!user) return response.status(401).json({ error: "Sign in required" });
  const quest = db.prepare("SELECT * FROM quests WHERE id = ?").get(number(request.params.id));
  const proof = db.prepare("SELECT * FROM proof_submissions WHERE quest_id = ? AND ai_status = 'approved' ORDER BY verified_at DESC LIMIT 1").get(number(request.params.id));
  if (!quest) return response.status(404).json({ error: "Quest not found" });
  if (quest.status === "completed") return response.status(409).json({ error: "Quest has already been completed" });
  if (!proof) return response.status(409).json({ error: "Approved proof is required before completion" });
  if (proof.solver_id !== user.id) return response.status(403).json({ error: "Only the verified solver can complete this quest" });
  const accepted = db.prepare("SELECT user_id FROM quest_collaborators WHERE quest_id=? AND status='accepted'").all(quest.id).map((row) => row.user_id);
  const participants = [...new Set([...accepted, proof.solver_id])];
  const resolverPool=Math.floor(quest.solver_xp*resolverSharePct/100);
  const reporterShare=quest.solver_xp-resolverPool;
  const payoutShares = new Map(participants.map((id) => [id, Math.floor(resolverPool / participants.length)]));
  payoutShares.set(proof.solver_id, payoutShares.get(proof.solver_id) + resolverPool % participants.length);
  payoutShares.set(quest.creator_id,(payoutShares.get(quest.creator_id)||0)+reporterShare);
  const complete = db.transaction(() => {
    const changed = db.prepare("UPDATE quests SET status = 'completed' WHERE id = ? AND status='active'").run(quest.id);
    if (!changed.changes) throw new Error("Quest has already been completed");
    for (const [participantId, amount] of payoutShares) {
      if(!amount)continue;
      db.prepare("UPDATE users SET xp = xp + ?, level = CAST((xp + ?) / 1000 AS INTEGER) + 1 WHERE id = ?").run(amount, amount, participantId);
      db.prepare("INSERT INTO xp_transactions(user_id,quest_id,source_type,source_id,amount,details) VALUES(?,?,?,?,?,?)").run(participantId,quest.id,"quest_completion",String(quest.id),amount,participantId===quest.creator_id?"Quest reporter share (20%)":"Verified resolver/team share");
    }
  });
  try { complete(); } catch (error) { if (error.message === "Quest has already been completed") return response.status(409).json({ error: error.message }); throw error; }
  markMissionProgress(proof.solver_id,"proof");
  return response.json({ quest: serializeQuest(db.prepare("SELECT * FROM quests WHERE id = ?").get(quest.id)), creator: publicUser(getUser(quest.creator_id)), solver: publicUser(getUser(proof.solver_id)), collaborators: [...payoutShares].map(([id,xp_awarded]) => ({ id, user: publicUser(getUser(id)), xp_awarded })) });
});

app.use((error, request, response, next) => {
  void request;
  void next;
  if (error instanceof multer.MulterError) return response.status(400).json({ error: error.message });
  return response.status(500).json({ error: "Unexpected server error" });
});

seedDemoWork();
db.prepare("UPDATE escalations SET scope_quantity=CASE WHEN quest_id=(SELECT id FROM quests WHERE title='DEMO · Ward 12 drainage rebuild') THEN 80 WHEN quest_id=(SELECT id FROM quests WHERE title='DEMO · Lake Road pothole resurfacing') THEN 250 ELSE 110 END,scope_unit='m' WHERE is_demo=1 AND scope_quantity IS NULL").run();
db.prepare("UPDATE contractors SET base_latitude=18.34,base_longitude=73.8567 WHERE is_demo=1 AND base_latitude IS NULL AND base_longitude IS NULL").run();
for(const row of demoClaimRows)migrateDemoClaim.run(row[0],row[1],row[2],row[3],row[4],row[5],row[6],row[7],row[8],row[7],row[9]);
db.prepare("INSERT INTO escalation_expenses(escalation_id,contractor_id,category,description,amount,entered_by,quantity,unit,unit_rate,item_key,benchmark_low_rate,benchmark_unit_rate,benchmark_high_rate,benchmark_region,benchmark_source,review_status,approved_amount,paid_amount,review_note,metadata_json) SELECT e.id,e.contractor_id,'Equipment','DEMO · Excavator rental for drain excavation',20000,e.authority_user_id,8,'machine-hour',2500,'excavator',1800,2500,3600,'Pune metro (demo)','Illustrative prototype baseline — not a live quote','paid',20000,20000,'Illustrative demo claim and payment record; not audited','{\"machine_hours\":8,\"justification\":\"Excavate declared drain-rebuild scope\"}' FROM escalations e JOIN quests q ON q.id=e.quest_id WHERE e.is_demo=1 AND q.title='DEMO · Ward 12 drainage rebuild' AND NOT EXISTS(SELECT 1 FROM escalation_expenses x WHERE x.escalation_id=e.id AND x.description='DEMO · Excavator rental for drain excavation')").run();
const handlePortConflict=async(error)=>{if(error.code!=="EADDRINUSE"){console.error("CivicQuest API failed to start:",error.message);process.exitCode=1;return;}try{const health=await fetch(`http://127.0.0.1:${port}/health`,{signal:AbortSignal.timeout(1500)});const result=await health.json().catch(()=>({}));if(health.ok&&result.status==="ok"){console.log(`CivicQuest API is already running at http://localhost:${port}; reuse that instance.`);return;}}catch{/* The port is occupied by another service or is not responding as CivicQuest. */}console.error(`Port ${port} is already in use by another service. Stop that service or set PORT to a free port before starting CivicQuest API.`);process.exitCode=1;};
const portProbe=createServer();
portProbe.once("error",handlePortConflict);
portProbe.listen(port,()=>portProbe.close((closeError)=>{if(closeError){console.error("Could not release the API startup port check:",closeError.message);process.exitCode=1;return;}const apiServer=app.listen(port,()=>console.log(`CivicQuest API listening on http://localhost:${port}`));apiServer.on("error",handlePortConflict);}));
