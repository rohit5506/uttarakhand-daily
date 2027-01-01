# ShikharSetu — Database Backup & Restore Guide

Every Sunday at **08:00 AM IST** (`02:30 UTC`), `.github/workflows/weekly-backup.yml` exports the `public` schema from Supabase PostgreSQL, encrypts it symmetrically with **GPG AES-256**, and stores the `.dump.gpg` file as a 30-day GitHub Actions artifact.

## Required GitHub Secrets
Add these under **GitHub → Settings → Secrets and variables → Actions**:
- `SUPABASE_DB_URL`: Your Supabase Postgres connection string (use the **Session Pooler** URI if GitHub runners lack IPv6 reachability to the direct host).
- `BACKUP_ENCRYPTION_PASSPHRASE`: A strong passphrase stored in your password manager (used to encrypt and decrypt the dump).

> **Security Warning:** Never upload unencrypted `.dump` files as GitHub Artifacts or to a public Cloudflare R2 (`*.r2.dev`) bucket.

---

## How to Restore a Backup

### 1. Download the Encrypted Artifact
1. Open your GitHub repository → **Actions** tab → **Weekly Encrypted DB Backup**.
2. Click the latest successful run and download the `shikharsetu-db-YYYYMMDD-HHMMSS.dump.gpg` artifact ZIP, then unzip it locally.

### 2. Decrypt Locally
Run GnuPG in your terminal and enter your `BACKUP_ENCRYPTION_PASSPHRASE`:
```bash
gpg --decrypt shikharsetu-db-20270101-023000.dump.gpg > backup.dump
```

### 3. Inspect the Table List Safely (Dry Check)
Before restoring, verify the dump contents without modifying any database:
```bash
pg_restore --list backup.dump
```

### 4. Restore into a Fresh Test or Recovery Database
Point `TARGET_DB_URL` at a fresh Supabase project or local PostgreSQL database (never run blindly against a live populated database without reviewing first):
```bash
pg_restore --no-owner --no-acl -d "<TARGET_DB_URL>" backup.dump
```

Delete the decrypted `backup.dump` file from your machine once verification or recovery is complete.
