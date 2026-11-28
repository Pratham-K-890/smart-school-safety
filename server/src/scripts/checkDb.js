// Run: npm run check:db
// Verifies MONGO_URI (local or MongoDB Atlas) BEFORE you deploy: connects, pings, and does a write/read/delete round trip.
const mongoose = require('mongoose');
const config = require('../config/env');
const connectDB = require('../config/db');
const { describeUri, explainConnectionError } = connectDB;

(async () => {
  console.log(`Connecting to ${describeUri(config.mongoUri)} ...`);
  const t0 = Date.now();
  try {
    await connectDB();
    await mongoose.connection.db.admin().ping();
    console.log(`OK  connected and pinged in ${Date.now() - t0} ms (database: "${mongoose.connection.name}")`);

    const col = mongoose.connection.db.collection('_healthcheck');
    const { insertedId } = await col.insertOne({ at: new Date() });
    const found = await col.findOne({ _id: insertedId });
    await col.deleteOne({ _id: insertedId });
    console.log(found ? 'OK  write / read / delete round trip works' : 'FAIL could not read back the test document');

    const users = await mongoose.connection.db.collection('users').countDocuments();
    console.log(`INFO ${users} user(s) in this database` + (users === 0 ? ' (empty: run `npm run create-admin` or `npm run seed`)' : ''));
    await mongoose.disconnect();
    process.exit(found ? 0 : 1);
  } catch (err) {
    console.log(`FAIL ${err.message}`);
    const hint = explainConnectionError(err);
    if (hint) console.log(`Hint: ${hint}`);
    process.exit(1);
  }
})();
