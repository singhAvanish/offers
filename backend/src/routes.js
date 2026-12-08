"use strict";

const crypto = require("node:crypto");
const {
  hashPassword,
  verifyPassword,
  issueToken,
  bearerUserId,
} = require("./security");
const {
  createOrder,
  fetchPayment,
  refundPayment,
  verifyCheckoutSignature,
} = require("./razorpay");

class HttpError extends Error {
  constructor(status, message) {
    super(message);
    this.status = status;
  }
}

function requireString(value, label, maximum = 500) {
  if (typeof value !== "string" || !value.trim() || value.length > maximum) {
    throw new HttpError(400, `${label} is required and must be at most ${maximum} characters.`);
  }
  return value.trim();
}

function requireInteger(value, label, minimum, maximum) {
  const number = Number(value);
  if (!Number.isInteger(number) || number < minimum || number > maximum) {
    throw new HttpError(400, `${label} must be an integer between ${minimum} and ${maximum}.`);
  }
  return number;
}

function requireUser(request) {
  const userId = bearerUserId(request);
  if (!userId) throw new HttpError(401, "Sign in to continue.");
  return userId;
}

async function getUser(pool, id) {
  const result = await pool.query(
    `SELECT id, email, phone, display_name, avatar_url, bio, city, skill_level,
            xp, reliability_score, fair_play_rating, is_verified, created_at
       FROM users WHERE id = $1`,
    [id],
  );
  return result.rows[0] || null;
}

async function requireMembership(pool, eventId, userId) {
  const result = await pool.query(
    `SELECT 1 FROM events e
      WHERE e.id = $1 AND e.host_user_id = $2
     UNION ALL
     SELECT 1 FROM event_registrations r
      WHERE r.event_id = $1 AND r.user_id = $2 AND r.status = 'confirmed'
     LIMIT 1`,
    [eventId, userId],
  );
  if (!result.rowCount) throw new HttpError(403, "Join this game before opening its squad lobby.");
}

async function recalculateTrust(pool, userId) {
  await pool.query(
    `WITH registration_stats AS (
       SELECT COUNT(*) FILTER (WHERE status IN ('attended','no_show','late_cancelled','cancelled')) AS confirmed_runs,
              COUNT(*) FILTER (WHERE status='attended') AS attended_runs,
              COUNT(*) FILTER (WHERE status='late_cancelled') AS late_cancellations
         FROM event_registrations WHERE user_id=$1
     ), review_stats AS (
       SELECT AVG(fair_play_score)::numeric(2,1) AS rating
         FROM player_reviews WHERE reviewed_user_id=$1
     )
     UPDATE users SET
       reliability_score=CASE WHEN registration_stats.confirmed_runs=0 THEN 100
         ELSE GREATEST(0,LEAST(100,
           (100.0 * registration_stats.attended_runs / registration_stats.confirmed_runs)
           - (5 * registration_stats.late_cancellations))) END,
       fair_play_rating=COALESCE(review_stats.rating,5.0),
       updated_at=now()
       FROM registration_stats,review_stats WHERE users.id=$1`,
    [userId],
  );
}

async function recalculateSkillRatings(pool, userId) {
  await pool.query(
    `WITH categories AS (
       SELECT sport_id,category FROM skill_endorsements WHERE endorsed_user_id=$1
       UNION
       SELECT e.sport_id,c.category
         FROM team_assignments ta JOIN events e ON e.id=ta.event_id
         CROSS JOIN (VALUES ('playmaking'),('vision'),('defense'),('transition_speed'),('stamina')) c(category)
        WHERE ta.user_id=$1
     ), endorsement_counts AS (
       SELECT sport_id,category,COUNT(*)::int AS count
         FROM skill_endorsements WHERE endorsed_user_id=$1 GROUP BY sport_id,category
     ), games AS (
       SELECT e.sport_id,ta.team,mr.event_id,
              (ta.team='light' AND mr.light_score > mr.dark_score) OR
              (ta.team='dark' AND mr.dark_score > mr.light_score) AS won
         FROM team_assignments ta JOIN events e ON e.id=ta.event_id
         JOIN match_results mr ON mr.event_id=e.id AND mr.verified_at IS NOT NULL
        WHERE ta.user_id=$1
     ), game_counts AS (
       SELECT sport_id,COUNT(DISTINCT event_id)::int AS count,
              COUNT(DISTINCT event_id) FILTER (WHERE won)::int AS wins
         FROM games GROUP BY sport_id
     )
     INSERT INTO user_skill_ratings
       (user_id,sport_id,category,rating,endorsement_count,verified_games,updated_at)
     SELECT $1,c.sport_id,c.category,
       LEAST(100,40 + LEAST(30,COALESCE(ec.count,0)*5) +
         CASE WHEN COALESCE(gc.count,0)=0 THEN 0
           ELSE ROUND(30.0 * gc.wins / gc.count) END),
       COALESCE(ec.count,0),COALESCE(gc.count,0),now()
       FROM categories c
       LEFT JOIN endorsement_counts ec USING (sport_id,category)
       LEFT JOIN game_counts gc USING (sport_id)
     ON CONFLICT (user_id,sport_id,category) DO UPDATE SET
       rating=excluded.rating,endorsement_count=excluded.endorsement_count,
       verified_games=excluded.verified_games,updated_at=now()`,
    [userId],
  );
}

