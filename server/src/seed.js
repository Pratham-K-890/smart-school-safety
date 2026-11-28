// Creates demo data: 2 schools, an admin, staff, a technician, assets and a few issues.
// Run with: npm run seed   (empties all collections first; refuses if it already has users unless --force)
const config = require('./config/env');
const connectDB = require('./config/db');
const User = require('./models/User');
const School = require('./models/School');
const Asset = require('./models/Asset');
const Issue = require('./models/Issue');
const Inspection = require('./models/Inspection');
const Alert = require('./models/Alert');
const Drill = require('./models/Drill');
const Photo = require('./models/Photo');
const { scoreInspection } = require('./utils/scoring');

(async () => {
  const conn = await connectDB();
  if (config.nodeEnv === 'production') throw new Error('Refusing to seed in production');
  const existingUsers = await conn.db.collection('users').countDocuments();
  if (existingUsers > 0 && !process.argv.includes('--force')) {
    console.error(`This database already has ${existingUsers} user(s). Seeding DELETES all existing data.\nIf that is really what you want, run: npm run seed -- --force`);
    process.exit(1);
  }
  // Empty every collection (needs only normal read/write rights; Atlas users usually cannot dropDatabase).
  await Promise.all([User, School, Asset, Issue, Inspection, Alert, Drill, Photo].map((m) => m.deleteMany({})));

  const adminEmail = process.env.SEED_ADMIN_EMAIL || 'admin@school.local';
  const adminPassword = process.env.SEED_ADMIN_PASSWORD || 'Admin@12345';
  const admin = await User.create({ name: 'District Officer', email: adminEmail, password: adminPassword, role: 'admin' });

  const [s1, s2] = await School.create([
    { name: 'Government High School, Rajajinagar', code: 'GHS001', district: 'Bengaluru North', address: 'Rajajinagar, Bengaluru', location: { lat: 12.9915, lng: 77.5521 }, studentCount: 620, principal: 'A. Kumar' },
    { name: 'Government Primary School, Yelahanka', code: 'GPS002', district: 'Bengaluru North', address: 'Yelahanka, Bengaluru', location: { lat: 13.1007, lng: 77.5963 }, studentCount: 240, principal: 'S. Rao' },
  ]);

  await User.create([
    { name: 'Staff One', email: 'staff1@school.local', password: 'Staff@12345', role: 'staff', school: s1._id },
    { name: 'Staff Two', email: 'staff2@school.local', password: 'Staff@12345', role: 'staff', school: s2._id },
    { name: 'Tech One', email: 'tech1@school.local', password: 'Tech@12345', role: 'technician' },
  ]);

  const day = 86400000;
  await Asset.create([
    { school: s1._id, name: 'Main entrance ramp', type: 'ramp', location: 'Block A', condition: 'poor' },
    { school: s1._id, name: 'Fire extinguisher - corridor', type: 'fire_extinguisher', location: 'Block A, floor 1', condition: 'good', expiryDate: new Date(Date.now() + 10 * day) },
    { school: s1._id, name: 'Girls toilet block', type: 'toilet', location: 'Block B', condition: 'critical' },
    { school: s2._id, name: 'CCTV - gate', type: 'cctv', location: 'Main gate', condition: 'fair', nextServiceDue: new Date(Date.now() - 5 * day) },
  ]);

  const items = [{ title: 'Ramp handrail broken', description: 'Handrail on the main ramp is broken and unsafe for wheelchair users', school: s1._id, category: 'accessibility', priority: 'high' },
    { title: 'Toilet flush not working', description: 'Girls toilet flush and tap leaking in Block B', school: s1._id, category: 'sanitation', priority: 'medium' },
    { title: 'Ceiling crack', description: 'Large crack in classroom ceiling near the window', school: s2._id, category: 'infrastructure', priority: 'critical' }];
  for (const i of items) {
    await Issue.create({ ...i, statusHistory: [{ status: 'open', note: 'Seeded' }] });
  }

  const safety = scoreInspection('safety', ['fire_extinguishers_valid', 'emergency_exits_clear', 'first_aid_kit_stocked', 'drinking_water_safe', 'cctv_operational', 'structure_sound'].map((key) => ({ key, compliant: true })));
  await Inspection.create({ school: s1._id, type: 'safety', ...safety, conductedBy: admin._id });
  s1.safetyScore = safety.score;
  s1.lastSafetyAuditAt = new Date();
  await s1.save();

  console.log('Seeded. Logins:');
  console.log(`  admin  ${adminEmail} / ${adminPassword}`);
  console.log('  staff  staff1@school.local / Staff@12345  (GHS001)');
  console.log('  tech   tech1@school.local / Tech@12345');
  await conn.close();
})().catch((e) => { console.error(e); process.exit(1); });