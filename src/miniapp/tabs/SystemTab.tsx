/**
 * @decision DR-010
 * Mobile-first Tab 4: Honest System Telemetry (SQLite size, handler latency, V8 limits & errors).
 */
import { For, Show } from 'solid-js';
import type { FxSystemInfoDTO, LocaleCode } from '../../contracts/fx.contract.ts';

interface SystemTabProps {
  readonly info: FxSystemInfoDTO | null;
  readonly locale: LocaleCode;
  readonly onRefresh: () => void;
}

function formatBytes(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
}

function readDeviceMemoryLabel(isUk: boolean): string {
  const nav = globalThis.navigator as { readonly deviceMemory?: number } | undefined;
  if (nav?.deviceMemory != null && Number.isFinite(nav.deviceMemory)) {
    return `~${nav.deviceMemory} GB (${isUk ? 'клієнт' : 'client'})`;
  }
  return 'N/A (WebView)';
}

export function SystemTab(props: SystemTabProps) {
  const isUk = () => props.locale === 'uk';

  return (
    <div class="fx-tab-pane">
      <Show
        when={props.info}
        fallback={
          <div class="fx-group">
            <div class="fx-empty">
              <p>{isUk() ? 'Натисніть, щоб завантажити стан SQLite та V8-середовища.' : 'Tap to load SQLite and V8 runtime stats.'}</p>
              <button type="button" class="fx-btn-primary" onClick={() => props.onRefresh()}>
                {isUk() ? 'Перевірити систему' : 'Check system'}
              </button>
            </div>
          </div>
        }
      >
        {(info) => {
          const usedBytes = () => info().storage.dbSizeBytes ?? info().storage.estimatedBytes;
          const cpuPct = () => Math.min(100, Math.max(2, Math.round((info().measuredLatencyMs / info().limits.cpuLimitMs) * 100)));
          return (
            <>
              <div class="fx-group">
                <div class="fx-group-head">
                  <span class="fx-kicker">{isUk() ? 'База даних SQLite (диск)' : 'SQLite Database (disk)'}</span>
                  <span class="fx-pill">
                    {info().storage.sizeMode === 'exact-sqlite'
                      ? 'PRAGMA'
                      : isUk() ? 'Оцінка' : 'Estimate'}
                  </span>
                </div>
                <div class="fx-history-row">
                  <span class="fx-meta">{isUk() ? 'Розмір БД' : 'DB size'}</span>
                  <strong class="fx-nums">{formatBytes(usedBytes())}</strong>
                </div>
                <div class="fx-history-row">
                  <span class="fx-meta">{isUk() ? 'Знімків історії' : 'History snapshots'}</span>
                  <strong class="fx-nums">{info().storage.historyCount}</strong>
                </div>
                <div class="fx-history-row">
                  <span class="fx-meta">{isUk() ? 'Користувачів' : 'Users'}</span>
                  <strong class="fx-nums">{info().storage.usersCount}</strong>
                </div>
                <div class="fx-history-row">
                  <span class="fx-meta">{isUk() ? 'Зберігання' : 'Retention'}</span>
                  <span class="fx-nums fx-meta">{isUk() ? '30д/год + 1/день' : '30d/hr + 1/day'}</span>
                </div>
              </div>

              <div class="fx-group">
                <div class="fx-group-head">
                  <span class="fx-kicker">{isUk() ? 'ЦП та пам’ять (V8-ізолят)' : 'CPU & RAM (V8 isolate)'}</span>
                  <span class="fx-nums fx-meta">{info().measuredLatencyMs} ms</span>
                </div>
                <div class="fx-pad">
                  <div class="fx-bar-track" aria-label="Latency vs 3s CPU limit">
                    <div class="fx-bar-fill" style={{ width: `${cpuPct()}%` }} />
                  </div>
                  <div class="fx-meta fx-nums" style={{ 'margin-top': '6px' }}>
                    {isUk()
                      ? `Затримка запиту: ${info().measuredLatencyMs} мс із ~${info().limits.cpuLimitMs} мс ліміту CPU`
                      : `Handler latency: ${info().measuredLatencyMs} ms of ~${info().limits.cpuLimitMs} ms CPU limit`}
                  </div>
                </div>
                <div class="fx-history-row">
                  <span class="fx-meta">{isUk() ? 'ЦП хоста' : 'Host CPU'}</span>
                  <span class="fx-meta">{isUk() ? 'Не відкрито пісочницею' : 'Not exposed in isolate'}</span>
                </div>
                <div class="fx-history-row">
                  <span class="fx-meta">{isUk() ? 'RAM хоста' : 'Host RAM'}</span>
                  <span class="fx-meta">{isUk() ? 'Не публікується Telegram' : 'Undisclosed by Telegram'}</span>
                </div>
                <div class="fx-history-row">
                  <span class="fx-meta">{isUk() ? 'RAM пристрою' : 'Device RAM'}</span>
                  <span class="fx-nums fx-meta">{readDeviceMemoryLabel(isUk())}</span>
                </div>
              </div>

              <div class="fx-group">
                <div class="fx-group-head">
                  <span class="fx-kicker">{isUk() ? 'Квоти платформи' : 'Platform limits'}</span>
                </div>
                <div class="fx-history-row">
                  <span class="fx-meta">{isUk() ? 'Макс. модуль' : 'Max module'}</span>
                  <strong class="fx-nums">{formatBytes(info().limits.moduleLimitBytes)}</strong>
                </div>
                <div class="fx-history-row">
                  <span class="fx-meta">{isUk() ? 'KV / Cache ключ' : 'KV / Cache value'}</span>
                  <strong class="fx-nums">{formatBytes(info().limits.kvValueLimitBytes)}</strong>
                </div>
                <div class="fx-history-row">
                  <span class="fx-meta">{isUk() ? 'HTTP відповідь' : 'Fetch body'}</span>
                  <strong class="fx-nums">{info().limits.fetchLimitMb} MB</strong>
                </div>
              </div>

              <div class="fx-group">
                <div class="fx-group-head">
                  <span class="fx-kicker">{isUk() ? 'Журнал помилок' : 'Error buffer'}</span>
                  <span class="fx-nums fx-meta">{info().recentErrors.length}</span>
                </div>
                <Show
                  when={info().recentErrors.length > 0}
                  fallback={
                    <div class="fx-history-row">
                      <span class="fx-meta">{isUk() ? 'Критичних помилок не зафіксовано.' : 'No recent errors recorded.'}</span>
                    </div>
                  }
                >
                  <For each={info().recentErrors}>
                    {(err) => (
                      <div class="fx-history-row">
                        <span class="fx-meta">{err.scope}</span>
                        <span class="fx-meta">{err.message}</span>
                      </div>
                    )}
                  </For>
                </Show>
              </div>
            </>
          );
        }}
      </Show>

      <div class="fx-actions-row">
        <button type="button" class="fx-btn-primary" onClick={() => props.onRefresh()}>
          {isUk() ? 'Оновити метрики' : 'Refresh metrics'}
        </button>
      </div>
    </div>
  );
}
