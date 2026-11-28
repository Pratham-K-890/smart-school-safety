const dns = require('dns');
const mongoose = require('mongoose');
const config = require('./env');

// Fixes "querySrv ETIMEOUT / ECONNREFUSED" on networks whose DNS cannot answer Atlas's SRV lookups.
if (config.dnsServers.length) dns.setServers(config.dnsServers);

/** Host part of a connection string, safe to print (never shows the username or password). */
function describeUri(uri) {
  const m = String(uri).match(/^mongodb(?:\+srv)?:\/\/(?:[^@/]*@)?([^/?]+)/);
  return m ? m[1] : 'unknown host';
}

async function connectDB(uri = config.mongoUri) {
  mongoose.set('strictQuery', true);
  // Fail within 10 s with a clear error instead of hanging if the cluster is unreachable (works for Atlas mongodb+srv:// too).
  await mongoose.connect(uri, { serverSelectionTimeoutMS: 10000, maxPoolSize: 10 });
  return mongoose.connection;
}

/** Turns the driver's cryptic errors into the fix a first-time Atlas user needs. */
function explainConnectionError(err) {
  const msg = String(err && err.message);
  if (/bad auth|Authentication failed/i.test(msg)) return 'Wrong database username or password. If the password contains characters like @ : / ? # % it must be URL-encoded (e.g. @ becomes %40).';
  if (/querySrv (ETIMEOUT|ECONNREFUSED)/i.test(msg)) return 'Your network\'s DNS did not answer the lookup for the Atlas address (the host name itself is probably fine). Fixes, easiest first: (1) add DNS_SERVERS=8.8.8.8,1.1.1.1 to .env and retry; (2) turn off any VPN, or try a phone hotspot to confirm it is your Wi-Fi; (3) set Windows DNS to 8.8.8.8 and 1.1.1.1; (4) use Atlas\'s non-SRV connection string (Connect > Drivers > choose the older "Node.js 2.2.12 or later" version, which starts with mongodb:// ).';
  if (/ENOTFOUND|querySrv|EAI_AGAIN/i.test(msg)) return 'Could not resolve the cluster address. Check the host in MONGO_URI (copy it again from Atlas > Connect > Drivers) and your internet connection.';
  if (/Server selection timed out|ReplicaSetNoPrimary|ECONNREFUSED|ETIMEDOUT/i.test(msg)) return 'Could not reach the database. On Atlas: open Network Access and allow your IP (or 0.0.0.0/0 for a hosted backend), and make sure the cluster is not paused.';
  if (/Invalid scheme|Invalid connection string|must begin with/i.test(msg)) return 'MONGO_URI is not a valid MongoDB connection string. It must start with mongodb:// or mongodb+srv://';
  return null;
}

module.exports = connectDB;
module.exports.describeUri = describeUri;
module.exports.explainConnectionError = explainConnectionError;