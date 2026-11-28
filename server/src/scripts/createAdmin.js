// Run: npm run create-admin -- you@example.com "StrongPassword123" "Your Name"
// Creates the first admin account on a fresh (e.g. Atlas) database. Safe to run on a database that already has data.
const mongoose = require('mongoose');
const connectDB = require('../config/db');
const User = require('../models/User');

(async () => {
  const [email, password, name = 'Administrator'] = process.argv.slice(2);
  if (!email || !password) {
    console.log('Usage: npm run create-admin -- <email> <password (min 8 chars)> [name]');
    process.exit(1);
  }
  try {
    await connectDB();
    if (await User.exists({ email: email.toLowerCase() })) {
      console.log(`A user with email ${email} already exists. Nothing changed.`);
    } else {
      await User.create({ name, email, password, role: 'admin' });
      console.log(`Admin created: ${email}`);
    }
    await mongoose.disconnect();
  } catch (err) {
    console.log(`Failed: ${err.message}`);
    process.exit(1);
  }
})();
