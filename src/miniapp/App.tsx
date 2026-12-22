/**
 * @decision DR-010
 * Mobile-first SolidJS 2.0 shell for PulseFX (iPhone 11 414x896 envelope, 4 bottom tabs).
 */
import { Errored, For, Loading, Match, Show, Switch, createEffect, onSettled } from 'solid-js';
import type { FxTab } from '../contracts/fx.contract.ts';
import { createFxStore } from './state/fx.store.ts';
import { CalculatorTab } from './tabs/CalculatorTab.tsx';
import { HistoryTab } from './tabs/HistoryTab.tsx';
import { RatesTab } from './tabs/RatesTab.tsx';
import { SettingsTab } from './tabs/SettingsTab.tsx';
import { SystemTab } from './tabs/SystemTab.tsx';

function TabIcon(props: { readonly id: FxTab }) {
  return (
    <Switch>
      <Match when={props.id === 'rates'}>
        <svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
          <path d="M4 17h16" />
          <path d="M4 12h10" />
          <path d="M4 7h6" />
          <path d="m17 9 3 3-3 3" />
        </svg>
      </Match>
      <Match when={props.id === 'calc'}>
        <svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
          <rect x="4" y="3" width="16" height="18" rx="3" />
          <path d="M8 7h8" />
          <path d="M8 12h2M14 12h2M8 16h2M14 16h2" />
        </svg>
      </Match>
      <Match when={props.id === 'history'}>
        <svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
          <path d="M3 17l5-5 4 4 9-9" />
          <path d="M16 7h5v5" />
        </svg>
      </Match>
      <Match when={props.id === 'system'}>
        <svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
          <rect x="4" y="4" width="16" height="6" rx="2" />
          <rect x="4" y="14" width="16" height="6" rx="2" />
          <path d="M8 7h.01M8 17h.01" />
        </svg>
      </Match>
      <Match when={props.id === 'settings'}>
        <svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
          <circle cx="12" cy="12" r="3" />
          <path d="M12 2v3M12 19v3M4.9 4.9l2.1 2.1M17 17l2.1 2.1M2 12h3M19 12h3M4.9 19.1 7 17M17 7l2.1-2.1" />
        </svg>
      </Match>
    </Switch>
  );
}