async function eventCard(pool, eventId) {
  const result = await pool.query(
    `SELECT e.id, e.title, e.description, e.game_format, e.skill_level,
            e.starts_at, e.ends_at, e.venue_name, e.venue_address, e.capacity,
            e.minimum_players, e.team_capacity, e.team_count, e.fee_paise,
            e.court_rental_paise, e.equipment_referee_paise, e.currency, e.status,
            s.name AS sport, s.emoji AS sport_emoji,
            u.id AS host_id, u.display_name AS host_name, u.is_verified AS host_verified,
            v.id AS venue_id, v.lighting, v.photo_url,
            COALESCE((SELECT SUM(r.player_count) FROM event_registrations r
                       WHERE r.event_id=e.id AND r.status='confirmed'), 0)::int AS joined,
            COALESCE((SELECT jsonb_agg(jsonb_build_object(
              'id', r.id, 'user_id', r.user_id, 'name', ru.display_name,
              'mode', r.registration_mode, 'players', r.player_count,
              'team_id', r.team_id
            ) ORDER BY r.registered_at)
              FROM event_registrations r JOIN users ru ON ru.id=r.user_id
             WHERE r.event_id=e.id AND r.status='confirmed'), '[]'::jsonb) AS roster,
            COALESCE((SELECT jsonb_agg(jsonb_build_object(
              'id', t.id, 'name', t.name, 'number', t.team_number,
              'capacity', t.roster_limit, 'joined', COALESCE(seats.count, 0),
              'status', t.status
            ) ORDER BY t.team_number)
              FROM event_teams t LEFT JOIN LATERAL (
                SELECT SUM(r.player_count)::int AS count
                  FROM event_registrations r
                 WHERE r.team_id=t.id AND r.status IN ('confirmed','pending_payment')
                   AND (r.status <> 'pending_payment' OR r.reserved_until > now())
              ) seats ON true
             WHERE t.event_id=e.id), '[]'::jsonb) AS teams,
            COALESCE((SELECT jsonb_agg(jsonb_build_object(
              'user_id',ta.user_id,'name',au.display_name,'team',ta.team
            ) ORDER BY au.display_name)
              FROM team_assignments ta JOIN users au ON au.id=ta.user_id
             WHERE ta.event_id=e.id), '[]'::jsonb) AS assignments
       FROM events e
       JOIN sports s ON s.id=e.sport_id
       JOIN users u ON u.id=e.host_user_id
       LEFT JOIN venues v ON v.id=e.venue_id
      WHERE e.id=$1`,
    [eventId],
  );
  return result.rows[0] || null;
}

