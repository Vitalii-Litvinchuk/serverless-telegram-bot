/**
 * @decision DR-010
 * Mobile-first Tab 4: iOS-grouped Settings (bank spread, manual override, language, sync info).
 */
import { For, createSignal } from 'solid-js';
import { FOREIGN_CURRENCIES } from '../../config/fx.config.ts';
import type { CurrencyCode, ForeignCurrencyCode, FxStateDTO, LocaleCode, UpdateFxSettingsInput } from '../../contracts/fx.contract.ts';

interface SettingsTabProps {
  readonly state: FxStateDTO;
  readonly onUpdate: (patch: UpdateFxSettingsInput) => void;
  readonly onRefresh: () => void;
}

export function SettingsTab(props: SettingsTabProps) {
  const [overrideCur, setOverrideCur] = createSignal<ForeignCurrencyCode>('USD');
  const [overrideVal, setOverrideVal] = createSignal('');
  const isUk = () => props.state.user.locale === 'uk';
  const spreads = [0, 100, 150, 200, 300];

  return (
    <div class="fx-tab-pane">
      <div class="fx-group">
        <div class="fx-group-head">
          <span class="fx-kicker">{isUk() ? 'Банківський спред / комісія' : 'Bank card spread / fee'}</span>
          <span class="fx-meta fx-nums">{(props.state.user.fxSpreadBps / 100).toFixed(2)}%</span>
        </div>
        <div class="fx-pad">
          <div class="fx-chip-row" style={{ 'margin-bottom': '8px' }}>
            <For each={spreads}>
              {(bps) => (
                <button
                  type="button"
                  class="fx-chip"
                  data-active={props.state.user.fxSpreadBps === bps ? 'yes' : 'no'}
                  onClick={() => props.onUpdate({ fxSpreadBps: bps })}
                >
                  {(bps / 100).toFixed(bps % 100 === 0 ? 0 : 1)}%
                </button>
              )}
            </For>
          </div>
          <div class="fx-meta fx-nums">
            USD: {props.state.nbuRatesToUah.USD.toFixed(2)} → <strong>{props.state.ratesToUah.USD.toFixed(2)} ₴</strong>
          </div>
        </div>
      </div>

      <div class="fx-group">
        <div class="fx-group-head">
          <span class="fx-kicker">{isUk() ? 'Ручний курс (override)' : 'Manual rate override'}</span>
        </div>
        <div class="fx-pad fx-override-row">
          <select
            class="fx-input-sel"
            value={overrideCur()}
            onChange={(e) => setOverrideCur(e.currentTarget.value as ForeignCurrencyCode)}
          >
            <For each={FOREIGN_CURRENCIES}>
              {(c) => <option value={c}>{c}</option>}
            </For>
          </select>
          <input
            class="fx-input fx-nums"
            type="text"
            inputmode="decimal"
            placeholder="42.10"
            value={overrideVal()}
            onInput={(e) => setOverrideVal(e.currentTarget.value)}
          />
          <button
            type="button"
            class="fx-btn-sm fx-btn-accent"
            onClick={() => {
              const v = Number(overrideVal().replace(',', '.'));
              if (!Number.isFinite(v) || v <= 0 || v > 10000) return;
              props.onUpdate({ customRates: { [overrideCur() as CurrencyCode]: v } });
              setOverrideVal('');
            }}
          >
            OK
          </button>
          <button
            type="button"
            class="fx-btn-sm"
            onClick={() => props.onUpdate({ customRates: { [overrideCur() as CurrencyCode]: null } })}
          >
            {isUk() ? 'Скинути' : 'Reset'}
          </button>
        </div>
      </div>

      <div class="fx-group">
        <div class="fx-group-head">
          <span class="fx-kicker">{isUk() ? 'Мова інтерфейсу' : 'Language'}</span>
        </div>
        <div class="fx-pad fx-seg" style={{ margin: '0' }}>
          <button
            type="button"
            class="fx-seg-btn"
            data-active={props.state.user.locale === 'uk' ? 'yes' : 'no'}
            onClick={() => props.onUpdate({ locale: 'uk' as LocaleCode })}
          >
            Українська
          </button>
          <button
            type="button"
            class="fx-seg-btn"
            data-active={props.state.user.locale === 'en' ? 'yes' : 'no'}
            onClick={() => props.onUpdate({ locale: 'en' as LocaleCode })}
          >
            English
          </button>
        </div>
      </div>

      <div class="fx-actions-row">
        <button type="button" class="fx-btn-primary" onClick={() => props.onRefresh()}>
          {isUk() ? 'Оновити курси НБУ зараз' : 'Refresh NBU Rates Now'}
        </button>
      </div>
      <p class="fx-hint">
        {isUk()
          ? 'Історія зберігається погодинно за 30 діб (~94 КБ) та згортається до 1 денного запису/день (~47 КБ/рік).'
          : 'History stores hourly snapshots for 30d (~94 KB), rolling older data to 1 daily close (~47 KB/yr).'}
      </p>
    </div>
  );
}
