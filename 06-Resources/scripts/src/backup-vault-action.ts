import * as path from 'path';
import type { QuickAddParams } from './types';

interface BackupRunnerResult {
  snapshotDir: string;
  manifest: {
    entries: Array<{ relPath: string }>;
    gitBundleStatus: string;
  };
  verified: boolean;
}

interface BackupActionDeps {
  runBackup?: (vaultRoot: string) => BackupRunnerResult;
}

function getVaultBasePath(app: any): string | null {
  const adapter = app?.vault?.adapter;
  if (adapter && typeof adapter.getBasePath === 'function') {
    const base = adapter.getBasePath();
    if (typeof base === 'string' && base.trim() !== '') {
      return base;
    }
  }
  return null;
}

async function backupVaultAction(
  params?: QuickAddParams,
  deps: BackupActionDeps = {}
): Promise<void> {
  const app =
    params?.app ||
    (typeof window !== 'undefined' ? (window as any).app : (globalThis as any).app);
  const NoticeCtor =
    typeof window !== 'undefined' ? (window as any).Notice : (globalThis as any).Notice;

  const basePath = getVaultBasePath(app);
  if (!basePath) {
    if (NoticeCtor) {
      new NoticeCtor('⚠️ Vault backup requires Obsidian Desktop or CLI (`npm run backup`).');
    }
    return;
  }

  if (NoticeCtor) new NoticeCtor('🛡️ Running deterministic vault backup...', 3000);

  try {
    const runner =
      deps.runBackup ??
      ((vaultRoot: string): BackupRunnerResult => {
        const scriptPath = path.join(vaultRoot, '06-Resources/scripts/backup-vault.js');
        // Load the built bundle dynamically at runtime so esbuild never merges CLI entry guards.
        const loadModule =
          typeof require === 'function'
            ? require
            : (globalThis as { require?: NodeRequire }).require;
        if (!loadModule) {
          throw new Error('CommonJS require is unavailable in this Obsidian environment.');
        }
        const mod = loadModule(scriptPath) as {
          backupVault: (root: string) => BackupRunnerResult;
        };
        return mod.backupVault(vaultRoot);
      });

    const result = runner(basePath);
    if (NoticeCtor) {
      new NoticeCtor(
        `✅ Backup verified (${result.manifest.entries.length} artifacts): ${path.basename(result.snapshotDir)}`,
        6000
      );
    }
  } catch (err) {
    const msg = err instanceof Error ? err.message : String(err);
    if (NoticeCtor) new NoticeCtor(`❌ Vault backup failed: ${msg}`, 8000);
  }
}

export = Object.assign(backupVaultAction, { getVaultBasePath });
