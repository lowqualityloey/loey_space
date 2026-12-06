import { App, Notice, Plugin, PluginSettingTab, Setting, TFile } from 'obsidian';
import {
  ExtractedTask,
  TaskBucket,
  extractOpenTasksFromMarkdown,
  formatClock12h,
  selectAndSortOpenTasks,
  toggleTaskLineInMarkdown,
} from '../lib/homepulse-enhancer';

interface EnhancerSettings {
  enable12HourClock: boolean;
  enhanceOpenTasks: boolean;
  showBacklog: boolean;
  maxOpenTasks: number;
}

const DEFAULT_SETTINGS: EnhancerSettings = {
  enable12HourClock: true,
  enhanceOpenTasks: true,
  showBacklog: true,
  maxOpenTasks: 30,
};

const BUCKET_LABELS: Record<TaskBucket, string> = {
  in_progress: 'IN PROGRESS',
  todo: 'TO DO',
  backlog: 'BACKLOG',
};

const PRIORITY_LABELS: Record<number, string> = {
  0: 'P0',
  1: 'P1',
  2: 'P2',
  3: 'P3',
};

function getLocalIsoDate(date = new Date()): string {
  const yyyy = String(date.getFullYear());
  const mm = String(date.getMonth() + 1).padStart(2, '0');
  const dd = String(date.getDate()).padStart(2, '0');
  return `${yyyy}-${mm}-${dd}`;
}

export default class HomePulseLoeyEnhancerPlugin extends Plugin {
  settings: EnhancerSettings = { ...DEFAULT_SETTINGS };
  private bodyObserver: MutationObserver | null = null;
  private clockObservers = new WeakSet<HTMLElement>();
  private clockIntervalId: number | null = null;
  private refreshTimerId: number | null = null;
  private isRenderingTasks = false;

  async onload(): Promise<void> {
    await this.loadSettings();
    this.addSettingTab(new HomePulseLoeyEnhancerSettingTab(this.app, this));

    this.registerEvent(
      this.app.workspace.on('layout-change', () => this.scheduleEnhancement())
    );
    this.registerEvent(
      this.app.workspace.on('active-leaf-change', () => this.scheduleEnhancement())
    );
    this.registerEvent(this.app.vault.on('modify', () => this.scheduleEnhancement(200)));
    this.registerEvent(this.app.vault.on('create', () => this.scheduleEnhancement(200)));
    this.registerEvent(this.app.vault.on('delete', () => this.scheduleEnhancement(200)));
    this.registerEvent(this.app.vault.on('rename', () => this.scheduleEnhancement(200)));

    this.bodyObserver = new MutationObserver((mutations) => {
      if (this.isRenderingTasks) return;
      for (const m of mutations) {
        if (m.type === 'childList') {
          for (const node of Array.from(m.addedNodes)) {
            if (
              node instanceof HTMLElement &&
              (node.classList.contains('yh-view') ||
                node.classList.contains('yh-widget-tasks') ||
                node.classList.contains('yh-clock-block') ||
                node.querySelector('.yh-view, .yh-widget-tasks, .yh-time'))
            ) {
              this.scheduleEnhancement(50);
              return;
            }
          }
        }
      }
    });
    this.bodyObserver.observe(document.body, { childList: true, subtree: true });

    this.clockIntervalId = window.setInterval(() => {
      if (this.settings.enable12HourClock) {
        this.applyClock12h();
      }
    }, 1000);

    this.app.workspace.onLayoutReady(() => this.scheduleEnhancement(100));
  }

  onunload(): void {
    if (this.bodyObserver) {
      this.bodyObserver.disconnect();
      this.bodyObserver = null;
    }
    if (this.clockIntervalId !== null) {
      window.clearInterval(this.clockIntervalId);
      this.clockIntervalId = null;
    }
    if (this.refreshTimerId !== null) {
      window.clearTimeout(this.refreshTimerId);
      this.refreshTimerId = null;
    }
  }

  async loadSettings(): Promise<void> {
    const saved = await this.loadData();
    this.settings = { ...DEFAULT_SETTINGS, ...(saved || {}) };
  }

  async saveSettings(): Promise<void> {
    await this.saveData(this.settings);
    this.scheduleEnhancement(20);
  }

