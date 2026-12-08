"use strict";

const http = require("node:http");
const { WebSocketServer, WebSocket } = require("ws");
const { Pool } = require("pg");
const { handleApi, HttpError } = require("./routes");
const { verifyWebhookSignature, refundPayment } = require("./razorpay");
const { bearerUserId } = require("./security");

const port = Number(process.env.PORT || 3000);
const pool = new Pool({
  connectionString: process.env.DATABASE_URL,
  ssl: process.env.PGSSL === "true" ? { rejectUnauthorized: true } : undefined,
  max: 15,
  idleTimeoutMillis: 30_000,
  connectionTimeoutMillis: 5_000,
});

function send(response, status, payload) {
  response.writeHead(status, {
    "Content-Type": "application/json; charset=utf-8",
    "Cache-Control": "no-store",
    "X-Content-Type-Options": "nosniff",
  });
  response.end(JSON.stringify(payload));
}

function readBody(request, maximumBytes = 128 * 1024) {
  return new Promise((resolve, reject) => {
    const chunks = [];
    let size = 0;
    request.on("data", (chunk) => {
      size += chunk.length;
      if (size > maximumBytes) {
        reject(new HttpError(413, "Request body is too large."));
        request.destroy();
        return;
      }
      chunks.push(chunk);
    });
    request.on("end", () => resolve(Buffer.concat(chunks)));
    request.on("error", reject);
  });
}

async function expireReservations() {
  await pool.query(
    `UPDATE event_registrations SET status='expired'
      WHERE status='pending_payment' AND reserved_until <= now()`,
  );
  await pool.query(
    `UPDATE registration_invites SET status='expired'
      WHERE status='pending' AND expires_at <= now()`,
  );
  await pool.query(
    `UPDATE event_teams t SET status='open'
      WHERE t.status='locked'
        AND NOT EXISTS (
          SELECT 1 FROM event_registrations r
           WHERE r.team_id=t.id AND r.registration_mode='full_team'
             AND r.status IN ('confirmed','pending_payment')
             AND (r.status <> 'pending_payment' OR r.reserved_until > now())
        )`,
  );
}

async function cancelUnfilledEvents() {
  const db = await pool.connect();
  let events;
  try {
    await db.query("BEGIN");
    const result = await db.query(
      `SELECT e.id,e.minimum_players,e.starts_at
         FROM events e
        WHERE e.status='published'
          AND e.starts_at <= now() + (e.quorum_deadline_hours * interval '1 hour')
          AND e.starts_at > now()
          AND (SELECT COALESCE(SUM(r.player_count),0) FROM event_registrations r
                WHERE r.event_id=e.id AND r.status='confirmed') < e.minimum_players
        FOR UPDATE SKIP LOCKED`,
    );
    events = result.rows;
    for (const event of events) {
      await db.query("UPDATE events SET status='cancelled',updated_at=now() WHERE id=$1", [event.id]);
    }
    await db.query("COMMIT");
  } catch (error) {
    await db.query("ROLLBACK");
    throw error;
  } finally {
    db.release();
  }
  for (const event of events) {
    await pool.query(
      `UPDATE event_registrations SET status='refund_pending'
        WHERE event_id=$1 AND status='confirmed'`,
      [event.id],
    );
    await pool.query(
      `UPDATE payments SET status='refund_pending'
        WHERE registration_id IN (SELECT id FROM event_registrations WHERE event_id=$1)
          AND status='captured'`,
      [event.id],
    );
  }
  if (events.length) console.info(`Cancelled ${events.length} event(s) without quorum.`);
}

