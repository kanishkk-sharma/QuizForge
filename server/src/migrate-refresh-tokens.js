// One-time migration for databases created before refresh tokens became { hash, createdAt, rotatedAt } entries.
// It clears every stored refresh token, so all users have to log in again. Run once after upgrading: npm run migrate:tokens
require('dotenv').config();
const mongoose = require('mongoose');

(async () => {
  await mongoose.connect(process.env.MONGO_URI);
  const res = await mongoose.connection.collection('users').updateMany({}, { $set: { refreshTokens: [] } });
  console.log(`Cleared refresh tokens for ${res.modifiedCount} user(s). They will need to log in again.`);
  await mongoose.disconnect();
})().catch((e) => { console.error(e); process.exit(1); });