  private scheduleEnhancement(delayMs = 80): void {
    if (this.refreshTimerId !== null) {
      window.clearTimeout(this.refreshTimerId);
    }
    this.refreshTimerId = window.setTimeout(() => {
      this.refreshTimerId = null;
      if (this.settings.enable12HourClock) {
        this.applyClock12h();
      }
      if (this.settings.enhanceOpenTasks) {
        void this.enhanceOpenTasksWidgets();
      }
    }, delayMs);
  }

  private applyClock12h(): void {
    const clockNodes = document.querySelectorAll<HTMLElement>('.yh-view .yh-clock-block .yh-time');
    const formatted = formatClock12h(new Date());

    clockNodes.forEach((el) => {
      if (el.textContent !== formatted) {
        el.textContent = formatted;
      }
      if (!this.clockObservers.has(el)) {
        this.clockObservers.add(el);
        const obs = new MutationObserver(() => {
          if (!this.settings.enable12HourClock) return;
          const next = formatClock12h(new Date());
          if (el.textContent !== next) {
            el.textContent = next;
          }
        });
        obs.observe(el, { childList: true, characterData: true, subtree: true });
      }
    });
  }

  private async collectVaultTasks(): Promise<ExtractedTask[]> {
    const files = this.app.vault.getMarkdownFiles();
    const todayIso = getLocalIsoDate();

    let latestDailyDate = '';
    let latestDailyPath: string | null = null;
    for (const file of files) {
      if (!file.path.startsWith('01-Daily/')) continue;
      const match = /^(\d{4}-\d{2}-\d{2})/.exec(file.basename);
      if (!match || match[1] > todayIso) continue;
      if (match[1] > latestDailyDate) {
        latestDailyDate = match[1];
        latestDailyPath = file.path;
      }
    }

    const candidates: ExtractedTask[] = [];
    for (const file of files) {
      if (
        !file.path.startsWith('02-Projects/') &&
        file.path !== latestDailyPath &&
        !file.path.startsWith('04-Learning/') &&
        !file.path.startsWith('05-Personal/')
      ) {
        continue;
      }

      const content = await this.app.vault.cachedRead(file);
      const cache = this.app.metadataCache.getFileCache(file);
      const fmStatus =
        cache?.frontmatter?.status != null ? String(cache.frontmatter.status) : undefined;

      const extracted = extractOpenTasksFromMarkdown({
        path: file.path,
        name: file.basename,
        content,
        frontmatterStatus: fmStatus,
      });
      candidates.push(...extracted);
    }

    return selectAndSortOpenTasks(candidates, {
      includeBacklog: this.settings.showBacklog,
      limit: this.settings.maxOpenTasks,
      latestDailyPath,
    });
  }

