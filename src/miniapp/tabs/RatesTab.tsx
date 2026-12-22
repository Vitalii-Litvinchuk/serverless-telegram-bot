/**
 * @decision DR-010
 * Mobile-first Tab 1: NBU Exchange Rates (USD/EUR hero + GBP/PLN hairline rows + sparklines).
 */
import '@nodelinq/core/bridge';
import { For, Show } from 'solid-js';
import { FOREIGN_CURRENCIES } from '../../config/fx.config.ts';
import type { ForeignCurrencyCode, FxHistoryPoint, FxStateDTO, RateSource } from '../../contracts/fx.contract.ts';
import { currencyDisplayName } from '../state/fx.store.ts';

interface RatesTabProps {
  readonly state: FxStateDTO;
  readonly onPickCurrency: (cur: ForeignCurrencyCode) => void;
  readonly onRefresh: () => void;
}

function buildSparklinePath(history: ReadonlyArray<FxHistoryPoint>, cur: ForeignCurrencyCode): string {
  const vals = history.$.where((h) => h.ratesToUah[cur] > 0).orderByDescending((h) => h.recordedAt).take(14).reverse().select((h) => h.ratesToUah[cur]).$;
  if (vals.length < 2) return '';
  const min = vals.$.min() ?? 0;
  const max = vals.$.max() ?? 0;
  const span = max - min || 1;
  const w = 52;
  const h = 20;
  const step = w / (vals.length - 1);
  const pts = vals.$.select((v, idx) => {
    const x = Math.round(idx * step);
    const y = Math.round(h - 2 - ((v - min) / span) * (h - 4));
    return `${x},${y}`;
  }).$;
  return `M ${pts.join(' L ')}`;
}

function formatDelta(val: number): string {
  if (Math.abs(val) < 0.005) return '0.00';
  return `${val > 0 ? '+' : ''}${val.toFixed(2)}`;
}

function sourceLabel(src: RateSource, isUk: boolean): string {
  const uk: Readonly<Record<RateSource, string>> = {
    'live-nbu': 'НБУ',
    'live-frankfurter': 'Frankfurter',
    cached: 'Кеш',
    manual: 'Ручний',
    'fallback-stale': 'Резерв',
  };
  const en: Readonly<Record<RateSource, string>> = {
    'live-nbu': 'NBU',
    'live-frankfurter': 'Frankfurter',
    cached: 'Cached',
    manual: 'Manual',
    'fallback-stale': 'Fallback',
  };
  return isUk ? uk[src] : en[src];
}

export function RatesTab(props: RatesTabProps) {
  const isUk = () => props.state.user.locale === 'uk';
  const updatedTime = () => new Date(props.state.updatedAt * 1000).toISOString().slice(11, 16);

  return (
    <div class="fx-tab-pane">
      <div class="fx-hero-pair">
        <For each={['USD', 'EUR'] as const}>
          {(cur) => {
            const delta = () => props.state.changes24h[cur];
            return (
              <button
                type="button"
                class="fx-hero-card"
                onClick={() => props.onPickCurrency(cur)}
              >
                <div class="fx-hero-top">
                  <span class="fx-code">{cur}</span>
                  <span class="fx-delta" data-dir={delta() > 0 ? 'up' : delta() < 0 ? 'down' : 'flat'}>
                    {formatDelta(delta())}
                  </span>
                </div>
                <div class="fx-hero-rate fx-nums">
                  {props.state.ratesToUah[cur].toFixed(2)} <span class="fx-uah">₴</span>
                </div>
                <div class="fx-hero-sub">
                  {sourceLabel(props.state.rateSourcesByCurrency[cur], isUk())}
                  <Show when={props.state.user.fxSpreadBps > 0 && props.state.rateSourcesByCurrency[cur] !== 'manual'}>
                    <span> · +{(props.state.user.fxSpreadBps / 100).toFixed(1)}%</span>
                  </Show>
                </div>
              </button>
            );
          }}
        </For>
      </div>

      <div class="fx-group">
        <div class="fx-group-head">
          <span class="fx-kicker">{isUk() ? 'Офіційні курси до гривні' : 'Official Rates to UAH'}</span>
          <span class="fx-meta fx-nums">{updatedTime()} UTC</span>
        </div>

        <For each={FOREIGN_CURRENCIES}>
          {(cur) => {
            const spark = () => buildSparklinePath(props.state.history, cur);
            const delta = () => props.state.changes24h[cur];
            return (
              <button
                type="button"
                class="fx-rate-row"
                onClick={() => props.onPickCurrency(cur)}
              >
                <div class="fx-rate-left">
                  <div class="fx-code">{cur}</div>
                  <div class="fx-meta">{currencyDisplayName(cur, props.state.user.locale)}</div>
                </div>

                <Show when={spark().length > 0}>
                  <svg class="fx-spark" viewBox="0 0 52 20" aria-hidden="true">
                    <path
                      d={spark()}
                      fill="none"
                      stroke="currentColor"
                      stroke-width="1.8"
                      stroke-linecap="round"
                      stroke-linejoin="round"
                      data-dir={delta() > 0 ? 'up' : delta() < 0 ? 'down' : 'flat'}
                    />
                  </svg>
                </Show>

                <div class="fx-rate-right">
                  <div class="fx-row-val fx-nums">{props.state.ratesToUah[cur].toFixed(2)} ₴</div>
                  <div class="fx-delta-inline fx-nums" data-dir={delta() > 0 ? 'up' : delta() < 0 ? 'down' : 'flat'}>
                    {formatDelta(delta())}
                  </div>
                </div>
              </button>
            );
          }}
        </For>
      </div>

      <div class="fx-actions-row">
        <button type="button" class="fx-btn-primary" onClick={() => props.onRefresh()}>
          {isUk() ? 'Оновити курси НБУ' : 'Refresh NBU Rates'}
        </button>
      </div>
      <p class="fx-hint">
        {isUk()
          ? 'Натисніть на валюту, щоб миттєво відкрити калькулятор.'
          : 'Tap any currency to open it in the calculator.'}
      </p>
    </div>
  );
}
