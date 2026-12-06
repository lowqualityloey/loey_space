var __create = Object.create;
var __defProp = Object.defineProperty;
var __getOwnPropDesc = Object.getOwnPropertyDescriptor;
var __getOwnPropNames = Object.getOwnPropertyNames;
var __getProtoOf = Object.getPrototypeOf;
var __hasOwnProp = Object.prototype.hasOwnProperty;
var __copyProps = (to, from, except, desc) => {
  if (from && typeof from === "object" || typeof from === "function") {
    for (let key of __getOwnPropNames(from))
      if (!__hasOwnProp.call(to, key) && key !== except)
        __defProp(to, key, { get: () => from[key], enumerable: !(desc = __getOwnPropDesc(from, key)) || desc.enumerable });
  }
  return to;
};
var __toESM = (mod, isNodeMode, target) => (target = mod != null ? __create(__getProtoOf(mod)) : {}, __copyProps(
  // If the importer is in node compatibility mode or this is not an ESM
  // file that has been converted to a CommonJS file using a Babel-
  // compatible transform (i.e. "__esModule" has not been set), then set
  // "default" to the CommonJS "module.exports" for node compatibility.
  isNodeMode || !mod || !mod.__esModule ? __defProp(target, "default", { value: mod, enumerable: true }) : target,
  mod
));

// 06-Resources/scripts/src/backup-vault-action.ts
var path = __toESM(require("path"));
function getVaultBasePath(app) {
  const adapter = app?.vault?.adapter;
  if (adapter && typeof adapter.getBasePath === "function") {
    const base = adapter.getBasePath();
    if (typeof base === "string" && base.trim() !== "") {
      return base;
    }
  }
  return null;
}
async function backupVaultAction(params, deps = {}) {
  const app = params?.app || (typeof window !== "undefined" ? window.app : globalThis.app);
  const NoticeCtor = typeof window !== "undefined" ? window.Notice : globalThis.Notice;
  const basePath = getVaultBasePath(app);
  if (!basePath) {
    if (NoticeCtor) {
      new NoticeCtor("\u26A0\uFE0F Vault backup requires Obsidian Desktop or CLI (`npm run backup`).");
    }
    return;
  }
  if (NoticeCtor)
    new NoticeCtor("\u{1F6E1}\uFE0F Running deterministic vault backup...", 3e3);
  try {
    const runner = deps.runBackup ?? ((vaultRoot) => {
      const scriptPath = path.join(vaultRoot, "06-Resources/scripts/backup-vault.js");
      const loadModule = typeof require === "function" ? require : globalThis.require;
      if (!loadModule) {
        throw new Error("CommonJS require is unavailable in this Obsidian environment.");
      }
      const mod = loadModule(scriptPath);
      return mod.backupVault(vaultRoot);
    });
    const result = runner(basePath);
    if (NoticeCtor) {
      new NoticeCtor(
        `\u2705 Backup verified (${result.manifest.entries.length} artifacts): ${path.basename(result.snapshotDir)}`,
        6e3
      );
    }
  } catch (err) {
    const msg = err instanceof Error ? err.message : String(err);
    if (NoticeCtor)
      new NoticeCtor(`\u274C Vault backup failed: ${msg}`, 8e3);
  }
}
module.exports = Object.assign(backupVaultAction, { getVaultBasePath });