  private async enhanceOpenTasksWidgets(): Promise<void> {
    const widgetBodies = document.querySelectorAll<HTMLElement>(
      '.yh-view .yh-widget-tasks .yh-card-body'
    );
    if (widgetBodies.length === 0) return;

    const tasks = await this.collectVaultTasks();

    this.isRenderingTasks = true;
    try {
      widgetBodies.forEach((body) => {
        body.empty();
        body.setAttribute('data-loey-enhanced', 'true');

        if (tasks.length === 0) {
          const empty = body.createDiv({ cls: 'yh-empty' });
          empty.createDiv({
            cls: 'yh-empty-title',
            text: 'No open tasks (In Progress / To Do).',
          });
          return;
        }

        const list = body.createDiv({ cls: 'yh-task-list loey-enhanced-task-list' });
        for (const task of tasks) {
          const row = list.createDiv({ cls: `yh-task-row is-bucket-${task.bucket}` });

          const checkBtn = row.createEl('button', {
            cls: `yh-task-check ${task.status === '/' ? 'is-in-progress' : ''}`,
            attr: {
              type: 'button',
              'aria-label': 'Mark task done',
              title: task.status === '/' ? 'In Progress — click to complete' : 'Mark done',
            },
          });

          const content = row.createDiv({ cls: 'yh-task-content' });
          content.createDiv({ cls: 'yh-task-text', text: task.text });

          const meta = content.createDiv({ cls: 'loey-task-meta' });
          meta.createSpan({
            cls: `loey-task-bucket-badge is-${task.bucket}`,
            text: BUCKET_LABELS[task.bucket],
          });

          if (task.priorityRank < 4) {
            meta.createSpan({
              cls: `loey-task-priority-badge is-p${task.priorityRank}`,
              text: PRIORITY_LABELS[task.priorityRank],
            });
          }

          const fileBtn = meta.createEl('button', {
            cls: 'yh-task-file',
            text: task.name,
            attr: { type: 'button', title: `${task.path}:${task.line}` },
          });

          fileBtn.addEventListener('click', async (ev) => {
            ev.stopPropagation();
            const abstract = this.app.vault.getAbstractFileByPath(task.path);
            if (!(abstract instanceof TFile)) {
              new Notice(`Task file not found: ${task.path}`);
              return;
            }
            const leaf = this.app.workspace.getLeaf('tab');
            await leaf.openFile(abstract);
            const editor = (leaf.view as { editor?: { setCursor: Function; scrollIntoView: Function; lineCount: Function } })?.editor;
            if (editor) {
              const targetLine = Math.max(0, task.line - 1);
              if (targetLine < editor.lineCount()) {
                window.setTimeout(() => {
                  editor.setCursor({ line: targetLine, ch: 0 });
                  editor.scrollIntoView({ from: { line: targetLine, ch: 0 }, to: { line: targetLine, ch: 0 } }, true);
                }, 100);
              }
            }
          });

          checkBtn.addEventListener('click', async (ev) => {
            ev.stopPropagation();
            if (checkBtn.disabled) return;
            checkBtn.disabled = true;
            const abstract = this.app.vault.getAbstractFileByPath(task.path);
            if (!(abstract instanceof TFile)) {
              new Notice(`Task file not found: ${task.path}`);
              checkBtn.disabled = false;
              return;
            }
            try {
              let changed = false;
              await this.app.vault.process(abstract, (raw) => {
                const updated = toggleTaskLineInMarkdown(raw, task.line, getLocalIsoDate());
                if (updated === null) return raw;
                changed = true;
                return updated;
              });
              if (changed) {
                new Notice(`Completed: ${task.text}`);
                this.scheduleEnhancement(150);
              } else {
                checkBtn.disabled = false;
              }
            } catch (err) {
              new Notice(`Failed to complete task: ${(err as Error).message}`);
              checkBtn.disabled = false;
            }
          });
        }
      });
    } finally {
      this.isRenderingTasks = false;
    }
  }
}

class HomePulseLoeyEnhancerSettingTab extends PluginSettingTab {
  plugin: HomePulseLoeyEnhancerPlugin;

  constructor(app: App, plugin: HomePulseLoeyEnhancerPlugin) {
    super(app, plugin);
    this.plugin = plugin;
  }

  display(): void {
    const { containerEl } = this;
    containerEl.empty();
    containerEl.createEl('h2', { text: 'HomePulse Loey Enhancer' });

    new Setting(containerEl)
      .setName('12-hour clock with AM/PM')
      .setDesc('Format the HomePulse header clock as h:mm:ss AM/PM.')
      .addToggle((toggle) =>
        toggle.setValue(this.plugin.settings.enable12HourClock).onChange(async (value) => {
          this.plugin.settings.enable12HourClock = value;
          await this.plugin.saveSettings();
        })
      );

    new Setting(containerEl)
      .setName('Priority-sorted Open Tasks')
      .setDesc('Sort Open Tasks as In Progress -> To Do -> Backlog, ranked by #priority/p0-p3.')
      .addToggle((toggle) =>
        toggle.setValue(this.plugin.settings.enhanceOpenTasks).onChange(async (value) => {
          this.plugin.settings.enhanceOpenTasks = value;
          await this.plugin.saveSettings();
        })
      );

    new Setting(containerEl)
      .setName('Include Backlog tasks')
      .setDesc('Show Backlog items below In Progress and To Do.')
      .addToggle((toggle) =>
        toggle.setValue(this.plugin.settings.showBacklog).onChange(async (value) => {
          this.plugin.settings.showBacklog = value;
          await this.plugin.saveSettings();
        })
      );

    new Setting(containerEl)
      .setName('Max Open Tasks displayed')
      .setDesc('Maximum number of tasks to render (0 = unlimited).')
      .addText((text) =>
        text.setValue(String(this.plugin.settings.maxOpenTasks)).onChange(async (value) => {
          const parsed = Number.parseInt(value, 10);
          if (Number.isFinite(parsed) && parsed >= 0) {
            this.plugin.settings.maxOpenTasks = parsed;
            await this.plugin.saveSettings();
          }
        })
      );
  }
}