async function handleApi(request, response, url, body, pool, send, publishChatMessage = () => {}) {
  const method = request.method;
  const pathname = url.pathname;

  if (method === "GET" && pathname === "/api/health") {
    await pool.query("SELECT 1");
    return send(response, 200, { status: "ok", database: "connected" });
  }

  if (method === "GET" && pathname === "/api/sports") {
    const result = await pool.query("SELECT id,name,slug,emoji FROM sports ORDER BY name");
    return send(response, 200, { sports: result.rows });
  }

  if (method === "POST" && pathname === "/api/auth/signup") {
    const displayName = requireString(body.displayName, "Name", 80);
    const email = requireString(body.email, "Email", 254).toLowerCase();
    const password = requireString(body.password, "Password", 128);
    const phone = typeof body.phone === "string" && body.phone.trim() ? body.phone.trim() : null;
    const skillLevel = ["casual", "intermediate", "competitive"].includes(body.skillLevel)
      ? body.skillLevel : "intermediate";
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) throw new HttpError(400, "Enter a valid email address.");
    if (password.length < 10) throw new HttpError(400, "Password must be at least 10 characters.");
    const result = await pool.query(
      `INSERT INTO users (display_name, email, password_hash, phone, skill_level)
       VALUES ($1,$2,$3,$4,$5)
       RETURNING id,email,phone,display_name,avatar_url,bio,city,skill_level,
                 xp,reliability_score,fair_play_rating,is_verified,created_at`,
      [displayName, email, hashPassword(password), phone, skillLevel],
    ).catch((error) => {
      if (error.code === "23505") throw new HttpError(409, "An account already exists for this email or phone.");
      throw error;
    });
    return send(response, 201, { token: issueToken(result.rows[0].id), user: result.rows[0] });
  }

  if (method === "POST" && pathname === "/api/auth/login") {
    const email = requireString(body.email, "Email", 254).toLowerCase();
    const password = requireString(body.password, "Password", 128);
    const result = await pool.query(
      `SELECT id, password_hash FROM users WHERE lower(email)=lower($1)`,
      [email],
    );
    if (!result.rowCount || !verifyPassword(password, result.rows[0].password_hash)) {
      throw new HttpError(401, "Email or password is incorrect.");
    }
    return send(response, 200, {
      token: issueToken(result.rows[0].id),
      user: await getUser(pool, result.rows[0].id),
    });
  }

  if (method === "GET" && pathname === "/api/events") {
    const parameters = [];
    const filters = ["e.status='published'", "e.starts_at > now()"];
    if (url.searchParams.has("sport")) {
      parameters.push(url.searchParams.get("sport"));
      filters.push(`s.slug=$${parameters.length}`);
    }
    if (url.searchParams.has("from")) {
      const from = new Date(url.searchParams.get("from"));
      if (Number.isNaN(from.valueOf())) throw new HttpError(400, "Invalid from date.");
      parameters.push(from.toISOString());
      filters.push(`e.starts_at >= $${parameters.length}`);
    }
    if (url.searchParams.has("to")) {
      const to = new Date(url.searchParams.get("to"));
      if (Number.isNaN(to.valueOf())) throw new HttpError(400, "Invalid to date.");
      parameters.push(to.toISOString());
      filters.push(`e.starts_at < $${parameters.length}`);
    }
    if (url.searchParams.has("q")) {
      parameters.push(`%${String(url.searchParams.get("q")).slice(0, 80)}%`);
      filters.push(`(e.title ILIKE $${parameters.length} OR e.venue_name ILIKE $${parameters.length} OR s.name ILIKE $${parameters.length})`);
    }
    parameters.push(Math.min(100, Math.max(1, Number(url.searchParams.get("limit")) || 40)));
    const result = await pool.query(
      `SELECT e.id,e.title,e.description,e.game_format,e.skill_level,e.starts_at,
              e.venue_name,e.venue_address,e.capacity,e.minimum_players,e.team_count,
              e.fee_paise,e.currency,s.name AS sport,s.slug AS sport_slug,s.emoji AS sport_emoji,
              u.display_name AS host_name,u.is_verified AS host_verified,
              COALESCE((SELECT SUM(r.player_count) FROM event_registrations r
                         WHERE r.event_id=e.id AND r.status='confirmed'),0)::int AS joined
         FROM events e JOIN sports s ON s.id=e.sport_id JOIN users u ON u.id=e.host_user_id
        WHERE ${filters.join(" AND ")}
        ORDER BY e.starts_at ASC LIMIT $${parameters.length}`,
      parameters,
    );
    return send(response, 200, { events: result.rows });
  }

  const eventMatch = /^\/api\/events\/([0-9a-f-]{36})$/.exec(pathname);
  if (method === "GET" && eventMatch) {
    const event = await eventCard(pool, eventMatch[1]);
    if (!event || event.status !== "published") throw new HttpError(404, "Event not found.");
    const [rules, announcements] = await Promise.all([
      pool.query("SELECT rule_text, category, is_mandatory FROM event_rules WHERE event_id=$1 ORDER BY sort_order,id", [event.id]),
      pool.query(
        `SELECT a.id,a.body,a.created_at,u.display_name AS author_name
           FROM event_announcements a JOIN users u ON u.id=a.author_user_id
          WHERE a.event_id=$1 ORDER BY a.created_at DESC LIMIT 10`,
        [event.id],
      ),
    ]);
    return send(response, 200, { event, rules: rules.rows, announcements: announcements.rows });
  }

  if (method === "POST" && pathname === "/api/events") {
    const userId = requireUser(request);
    const title = requireString(body.title, "Title", 100);
    const sport = requireString(body.sport, "Sport", 60);
    const venueName = requireString(body.venueName, "Venue name", 120);
    const venueAddress = requireString(body.venueAddress, "Venue address", 200);
    const startsAt = new Date(body.startsAt);
    if (Number.isNaN(startsAt.valueOf()) || startsAt <= new Date()) throw new HttpError(400, "Start time must be in the future.");
    const capacity = requireInteger(body.capacity, "Capacity", 2, 500);
    const requestedTeamCapacity = requireInteger(body.teamCapacity || 8, "Team capacity", 2, 30);
    const teamCount = requireInteger(body.teamCount || 1, "Team count", 1, 64);
    const fee = requireInteger(body.feePaise, "Fee (paise)", 0, 50000000);
    const courtFee = requireInteger(body.courtRentalPaise || 0, "Court fee", 0, fee);
    const equipmentFee = requireInteger(body.equipmentRefereePaise || 0, "Equipment fee", 0, fee);
    const minimum = requireInteger(body.minimumPlayers || 2, "Minimum players", 2, capacity);
    const format = ["pickup", "tournament", "drills", "league"].includes(body.gameFormat) ? body.gameFormat : "pickup";
    if (format !== "tournament" && capacity > 30) throw new HttpError(400, "Pickup rosters can contain up to 30 players.");
    const teamCapacity = format === "tournament" ? requestedTeamCapacity : capacity;
    if (courtFee + equipmentFee > fee) throw new HttpError(400, "The fee breakdown cannot exceed the player fee.");
    if (format !== "tournament" && teamCount !== 1) throw new HttpError(400, "Only tournaments can have multiple teams.");
    if (format === "tournament" && capacity > teamCount * teamCapacity) {
      throw new HttpError(400, "Total event capacity cannot exceed team count × team capacity.");
    }
    const endsAt = body.endsAt == null ? null : new Date(body.endsAt);
    if (endsAt && (Number.isNaN(endsAt.valueOf()) || endsAt <= startsAt)) {
      throw new HttpError(400, "End time must be after the event start.");
    }
    const skillLevel = ["any", "casual", "intermediate", "competitive"].includes(body.skillLevel) ? body.skillLevel : "any";
    const db = await pool.connect();
    try {
      await db.query("BEGIN");
      const sportResult = await db.query("SELECT id FROM sports WHERE slug=$1 OR lower(name)=lower($1) LIMIT 1", [sport.toLowerCase()]);
      if (!sportResult.rowCount) throw new HttpError(400, "Choose a supported sport.");
      const venueResult = await db.query(
        `INSERT INTO venues (name,street_address,city,lighting,latitude,longitude)
         VALUES ($1,$2,$3,$4,$5,$6) RETURNING id`,
        [venueName, venueAddress, body.city || "Bengaluru",
          ["indoor", "outdoor_lit", "outdoor_unlit"].includes(body.lighting) ? body.lighting : "unknown",
          body.latitude ?? null, body.longitude ?? null],
      );
      const eventResult = await db.query(
        `INSERT INTO events
         (host_user_id,sport_id,venue_id,title,description,game_format,skill_level,
          starts_at,ends_at,venue_name,venue_address,capacity,minimum_players,
          team_capacity,team_count,court_rental_paise,equipment_referee_paise,fee_paise)
         VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15,$16,$17,$18)
         RETURNING id`,
        [userId, sportResult.rows[0].id, venueResult.rows[0].id, title,
          typeof body.description === "string" ? body.description.slice(0, 2000) : null,
          format, skillLevel, startsAt.toISOString(), endsAt?.toISOString() || null,
          venueName, venueAddress, capacity, minimum, teamCapacity, teamCount,
          courtFee, equipmentFee, fee],
      );
      const eventId = eventResult.rows[0].id;
      for (let number = 1; number <= teamCount; number += 1) {
        await db.query(
          "INSERT INTO event_teams (event_id,name,team_number,roster_limit) VALUES ($1,$2,$3,$4)",
          [eventId, `Team ${number}`, number, teamCapacity],
        );
      }
      const rules = Array.isArray(body.rules) ? body.rules.slice(0, 20) : [];
      for (let index = 0; index < rules.length; index += 1) {
        const rule = typeof rules[index] === "string" ? rules[index].trim().slice(0, 300) : "";
        if (rule) await db.query(
          "INSERT INTO event_rules (event_id,rule_text,category,sort_order) VALUES ($1,$2,'other',$3)",
          [eventId, rule, index],
        );
      }
      await db.query("COMMIT");
      return send(response, 201, { event: await eventCard(pool, eventId) });
    } catch (error) {
      await db.query("ROLLBACK");
      throw error;
    } finally {
      db.release();
    }
  }

  const registrationMatch = /^\/api\/events\/([0-9a-f-]{36})\/registrations$/.exec(pathname);
  if (method === "POST" && registrationMatch) {
    const userId = requireUser(request);
    const eventId = registrationMatch[1];
    const mode = ["solo", "partial_squad", "full_team"].includes(body.mode) ? body.mode : "solo";
    const playerCount = mode === "solo" ? 1 : requireInteger(body.playerCount, "Player count", mode === "partial_squad" ? 2 : 2, mode === "partial_squad" ? 7 : 30);
    const db = await pool.connect();
    try {
      await db.query("BEGIN");
      const locked = await db.query("SELECT * FROM events WHERE id=$1 FOR UPDATE", [eventId]);
      if (!locked.rowCount || locked.rows[0].status !== "published") throw new HttpError(404, "Event is not available.");
      const event = locked.rows[0];
      if (event.game_format !== "tournament" && mode !== "solo") throw new HttpError(400, "Squad purchases are available for tournament events.");
      const teamResult = await db.query(
        "SELECT * FROM event_teams WHERE event_id=$1 AND id=$2 FOR UPDATE",
        [eventId, body.teamId || (await db.query("SELECT id FROM event_teams WHERE event_id=$1 ORDER BY team_number LIMIT 1", [eventId])).rows[0]?.id],
      );
      if (!teamResult.rowCount) throw new HttpError(400, "Choose an available team.");
      const team = teamResult.rows[0];
      if (team.status === "locked" && mode !== "full_team") throw new HttpError(409, "This team is locked.");
      const used = await db.query(
        `SELECT COALESCE(SUM(player_count),0)::int AS count FROM event_registrations
          WHERE event_id=$1 AND status IN ('confirmed','pending_payment')
            AND (status <> 'pending_payment' OR reserved_until > now())`,
        [eventId],
      );
      const teamUsed = await db.query(
        `SELECT COALESCE(SUM(player_count),0)::int AS count FROM event_registrations
          WHERE team_id=$1 AND status IN ('confirmed','pending_payment')
            AND (status <> 'pending_payment' OR reserved_until > now())`,
        [team.id],
      );
      const capacity = Math.min(event.capacity, event.team_count * event.team_capacity);
      if (Number(used.rows[0].count) + playerCount > capacity || Number(teamUsed.rows[0].count) + playerCount > team.roster_limit) {
        await db.query("COMMIT");
        return send(response, 409, { error: "Not enough spots remain on this team.", available: Math.max(0, team.roster_limit - Number(teamUsed.rows[0].count)) });
      }
      if (mode === "full_team" && playerCount !== team.roster_limit) throw new HttpError(400, `A full team purchase requires ${team.roster_limit} players.`);
      const amount = Number(event.fee_paise) * playerCount;
        if (!Number.isSafeInteger(amount) || amount > 2_000_000_000) {
          throw new HttpError(400, "The total registration fee exceeds the supported payment limit.");
        }
      const inserted = await db.query(
        `INSERT INTO event_registrations
         (event_id,user_id,team_id,registration_mode,player_count,status,amount_paise,reserved_until)
         VALUES ($1,$2,$3,$4,$5,'pending_payment',$6,now() + interval '15 minutes')
         RETURNING id`,
        [eventId, userId, team.id, mode, playerCount, amount],
      ).catch((error) => {
        if (error.code === "23505") throw new HttpError(409, "You already have a registration for this event.");
        throw error;
      });
      const registrationId = inserted.rows[0].id;
      const inviteTokens = [];
      for (let index = 1; index < playerCount; index += 1) {
        const token = crypto.randomBytes(24).toString("base64url");
        inviteTokens.push(token);
        await db.query(
          `INSERT INTO registration_invites
           (registration_id,invited_by,invitee_contact,token_hash,expires_at)
           VALUES ($1,$2,$3,$4,now() + interval '15 minutes')`,
          [registrationId, userId, `invite-${index}`, crypto.createHash("sha256").update(token).digest("hex")],
        );
      }
      if (mode === "full_team") {
        await db.query("UPDATE event_teams SET status='locked' WHERE id=$1", [team.id]);
      }
      if (amount === 0) {
        await db.query(
          `UPDATE event_registrations SET status='confirmed',reserved_until=NULL WHERE id=$1`,
          [registrationId],
        );
      }
      await db.query("COMMIT");
      return send(response, 201, {
        registrationId,
        amountPaise: amount,
        currency: "INR",
        expiresInSeconds: 900,
        inviteTokens,
        status: amount === 0 ? "confirmed" : "pending_payment",
      });
    } catch (error) {
      await db.query("ROLLBACK");
      throw error;
    } finally {
      db.release();
    }
  }

  const resultMatch = /^\/api\/events\/([0-9a-f-]{36})\/results$/.exec(pathname);
  if (method === "POST" && resultMatch) {
    const hostId = requireUser(request);
    const eventId = resultMatch[1];
    const lightScore = requireInteger(body.lightScore, "Team Light score", 0, 1000);
    const darkScore = requireInteger(body.darkScore, "Team Dark score", 0, 1000);
    if (lightScore === darkScore) throw new HttpError(400, "A verified game score must have a winner.");
    if (!Array.isArray(body.attendedUserIds) || body.attendedUserIds.length > 500) {
      throw new HttpError(400, "Include the list of players who attended.");
    }
    const event = await pool.query(
      "SELECT host_user_id,starts_at,status FROM events WHERE id=$1",
      [eventId],
    );
    if (!event.rowCount || event.rows[0].host_user_id !== hostId) throw new HttpError(403, "Only the event host can submit the final score.");
    if (new Date(event.rows[0].starts_at) > new Date() || event.rows[0].status !== "published") {
      throw new HttpError(409, "Only a live or completed game can be scored.");
    }
    const attendeeIds = [...new Set(body.attendedUserIds.map(String))];
    const db = await pool.connect();
    try {
      await db.query("BEGIN");
      const confirmed = await db.query(
        `SELECT user_id FROM event_registrations
          WHERE event_id=$1 AND status='confirmed' FOR UPDATE`,
        [eventId],
      );
      const confirmedIds = new Set(confirmed.rows.map((row) => row.user_id));
      if (attendeeIds.some((id) => !confirmedIds.has(id))) throw new HttpError(400, "Attendance can only include confirmed players.");
      await db.query(
        `INSERT INTO match_results (event_id,submitted_by,light_score,dark_score,verified_at)
         VALUES ($1,$2,$3,$4,now())`,
        [eventId, hostId, lightScore, darkScore],
      ).catch((error) => {
        if (error.code === "23505") throw new HttpError(409, "A result has already been recorded for this game.");
        throw error;
      });
      await db.query(
        `UPDATE event_registrations SET status='no_show'
          WHERE event_id=$1 AND status='confirmed' AND NOT (user_id = ANY($2::uuid[]))`,
        [eventId, attendeeIds],
      );
      await db.query(
        `UPDATE event_registrations SET status='attended'
          WHERE event_id=$1 AND status='confirmed' AND user_id = ANY($2::uuid[])`,
        [eventId, attendeeIds],
      );
      await db.query("UPDATE events SET status='completed',updated_at=now() WHERE id=$1", [eventId]);
      await db.query(
        `UPDATE users u SET xp=xp+CASE
           WHEN (ta.team='light' AND $2 > $3) OR (ta.team='dark' AND $3 > $2) THEN 75
           ELSE 35 END,updated_at=now()
          FROM team_assignments ta,event_registrations r
         WHERE ta.event_id=$1 AND ta.user_id=u.id
           AND r.event_id=$1 AND r.user_id=u.id AND r.status='attended'`,
        [eventId, lightScore, darkScore],
      );
      if (lightScore > darkScore) {
        await db.query(
          `INSERT INTO user_achievements (user_id,achievement_id)
           SELECT ta.user_id,a.id FROM team_assignments ta
           JOIN event_registrations r ON r.event_id=ta.event_id AND r.user_id=ta.user_id AND r.status='attended'
           CROSS JOIN achievements a
           WHERE ta.event_id=$1 AND ta.team='light' AND a.slug='tournament-champ'
           ON CONFLICT DO NOTHING`,
          [eventId],
        );
      } else {
        await db.query(
          `INSERT INTO user_achievements (user_id,achievement_id)
           SELECT ta.user_id,a.id FROM team_assignments ta
           JOIN event_registrations r ON r.event_id=ta.event_id AND r.user_id=ta.user_id AND r.status='attended'
           CROSS JOIN achievements a
           WHERE ta.event_id=$1 AND ta.team='dark' AND a.slug='tournament-champ'
           ON CONFLICT DO NOTHING`,
          [eventId],
        );
      }
      await db.query("COMMIT");
    } catch (error) {
      await db.query("ROLLBACK");
      throw error;
    } finally {
      db.release();
    }
    const players = await pool.query(
      "SELECT user_id FROM event_registrations WHERE event_id=$1 AND status IN ('attended','no_show')",
      [eventId],
    );
    for (const player of players.rows) await recalculateTrust(pool, player.user_id);
    for (const player of attendeeIds) await recalculateSkillRatings(pool, player);
    return send(response, 201, { eventId, status: "completed", lightScore, darkScore });
  }

  const reviewMatch = /^\/api\/events\/([0-9a-f-]{36})\/reviews$/.exec(pathname);
  if (method === "POST" && reviewMatch) {
    const reviewerId = requireUser(request);
    const eventId = reviewMatch[1];
    const reviewedId = requireString(body.playerId, "Player", 36);
    const score = requireInteger(body.fairPlayScore, "Fair-play score", 1, 5);
    const comment = body.comment == null ? null : String(body.comment).trim().slice(0, 500);
    if (reviewedId === reviewerId) throw new HttpError(400, "You cannot review yourself.");
    const attendance = await pool.query(
      `SELECT COUNT(*)::int AS attendees FROM event_registrations
        WHERE event_id=$1 AND user_id=ANY($2::uuid[]) AND status='attended'`,
      [eventId, [reviewerId, reviewedId]],
    );
    if (attendance.rows[0].attendees !== 2) throw new HttpError(403, "Reviews are available only between players who attended the game.");
    const db = await pool.connect();
    try {
      await db.query("BEGIN");
      await db.query(
        `INSERT INTO player_reviews (event_id,reviewer_user_id,reviewed_user_id,fair_play_score,comment)
         VALUES ($1,$2,$3,$4,$5)`,
        [eventId, reviewerId, reviewedId, score, comment],
      ).catch((error) => {
        if (error.code === "23505") throw new HttpError(409, "You have already reviewed this player for this game.");
        throw error;
      });
      const event = await db.query("SELECT sport_id FROM events WHERE id=$1", [eventId]);
      const allowed = new Set(["playmaking", "vision", "defense", "transition_speed", "stamina"]);
      const endorsements = Array.isArray(body.endorsements) ? body.endorsements.slice(0, 5) : [];
      for (const category of endorsements) {
        if (!allowed.has(category)) continue;
        await db.query(
          `INSERT INTO skill_endorsements
           (endorser_user_id,endorsed_user_id,sport_id,category,event_id)
           VALUES ($1,$2,$3,$4,$5) ON CONFLICT DO NOTHING`,
          [reviewerId, reviewedId, event.rows[0].sport_id, category, eventId],
        );
      }
      await db.query("COMMIT");
    } catch (error) {
      await db.query("ROLLBACK");
      throw error;
    } finally {
      db.release();
    }
    await recalculateTrust(pool, reviewedId);
    await recalculateSkillRatings(pool, reviewedId);
    return send(response, 201, { submitted: true });
  }

  const cancelRegistrationMatch = /^\/api\/registrations\/([0-9a-f-]{36})\/cancel$/.exec(pathname);
  if (method === "POST" && cancelRegistrationMatch) {
    const userId = requireUser(request);
    const db = await pool.connect();
    let payment = null;
    let registrationId = cancelRegistrationMatch[1];
    let late = false;
    let refundRequested = false;
    try {
      await db.query("BEGIN");
      const result = await db.query(
        `SELECT r.id,r.event_id,r.status,e.starts_at,e.refund_window_hours
           FROM event_registrations r JOIN events e ON e.id=r.event_id
          WHERE r.id=$1 AND r.user_id=$2 FOR UPDATE OF r,e`,
        [registrationId, userId],
      );
      if (!result.rowCount || !["confirmed", "pending_payment"].includes(result.rows[0].status)) {
        throw new HttpError(404, "Active registration not found.");
      }
      const registration = result.rows[0];
      if (new Date(registration.starts_at) <= new Date()) throw new HttpError(409, "A game that has started cannot be cancelled.");
      late = new Date(registration.starts_at).getTime() - Date.now() <= 3 * 60 * 60 * 1000;
      const refundEligible = new Date(registration.starts_at).getTime() - Date.now()
        >= Number(registration.refund_window_hours) * 60 * 60 * 1000;
      const paymentResult = await db.query(
        `SELECT id,status,provider_payment_id FROM payments
          WHERE registration_id=$1 ORDER BY created_at DESC LIMIT 1 FOR UPDATE`,
        [registrationId],
      );
      payment = paymentResult.rows[0] || null;
      const shouldRefund = payment?.status === "captured" && refundEligible;
      refundRequested = shouldRefund;
      const nextStatus = shouldRefund ? "refund_pending" : late ? "late_cancelled" : "cancelled";
      await db.query(
        "UPDATE event_registrations SET status=$2,cancelled_at=now(),reserved_until=NULL WHERE id=$1",
        [registrationId, nextStatus],
      );
      if (shouldRefund) {
        await db.query("UPDATE payments SET status='refund_pending' WHERE id=$1", [payment.id]);
      }
      await db.query("UPDATE registration_invites SET status='expired' WHERE registration_id=$1 AND status='pending'", [registrationId]);
      await db.query("COMMIT");
    } catch (error) {
      await db.query("ROLLBACK");
      throw error;
    } finally {
      db.release();
    }
    await recalculateTrust(pool, userId);
    return send(response, 202, {
      status: refundRequested ? "refund_pending" : late ? "late_cancelled" : "cancelled",
      lateCancellation: late,
      refundRequested,
      refundPolicyHours: 24,
    });
  }

  const checkoutMatch = /^\/api\/payments\/registrations\/([0-9a-f-]{36})\/order$/.exec(pathname);
  if (method === "POST" && checkoutMatch) {
    const userId = requireUser(request);
    const result = await pool.query(
      `SELECT r.id,r.amount_paise,r.status,r.reserved_until
         FROM event_registrations r
        WHERE r.id=$1 AND r.user_id=$2`,
      [checkoutMatch[1], userId],
    );
    const registration = result.rows[0];
    if (!registration || registration.status !== "pending_payment" || new Date(registration.reserved_until) <= new Date()) {
      throw new HttpError(409, "This registration has expired. Please select your spots again.");
    }
    const previous = await pool.query(
      `SELECT provider_order_id,amount_paise FROM payments
        WHERE registration_id=$1 AND status='created' AND provider_order_id IS NOT NULL
        ORDER BY created_at DESC LIMIT 1`,
      [registration.id],
    );
    if (previous.rowCount) {
      return send(response, 200, {
        keyId: process.env.RAZORPAY_KEY_ID,
        orderId: previous.rows[0].provider_order_id,
        amountPaise: Number(previous.rows[0].amount_paise),
        currency: "INR",
        registrationId: registration.id,
      });
    }
    const order = await createOrder(Number(registration.amount_paise), registration.id);
    await pool.query(
      `INSERT INTO payments (registration_id,provider_order_id,amount_paise,status)
       VALUES ($1,$2,$3,'created')`,
      [registration.id, order.id, registration.amount_paise],
    );
    return send(response, 201, {
      keyId: process.env.RAZORPAY_KEY_ID,
      orderId: order.id,
      amountPaise: order.amount,
      currency: order.currency,
      registrationId: registration.id,
    });
  }

  if (method === "POST" && pathname === "/api/payments/verify") {
    const userId = requireUser(request);
    const orderId = requireString(body.razorpay_order_id, "Order ID", 100);
    const paymentId = requireString(body.razorpay_payment_id, "Payment ID", 100);
    const signature = requireString(body.razorpay_signature, "Payment signature", 256);
    if (!verifyCheckoutSignature(orderId, paymentId, signature)) throw new HttpError(400, "Payment signature could not be verified.");
    const result = await pool.query(
      `SELECT p.id,p.registration_id,p.amount_paise,r.event_id,r.user_id,r.status AS registration_status
         FROM payments p JOIN event_registrations r ON r.id=p.registration_id
        WHERE p.provider_order_id=$1 AND r.user_id=$2`,
      [orderId, userId],
    );
    if (!result.rowCount) throw new HttpError(404, "Payment order not found.");
    const payment = result.rows[0];
    const remote = await fetchPayment(paymentId);
    if (remote.order_id !== orderId || Number(remote.amount) !== Number(payment.amount_paise) || remote.currency !== "INR") {
      throw new HttpError(400, "Payment details do not match this registration.");
    }
    if (payment.registration_status !== "pending_payment") {
      if (remote.status === "captured") {
        const refund = await refundPayment(paymentId, Number(payment.amount_paise));
        await pool.query(
          `UPDATE payments SET provider_payment_id=$1,status='refunded',
             refund_id=$2,refunded_at=now() WHERE id=$3`,
          [paymentId, refund.id, payment.id],
        );
      }
      throw new HttpError(409, "This registration is no longer active. Any captured payment has been refunded.");
    }
    if (remote.status !== "captured") {
      if (remote.status === "authorized") {
        await pool.query(
          "UPDATE payments SET provider_payment_id=$1,status='authorized' WHERE id=$2",
          [paymentId, payment.id],
        );
        throw new HttpError(409, "Payment is authorized and awaiting capture. Refresh the registration shortly.");
      }
      throw new HttpError(402, `Payment is ${remote.status}. Please try again.`);
    }
    const db = await pool.connect();
    try {
      await db.query("BEGIN");
      await db.query(
        `UPDATE payments SET provider_payment_id=$1,status='captured',captured_at=now()
          WHERE id=$2 AND (provider_payment_id IS NULL OR provider_payment_id=$1)`,
        [paymentId, payment.id],
      );
      await db.query(
        `UPDATE event_registrations SET status='confirmed',reserved_until=NULL
          WHERE id=$1 AND status='pending_payment'`,
        [payment.registration_id],
      );
      await db.query(
        "UPDATE registration_invites SET expires_at=now() + interval '24 hours' WHERE registration_id=$1 AND status='pending'",
        [payment.registration_id],
      );
      await db.query("COMMIT");
    } catch (error) {
      await db.query("ROLLBACK");
      throw error;
    } finally {
      db.release();
    }
    return send(response, 200, { status: "captured", registrationId: payment.registration_id });
  }

  if (method === "GET" && pathname === "/api/profile/me") {
    const userId = requireUser(request);
    const [user, sportRows, availability, achievements, ratings] = await Promise.all([
      getUser(pool, userId),
      pool.query(
        `SELECT s.slug,s.name,s.emoji,us.preferred_role,us.skill_level
           FROM user_sports us JOIN sports s ON s.id=us.sport_id
          WHERE us.user_id=$1 ORDER BY s.name`,
        [userId],
      ),
      pool.query(
        "SELECT day_of_week,starts_at,ends_at FROM user_availability WHERE user_id=$1 ORDER BY day_of_week,starts_at",
        [userId],
      ),
      pool.query(
        `SELECT a.slug,a.name,a.description,a.icon,ua.earned_at
           FROM user_achievements ua JOIN achievements a ON a.id=ua.achievement_id
          WHERE ua.user_id=$1 ORDER BY ua.earned_at DESC`,
        [userId],
      ),
      pool.query(
        `SELECT s.name AS sport,s.emoji,r.category,r.rating,r.endorsement_count,r.verified_games
           FROM user_skill_ratings r JOIN sports s ON s.id=r.sport_id
          WHERE r.user_id=$1 ORDER BY s.name,r.category`,
        [userId],
      ),
    ]);
    return send(response, 200, { user, sports: sportRows.rows, availability: availability.rows, achievements: achievements.rows, ratings: ratings.rows });
  }

  if (method === "PATCH" && pathname === "/api/profile/me") {
    const userId = requireUser(request);
    const db = await pool.connect();
    try {
      await db.query("BEGIN");
      const name = body.displayName == null ? null : requireString(body.displayName, "Name", 80);
      const city = body.city == null ? null : requireString(body.city, "City", 100);
      const bio = body.bio == null ? null : String(body.bio).slice(0, 500);
      const skill = ["casual", "intermediate", "competitive"].includes(body.skillLevel) ? body.skillLevel : null;
      await db.query(
        `UPDATE users SET display_name=COALESCE($2,display_name), city=COALESCE($3,city),
           bio=COALESCE($4,bio),skill_level=COALESCE($5,skill_level),updated_at=now() WHERE id=$1`,
        [userId, name, city, bio, skill],
      );
      if (Array.isArray(body.sports)) {
        await db.query("DELETE FROM user_sports WHERE user_id=$1", [userId]);
        for (const item of body.sports.slice(0, 12)) {
          if (!item || typeof item.slug !== "string") continue;
          const sport = await db.query("SELECT id FROM sports WHERE slug=$1", [item.slug]);
          if (sport.rowCount) await db.query(
            `INSERT INTO user_sports (user_id,sport_id,preferred_role,skill_level)
             VALUES ($1,$2,$3,$4) ON CONFLICT (user_id,sport_id) DO UPDATE
               SET preferred_role=excluded.preferred_role,skill_level=excluded.skill_level`,
            [userId, sport.rows[0].id, typeof item.role === "string" ? item.role.slice(0, 50) : null,
              ["casual", "intermediate", "competitive"].includes(item.skillLevel) ? item.skillLevel : "intermediate"],
          );
        }
      }
      if (Array.isArray(body.availability)) {
        await db.query("DELETE FROM user_availability WHERE user_id=$1", [userId]);
        for (const slot of body.availability.slice(0, 40)) {
          const day = Number(slot.dayOfWeek);
          if (!Number.isInteger(day) || day < 0 || day > 6 || !/^\d{2}:\d{2}$/.test(slot.startsAt) || !/^\d{2}:\d{2}$/.test(slot.endsAt) || slot.endsAt <= slot.startsAt) continue;
          await db.query(
            "INSERT INTO user_availability (user_id,day_of_week,starts_at,ends_at) VALUES ($1,$2,$3,$4)",
            [userId, day, slot.startsAt, slot.endsAt],
          );
        }
      }
      await db.query("COMMIT");
    } catch (error) {
      await db.query("ROLLBACK");
      throw error;
    } finally {
      db.release();
    }
    return send(response, 200, { user: await getUser(pool, userId) });
  }

  if (method === "POST" && pathname === "/api/invites/accept") {
    const userId = requireUser(request);
    const token = requireString(body.token, "Invite token", 100);
    const tokenHash = crypto.createHash("sha256").update(token).digest("hex");
    const result = await pool.query(
      `UPDATE registration_invites i
          SET status='accepted',invitee_user_id=$2
         FROM event_registrations r
        WHERE i.token_hash=$1 AND i.registration_id=r.id
          AND i.status='pending' AND i.expires_at > now()
          AND r.status='confirmed'
          AND (i.invitee_user_id IS NULL OR i.invitee_user_id=$2)
        RETURNING r.event_id`,
      [tokenHash, userId],
    );
    if (!result.rowCount) throw new HttpError(404, "This invite is invalid, expired, or already claimed.");
    return send(response, 200, { accepted: true, eventId: result.rows[0].event_id });
  }

  const publicProfileMatch = /^\/api\/profiles\/([0-9a-f-]{36})$/.exec(pathname);
  if (method === "GET" && publicProfileMatch) {
    const user = await getUser(pool, publicProfileMatch[1]);
    if (!user) throw new HttpError(404, "Player not found.");
    const [sportsResult, awards, reviews, stats] = await Promise.all([
      pool.query(
        `SELECT s.name,s.emoji,us.preferred_role,us.skill_level
           FROM user_sports us JOIN sports s ON s.id=us.sport_id WHERE us.user_id=$1`,
        [user.id],
      ),
      pool.query(
        `SELECT a.name,a.description,a.icon FROM user_achievements ua
           JOIN achievements a ON a.id=ua.achievement_id WHERE ua.user_id=$1`,
        [user.id],
      ),
      pool.query(
        `SELECT pr.fair_play_score,pr.comment,pr.created_at,u.display_name AS reviewer_name
           FROM player_reviews pr JOIN users u ON u.id=pr.reviewer_user_id
          WHERE pr.reviewed_user_id=$1 ORDER BY pr.created_at DESC LIMIT 20`,
        [user.id],
      ),
      pool.query(
        `SELECT COUNT(DISTINCT r.event_id)::int AS games_played,
                COUNT(DISTINCT CASE WHEN mr.event_id IS NOT NULL THEN mr.event_id END)::int AS scored_games
           FROM event_registrations r LEFT JOIN match_results mr ON mr.event_id=r.event_id
          WHERE r.user_id=$1 AND r.status='confirmed'`,
        [user.id],
      ),
    ]);
    return send(response, 200, {
      profile: { ...user, email: undefined, sports: sportsResult.rows, achievements: awards.rows, reviews: reviews.rows, stats: stats.rows[0] },
    });
  }

  const messagesMatch = /^\/api\/events\/([0-9a-f-]{36})\/messages$/.exec(pathname);
  if ((method === "GET" || method === "POST") && messagesMatch) {
    const userId = requireUser(request);
    const eventId = messagesMatch[1];
    await requireMembership(pool, eventId, userId);
    if (method === "GET") {
      const after = url.searchParams.get("after");
      const result = await pool.query(
        `SELECT m.id,m.body,m.created_at,m.sender_user_id AS user_id,u.display_name AS sender_name
           FROM event_messages m JOIN users u ON u.id=m.sender_user_id
          WHERE m.event_id=$1 AND ($2::timestamptz IS NULL OR m.created_at > $2)
          ORDER BY m.created_at DESC LIMIT 100`,
        [eventId, after && !Number.isNaN(new Date(after).valueOf()) ? new Date(after).toISOString() : null],
      );
      return send(response, 200, { messages: result.rows.reverse() });
    }
    const message = requireString(body.body, "Message", 2000);
    const result = await pool.query(
      `INSERT INTO event_messages (event_id,sender_user_id,body)
       VALUES ($1,$2,$3)
       RETURNING id,body,created_at,sender_user_id AS user_id`,
      [eventId, userId, message],
    );
    const createdMessage = { ...result.rows[0], sender_name: (await getUser(pool, userId)).display_name };
    publishChatMessage(eventId, createdMessage);
    return send(response, 201, { message: createdMessage });
  }

  const teamsMatch = /^\/api\/events\/([0-9a-f-]{36})\/teams$/.exec(pathname);
  if (method === "PUT" && teamsMatch) {
    const userId = requireUser(request);
    const eventId = teamsMatch[1];
    await requireMembership(pool, eventId, userId);
    if (!["light", "dark"].includes(body.team)) throw new HttpError(400, "Team must be light or dark.");
    const db = await pool.connect();
    try {
      await db.query("BEGIN");
      const current = await db.query(
        `SELECT team FROM team_assignments WHERE event_id=$1 AND user_id=$2 FOR UPDATE`,
        [eventId, userId],
      );
      const light = await db.query("SELECT COUNT(*)::int AS count FROM team_assignments WHERE event_id=$1 AND team='light'", [eventId]);
      const dark = await db.query("SELECT COUNT(*)::int AS count FROM team_assignments WHERE event_id=$1 AND team='dark'", [eventId]);
      const mine = current.rows[0]?.team;
      const proposedLight = Number(light.rows[0].count) + (mine === "dark" && body.team === "light" ? 1 : 0) - (mine === "light" && body.team === "dark" ? 1 : 0);
      const proposedDark = Number(dark.rows[0].count) + (mine === "light" && body.team === "dark" ? 1 : 0) - (mine === "dark" && body.team === "light" ? 1 : 0);
      if (!mine && Math.abs(proposedLight - proposedDark) > 1) throw new HttpError(409, "Pick the smaller team to keep the sides balanced.");
      await db.query(
        `INSERT INTO team_assignments (event_id,user_id,team) VALUES ($1,$2,$3)
         ON CONFLICT (event_id,user_id) DO UPDATE SET team=excluded.team,updated_at=now()`,
        [eventId, userId, body.team],
      );
      await db.query("COMMIT");
    } catch (error) {
      await db.query("ROLLBACK");
      throw error;
    } finally {
      db.release();
    }
    const result = await pool.query(
      `SELECT team,COUNT(*)::int AS count,jsonb_agg(jsonb_build_object('id',u.id,'name',u.display_name) ORDER BY u.display_name) AS players
         FROM team_assignments t JOIN users u ON u.id=t.user_id
        WHERE event_id=$1 GROUP BY team`,
      [eventId],
    );
    return send(response, 200, { teams: result.rows });
  }

  return send(response, 404, { error: "API route not found." });
}

module.exports = { handleApi, HttpError, requireUser };