export function App() {
  const store = createFxStore();
  const isUk = () => store.state.user.locale === 'uk';

  onSettled(() => {
    document.documentElement.setAttribute('data-theme', store.themeMode());
  });

  createEffect(
    () => store.themeMode(),
    (mode) => {
      document.documentElement.setAttribute('data-theme', mode);
    }
  );

  const tabItems = (): ReadonlyArray<{ readonly id: FxTab; readonly label: string }> => [
    { id: 'rates', label: isUk() ? 'Курси' : 'Rates' },
    { id: 'calc', label: isUk() ? 'Кальк.' : 'Calc' },
    { id: 'history', label: isUk() ? 'Історія' : 'History' },
    { id: 'system', label: isUk() ? 'Система' : 'System' },
    { id: 'settings', label: isUk() ? 'Опції' : 'Options' },
  ];

  return (
    <div class="fx-viewport">
      <div class="fx-device">
        <header class="fx-header">
          <div class="fx-brand">
            <svg viewBox="0 0 32 32" width="22" height="22" fill="none" stroke="currentColor" stroke-width="2.75" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
              <path d="M26.5 16A10.5 10.5 0 1 1 21 6.7" />
              <path d="M6.5 16h5l2.6-5.5 3.6 11 2.5-5.5h5.3" />
            </svg>
            <span>PulseFX</span>
          </div>
          <div class="fx-header-right">
            <span class={store.state.rateSource === 'fallback-stale' ? 'fx-pill fx-pill-warn' : 'fx-pill'}>
              {store.state.rateSource === 'live-nbu'
                ? isUk() ? 'НБУ' : 'NBU'
                : store.state.rateSource === 'fallback-stale'
                  ? isUk() ? 'Офлайн' : 'Offline'
                  : store.state.rateSource === 'manual'
                    ? isUk() ? 'Ручний' : 'Manual'
                    : isUk() ? 'Кеш' : 'Cache'}
            </span>
            <button
              type="button"
              class="fx-icon-btn"
              aria-label={isUk() ? 'Змінити тему' : 'Toggle theme'}
              onClick={() => store.toggleTheme()}
            >
              {store.themeMode() === 'dark' ? '☀' : '◐'}
            </button>
          </div>
        </header>

        <Show when={store.errorBanner()}>
          {(err) => (
            <div class="fx-toast fx-toast-err" role="alert">
              <span>{err()}</span>
              <button type="button" class="fx-toast-btn" onClick={() => store.retryLoad()}>
                {isUk() ? 'Ще раз' : 'Retry'}
              </button>
            </div>
          )}
        </Show>

        <Show when={store.toast()}>
          {(msg) => (
            <div class="fx-toast" role="status">
              <span>{msg()}</span>
              <button type="button" class="fx-toast-btn" onClick={() => store.setToast(null)}>
                OK
              </button>
            </div>
          )}
        </Show>

        <main class="fx-screen">
          <Errored
            fallback={(_err, reset) => (
              <div class="fx-empty" role="alert">
                <p>{isUk() ? 'Тимчасова помилка' : 'Temporary error'}</p>
                <button type="button" class="fx-btn-primary" onClick={reset}>
                  {isUk() ? 'Повторити' : 'Retry'}
                </button>
              </div>
            )}
          >
            <Loading
              fallback={
                <div class="fx-tab-pane" aria-busy="true">
                  <div class="fx-skel" style={{ height: '92px' }} />
                  <div class="fx-skel" style={{ height: '240px' }} />
                </div>
              }
            >
              <Switch>
                <Match when={store.activeTab() === 'rates'}>
                  <RatesTab
                    state={store.state}
                    onPickCurrency={store.openCalcFor}
                    onRefresh={store.refreshRates}
                  />
                </Match>
                <Match when={store.activeTab() === 'calc'}>
                  <CalculatorTab
                    from={store.calcFrom()}
                    to={store.calcTo()}
                    input={store.calcInput()}
                    converted={store.calcResult().converted}
                    unitRate={store.calcResult().unitRate}
                    spreadBps={store.state.user.fxSpreadBps}
                    locale={store.state.user.locale}
                    onChangeFrom={store.setCalcFrom}
                    onChangeTo={store.setCalcTo}
                    onChangeInput={store.setCalcInput}
                    onSwap={store.swapCurrencies}
                  />
                </Match>
                <Match when={store.activeTab() === 'history'}>
                  <HistoryTab
                    summary={store.historySummary()}
                    currency={store.historyCurrency()}
                    range={store.historyRange()}
                    locale={store.state.user.locale}
                    onChangeCurrency={store.setHistoryCurrency}
                    onChangeRange={store.setHistoryRange}
                    onRefresh={store.refreshRates}
                  />
                </Match>
                <Match when={store.activeTab() === 'system'}>
                  <SystemTab
                    info={store.systemInfo()}
                    locale={store.state.user.locale}
                    onRefresh={() => void store.loadSystemInfo()}
                  />
                </Match>
                <Match when={store.activeTab() === 'settings'}>
                  <SettingsTab
                    state={store.state}
                    onUpdate={store.updateSettings}
                    onRefresh={store.refreshRates}
                  />
                </Match>
              </Switch>
            </Loading>
          </Errored>
        </main>

        <nav class="fx-tabbar" aria-label="PulseFX tabs">
          <For each={tabItems()}>
            {(t) => (
              <button
                type="button"
                class="fx-tabbar-btn"
                data-active={store.activeTab() === t.id ? 'yes' : 'no'}
                onClick={() => store.setActiveTab(t.id)}
              >
                <TabIcon id={t.id} />
                <span>{t.label}</span>
              </button>
            )}
          </For>
        </nav>
      </div>
    </div>
  );
}
