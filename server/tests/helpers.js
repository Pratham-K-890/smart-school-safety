const mongoose = require('mongoose');
const request = require('supertest');
const connectDB = require('../src/config/db');
const app = require('../src/app');
const User = require('../src/models/User');
const School = require('../src/models/School');
const { signToken } = require('../src/middleware/auth');

const api = () => request(app);
const bearer = (token) => ({ Authorization: `Bearer ${token}` });

async function connect() {
  await connectDB(process.env.MONGO_URI);
}
async function disconnect() {
  await mongoose.connection.dropDatabase();
  await mongoose.connection.close();
}
async function clearDb() {
  const { collections } = mongoose.connection;
  await Promise.all(Object.values(collections).map((c) => c.deleteMany({})));
}

/** Two schools; an admin; one staff per school; a district-wide technician and a school-2 technician. */
async function makeWorld() {
  const [school1, school2] = await School.create([
    { name: 'School One', code: 'S1', district: 'North', location: { lat: 12.9, lng: 77.5 } },
    { name: 'School Two', code: 'S2', district: 'North', location: { lat: 13.0, lng: 77.6 } },
  ]);
  const mk = (name, role, school) => User.create({ name, email: `${name.toLowerCase().replace(/\s/g, '')}@t.test`, password: 'Password123', role, school });
  const [admin, staff1, staff2, tech, techS2] = await Promise.all([
    mk('Admin', 'admin'),
    mk('Staff One', 'staff', school1._id),
    mk('Staff Two', 'staff', school2._id),
    mk('Tech Wide', 'technician'),
    mk('Tech Two', 'technician', school2._id),
  ]);
  const t = (u) => bearer(signToken(u));
  return {
    school1, school2, admin, staff1, staff2, tech, techS2,
    as: { admin: t(admin), staff1: t(staff1), staff2: t(staff2), tech: t(tech), techS2: t(techS2) },
  };
}

module.exports = { api, bearer, connect, disconnect, clearDb, makeWorld };
