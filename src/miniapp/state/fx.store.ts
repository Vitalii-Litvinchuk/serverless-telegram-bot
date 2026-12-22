/**
 * @decision DR-006
 * @decision DR-010
 * SolidJS 2.0 reactive store for PulseFX mobile tabbed Mini App.
 * Zero mock history data; uses clean empty state when outside Telegram or offline.
 */
import '@nodelinq/core/bridge';
import { action, createMemo, createOptimisticStore, createSignal, refresh } from 'solid-js';
import { FX_CONFIG } from '../../config/fx.config.ts';
import type {
  CurrencyCode,
  ForeignCurrencyCode,
  FxStateDTO,
  FxSystemInfoDTO,
  FxTab,
  HistoryRange,
  LocaleCode,
  UpdateFxSettingsInput,
} from '../../contracts/fx.contract.ts';
import { ResultKind } from '../../contracts/result.contract.ts';
import { convertFxAmount } from '../../core/convert-fx-amount.atom.ts';
import { resolveEffectiveRates } from '../../core/resolve-effective-rates.atom.ts';
import { summarizeFxHistory } from '../../core/summarize-fx-history.atom.ts';
import { resultOk } from '../../shared/result-ok.ts';
import { callServerlessEndpoint, getTelegramWebAppContext } from '../../shell/webapp-serverless.adapter.ts';

export function currencyDisplayName(code: CurrencyCode, locale: LocaleCode): string {
  const uk: Readonly<Record<CurrencyCode, string>> = {
    UAH: 'Українська гривня',
    USD: 'Долар США',
    EUR: 'Євро',
    GBP: 'Фунт стерлінгів',
    PLN: 'Польський злотий',
  };
  const en: Readonly<Record<CurrencyCode, string>> = {
    UAH: 'Ukrainian Hryvnia',
    USD: 'US Dollar',
    EUR: 'Euro',
    GBP: 'British Pound',
    PLN: 'Polish Zloty',
  };
  return locale === 'uk' ? uk[code] : en[code];
}

function buildEmptyFxState(localeHint: LocaleCode): FxStateDTO {
  const nowSec = Math.floor(Date.now() / 1000);
  const rates = FX_CONFIG.fallbackRatesToUah;
  return {
    user: {
      id: 0,
      chatId: 0,
      locale: localeHint,
      fxSpreadBps: 0,
      customRates: {},
      dashboardMsgId: null,
      createdAt: nowSec,
    },
    nbuRatesToUah: rates,
    ratesToUah: rates,
    rateSourcesByCurrency: { UAH: 'cached', USD: 'cached', EUR: 'cached', GBP: 'cached', PLN: 'cached' },
    rateSource: 'cached',
    updatedAt: nowSec,
    history: [],
    changes24h: { USD: 0, EUR: 0, GBP: 0, PLN: 0 },
  };
}

function applyLocalEffective(state: FxStateDTO): FxStateDTO {
  const eff = resolveEffectiveRates({
    nbuRatesToUah: state.nbuRatesToUah,
    baseSource: state.rateSource,
    fxSpreadBps: state.user.fxSpreadBps,
    customRates: state.user.customRates,
  });
  if (eff.kind !== ResultKind.Ok) return state;
  return {
    ...state,
    ratesToUah: eff.value.ratesToUah,
    rateSourcesByCurrency: eff.value.sourcesByCurrency,
  };
}

