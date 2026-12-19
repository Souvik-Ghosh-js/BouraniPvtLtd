-- Run once on the Lightsail instance:  sudo mysql < deploy/mysql-setup.sql
-- Change the password before running!
CREATE DATABASE IF NOT EXISTS bourani CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;
CREATE USER IF NOT EXISTS 'bourani'@'localhost' IDENTIFIED BY 'CHANGE_ME_Strong#Passw0rd';
GRANT ALL PRIVILEGES ON bourani.* TO 'bourani'@'localhost';
FLUSH PRIVILEGES;
