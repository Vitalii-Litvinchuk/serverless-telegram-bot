/**
 * @decision DR-010
 * Mobile-first Tab 2: Ergonomic Currency Calculator with built-in 4x3 numpad (52px keys).
 */
import { For } from 'solid-js';
import { ALL_CURRENCIES } from '../../config/fx.config.ts';
import type { CurrencyCode, LocaleCode } from '../../contracts/fx.contract.ts';

interface CalculatorTabProps {
  readonly from: CurrencyCode;
  readonly to: CurrencyCode;
  readonly input: string;
  readonly converted: number;
  readonly unitRate: number;
  readonly spreadBps: number;
  readonly locale: LocaleCode;
  readonly onChangeFrom: (cur: CurrencyCode) => void;
  readonly onChangeTo: (cur: CurrencyCode) => void;
  readonly onChangeInput: (val: string) => void;
  readonly onSwap: () => void;
}

function formatNumber(n: number): string {
  return n.toLocaleString('uk-UA', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
}

function appendDigit(current: string, key: string): string {
  if (key === 'C') return '0';
  if (key === '⌫') {
    const next = current.length <= 1 ? '0' : current.substring(0, current.length - 1);
    return next.length === 0 ? '0' : next;
  }
  if (key === '.') {
    return current.includes('.') ? current : `${current}.`;
  }
  if (current === '0') return key;
  const dotIdx = current.indexOf('.');
  if (dotIdx !== -1 && current.length - dotIdx > 2) return current;
  if (current.length >= 10) return current;
  return `${current}${key}`;
}

export function CalculatorTab(props: CalculatorTabProps) {
  const isUk = () => props.locale === 'uk';
  const keys = ['7', '8', '9', '4', '5', '6', '1', '2', '3', '.', '0', '⌫'];
  const quickAmounts = ['100', '500', '1000', '5000'];

  return (
    <div class="fx-tab-pane fx-calc-pane">
      <div class="fx-calc-display">
        <div class="fx-calc-row">
          <select
            class="fx-cur-select"
            aria-label={isUk() ? 'З валюти' : 'From currency'}
            value={props.from}
            onChange={(e) => props.onChangeFrom(e.currentTarget.value as CurrencyCode)}
          >
            <For each={ALL_CURRENCIES}>
              {(c) => <option value={c}>{c}</option>}
            </For>
          </select>
          <div class="fx-calc-input fx-nums">{props.input}</div>
        </div>

        <div class="fx-swap-divider">
          <button
            type="button"
            class="fx-swap-btn"
            aria-label={isUk() ? 'Поміняти місцями' : 'Swap currencies'}
            onClick={() => props.onSwap()}
          >
            ⇅
          </button>
          <span class="fx-meta fx-nums">
            1 {props.from} = {props.unitRate.toFixed(4)} {props.to}
            {props.spreadBps > 0 ? ` · +${(props.spreadBps / 100).toFixed(1)}%` : ''}
          </span>
        </div>

        <div class="fx-calc-row">
          <select
            class="fx-cur-select"
            aria-label={isUk() ? 'У валюту' : 'To currency'}
            value={props.to}
            onChange={(e) => props.onChangeTo(e.currentTarget.value as CurrencyCode)}
          >
            <For each={ALL_CURRENCIES}>
              {(c) => <option value={c}>{c}</option>}
            </For>
          </select>
          <div class="fx-calc-result fx-nums">
            {formatNumber(props.converted)} {props.to === 'UAH' ? '₴' : props.to}
          </div>
        </div>
      </div>

      <div class="fx-quick-chips">
        <For each={quickAmounts}>
          {(amt) => (
            <button
              type="button"
              class="fx-chip"
              data-active={props.input === amt ? 'yes' : 'no'}
              onClick={() => props.onChangeInput(amt)}
            >
              {amt}
            </button>
          )}
        </For>
        <button type="button" class="fx-chip" onClick={() => props.onChangeInput('0')}>
          C
        </button>
      </div>

      <div class="fx-numpad" role="group" aria-label={isUk() ? 'Цифрова клавіатура' : 'Numeric keypad'}>
        <For each={keys}>
          {(k) => (
            <button
              type="button"
              class="fx-key fx-nums"
              onClick={() => props.onChangeInput(appendDigit(props.input, k))}
            >
              {k}
            </button>
          )}
        </For>
      </div>
    </div>
  );
}
