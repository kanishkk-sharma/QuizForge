const mongoose = require('mongoose');
const bcrypt = require('bcryptjs');

// One entry per refresh token ever issued to this user that has not expired yet.
// Rotated tokens stay (with rotatedAt set) so a replayed old token can be detected. See utils/refreshPolicy.js.
const refreshEntrySchema = new mongoose.Schema(
  { hash: { type: String, required: true }, createdAt: { type: Date, required: true }, rotatedAt: { type: Date, default: null } },
  { _id: false }
);

const userSchema = new mongoose.Schema(
  {
    name: { type: String, required: [true, 'Name is required'], trim: true, minlength: 2, maxlength: 50 },
    email: { type: String, required: [true, 'Email is required'], unique: true, lowercase: true, trim: true },
    password: { type: String, required: true, minlength: 8, select: false },
    role: { type: String, enum: ['user', 'admin'], default: 'user' },
    refreshTokens: { type: [refreshEntrySchema], default: [], select: false },
  },
  { timestamps: true }
);

userSchema.pre('save', async function () {
  if (this.isModified('password')) this.password = await bcrypt.hash(this.password, 12);
});

userSchema.methods.matches = function (plain) {
  return bcrypt.compare(plain, this.password);
};

userSchema.set('toJSON', {
  transform: (_doc, ret) => {
    delete ret.password;
    delete ret.refreshTokens;
    delete ret.__v;
    return ret;
  },
});

module.exports = mongoose.model('User', userSchema);
