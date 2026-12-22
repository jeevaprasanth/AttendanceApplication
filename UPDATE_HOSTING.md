# AttendFlow Desktop Auto-Update Hosting & Release Guide

AttendFlow uses **electron-builder** (NSIS installer with `appId: "com.attendflow.enterprise"`) and **electron-updater** so installed Windows clients upgrade in place without uninstalling or losing user settings, login preferences, or MySQL records.

## 1. Required Release Artifacts
Every build produces these files in `dist_electron/`:
- `AttendFlow-Setup.exe` — Windows NSIS installer (preserves existing install directory & user data)
- `AttendFlow-Setup.exe.blockmap` — differential update map for smaller/faster downloads
- `latest.yml` — version, filename, byte size, release date, and **SHA-512 checksum**

Upload **all three files** to your always-on **HTTPS** static host so updates work even when the developer's PC is switched off.

## 2. Recommended Always-On HTTPS Hosting Options
Any static HTTPS server works with the `generic` provider:
- **GitHub Releases** (public or private repo with token)
- **AWS S3 + CloudFront** (HTTPS bucket prefix, e.g. `https://updates.yourcompany.com/attendflow/win`)
- **Azure Blob Storage / Cloudflare R2** (HTTPS custom domain)
- **Internal Company Nginx / IIS Server** with a valid TLS certificate

## 3. Environment Separation (Development vs. Production)
Never bake `http://localhost:4050/api` into production employee installers.

Set these environment variables when building a production release:
```powershell
$env:ATTENDFLOW_PROD_API_URL = "https://api.yourcompany.com/api"
$env:ATTENDFLOW_UPDATE_URL   = "https://updates.yourcompany.com/attendflow/win"
```
Optional Windows Code Signing (never commit keys to Git):
```powershell
$env:CSC_LINK         = "C:\secure\attendflow-codesign.pfx"
$env:CSC_KEY_PASSWORD = "<certificate-password>"
```

## 4. Release Publishing Steps
1. Bump `"version"` in `package.json` (example: `1.0.0` → `1.1.0`).
2. Run the production release build (enforces non-localhost API URL and prints `latest.yml` + SHA-512):
   ```powershell
   npm run desktop:release
   ```
3. Upload these 3 files from `dist_electron/` to your HTTPS update host:
   - `AttendFlow-Setup.exe`
   - `AttendFlow-Setup.exe.blockmap`
   - `latest.yml`
4. Sign in to AttendFlow as **Admin**, open **Settings → Application Update Management**:
   - Set **Trusted HTTPS Update Feed URL** to `https://updates.yourcompany.com/attendflow/win` and save.
   - Register the release metadata (`version_number`, HTTPS `download_url`, `SHA-512` from `latest.yml`, release notes) and check **Publish immediately**.
5. Employees open their installed AttendFlow app → **Settings → Application Updates** → **Check for Updates**:
   - Detects `v1.1.0` from `latest.yml`
   - Shows **Download Update** with real download progress
   - Verifies SHA-512 integrity
   - Prompts before restart when clicking **Install Update**, then upgrades and relaunches automatically.

## 5. Failure Safety
- If the update server is unreachable, unconfigured, or uses a placeholder `.example` URL, AttendFlow reports an explicit **error** instead of falsely saying *"Up to date"*.
- Installer binaries are **never** stored inside MySQL.
- The Node.js backend and MySQL database stay completely separate from the desktop update lifecycle; existing attendance, leave, and employee data are untouched during upgrades.
