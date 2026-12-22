import { execSync, spawnSync } from 'child_process';
import fs from 'fs';
import os from 'os';
import path from 'path';
import { fileURLToPath } from 'url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT_DIR = path.resolve(__dirname, '..');
const DEFAULT_OUTPUT_DIR = path.join(ROOT_DIR, 'dist_electron');

function detectLanIpv4() {
  const interfaces = os.networkInterfaces();
  const candidates = [];
  for (const entries of Object.values(interfaces)) {
    for (const entry of entries || []) {
      const family = typeof entry.family === 'string' ? entry.family : String(entry.family);
      if (family !== 'IPv4' && family !== '4') continue;
      if (entry.internal || entry.address.startsWith('169.254.')) continue;
      candidates.push(entry.address);
    }
  }
  const privateLan = candidates.find(
    (ip) =>
      ip.startsWith('192.168.') ||
      ip.startsWith('10.') ||
      /^172\.(1[6-9]|2\d|3[01])\./.test(ip)
  );
  return privateLan || candidates[0] || null;
}

function runChecked(cmd, args, cwd = ROOT_DIR, extraEnv = {}) {
  const res = spawnSync(cmd, args, {
    cwd,
    env: { ...process.env, ...extraEnv },
    stdio: 'inherit',
    shell: process.platform === 'win32',
  });
  if (res.status !== 0) {
    throw new Error(`Command failed (${res.status}): ${cmd} ${args.join(' ')}`);
  }
}

function stopWorkspaceUnpackedProcesses() {
  if (process.platform !== 'win32') return;
  const targetPrefix = path.join(ROOT_DIR, 'dist_electron').toLowerCase();
  try {
    const psOut = execSync(
      'powershell -NoProfile -Command "Get-CimInstance Win32_Process | Where-Object { $_.ExecutablePath } | Select-Object ProcessId,Name,ExecutablePath | ConvertTo-Json -Compress"',
      { encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] }
    ).trim();
    if (!psOut) return;
    const parsed = JSON.parse(psOut);
    const list = Array.isArray(parsed) ? parsed : [parsed];
    const matching = list.filter(
      (p) => p.ExecutablePath && String(p.ExecutablePath).toLowerCase().startsWith(targetPrefix)
    );
    for (const proc of matching) {
      try {
        console.log(`[DesktopBuild] Stopping workspace build process PID=${proc.ProcessId} (${proc.Name})...`);
        execSync(`powershell -NoProfile -Command "Stop-Process -Id ${Number(proc.ProcessId)} -Force"`, {
          stdio: 'ignore',
        });
      } catch {
        // Ignore if already exited
      }
    }
  } catch {
    // Ignore inspection error and fall back to lock check
  }
}

function prepareOutputDirName() {
  stopWorkspaceUnpackedProcesses();

  const unpackedDir = path.join(DEFAULT_OUTPUT_DIR, 'win-unpacked');
  if (fs.existsSync(unpackedDir)) {
    try {
      fs.rmSync(unpackedDir, { recursive: true, force: true, maxRetries: 2, retryDelay: 300 });
    } catch (err) {
      const stamp = new Date().toISOString().replace(/[:.]/g, '-').slice(0, 19);
      const fallbackDirName = `dist_electron_${stamp}`;
      console.warn(
        `[DesktopBuild] Existing "${unpackedDir}" is locked (${err.code || err.message}). Building to fresh output directory "${fallbackDirName}"...`
      );
      return fallbackDirName;
    }
  }
  return 'dist_electron';
}

function main() {
  const isRelease = process.argv.includes('--release');
  const detectedLanIp = detectLanIpv4();
  const desktopApiUrl =
    process.env.ATTENDFLOW_PROD_API_URL ||
    process.env.VITE_API_URL ||
    (detectedLanIp ? `http://${detectedLanIp}:4050/api` : 'http://localhost:4050/api');

  if (isRelease && /:\/\/(localhost|127\.0\.0\.1)(:|\/|$)/i.test(desktopApiUrl)) {
    throw new Error(
      `Refusing to build production release with localhost API URL (${desktopApiUrl}). Set ATTENDFLOW_PROD_API_URL or VITE_API_URL to your central server address.`
    );
  }

  console.log(`[DesktopBuild] Mode: ${isRelease ? 'PRODUCTION RELEASE' : 'STANDARD'}`);
  console.log(`[DesktopBuild] Central Backend API URL baked into desktop bundle: ${desktopApiUrl}`);
  if (process.env.ATTENDFLOW_UPDATE_URL) {
    console.log(`[DesktopBuild] Update Feed URL: ${process.env.ATTENDFLOW_UPDATE_URL}`);
  }
  console.log('[DesktopBuild] Step 1/3: Building latest React frontend (frontend/dist)...');
  runChecked('npm', ['run', 'build'], ROOT_DIR, { VITE_API_URL: desktopApiUrl });

  const distHtmlPath = path.join(ROOT_DIR, 'frontend', 'dist', 'index.html');
  if (!fs.existsSync(distHtmlPath)) {
    throw new Error(`Missing built frontend HTML at ${distHtmlPath}`);
  }
  const html = fs.readFileSync(distHtmlPath, 'utf8');
  if (!html.includes('./assets/')) {
    throw new Error('frontend/dist/index.html is missing relative ./assets/ paths required by Electron loadFile.');
  }

  console.log('[DesktopBuild] Step 2/3: Preparing clean Windows build output...');
  const outputDirName = prepareOutputDirName();
  const absOutDir = path.join(ROOT_DIR, outputDirName);

  console.log(`[DesktopBuild] Step 3/3: Packaging AttendFlow-Setup.exe & AttendFlow-Portable.exe into ${outputDirName}/...`);
  const ebBin = path.join(ROOT_DIR, 'node_modules', '.bin', process.platform === 'win32' ? 'electron-builder.cmd' : 'electron-builder');
  const ebArgs = ['--win', 'nsis', 'portable'];
  if (outputDirName !== 'dist_electron') {
    ebArgs.push(`--config.directories.output=${outputDirName}`);
  }
  runChecked(`"${ebBin}"`, ebArgs);

  const setupExe = path.join(absOutDir, 'AttendFlow-Setup.exe');
  const portableExe = path.join(absOutDir, 'AttendFlow-Portable.exe');

  if (!fs.existsSync(setupExe) || !fs.existsSync(portableExe)) {
    throw new Error(`Expected desktop executables not found in ${absOutDir}`);
  }

  const setupMb = (fs.statSync(setupExe).size / (1024 * 1024)).toFixed(2);
  const portableMb = (fs.statSync(portableExe).size / (1024 * 1024)).toFixed(2);

  const latestYml = path.join(absOutDir, 'latest.yml');
  const blockmap = path.join(absOutDir, 'AttendFlow-Setup.exe.blockmap');

  console.log(`[DesktopBuild] SUCCESS!`);
  console.log(`  Output Directory : ${absOutDir}`);
  console.log(`  NSIS Installer   : ${setupExe} (${setupMb} MB)`);
  console.log(`  Portable EXE     : ${portableExe} (${portableMb} MB)`);
  if (fs.existsSync(blockmap)) {
    console.log(`  Blockmap         : ${blockmap}`);
  }
  if (fs.existsSync(latestYml)) {
    console.log(`  Update Metadata  : ${latestYml}`);
    console.log('--- latest.yml ---');
    console.log(fs.readFileSync(latestYml, 'utf8').trim());
    console.log('------------------');
  }
}

try {
  main();
} catch (err) {
  console.error('[DesktopBuild] FAILED:', err.message);
  process.exit(1);
}