async function processPendingRefunds() {
  const pending = await pool.query(
    `SELECT p.id,p.registration_id,p.provider_payment_id,p.amount_paise
       FROM payments p JOIN event_registrations r ON r.id=p.registration_id
      WHERE p.status='refund_pending' AND p.provider_payment_id IS NOT NULL
        AND r.status IN ('refund_pending','cancelled','late_cancelled')
      ORDER BY p.created_at LIMIT 20`,
  );
  for (const payment of pending.rows) {
    try {
      const refund = await refundPayment(payment.provider_payment_id, Number(payment.amount_paise));
      const db = await pool.connect();
      try {
        await db.query("BEGIN");
        await db.query(
          `UPDATE payments SET status='refunded',refund_id=$1,refunded_at=now()
            WHERE id=$2 AND status='refund_pending'`,
          [refund.id, payment.id],
        );
        await db.query(
          `UPDATE event_registrations SET status='refunded'
            WHERE id=$1 AND status='refund_pending'`,
          [payment.registration_id],
        );
        await db.query("COMMIT");
      } catch (error) {
        await db.query("ROLLBACK");
        throw error;
      } finally {
        db.release();
      }
    } catch (error) {
      console.error(`Refund remains pending for payment ${payment.id}:`, error.message);
    }
  }
}

async function handleWebhook(request, response, rawBody) {
  if (!verifyWebhookSignature(rawBody, request.headers["x-razorpay-signature"])) {
    return send(response, 400, { error: "Invalid webhook signature." });
  }
  let payload;
  try {
    payload = JSON.parse(rawBody.toString("utf8"));
  } catch {
    return send(response, 400, { error: "Invalid webhook payload." });
  }
  const payment = payload.payload?.payment?.entity;
  if (payment?.order_id && payment?.id) {
    if (payload.event === "payment.captured") {
      const db = await pool.connect();
      try {
        await db.query("BEGIN");
        const result = await db.query(
          `UPDATE payments p
              SET provider_payment_id=$1,status=CASE WHEN r.status='pending_payment'
                    THEN 'captured' WHEN r.status IN ('cancelled','late_cancelled','refund_pending','expired')
                    THEN 'refund_pending' ELSE p.status END,captured_at=now()
             FROM event_registrations r
            WHERE p.registration_id=r.id AND p.provider_order_id=$2 AND p.amount_paise=$3
              AND p.status IN ('created','authorized','captured','refund_pending')
              AND (p.provider_payment_id IS NULL OR p.provider_payment_id=$1)
            RETURNING r.id AS registration_id,r.status AS registration_status,p.status AS payment_status`,
          [payment.id, payment.order_id, payment.amount],
        );
        if (result.rowCount && result.rows[0].registration_status === "pending_payment") {
          await db.query(
            `UPDATE event_registrations SET status='confirmed',reserved_until=NULL
              WHERE id=$1 AND status='pending_payment'`,
            [result.rows[0].registration_id],
          );
        } else if (result.rowCount && ["cancelled", "late_cancelled", "expired"].includes(result.rows[0].registration_status)) {
          await db.query(
            `UPDATE event_registrations SET status='refund_pending'
              WHERE id=$1 AND status IN ('cancelled','late_cancelled','expired')`,
            [result.rows[0].registration_id],
          );
        }
        await db.query("COMMIT");
      } catch (error) {
        await db.query("ROLLBACK");
        throw error;
      } finally {
        db.release();
      }
    } else if (payload.event === "payment.failed") {
      await pool.query(
        `UPDATE payments SET status='failed',provider_payment_id=$1
          WHERE provider_order_id=$2 AND provider_payment_id IS NULL`,
        [payment.id, payment.order_id],
      );
    }
  }
  return send(response, 200, { received: true });
}

