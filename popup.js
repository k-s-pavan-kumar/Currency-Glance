/* ================================================================
   Currency Glance — popup.js
   Features: live rates · 7-day sparklines · delta vs yesterday
             · copy-on-click · persistent prefs · manual refresh
   ================================================================ */

/* ─── Currency Metadata ──────────────────────────────────────── */
const CURRENCIES = [
  { code: "INR", name: "Indian Rupee",      flag: "🇮🇳" },
  { code: "USD", name: "US Dollar",         flag: "🇺🇸" },
  { code: "EUR", name: "Euro",              flag: "🇪🇺" },
  { code: "GBP", name: "British Pound",     flag: "🇬🇧" },
  { code: "AED", name: "UAE Dirham",        flag: "🇦🇪" },
  { code: "JPY", name: "Japanese Yen",      flag: "🇯🇵" },
  { code: "CAD", name: "Canadian Dollar",   flag: "🇨🇦" },
  { code: "AUD", name: "Australian Dollar", flag: "🇦🇺" },
  { code: "CHF", name: "Swiss Franc",       flag: "🇨🇭" },
  { code: "SGD", name: "Singapore Dollar",  flag: "🇸🇬" },
  { code: "CNY", name: "Chinese Yuan",      flag: "🇨🇳" },
  { code: "SAR", name: "Saudi Riyal",       flag: "🇸🇦" },
];

/* ─── App State ──────────────────────────────────────────────── */
const state = {
  base:     "INR",
  amount:   1,
  enabled:  ["USD", "EUR", "GBP", "AED"],
  rates:    {},
  history:  {},   // { code: [oldest…newest] }
  rateDate: "",
  loading:  false,
  error:    null,
};

/* ─── localStorage Persistence ───────────────────────────────── */
function savePrefs() {
  try {
    localStorage.setItem("cg_base",    state.base);
    localStorage.setItem("cg_amount",  String(state.amount));
    localStorage.setItem("cg_enabled", JSON.stringify(state.enabled));
  } catch (_) {}
}

function loadPrefs() {
  try {
    const b = localStorage.getItem("cg_base");
    const a = localStorage.getItem("cg_amount");
    const e = localStorage.getItem("cg_enabled");
    if (b) state.base    = b;
    if (a) state.amount  = parseFloat(a) || 1;
    if (e) state.enabled = JSON.parse(e);
  } catch (_) {}
}

/* ─── API helpers ────────────────────────────────────────────── */
const API = "https://api.frankfurter.app";

function targetList(base) {
  return CURRENCIES.map(c => c.code).filter(c => c !== base).join(",");
}

async function fetchLatest(base, force = false) {
  const KEY = `cg_rates_${base}`;
  const TSK = `cg_ts_${base}`;
  const TTL = 10 * 60 * 1000; // 10 min

  if (!force) {
    try {
      const ts = parseInt(localStorage.getItem(TSK) || "0");
      if (Date.now() - ts < TTL) {
        const raw = localStorage.getItem(KEY);
        if (raw) return JSON.parse(raw);
      }
    } catch (_) {}
  }

  const res  = await fetch(`${API}/latest?from=${base}&to=${targetList(base)}`);
  if (!res.ok) throw new Error(`Network error ${res.status}`);
  const data = await res.json();
  const out  = { rates: data.rates, date: data.date };
  try {
    localStorage.setItem(KEY, JSON.stringify(out));
    localStorage.setItem(TSK, String(Date.now()));
  } catch (_) {}
  return out;
}

async function fetchHistory(base) {
  const KEY = `cg_hist_${base}`;
  const TSK = `cg_hts_${base}`;
  const TTL = 60 * 60 * 1000; // 1 hour

  try {
    const ts = parseInt(localStorage.getItem(TSK) || "0");
    if (Date.now() - ts < TTL) {
      const raw = localStorage.getItem(KEY);
      if (raw) return JSON.parse(raw);
    }
  } catch (_) {}

  const end   = new Date();
  const start = new Date();
  start.setDate(start.getDate() - 10);
  const fmt = d => d.toISOString().slice(0, 10);

  const res = await fetch(
    `${API}/${fmt(start)}..${fmt(end)}?from=${base}&to=${targetList(base)}`
  );
  if (!res.ok) return {};
  const data  = await res.json();
  const dates = Object.keys(data.rates || {}).sort();

  const hist = {};
  for (const cur of CURRENCIES) {
    if (cur.code === base) continue;
    hist[cur.code] = dates
      .map(d => data.rates[d]?.[cur.code])
      .filter(v => v !== undefined);
  }

  try {
    localStorage.setItem(KEY, JSON.stringify(hist));
    localStorage.setItem(TSK, String(Date.now()));
  } catch (_) {}
  return hist;
}

