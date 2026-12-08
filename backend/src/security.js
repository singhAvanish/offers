"use strict";

const crypto = require("node:crypto");

const JWT_SECRET = process.env.JWT_SECRET || "";

function safeEqual(left, right) {
  const a = Buffer.from(String(left));
  const b = Buffer.from(String(right));
  return a.length === b.length && crypto.timingSafeEqual(a, b);
}

function hashPassword(password) {
  const salt = crypto.randomBytes(16);
  const derived = crypto.scryptSync(password, salt, 64);
  return `scrypt$${salt.toString("hex")}$${derived.toString("hex")}`;
}

function verifyPassword(password, encoded) {
  const [algorithm, saltHex, hashHex] = String(encoded || "").split("$");
  if (algorithm !== "scrypt" || !saltHex || !hashHex) return false;
  const expected = Buffer.from(hashHex, "hex");
  const actual = crypto.scryptSync(password, Buffer.from(saltHex, "hex"), expected.length);
  return actual.length === expected.length && crypto.timingSafeEqual(actual, expected);
}

function issueToken(userId) {
  if (JWT_SECRET.length < 32) throw new Error("JWT_SECRET must contain at least 32 characters.");
  const now = Math.floor(Date.now() / 1000);
  const header = Buffer.from(JSON.stringify({ alg: "HS256", typ: "JWT" })).toString("base64url");
  const payload = Buffer.from(JSON.stringify({ sub: userId, iat: now, exp: now + 60 * 60 * 24 * 14 })).toString("base64url");
  const unsigned = `${header}.${payload}`;
  const signature = crypto.createHmac("sha256", JWT_SECRET).update(unsigned).digest("base64url");
  return `${unsigned}.${signature}`;
}

function verifyToken(token) {
  if (JWT_SECRET.length < 32) throw new Error("JWT_SECRET must contain at least 32 characters.");
  const parts = String(token || "").split(".");
  if (parts.length !== 3) return null;
  const unsigned = `${parts[0]}.${parts[1]}`;
  const expected = crypto.createHmac("sha256", JWT_SECRET).update(unsigned).digest("base64url");
  if (!safeEqual(expected, parts[2])) return null;
  try {
    const header = JSON.parse(Buffer.from(parts[0], "base64url").toString("utf8"));
    const payload = JSON.parse(Buffer.from(parts[1], "base64url").toString("utf8"));
    if (header.alg !== "HS256" || typeof payload.sub !== "string" || payload.exp <= Date.now() / 1000) return null;
    return payload.sub;
  } catch {
    return null;
  }
}

function bearerUserId(request) {
  const match = /^Bearer\s+(.+)$/i.exec(request.headers.authorization || "");
  return match ? verifyToken(match[1]) : null;
}

module.exports = { hashPassword, verifyPassword, issueToken, verifyToken, bearerUserId, safeEqual };
