-- Optional local-preview data. Apply schema.sql first.
-- These accounts use an unusable password hash and are not sign-in accounts.
BEGIN;

INSERT INTO users (id,email,password_hash,display_name,city,is_verified)
VALUES
  ('10000000-0000-4000-8000-000000000001','host@squadup.local','disabled-seed-account','Marcus Vance','Bengaluru',true),
  ('10000000-0000-4000-8000-000000000002','alex@squadup.local','disabled-seed-account','Alex Chen','Bengaluru',true),
  ('10000000-0000-4000-8000-000000000003','sam@squadup.local','disabled-seed-account','Sam Rivera','Bengaluru',false),
  ('10000000-0000-4000-8000-000000000004','jordan@squadup.local','disabled-seed-account','Jordan Lee','Bengaluru',false),
  ('10000000-0000-4000-8000-000000000005','tariq@squadup.local','disabled-seed-account','Tariq Moore','Bengaluru',false),
  ('10000000-0000-4000-8000-000000000006','casey@squadup.local','disabled-seed-account','Casey Park','Bengaluru',false),
  ('10000000-0000-4000-8000-000000000007','lee@squadup.local','disabled-seed-account','Lee Morgan','Bengaluru',false),
  ('10000000-0000-4000-8000-000000000008','dev@squadup.local','disabled-seed-account','Dev Patel','Bengaluru',false),
  ('10000000-0000-4000-8000-000000000009','mia@squadup.local','disabled-seed-account','Mia Torres','Bengaluru',false),
  ('10000000-0000-4000-8000-000000000010','chris@squadup.local','disabled-seed-account','Chris Taylor','Bengaluru',false),
  ('10000000-0000-4000-8000-000000000011','riley@squadup.local','disabled-seed-account','Riley Adams','Bengaluru',false),
  ('10000000-0000-4000-8000-000000000012','jamie@squadup.local','disabled-seed-account','Jamie Brooks','Bengaluru',false),
  ('10000000-0000-4000-8000-000000000013','morgan@squadup.local','disabled-seed-account','Morgan Kim','Bengaluru',false),
  ('10000000-0000-4000-8000-000000000014','drew@squadup.local','disabled-seed-account','Drew Shah','Bengaluru',false),
  ('10000000-0000-4000-8000-000000000015','sky@squadup.local','disabled-seed-account','Sky Lee','Bengaluru',false)
ON CONFLICT (id) DO NOTHING;

INSERT INTO venues (id,name,street_address,city,latitude,longitude,lighting,is_verified)
VALUES
  ('20000000-0000-4000-8000-000000000001','Koramangala Sports Centre','80 5th Block, Koramangala','Bengaluru',12.9345,77.6113,'outdoor_lit',true),
  ('20000000-0000-4000-8000-000000000002','Bengaluru Indoor Arena','MG Road','Bengaluru',12.9756,77.6068,'indoor',true)
ON CONFLICT (id) DO NOTHING;

INSERT INTO events
  (id,host_user_id,sport_id,venue_id,title,description,game_format,skill_level,
   starts_at,ends_at,venue_name,venue_address,capacity,minimum_players,team_capacity,
   team_count,court_rental_paise,equipment_referee_paise,fee_paise)
VALUES
  ('30000000-0000-4000-8000-000000000001',
   '10000000-0000-4000-8000-000000000001',
   (SELECT id FROM sports WHERE slug='basketball'),
   '20000000-0000-4000-8000-000000000001',
   'Koramangala Run & Gun','Competitive sunset five-on-five basketball. All intermediate players welcome.',
   'pickup','intermediate',now()+interval '6 hours',now()+interval '8 hours',
   'Koramangala Sports Centre','80 5th Block, Koramangala, Bengaluru',8,4,8,1,65000,15000,80000),
  ('30000000-0000-4000-8000-000000000002',
   '10000000-0000-4000-8000-000000000001',
   (SELECT id FROM sports WHERE slug='5-a-side-football'),
   '20000000-0000-4000-8000-000000000002',
   'Bengaluru 5-a-Side Cup','A five-team weekend tournament with team, partial-squad and solo registration.',
   'tournament','any',now()+interval '7 days',now()+interval '7 days 4 hours',
   'Bengaluru Indoor Arena','MG Road, Bengaluru',40,16,8,5,125000,25000,150000)
