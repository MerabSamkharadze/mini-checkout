-- Runs once, when the data volume is first created. The test suite truncates
-- tables between cases, so it must never share a database with development.
CREATE DATABASE mini_checkout_test;
