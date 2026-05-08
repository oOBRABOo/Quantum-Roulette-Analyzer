import bcrypt from 'bcryptjs';
import jwt from 'jsonwebtoken';

export async function hashPassword(password: string) {
  return bcrypt.hash(password, 10);
}
export async function comparePassword(password: string, hash: string) {
  return bcrypt.compare(password, hash);
}
export function signToken(payload: object, secret: string, expiresIn = '7d') {
  return jwt.sign(payload, secret, { expiresIn });
}