/* ─── Sparkline SVG builder ──────────────────────────────────── */
function sparkline(values, trend) {
  const W = 64, H = 30, P = 3;
  if (!values || values.length < 2) {
    return `<svg width="${W}" height="${H}" viewBox="0 0 ${W} ${H}"></svg>`;
  }

  const min = Math.min(...values);
  const max = Math.max(...values);
  const rng = max - min || 0.0001;

  const pts = values.map((v, i) => {
    const x = P + (i / (values.length - 1)) * (W - P * 2);
    const y = P + (1 - (v - min) / rng) * (H - P * 2);
    return [x, y];
  });

  const polyline = pts.map(p => p.join(",")).join(" ");
  const last     = pts[pts.length - 1];
  const color    = trend === "up" ? "#1a6b3c" : trend === "down" ? "#cc3333" : "#aaa";
  const uid      = Math.random().toString(36).slice(2, 8);

  // Build smooth fill area path
  const fillPath = `M${pts[0][0]},${H - P} ` +
    pts.map(p => `L${p[0]},${p[1]}`).join(" ") +
    ` L${pts[pts.length - 1][0]},${H - P} Z`;

  return `<svg width="${W}" height="${H}" viewBox="0 0 ${W} ${H}" xmlns="http://www.w3.org/2000/svg">
    <defs>
      <linearGradient id="g${uid}" x1="0" y1="0" x2="0" y2="1">
        <stop offset="0%"   stop-color="${color}" stop-opacity="0.20"/>
        <stop offset="100%" stop-color="${color}" stop-opacity="0.00"/>
      </linearGradient>
    </defs>
    <path d="${fillPath}" fill="url(#g${uid})"/>
    <polyline points="${polyline}"
      fill="none" stroke="${color}" stroke-width="1.6"
      stroke-linecap="round" stroke-linejoin="round"/>
    <circle cx="${last[0]}" cy="${last[1]}" r="2.2" fill="${color}"/>
  </svg>`;
}

/* ─── Formatting helpers ─────────────────────────────────────── */
function fmtNum(value, code) {
  if (value === null || isNaN(value)) return "—";
  const big = Math.abs(value) >= 1000;
  return new Intl.NumberFormat("en-IN", {
    minimumFractionDigits: 0,
    maximumFractionDigits: big ? 2 : 4,
  }).format(value);
}

function timeAgo(isoDate) {
  if (!isoDate) return "—";
  const diffH = Math.floor((Date.now() - new Date(isoDate)) / 3_600_000);
  if (diffH < 1)  return "rates: just now";
  if (diffH < 24) return `rates: ${diffH}h ago`;
  return `rates: ${isoDate}`;
}

/* ─── Render helpers ─────────────────────────────────────────── */
function renderBaseSelect() {
  const sel = document.getElementById("baseCurrency");
  sel.innerHTML = "";
  CURRENCIES.forEach(cur => {
    const opt = document.createElement("option");
    opt.value = cur.code;
    opt.textContent = `${cur.flag} ${cur.code}`;
    if (cur.code === state.base) opt.selected = true;
    sel.appendChild(opt);
  });
}

function renderToggles() {
  const wrap = document.getElementById("currencyToggles");
  wrap.innerHTML = "";
  CURRENCIES.forEach(cur => {
    if (cur.code === state.base) return;
    const btn = document.createElement("button");
    btn.className = "toggle-chip" + (state.enabled.includes(cur.code) ? " active" : "");
    btn.innerHTML = `<span class="flag">${cur.flag}</span><span class="code">${cur.code}</span>`;
    btn.title = cur.name;
    btn.addEventListener("click", () => {
      if (state.enabled.includes(cur.code)) {
        state.enabled = state.enabled.filter(c => c !== cur.code);
      } else {
        state.enabled.push(cur.code);
      }
      savePrefs();
      renderToggles();
      renderResults();
    });
    wrap.appendChild(btn);
  });
}