const server = http.createServer(async (request, response) => {
  const origin = request.headers.origin;
  const allowedOrigin = process.env.ALLOWED_ORIGIN || "";
  if (origin && allowedOrigin && origin === allowedOrigin) {
    response.setHeader("Access-Control-Allow-Origin", origin);
    response.setHeader("Vary", "Origin");
    response.setHeader("Access-Control-Allow-Headers", "Authorization, Content-Type, X-Razorpay-Signature");
    response.setHeader("Access-Control-Allow-Methods", "GET, POST, PUT, PATCH, OPTIONS");
  }
  if (request.method === "OPTIONS") {
    response.writeHead(204);
    response.end();
    return;
  }
  try {
    const url = new URL(request.url, `http://${request.headers.host || "localhost"}`);
    if (request.method === "GET" && url.pathname === "/health") {
      await pool.query("SELECT 1");
      return send(response, 200, { status: "ok", database: "connected" });
    }
    const rawBody = ["POST", "PUT", "PATCH"].includes(request.method) ? await readBody(request) : Buffer.alloc(0);
    if (request.method === "POST" && url.pathname === "/api/payments/webhook") {
      return await handleWebhook(request, response, rawBody);
    }
    let body = {};
    if (rawBody.length) {
      try {
        body = JSON.parse(rawBody.toString("utf8"));
      } catch {
        throw new HttpError(400, "Request body must be valid JSON.");
      }
      if (!body || typeof body !== "object" || Array.isArray(body)) throw new HttpError(400, "Request body must be a JSON object.");
    }
    return await handleApi(request, response, url, body, pool, send, publishChatMessage);
  } catch (error) {
    if (response.headersSent || response.destroyed) return;
    const status = Number.isInteger(error.status) ? error.status : 500;
    if (status >= 500) console.error("API request failed:", error);
    return send(response, status, { error: status === 500 ? "An internal server error occurred." : error.message });
  }
});

const chatWebSockets = new WebSocketServer({ noServer: true, maxPayload: 4096 });
const chatRooms = new Map();

function publishChatMessage(eventId, message) {
  const sockets = chatRooms.get(eventId);
  if (!sockets) return;
  const payload = JSON.stringify({ type: "message", message });
  for (const socket of sockets) {
    if (socket.readyState === WebSocket.OPEN) socket.send(payload);
  }
}

server.on("upgrade", (request, socket, head) => {
  const url = new URL(request.url, `http://${request.headers.host || "localhost"}`);
  const match = /^\/api\/events\/([0-9a-f-]{36})\/chat$/.exec(url.pathname);
  const userId = bearerUserId(request);
  if (!match || !userId) {
    socket.write("HTTP/1.1 401 Unauthorized\r\nConnection: close\r\n\r\n");
    socket.destroy();
    return;
  }
  const eventId = match[1];
  pool.query(
    `SELECT 1 FROM events e WHERE e.id=$1 AND e.host_user_id=$2
     UNION ALL
     SELECT 1 FROM event_registrations r
      WHERE r.event_id=$1 AND r.user_id=$2 AND r.status='confirmed'
     LIMIT 1`,
    [eventId, userId],
  ).then((membership) => {
    if (!membership.rowCount) {
      socket.write("HTTP/1.1 403 Forbidden\r\nConnection: close\r\n\r\n");
      socket.destroy();
      return;
    }
    chatWebSockets.handleUpgrade(request, socket, head, (webSocket) => {
      chatWebSockets.emit("connection", webSocket, request, eventId);
    });
  }).catch((error) => {
    console.error("Chat WebSocket authorization failed:", error.message);
    socket.write("HTTP/1.1 503 Service Unavailable\r\nConnection: close\r\n\r\n");
    socket.destroy();
  });
});

chatWebSockets.on("connection", (socket, _request, eventId) => {
  if (!chatRooms.has(eventId)) chatRooms.set(eventId, new Set());
  chatRooms.get(eventId).add(socket);
  socket.send(JSON.stringify({ type: "ready", eventId }));
  socket.on("close", () => {
    const room = chatRooms.get(eventId);
    room?.delete(socket);
    if (room?.size === 0) chatRooms.delete(eventId);
  });
});

server.listen(port, () => {
  console.info(`SquadUp API listening on :${port}`);
});

const worker = setInterval(() => {
  expireReservations().then(cancelUnfilledEvents).then(processPendingRefunds).catch((error) => {
    console.error("Background event maintenance failed:", error);
  });
}, 30_000);

async function shutdown() {
  clearInterval(worker);
  for (const socket of chatWebSockets.clients) socket.close(1001, "Server shutting down");
  server.close(() => {
    pool.end().then(() => process.exit(0));
  });
}
process.on("SIGINT", shutdown);
process.on("SIGTERM", shutdown);

module.exports = { server, pool, expireReservations, cancelUnfilledEvents, processPendingRefunds };
