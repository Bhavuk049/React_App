import crypto from "node:crypto";
import jwt from "jsonwebtoken";
import { prisma } from "../lib/prisma.js";
import { signRefreshToken } from "./jwt.js";

export function hashToken(token) {
  return crypto.createHash("sha256").update(token).digest("hex");
}

export async function issueRefreshToken(user) {
  const refreshToken = signRefreshToken(user);
  const { exp } = jwt.decode(refreshToken);
  await prisma.refreshToken.create({
    data: { userId: user.id, tokenHash: hashToken(refreshToken), expiresAt: new Date(exp * 1000) },
  });
  return refreshToken;
}

// Revokes the old row and issues a new one in the same transaction, so a refresh
// token can only ever be used once — limits how much damage a leaked token can do.
export async function rotateRefreshToken(oldRow, user) {
  const refreshToken = signRefreshToken(user);
  const { exp } = jwt.decode(refreshToken);

  await prisma.$transaction([
    prisma.refreshToken.update({ where: { id: oldRow.id }, data: { revokedAt: new Date() } }),
    prisma.refreshToken.create({
      data: { userId: user.id, tokenHash: hashToken(refreshToken), expiresAt: new Date(exp * 1000) },
    }),
  ]);

  return refreshToken;
}