export function createFxStore() {
  const tgCtx = getTelegramWebAppContext();
  let localState: FxStateDTO = buildEmptyFxState(tgCtx.localeHint);

  async function localFallback(name: string, body: Record<string, unknown>) {
    if (name === 'getFxState') return resultOk(localState);
    if (name === 'updateFxSettings') {
      const p = body as UpdateFxSettingsInput;
      const custom: Partial<Record<CurrencyCode, number>> = { ...localState.user.customRates };
      if (p.customRates != null) {
        for (const c of ['USD', 'EUR', 'GBP', 'PLN'] as const) {
          const val = p.customRates[c];
          if (val === null) delete custom[c];
          else if (typeof val === 'number' && Number.isFinite(val) && val > 0 && val <= FX_CONFIG.maxCustomRate) {
            custom[c] = val;
          }
        }
      }
      localState = applyLocalEffective({
        ...localState,
        user: {
          ...localState.user,
          ...(p.locale != null ? { locale: p.locale } : {}),
          ...(p.fxSpreadBps != null ? { fxSpreadBps: p.fxSpreadBps } : {}),
          customRates: custom,
        },
      });
      return resultOk(localState);
    }
    return resultOk(localState);
  }

  const [activeTab, setActiveTab] = createSignal<FxTab>('rates');
  const [calcFrom, setCalcFrom] = createSignal<CurrencyCode>('USD');
  const [calcTo, setCalcTo] = createSignal<CurrencyCode>('UAH');
  const [calcInput, setCalcInput] = createSignal('100');
  const [historyCurrency, setHistoryCurrency] = createSignal<ForeignCurrencyCode>('USD');
  const [historyRange, setHistoryRange] = createSignal<HistoryRange>('7d');
  const [themeMode, setThemeMode] = createSignal<'light' | 'dark'>(tgCtx.colorScheme);
  const [errorBanner, setErrorBanner] = createSignal<string | null>(null);
  const [toast, setToast] = createSignal<string | null>(null);
  const [systemInfo, setSystemInfo] = createSignal<FxSystemInfoDTO | null>(null);

  const [state] = createOptimisticStore<FxStateDTO>(
    async () => {
      const res = await callServerlessEndpoint<FxStateDTO>('getFxState', {}, (n, b) =>
        localFallback(n, b) as Promise<ReturnType<typeof resultOk<FxStateDTO>>>
      );
      if (res.kind !== ResultKind.Ok) {
        setErrorBanner(tgCtx.localeHint === 'uk' ? 'Не вдалося завантажити курси' : 'Failed to load rates');
        return localState;
      }
      setErrorBanner(null);
      localState = res.value;
      return res.value;
    },
    buildEmptyFxState(tgCtx.localeHint)
  );

  const calcResult = createMemo(() => {
    const parsed = Number(calcInput().replace(',', '.'));
    const safeAmt = Number.isFinite(parsed) && parsed >= 0 ? parsed : 0;
    const res = convertFxAmount({
      amount: safeAmt,
      from: calcFrom(),
      to: calcTo(),
      ratesToUah: state.ratesToUah,
    });
    return res.kind === ResultKind.Ok ? res.value : { converted: 0, unitRate: 0 };
  });

  const historySummary = createMemo(() => {
    const res = summarizeFxHistory({
      history: state.history.$.$,
      currency: historyCurrency(),
      range: historyRange(),
      nowSec: Math.floor(Date.now() / 1000),
    });
    return res.kind === ResultKind.Ok
      ? res.value
      : {
          currency: historyCurrency(),
          range: historyRange(),
          points: [],
          min: 0,
          max: 0,
          avg: 0,
          latest: 0,
          deltaAbs: 0,
          deltaPct: 0,
        };
  });

  const updateSettings = action(function* (patch: UpdateFxSettingsInput) {
    setErrorBanner(null);
    const res = (yield callServerlessEndpoint<FxStateDTO>(
      'updateFxSettings',
      patch as unknown as Record<string, unknown>,
      (n, b) => localFallback(n, b) as Promise<ReturnType<typeof resultOk<FxStateDTO>>>
    )) as Awaited<ReturnType<typeof callServerlessEndpoint<FxStateDTO>>>;
    if (res.kind !== ResultKind.Ok) {
      setErrorBanner(state.user.locale === 'uk' ? 'Помилка збереження' : 'Save failed');
      return;
    }
    localState = res.value;
    setToast(
      patch.forceRefreshFx === 'yes'
        ? state.user.locale === 'uk' ? 'Курси оновлено' : 'Rates refreshed'
        : state.user.locale === 'uk' ? 'Збережено' : 'Saved'
    );
    refresh(state);
  });

  async function loadSystemInfo() {
    const started = Date.now();
    const res = await callServerlessEndpoint<FxSystemInfoDTO>('getSystemInfo', {}, async () =>
      resultOk({
        measuredLatencyMs: Math.max(1, Date.now() - started),
        fetchedAt: Math.floor(Date.now() / 1000),
        storage: {
          usersCount: 0,
          historyCount: localState.history.length,
          dbSizeBytes: null,
          estimatedBytes: localState.history.length * 130,
          sizeMode: 'estimated',
          oldestAt: localState.history.length > 0 ? localState.history[0]!.recordedAt : null,
          newestAt: localState.history.length > 0 ? localState.history[localState.history.length - 1]!.recordedAt : null,
        },
        recentErrors: [],
        limits: {
          cpuLimitMs: 3000,
          moduleLimitBytes: 1048576,
          kvValueLimitBytes: 65536,
          fetchLimitMb: 30,
          hostCpuExposed: 'no',
          hostRamExposed: 'no',
        },
      })
    );
    if (res.kind === ResultKind.Ok) {
      setSystemInfo(res.value);
    } else {
      setErrorBanner(state.user.locale === 'uk' ? 'Не вдалося отримати дані системи' : 'Failed to load system info');
    }
  }

  return {
    state,
    activeTab,
    setActiveTab: (tab: FxTab) => {
      setActiveTab(tab);
      if (tab === 'system' && systemInfo() == null) {
        void loadSystemInfo();
      }
    },
    systemInfo,
    loadSystemInfo,
    calcFrom,
    setCalcFrom,
    calcTo,
    setCalcTo,
    calcInput,
    setCalcInput,
    calcResult,
    swapCurrencies: () => {
      const a = calcFrom();
      setCalcFrom(calcTo());
      setCalcTo(a);
    },
    openCalcFor: (cur: ForeignCurrencyCode) => {
      setCalcFrom(cur);
      setCalcTo('UAH');
      setActiveTab('calc');
    },
    historyCurrency,
    setHistoryCurrency,
    historyRange,
    setHistoryRange,
    historySummary,
    themeMode,
    toggleTheme: () => setThemeMode((m) => (m === 'dark' ? 'light' : 'dark')),
    errorBanner,
    toast,
    setToast,
    retryLoad: () => {
      setErrorBanner(null);
      refresh(state);
    },
    refreshRates: () => updateSettings({ forceRefreshFx: 'yes' }),
    updateSettings,
  };
}