ON CONFLICT (id) DO NOTHING;

INSERT INTO event_rules (event_id,rule_text,category,is_mandatory,sort_order)
VALUES
  ('30000000-0000-4000-8000-000000000001','Non-marking shoes required','gear',true,1),
  ('30000000-0000-4000-8000-000000000001','Arrive 10 minutes before tip-off','timing',true,2),
  ('30000000-0000-4000-8000-000000000001','Respectful play. Zero tolerance for unsportsmanlike conduct.','conduct',true,3),
  ('30000000-0000-4000-8000-000000000001','Indoor court means the game is on, rain or shine.','weather',false,4),
  ('30000000-0000-4000-8000-000000000002','Bring light and dark jerseys','gear',true,1),
  ('30000000-0000-4000-8000-000000000002','Check in 15 minutes before the first game','timing',true,2)
ON CONFLICT DO NOTHING;

INSERT INTO event_teams (id,event_id,name,team_number,roster_limit,status)
VALUES
  ('40000000-0000-4000-8000-000000000001','30000000-0000-4000-8000-000000000001','Team 1',1,8,'open'),
  ('40000000-0000-4000-8000-000000000002','30000000-0000-4000-8000-000000000002','Golden Gate Ballers',1,8,'locked'),
  ('40000000-0000-4000-8000-000000000003','30000000-0000-4000-8000-000000000002','Bay Area Titans',2,8,'open'),
  ('40000000-0000-4000-8000-000000000004','30000000-0000-4000-8000-000000000002','Pacific Strikers',3,8,'open'),
  ('40000000-0000-4000-8000-000000000005','30000000-0000-4000-8000-000000000002','East Bay United',4,8,'open'),
  ('40000000-0000-4000-8000-000000000006','30000000-0000-4000-8000-000000000002','Sunset FC',5,8,'open')
ON CONFLICT (id) DO NOTHING;

INSERT INTO event_registrations
  (id,event_id,user_id,team_id,registration_mode,player_count,status,amount_paise)
VALUES
  ('50000000-0000-4000-8000-000000000001','30000000-0000-4000-8000-000000000001','10000000-0000-4000-8000-000000000002','40000000-0000-4000-8000-000000000001','solo',1,'confirmed',80000),
  ('50000000-0000-4000-8000-000000000002','30000000-0000-4000-8000-000000000001','10000000-0000-4000-8000-000000000003','40000000-0000-4000-8000-000000000001','solo',1,'confirmed',80000),
  ('50000000-0000-4000-8000-000000000003','30000000-0000-4000-8000-000000000001','10000000-0000-4000-8000-000000000004','40000000-0000-4000-8000-000000000001','solo',1,'confirmed',80000),
  ('50000000-0000-4000-8000-000000000004','30000000-0000-4000-8000-000000000001','10000000-0000-4000-8000-000000000005','40000000-0000-4000-8000-000000000001','solo',1,'confirmed',80000),
  ('50000000-0000-4000-8000-000000000005','30000000-0000-4000-8000-000000000001','10000000-0000-4000-8000-000000000006','40000000-0000-4000-8000-000000000001','solo',1,'confirmed',80000),
  ('50000000-0000-4000-8000-000000000006','30000000-0000-4000-8000-000000000001','10000000-0000-4000-8000-000000000007','40000000-0000-4000-8000-000000000001','solo',1,'confirmed',80000),
  ('50000000-0000-4000-8000-000000000007','30000000-0000-4000-8000-000000000002','10000000-0000-4000-8000-000000000002','40000000-0000-4000-8000-000000000002','full_team',8,'confirmed',1200000),
  ('50000000-0000-4000-8000-000000000008','30000000-0000-4000-8000-000000000002','10000000-0000-4000-8000-000000000008','40000000-0000-4000-8000-000000000003','partial_squad',2,'confirmed',300000)
ON CONFLICT (id) DO NOTHING;

INSERT INTO event_announcements (event_id,author_user_id,body)
VALUES
  ('30000000-0000-4000-8000-000000000001','10000000-0000-4000-8000-000000000001','Bring dark and light jerseys. Court 2 is reserved under Marcus.'),
  ('30000000-0000-4000-8000-000000000002','10000000-0000-4000-8000-000000000001','Tournament draw and kickoff schedule will be posted before game day.')
ON CONFLICT DO NOTHING;

COMMIT;
