-- Example: load cached follower edges for Social intel (run after lux_social_follower_edges exists).
-- psql "postgresql://lux:luxpass@localhost:5432/lux_engine" -f scripts/social-follower-seed-example.sql

INSERT INTO lux_social_follower_edges (target_handle, follower_handle) VALUES
  ('exampleproject', 'VitalikButerin'),
  ('exampleproject', 'aeyakovenko')
ON CONFLICT (target_handle, follower_handle) DO UPDATE SET snapshot_at = NOW();
