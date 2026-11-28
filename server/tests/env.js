// Runs before each test file (jest setupFiles), before any app code is required.
process.env.NODE_ENV = 'test';
process.env.JWT_SECRET = 'test-secret';
// Tests need a real MongoDB. Override with MONGO_URI_TEST if yours is not on localhost.
process.env.MONGO_URI = process.env.MONGO_URI_TEST || 'mongodb://127.0.0.1:27017/school_safety_test';