function renderResults() {
  const list = document.getElementById("resultsList");

  if (state.loading) {
    list.innerHTML = `<div class="loading"><span class="spinner"></span>Fetching live rates…</div>`;
    return;
  }
  if (state.error) {
    list.innerHTML = `<div class="error-msg">⚠ ${state.error}</div>`;
    return;
  }
  if (!state.enabled.length) {
    list.innerHTML = `<div class="empty-state">Select currencies above<br>to see conversions here.</div>`;
    return;
  }

  const amount = parseFloat(state.amount) || 0;
  list.innerHTML = "";

  state.enabled.forEach((code, i) => {
    const meta = CURRENCIES.find(c => c.code === code);
    if (!meta) return;
    const rate = state.rates[code];
    if (rate === undefined) return;

    const converted = amount * rate;
    const hist      = state.history[code] || [];
    const prev      = hist.length >= 2 ? hist[hist.length - 2] : null;
    const deltaRaw  = prev ? ((rate - prev) / prev) * 100 : null;
    const trend     = deltaRaw === null ? "flat"
                    : deltaRaw > 0.005  ? "up"
                    : deltaRaw < -0.005 ? "down"
                    : "flat";

    const deltaLabel = deltaRaw !== null
      ? (trend === "up"   ? `▲ ${Math.abs(deltaRaw).toFixed(2)}% vs yesterday`
       : trend === "down" ? `▼ ${Math.abs(deltaRaw).toFixed(2)}% vs yesterday`
       : `≈ flat vs yesterday`)
      : "";
    const deltaClass = trend === "up" ? "delta-up" : trend === "down" ? "delta-down" : "delta-flat";

    const card = document.createElement("div");
    card.className = "result-card";
    card.style.animationDelay = `${i * 40}ms`;
    card.setAttribute("title", "Click to copy");

    card.innerHTML = `
      <span class="result-flag">${meta.flag}</span>
      <div class="result-info">
        <span class="result-code">${code}</span>
        <span class="result-name">${meta.name}</span>
      </div>
      <div class="result-spark">${sparkline(hist, trend)}</div>
      <div class="result-right">
        <div class="result-amount">${fmtNum(converted, code)}</div>
        <div class="result-rate">1 ${state.base} = ${fmtNum(rate, code)}</div>
        ${deltaLabel ? `<div class="result-delta ${deltaClass}">${deltaLabel}</div>` : ""}
      </div>
      <div class="copy-badge">Copied!</div>
    `;

    /* copy on click */
    card.addEventListener("click", () => {
      const txt = `${fmtNum(converted, code)} ${code}`;
      try {
        navigator.clipboard.writeText(txt);
      } catch (_) {
        /* fallback for MV3 popups without focus */
        const ta = document.createElement("textarea");
        ta.value = txt;
        ta.style.cssText = "position:fixed;opacity:0";
        document.body.appendChild(ta);
        ta.select();
        document.execCommand("copy");
        ta.remove();
      }
      card.classList.add("copied");
      setTimeout(() => card.classList.remove("copied"), 1200);
    });

    list.appendChild(card);
  });
}

/* ─── Load pipeline ──────────────────────────────────────────── */
async function loadRates(force = false) {
  state.loading = true;
  state.error   = null;
  renderResults();

  try {
    const { rates, date } = await fetchLatest(state.base, force);
    state.rates    = rates;
    state.rateDate = date;
    document.getElementById("lastUpdated").textContent = timeAgo(date);
    document.getElementById("rateDate").textContent    = date;
  } catch (err) {
    state.error = "Could not load rates. Check connection.";
    state.loading = false;
    renderResults();
    return;
  }

  state.loading = false;
  renderResults();

  /* load history non-blocking, re-render when done */
  fetchHistory(state.base)
    .then(hist => { state.history = hist; renderResults(); })
    .catch(() => {});
}

/* ─── Boot ───────────────────────────────────────────────────── */
document.addEventListener("DOMContentLoaded", () => {
  loadPrefs();
  renderBaseSelect();
  renderToggles();

  const amountInput = document.getElementById("amountInput");
  amountInput.value = state.amount;

  /* base currency change */
  document.getElementById("baseCurrency").addEventListener("change", e => {
    state.base    = e.target.value;
    state.enabled = state.enabled.filter(c => c !== state.base);
    state.history = {};
    savePrefs();
    renderBaseSelect();
    renderToggles();
    loadRates();
  });

  /* amount change */
  amountInput.addEventListener("input", e => {
    state.amount = parseFloat(e.target.value) || 0;
    savePrefs();
    renderResults();
  });

  /* manual refresh */
  const refreshBtn = document.getElementById("refreshBtn");
  refreshBtn.addEventListener("click", () => {
    refreshBtn.style.transform = "rotate(360deg)";
    refreshBtn.style.transition = "transform 0.5s ease";
    setTimeout(() => {
      refreshBtn.style.transform = "";
      refreshBtn.style.transition = "";
    }, 500);
    loadRates(true);
  });

  loadRates();
});
