/**
 * @decision DR-010
 * Mobile-first Tab 3: Interactive NBU FX History Chart with touch scrub & range switcher.
 */
import '@nodelinq/core/bridge';
import { For, Show, createMemo, createSignal } from 'solid-js';
import { FOREIGN_CURRENCIES } from '../../config/fx.config.ts';
import type { ForeignCurrencyCode, FxHistorySummary, HistoryRange, LocaleCode } from '../../contracts/fx.contract.ts';

interface HistoryTabProps {
  readonly summary: FxHistorySummary;
  readonly currency: ForeignCurrencyCode;
  readonly range: HistoryRange;
  readonly locale: LocaleCode;
  readonly onChangeCurrency: (c: ForeignCurrencyCode) => void;
  readonly onChangeRange: (r: HistoryRange) => void;
  readonly onRefresh: () => void;
}

function buildChartGeometry(summary: FxHistorySummary) {
  const pts = summary.points;
  if (pts.length < 2) return { line: '', area: '', dots: [] as ReadonlyArray<{ x: number; y: number }> };
  const w = 340;
  const h = 160;
  const padX = 10;
  const padY = 16;
  const span = summary.max - summary.min || 1;
  const stepX = (w - padX * 2) / (pts.length - 1);
  const dots = pts.$.select((p, idx) => ({
    x: Math.round(padX + idx * stepX),
    y: Math.round(h - padY - ((p.value - summary.min) / span) * (h - padY * 2)),
  })).$;
  const line = `M ${dots.$.select((d) => `${d.x},${d.y}`).$.join(' L ')}`;
  const lastX = dots[dots.length - 1]!.x;
  const area = `${line} L ${lastX},${h - padY} L ${padX},${h - padY} Z`;
  return { line, area, dots };
}

export function HistoryTab(props: HistoryTabProps) {
  const [hoverIdx, setHoverIdx] = createSignal<number | null>(null);
  const isUk = () => props.locale === 'uk';
  const geom = createMemo(() => buildChartGeometry(props.summary));

  const activePoint = createMemo(() => {
    const pts = props.summary.points;
    if (pts.length === 0) return null;
    const idx = hoverIdx();
    if (idx != null && idx >= 0 && idx < pts.length) return pts[idx]!;
    return pts[pts.length - 1]!;
  });

  const handleScrub = (ev: PointerEvent) => {
    const pts = props.summary.points;
    if (pts.length < 2) return;
    const rect = (ev.currentTarget as SVGSVGElement).getBoundingClientRect();
    const relX = Math.min(Math.max((ev.clientX - rect.left) / rect.width, 0), 1);
    setHoverIdx(Math.round(relX * (pts.length - 1)));
  };

  const recentRows = createMemo(() =>
    props.summary.points.$.orderByDescending((p) => p.recordedAt).take(5).$
  );

  return (
    <div class="fx-tab-pane">
      <div class="fx-chip-row">
        <For each={FOREIGN_CURRENCIES}>
          {(c) => (
            <button
              type="button"
              class="fx-chip"
              data-active={props.currency === c ? 'yes' : 'no'}
              onClick={() => {
                setHoverIdx(null);
                props.onChangeCurrency(c);
              }}
            >
              {c}
            </button>
          )}
        </For>
      </div>

      <div class="fx-seg">
        <For each={(['24h', '7d', '30d', '90d'] as const)}>
          {(r) => (
            <button
              type="button"
              class="fx-seg-btn"
              data-active={props.range === r ? 'yes' : 'no'}
              onClick={() => {
                setHoverIdx(null);
                props.onChangeRange(r);
              }}
            >
              {r === '24h' ? (isUk() ? '24г' : '24h') : r === '7d' ? (isUk() ? '7д' : '7d') : r === '30d' ? (isUk() ? '30д' : '30d') : isUk() ? '90д' : '90d'}
            </button>
          )}
        </For>
      </div>

      <div class="fx-group">
        <Show
          when={props.summary.points.length >= 2}
          fallback={
            <div class="fx-empty">
              <p>
                {isUk()
                  ? 'Поки замало точок історії. SQLite записує курси НБУ щогодини.'
                  : 'Not enough history snapshots yet. SQLite records NBU rates hourly.'}
              </p>
              <button type="button" class="fx-btn-primary" onClick={() => props.onRefresh()}>
                {isUk() ? 'Оновити зараз' : 'Refresh now'}
              </button>
            </div>
          }
        >
          <div class="fx-chart-header">
            <div>
              <div class="fx-hero-rate fx-nums">{activePoint()?.value.toFixed(4)} <span class="fx-uah">₴</span></div>
              <div class="fx-meta fx-nums">{activePoint()?.fullLabel} UTC</div>
            </div>
            <span
              class="fx-delta"
              data-dir={props.summary.deltaAbs > 0 ? 'up' : props.summary.deltaAbs < 0 ? 'down' : 'flat'}
            >
              {props.summary.deltaPct > 0 ? '+' : ''}{props.summary.deltaPct.toFixed(2)}%
            </span>
          </div>

          <svg
            viewBox="0 0 340 160"
            class="fx-chart-svg"
            onPointerMove={handleScrub}
            onPointerDown={handleScrub}
            onPointerLeave={() => setHoverIdx(null)}
            aria-label={`${props.currency} ${props.range}`}
          >
            <path d={geom().area} class="fx-chart-area" />
            <path d={geom().line} class="fx-chart-line" />
            <Show when={hoverIdx() != null && geom().dots[hoverIdx()!] != null}>
              <circle
                cx={geom().dots[hoverIdx()!]!.x}
                cy={geom().dots[hoverIdx()!]!.y}
                r="5"
                class="fx-chart-dot"
              />
            </Show>
          </svg>

          <div class="fx-stats-strip">
            <div>
              <div class="fx-kicker">Min</div>
              <div class="fx-stat-num fx-nums">{props.summary.min.toFixed(2)}</div>
            </div>
            <div>
              <div class="fx-kicker">{isUk() ? 'Сер.' : 'Avg'}</div>
              <div class="fx-stat-num fx-nums">{props.summary.avg.toFixed(2)}</div>
            </div>
            <div>
              <div class="fx-kicker">Max</div>
              <div class="fx-stat-num fx-nums">{props.summary.max.toFixed(2)}</div>
            </div>
          </div>
        </Show>
      </div>

      <Show when={recentRows().length > 0}>
        <div class="fx-group">
          <div class="fx-group-head">
            <span class="fx-kicker">{isUk() ? 'Останні знімки (SQLite)' : 'Latest snapshots (SQLite)'}</span>
          </div>
          <For each={recentRows()}>
            {(row) => (
              <div class="fx-history-row">
                <span class="fx-meta fx-nums">{row.fullLabel}</span>
                <strong class="fx-nums">{row.value.toFixed(4)} ₴</strong>
              </div>
            )}
          </For>
        </div>
      </Show>
    </div>
  );
}
