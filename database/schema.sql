-- SquadUp PostgreSQL schema. Store INR values as integer paise.
CREATE EXTENSION IF NOT EXISTS pgcrypto;

CREATE TABLE IF NOT EXISTS users (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  email text NOT NULL UNIQUE,
  password_hash text NOT NULL,
  phone text UNIQUE,
  display_name text NOT NULL CHECK (length(display_name) BETWEEN 1 AND 80),
  avatar_url text,
  bio text,
  city text NOT NULL DEFAULT 'Bengaluru',
  skill_level text NOT NULL DEFAULT 'intermediate'
    CHECK (skill_level IN ('casual', 'intermediate', 'competitive')),
  xp integer NOT NULL DEFAULT 0 CHECK (xp >= 0),
  reliability_score numeric(5,2) NOT NULL DEFAULT 100
    CHECK (reliability_score BETWEEN 0 AND 100),
  fair_play_rating numeric(2,1) NOT NULL DEFAULT 5.0
    CHECK (fair_play_rating BETWEEN 1 AND 5),
  is_verified boolean NOT NULL DEFAULT false,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS sports (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  name text NOT NULL UNIQUE,
  slug text NOT NULL UNIQUE,
  emoji text NOT NULL DEFAULT '🏆'
);

CREATE TABLE IF NOT EXISTS user_sports (
  user_id uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  sport_id uuid NOT NULL REFERENCES sports(id) ON DELETE CASCADE,
  preferred_role text,
  skill_level text NOT NULL DEFAULT 'intermediate'
    CHECK (skill_level IN ('casual', 'intermediate', 'competitive')),
  PRIMARY KEY (user_id, sport_id)
);

CREATE TABLE IF NOT EXISTS user_availability (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  day_of_week smallint NOT NULL CHECK (day_of_week BETWEEN 0 AND 6),
  starts_at time NOT NULL,
  ends_at time NOT NULL,
  CHECK (ends_at > starts_at)
);

CREATE TABLE IF NOT EXISTS venues (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  name text NOT NULL,
  street_address text NOT NULL,
  city text NOT NULL DEFAULT 'Bengaluru',
  region text,
  postal_code text,
  country_code char(2) NOT NULL DEFAULT 'IN',
  latitude numeric(9,6),
  longitude numeric(9,6),
  lighting text NOT NULL DEFAULT 'unknown'
    CHECK (lighting IN ('indoor', 'outdoor_lit', 'outdoor_unlit', 'unknown')),
  photo_url text,
  is_verified boolean NOT NULL DEFAULT false,
  created_at timestamptz NOT NULL DEFAULT now(),
  CHECK ((latitude IS NULL AND longitude IS NULL) OR
         (latitude BETWEEN -90 AND 90 AND longitude BETWEEN -180 AND 180))
);

CREATE TABLE IF NOT EXISTS events (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  host_user_id uuid NOT NULL REFERENCES users(id) ON DELETE RESTRICT,
  sport_id uuid NOT NULL REFERENCES sports(id) ON DELETE RESTRICT,
  venue_id uuid REFERENCES venues(id) ON DELETE SET NULL,
  title text NOT NULL CHECK (length(title) BETWEEN 3 AND 100),
  description text,
  game_format text NOT NULL CHECK (game_format IN ('pickup', 'tournament', 'drills', 'league')),
  skill_level text NOT NULL DEFAULT 'any'
    CHECK (skill_level IN ('any', 'casual', 'intermediate', 'competitive')),
  starts_at timestamptz NOT NULL,
  ends_at timestamptz,
  venue_name text NOT NULL,
  venue_address text NOT NULL,
  capacity smallint NOT NULL CHECK (capacity BETWEEN 2 AND 500),
  minimum_players smallint NOT NULL DEFAULT 2,
  team_capacity smallint NOT NULL DEFAULT 8 CHECK (team_capacity BETWEEN 2 AND 30),
  team_count smallint NOT NULL DEFAULT 1 CHECK (team_count BETWEEN 1 AND 64),
  court_rental_paise integer NOT NULL DEFAULT 0 CHECK (court_rental_paise >= 0),
  equipment_referee_paise integer NOT NULL DEFAULT 0 CHECK (equipment_referee_paise >= 0),
  fee_paise integer NOT NULL CHECK (fee_paise >= 0),
  currency char(3) NOT NULL DEFAULT 'INR' CHECK (currency = 'INR'),
  status text NOT NULL DEFAULT 'published'
    CHECK (status IN ('draft', 'published', 'cancelled', 'completed')),
  refund_window_hours smallint NOT NULL DEFAULT 24 CHECK (refund_window_hours >= 0),
  quorum_deadline_hours smallint NOT NULL DEFAULT 2 CHECK (quorum_deadline_hours >= 0),
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  CHECK (minimum_players BETWEEN 2 AND capacity),
  CHECK (ends_at IS NULL OR ends_at > starts_at),
  CHECK (fee_paise >= court_rental_paise + equipment_referee_paise),
  CHECK (game_format = 'tournament' OR team_count = 1)
);
CREATE INDEX IF NOT EXISTS events_feed_idx ON events (status, starts_at);
CREATE INDEX IF NOT EXISTS events_sport_feed_idx ON events (sport_id, status, starts_at);

CREATE TABLE IF NOT EXISTS event_rules (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  event_id uuid NOT NULL REFERENCES events(id) ON DELETE CASCADE,
  rule_text text NOT NULL CHECK (length(rule_text) BETWEEN 1 AND 300),
  category text NOT NULL DEFAULT 'conduct'
    CHECK (category IN ('gear', 'timing', 'conduct', 'weather', 'other')),
  is_mandatory boolean NOT NULL DEFAULT false,
  sort_order smallint NOT NULL DEFAULT 0
);

CREATE TABLE IF NOT EXISTS event_teams (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  event_id uuid NOT NULL REFERENCES events(id) ON DELETE CASCADE,
  name text NOT NULL,
  team_number smallint NOT NULL,
  roster_limit smallint NOT NULL DEFAULT 8 CHECK (roster_limit BETWEEN 2 AND 30),
  status text NOT NULL DEFAULT 'open' CHECK (status IN ('open', 'locked')),
  created_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (event_id, team_number),
  UNIQUE (event_id, name)
);

CREATE TABLE IF NOT EXISTS event_registrations (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  event_id uuid NOT NULL REFERENCES events(id) ON DELETE CASCADE,
  user_id uuid NOT NULL REFERENCES users(id) ON DELETE RESTRICT,
  team_id uuid REFERENCES event_teams(id) ON DELETE RESTRICT,
  registration_mode text NOT NULL CHECK (registration_mode IN ('solo', 'partial_squad', 'full_team')),
  player_count smallint NOT NULL CHECK (player_count BETWEEN 1 AND 30),
  status text NOT NULL DEFAULT 'pending_payment'
    CHECK (status IN ('pending_payment', 'confirmed', 'attended', 'no_show', 'late_cancelled', 'cancelled', 'refund_pending', 'waitlisted', 'refunded', 'expired')),
  amount_paise integer NOT NULL CHECK (amount_paise >= 0),
  reserved_until timestamptz,
  registered_at timestamptz NOT NULL DEFAULT now(),
  cancelled_at timestamptz,
  UNIQUE (event_id, user_id),
  CHECK ((registration_mode = 'solo' AND player_count = 1)
      OR (registration_mode = 'partial_squad' AND player_count BETWEEN 2 AND 7)
      OR (registration_mode = 'full_team' AND player_count >= 2))
);
CREATE INDEX IF NOT EXISTS event_registrations_roster_idx
  ON event_registrations (event_id, team_id, status, registered_at);
CREATE INDEX IF NOT EXISTS event_registrations_user_idx
  ON event_registrations (user_id, registered_at DESC);
CREATE INDEX IF NOT EXISTS event_registrations_expiry_idx
  ON event_registrations (reserved_until) WHERE status = 'pending_payment';

-- Guest rows are explicit seats; invitation token hashes expire after 15 minutes.
CREATE TABLE IF NOT EXISTS registration_invites (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  registration_id uuid NOT NULL REFERENCES event_registrations(id) ON DELETE CASCADE,
  invited_by uuid NOT NULL REFERENCES users(id) ON DELETE RESTRICT,
  invitee_user_id uuid REFERENCES users(id) ON DELETE SET NULL,
  invitee_contact text,
  token_hash text NOT NULL UNIQUE,
  status text NOT NULL DEFAULT 'pending' CHECK (status IN ('pending', 'accepted', 'declined', 'expired')),
  expires_at timestamptz NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  CHECK (invitee_user_id IS NOT NULL OR invitee_contact IS NOT NULL)
);
CREATE INDEX IF NOT EXISTS registration_invites_expiry_idx
  ON registration_invites (expires_at) WHERE status = 'pending';

CREATE TABLE IF NOT EXISTS payments (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  registration_id uuid NOT NULL REFERENCES event_registrations(id) ON DELETE RESTRICT,
  provider text NOT NULL DEFAULT 'razorpay' CHECK (provider = 'razorpay'),
  provider_order_id text UNIQUE,
  provider_payment_id text UNIQUE,
  amount_paise integer NOT NULL CHECK (amount_paise >= 0),
  currency char(3) NOT NULL DEFAULT 'INR' CHECK (currency = 'INR'),
  status text NOT NULL DEFAULT 'created'
    CHECK (status IN ('created', 'authorized', 'captured', 'refund_pending', 'refunded', 'failed')),
  refund_id text UNIQUE,
  created_at timestamptz NOT NULL DEFAULT now(),
  captured_at timestamptz,
  refunded_at timestamptz
);
CREATE INDEX IF NOT EXISTS payments_registration_idx ON payments (registration_id, created_at DESC);

CREATE TABLE IF NOT EXISTS event_announcements (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  event_id uuid NOT NULL REFERENCES events(id) ON DELETE CASCADE,
  author_user_id uuid NOT NULL REFERENCES users(id) ON DELETE RESTRICT,
  body text NOT NULL CHECK (length(body) BETWEEN 1 AND 1000),
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS event_messages (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  event_id uuid NOT NULL REFERENCES events(id) ON DELETE CASCADE,
  sender_user_id uuid NOT NULL REFERENCES users(id) ON DELETE RESTRICT,
  body text NOT NULL CHECK (length(body) BETWEEN 1 AND 2000),
  created_at timestamptz NOT NULL DEFAULT now(),
  edited_at timestamptz
);
CREATE INDEX IF NOT EXISTS event_messages_feed_idx ON event_messages (event_id, created_at);

CREATE TABLE IF NOT EXISTS team_assignments (
  event_id uuid NOT NULL REFERENCES events(id) ON DELETE CASCADE,
  user_id uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  team text NOT NULL CHECK (team IN ('light', 'dark')),
  updated_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (event_id, user_id)
);

CREATE TABLE IF NOT EXISTS match_results (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  event_id uuid NOT NULL UNIQUE REFERENCES events(id) ON DELETE RESTRICT,
  submitted_by uuid NOT NULL REFERENCES users(id) ON DELETE RESTRICT,
  light_score integer NOT NULL CHECK (light_score >= 0),
  dark_score integer NOT NULL CHECK (dark_score >= 0),
  verified_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS player_reviews (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  event_id uuid NOT NULL REFERENCES events(id) ON DELETE CASCADE,
  reviewer_user_id uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  reviewed_user_id uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  fair_play_score smallint NOT NULL CHECK (fair_play_score BETWEEN 1 AND 5),
  reliability_delta smallint NOT NULL DEFAULT 0 CHECK (reliability_delta BETWEEN -5 AND 0),
  comment text CHECK (comment IS NULL OR length(comment) <= 500),
  created_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (event_id, reviewer_user_id, reviewed_user_id),
  CHECK (reviewer_user_id <> reviewed_user_id)
);

CREATE TABLE IF NOT EXISTS skill_endorsements (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  endorser_user_id uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  endorsed_user_id uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  sport_id uuid NOT NULL REFERENCES sports(id) ON DELETE CASCADE,
  category text NOT NULL CHECK (category IN ('playmaking', 'vision', 'defense', 'transition_speed', 'stamina')),
  event_id uuid REFERENCES events(id) ON DELETE SET NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (endorser_user_id, endorsed_user_id, sport_id, category),
  CHECK (endorser_user_id <> endorsed_user_id)
);

CREATE TABLE IF NOT EXISTS user_skill_ratings (
  user_id uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  sport_id uuid NOT NULL REFERENCES sports(id) ON DELETE CASCADE,
  category text NOT NULL CHECK (category IN ('playmaking', 'vision', 'defense', 'transition_speed', 'stamina')),
  rating numeric(5,2) NOT NULL CHECK (rating BETWEEN 0 AND 100),
  endorsement_count integer NOT NULL DEFAULT 0 CHECK (endorsement_count >= 0),
  verified_games integer NOT NULL DEFAULT 0 CHECK (verified_games >= 0),
  updated_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (user_id, sport_id, category)
);

CREATE TABLE IF NOT EXISTS achievements (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  slug text NOT NULL UNIQUE,
  name text NOT NULL,
  description text NOT NULL,
  icon text NOT NULL DEFAULT '🏆'
);

CREATE TABLE IF NOT EXISTS user_achievements (
  user_id uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  achievement_id uuid NOT NULL REFERENCES achievements(id) ON DELETE CASCADE,
  earned_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (user_id, achievement_id)
);

INSERT INTO sports (name, slug, emoji) VALUES
  ('Basketball', 'basketball', '🏀'),
  ('5-a-Side Football', '5-a-side-football', '⚽'),
  ('Padel', 'padel', '🎾'),
  ('Volleyball', 'volleyball', '🏐'),
  ('Tennis', 'tennis', '🎾')
ON CONFLICT (slug) DO NOTHING;

INSERT INTO achievements (slug, name, description, icon) VALUES
  ('tournament-champ', 'Tournament Champ', 'Won a verified tournament.', '🏆'),
  ('clutch-catalyst', 'Clutch Catalyst', 'Recognized for a decisive match contribution.', '⚡'),
  ('reliable-player', 'Reliable Player', 'Maintained excellent attendance.', '✅')
ON CONFLICT (slug) DO NOTHING;
