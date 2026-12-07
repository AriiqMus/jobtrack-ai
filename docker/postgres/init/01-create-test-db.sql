-- Separate database for automated tests, so RefreshDatabase never touches dev data.
CREATE DATABASE jobtrack_test OWNER jobtrack;
