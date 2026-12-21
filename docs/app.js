import {
  createLedgerJsonExport,
  createLocaleRuleCatalog,
  createLocalGeoResolver,
  createLocationCaptureSession,
  createPrintLabelPayload,
  createPublicSharePayload,
  evaluateFixQuality,
  formatAllLocalityVariants,
  getBrowserGeolocation,
  parseLocaleRulesTsv,
} from "./dist/index.js";

const SYNTHETIC_SCENARIOS = [
  {
    id: "good-aoba",
    label: "良好3点（青葉市・青葉山近傍）",
    makeObs: (now) => [
      { lat: 35.0505, lon: 138.0502, accuracyM: 12, measuredAtMs: now - 5000, source: "synthetic" },
      { lat: 35.05052, lon: 138.05022, accuracyM: 8, measuredAtMs: now - 3000, source: "synthetic" },
      { lat: 35.05051, lon: 138.05024, accuracyM: 7, measuredAtMs: now - 1000, source: "synthetic" },
    ],
  },
  {
    id: "boundary-crossing",
    label: "境界横断 (lon 138.10)",
    makeObs: (now) => [
      { lat: 35.05, lon: 138.1, accuracyM: 18, measuredAtMs: now - 4000, source: "synthetic" },
      { lat: 35.05001, lon: 138.10001, accuracyM: 15, measuredAtMs: now - 2000, source: "synthetic" },
      { lat: 35.05002, lon: 138.1, accuracyM: 16, measuredAtMs: now - 500, source: "synthetic" },
    ],
  },
  {
    id: "boundary-overlap",
    label: "境界重なり（境区/青葉市）",
    makeObs: (now) => [
      { lat: 35.09, lon: 138.02, accuracyM: 9, measuredAtMs: now - 4000, source: "synthetic" },
      { lat: 35.09001, lon: 138.02001, accuracyM: 8, measuredAtMs: now - 2000, source: "synthetic" },
      { lat: 35.09002, lon: 138.02002, accuracyM: 10, measuredAtMs: now - 500, source: "synthetic" },
    ],
  },
  {
    id: "out-of-coverage",
    label: "境界の隙間（未収録）",
    makeObs: (now) => [
      { lat: 35.05, lon: 138.225, accuracyM: 10, measuredAtMs: now - 4000, source: "synthetic" },
      { lat: 35.05001, lon: 138.22501, accuracyM: 9, measuredAtMs: now - 2000, source: "synthetic" },
      { lat: 35.05002, lon: 138.22502, accuracyM: 11, measuredAtMs: now - 500, source: "synthetic" },
    ],
  },
  {
    id: "within-area",
    label: "自然区域内（霧尾根）",
    makeObs: (now) => [
      { lat: 35.03, lon: 138.03, accuracyM: 9, measuredAtMs: now - 4000, source: "synthetic" },
      { lat: 35.03001, lon: 138.03001, accuracyM: 8, measuredAtMs: now - 2000, source: "synthetic" },
      { lat: 35.03002, lon: 138.03002, accuracyM: 7, measuredAtMs: now - 500, source: "synthetic" },
    ],
  },
  {
    id: "low-accuracy",
    label: "低精度（45m）",
    makeObs: (now) => [
      { lat: 35.05, lon: 138.05, accuracyM: 45, measuredAtMs: now - 1500, source: "synthetic" },
    ],
  },
  {
    id: "stale",
    label: "古い位置（転記拒否）",
    makeObs: (now) => [
      { lat: 35.05, lon: 138.05, accuracyM: 5, measuredAtMs: now - 20_000, source: "synthetic" },
    ],
  },
  {
    id: "unstable",
    label: "移動中（ばらつき>30m）",
    makeObs: (now) => [
      { lat: 35.05, lon: 138.05, accuracyM: 8, measuredAtMs: now - 3000, source: "synthetic" },
      { lat: 35.0503, lon: 138.05, accuracyM: 8, measuredAtMs: now - 2000, source: "synthetic" },
      { lat: 35.0506, lon: 138.05, accuracyM: 8, measuredAtMs: now - 1000, source: "synthetic" },
    ],
  },
];

const FUJI_SAMPLE = {
  countryCode: "JP",
  countryName: "Japan",
  countryNameJa: "日本",
  admin1: "Shizuoka Pref.",
  admin1Ja: "静岡県",
  admin2: "",
  admin2Ja: "",
  featureType: "mountain",
  featureName: "Mount Fuji",
  featureNameJa: "富士山",
  registeredShortName: "Mt. Fuji",
  confirmedCardinal: "north",
  siteNote: "north trailhead",
  siteNoteJa: "北側登山口",
  verbatimText: "",
  confirmed: true,
  disambiguationRequired: false,
  source: {
    datasetId: "synthetic-notation-fixture-v0.1",
    dataVersion: "0.1.0-synthetic.1",
    recordId: "rec-notation-fuji",
  },
};

const qs = (id) => document.getElementById(id);

const ADDON_SAMPLES = {
  ca: {
    countryCode: "CA",
    countryName: "Canada",
    countryNameJa: "カナダ",
    admin1: "British Columbia",
    admin1Ja: "",
    admin2: "",
    admin2Ja: "",
    featureType: "mountain",
    featureName: "Mount Robson",
    featureNameJa: "",
    registeredShortName: "",
    confirmedCardinal: "",
    siteNote: "",
    siteNoteJa: "",
    verbatimText: "",
    confirmed: true,
    disambiguationRequired: false,
    source: { datasetId: "world-names-addon-v2-sample", dataVersion: "v2", recordId: "sample-ca" },
  },
  us: {
    countryCode: "US",
    countryName: "United States",
    countryNameJa: "アメリカ合衆国",
    admin1: "California",
    admin1Ja: "",
    admin2: "",
    admin2Ja: "",
    featureType: "locality",
    featureName: "Yosemite Valley",
    featureNameJa: "",
    registeredShortName: "",
    confirmedCardinal: "",
    siteNote: "",
    siteNoteJa: "",
    verbatimText: "",
    confirmed: true,
    disambiguationRequired: false,
    source: { datasetId: "world-names-addon-v2-sample", dataVersion: "v2", recordId: "sample-us" },
  },
  my: {
    countryCode: "MY",
    countryName: "Malaysia",
    countryNameJa: "マレーシア",
    admin1: "",
    admin1Ja: "",
    admin2: "",
    admin2Ja: "",
    featureType: "mountain",
    featureName: "Bukit Merah",
    featureNameJa: "",
    registeredShortName: "",
    confirmedCardinal: "",
    siteNote: "",
    siteNoteJa: "",
    verbatimText: "",
    confirmed: true,
    disambiguationRequired: false,
    source: { datasetId: "world-names-addon-v2-sample", dataVersion: "v2", recordId: "sample-my" },
  },
  vn: {
    countryCode: "VN",
    countryName: "Vietnam",
    countryNameJa: "ベトナム",
    admin1: "Huyện Kon Plông",
    admin1Ja: "",
    admin2: "",
    admin2Ja: "",
    featureType: "mountain",
    featureName: "Núi Langbiang",
    featureNameJa: "",
    registeredShortName: "",
    confirmedCardinal: "",
    siteNote: "",
    siteNoteJa: "",
    verbatimText: "",
    confirmed: true,
    disambiguationRequired: false,
    source: { datasetId: "world-names-addon-v2-sample", dataVersion: "v2", recordId: "sample-vn" },
  },
  dz: {
    countryCode: "DZ",
    countryName: "Algeria",
    countryNameJa: "アルジェリア",
    admin1: "",
    admin1Ja: "",
    admin2: "",
    admin2Ja: "",
    featureType: "mountain",
    featureName: "Djebel Chélia",
    featureNameJa: "",
    registeredShortName: "",
    confirmedCardinal: "",
    siteNote: "",
    siteNoteJa: "",
    verbatimText: "",
    confirmed: true,
    disambiguationRequired: false,
    source: { datasetId: "world-names-addon-v2-sample", dataVersion: "v2", recordId: "sample-dz" },
  },
};

let resolver = null;
let localeRuleCatalog = null;
let captureSession = null;
let currentMode = "synthetic";
let currentEvaluation = null;
let recordedMeasurement = null;
let currentResolveResult = null;
let selectedProfile = "standard";
let activeSource = { datasetId: "manual", dataVersion: "user", recordId: "manual-1" };

function clearEl(el) {
  while (el.firstChild) el.removeChild(el.firstChild);
}

function makeChip(text, isWarn = false) {
  const span = document.createElement("span");
  span.className = isWarn ? "chip chip-warn" : "chip";
  span.textContent = text;
  return span;
}

function statusBadgeClass(status) {
  if (status === "good" || status === "matched") return "badge badge-ok";
  if (status === "permission_denied" || status === "invalid" || status === "error") {
    return "badge badge-err";
  }
  if (status === "idle" || status === "stopped") return "badge badge-neutral";
  return "badge badge-warn";
}

function stopActiveCapture() {
  if (captureSession) {
    captureSession.stop();
  }
}

function setCaptureBadge(status) {
  const el = qs("capture-status-badge");
  el.textContent = status;
  el.className = statusBadgeClass(status);
}

function renderEvaluation(evalRes, captureStatusText) {
  currentEvaluation = evalRes;
  setCaptureBadge(captureStatusText ?? evalRes.status);
  qs("measurement-box").hidden = false;

  const evalStatusEl = qs("eval-status");
  evalStatusEl.textContent = evalRes.status;
  evalStatusEl.className = statusBadgeClass(evalRes.status);

  qs("eval-spread").textContent =
    evalRes.maxSpreadM !== null ? `最大ばらつき: ${evalRes.maxSpreadM.toFixed(1)} m` : "";

  const displayFix = evalRes.selectedMeasurement ?? evalRes.fallbackCandidate;
  qs("meas-time").textContent = displayFix ? displayFix.measuredAt : "（有効な観測なし）";
  qs("meas-accuracy").textContent = displayFix
    ? `±${displayFix.accuracyM} m（端末推定値）`
    : "-";
  qs("meas-coords").textContent = displayFix
    ? `${displayFix.lat}, ${displayFix.lon}`
    : "-";
  qs("meas-source").textContent = displayFix ? displayFix.source : "-";

  const warningsEl = qs("eval-warnings");
  clearEl(warningsEl);
  const allCodes = [...new Set([...evalRes.reasonCodes, ...evalRes.warnings])];
  if (allCodes.length === 0) {
    warningsEl.appendChild(makeChip("なし"));
  } else {
    for (const code of allCodes) {
      warningsEl.appendChild(makeChip(code, evalRes.status !== "good"));
    }
  }

  qs("btn-record-fix").hidden = evalRes.selectedMeasurement === null;
  qs("btn-record-weak").hidden =
    evalRes.selectedMeasurement !== null ||
    evalRes.fallbackCandidate === null ||
    evalRes.status === "stale" ||
    evalRes.status === "invalid";
}

function renderResolveResult(res) {
  currentResolveResult = res;
  const warnBox = qs("resolve-warnings");
  clearEl(warnBox);
  if (res.warnings.length === 0) {
    warnBox.appendChild(makeChip("警告なし"));
  } else {
    for (const w of res.warnings) {
      warnBox.appendChild(makeChip(w, true));
    }
  }

  const adminList = qs("admin-candidates");
  clearEl(adminList);
  if (res.adminCandidates.length === 0) {
    const empty = document.createElement("div");
    empty.className = "empty-msg";
    empty.textContent = "未収録（out_of_coverage）。最寄り自治体での穴埋めは行いません。";
    adminList.appendChild(empty);
  } else {
    for (const cand of res.adminCandidates) {
      const card = document.createElement("div");
      card.className = "candidate-card";

      const title = document.createElement("strong");
      title.textContent = `${cand.countryName} / ${cand.admin1} / ${cand.admin2}`;
      card.appendChild(title);

      const meta = document.createElement("div");
      meta.textContent = `根拠: ${cand.basis} ／ 境界距離: ${cand.distanceToBoundaryM.toFixed(1)} m ／ ID: ${cand.adminId}`;
      card.appendChild(meta);

      const chips = document.createElement("div");
      chips.className = "chip-list";
      for (const r of cand.reasonCodes) chips.appendChild(makeChip(r, cand.basis !== "within_area"));
      card.appendChild(chips);

      const btn = document.createElement("button");
      btn.type = "button";
      btn.className = "secondary small-btn";
      btn.textContent = "確認欄へ読み込む（まだ未確定）";
      btn.addEventListener("click", () => {
        qs("in-country-code").value = cand.countryCode;
        qs("in-country-name").value = cand.countryName;
        qs("in-country-ja").value = cand.countryNameJa;
        qs("in-admin1").value = cand.admin1;
        qs("in-admin1-ja").value = cand.admin1Ja;
        qs("in-admin2").value = cand.admin2;
        qs("in-admin2-ja").value = cand.admin2Ja;
        qs("in-confirmed").checked = false;
        activeSource = cand.source;
        refreshOutputs();
      });
      card.appendChild(btn);
      adminList.appendChild(card);
    }
  }

  const natList = qs("natural-candidates");
  clearEl(natList);
  if (res.naturalCandidates.length === 0) {
    const empty = document.createElement("div");
    empty.className = "empty-msg";
    empty.textContent = "近傍・区域内の自然地名候補はありません。";
    natList.appendChild(empty);
  } else {
    for (const cand of res.naturalCandidates) {
      const card = document.createElement("div");
      card.className = "candidate-card";

      const title = document.createElement("strong");
      title.textContent = `${cand.name}${cand.nameJa ? ` (${cand.nameJa})` : ""} [${cand.featureType}]`;
      card.appendChild(title);

      const meta = document.createElement("div");
      meta.textContent = `根拠: ${cand.basis} ／ 距離: ${cand.distanceM} m ／ ID: ${cand.placeId}`;
      card.appendChild(meta);

      const chips = document.createElement("div");
      chips.className = "chip-list";
      for (const r of cand.reasonCodes) chips.appendChild(makeChip(r, cand.basis !== "within_area"));
      card.appendChild(chips);

      const btn = document.createElement("button");
      btn.type = "button";
      btn.className = "secondary small-btn";
      btn.textContent = "確認欄へ読み込む（まだ未確定）";
      btn.addEventListener("click", () => {
        qs("in-feature-name").value = cand.name;
        qs("in-feature-ja").value = cand.nameJa ?? "";
        qs("in-short-name").value = cand.registeredShortName ?? "";
        qs("in-feature-type").value = cand.featureType;
        qs("in-disambig").checked = cand.reasonCodes.includes("duplicate_feature_name");
        qs("in-confirmed").checked = false;
        activeSource = cand.source;
        refreshOutputs();
      });
      card.appendChild(btn);
      natList.appendChild(card);
    }
  }

  refreshOutputs();
}

function readConfirmedRecord() {
  const cardinalVal = qs("in-cardinal").value;
  const verbatimRaw = qs("in-verbatim").value;
  const disambig = qs("in-disambig").checked;
  return {
    confirmed: qs("in-confirmed").checked,
    countryCode: qs("in-country-code").value.trim() || "JP",
    countryName: qs("in-country-name").value.trim() || "Japan",
    countryNameJa: qs("in-country-ja").value.trim() || undefined,
    admin1: qs("in-admin1").value.trim() || undefined,
    admin1Ja: qs("in-admin1-ja").value.trim() || undefined,
    admin2: qs("in-admin2").value.trim() || undefined,
    admin2Ja: qs("in-admin2-ja").value.trim() || undefined,
    featureType: qs("in-feature-type").value,
    featureName: qs("in-feature-name").value.trim() || undefined,
    featureNameJa: qs("in-feature-ja").value.trim() || undefined,
    registeredShortName: qs("in-short-name").value.trim() || undefined,
    confirmedCardinal: cardinalVal ? cardinalVal : undefined,
    siteNote: qs("in-site-note").value.trim() || undefined,
    siteNoteJa: qs("in-site-note-ja").value.trim() || undefined,
    // Preserve exact whitespace when user entered verbatim text; omit when empty
    verbatimText: verbatimRaw.length > 0 ? verbatimRaw : undefined,
    disambiguationRequired: disambig,
    disambiguatingAdminKeys: disambig ? ["admin1", "admin2"] : undefined,
    source: activeSource,
  };
}

function refreshOutputs() {
  const record = readConfirmedRecord();
  const maxGraphemesRaw = qs("opt-max-graphemes").value.trim();
  const maxGraphemes =
    maxGraphemesRaw.length > 0 && Number.isInteger(Number(maxGraphemesRaw)) && Number(maxGraphemesRaw) > 0
      ? Number(maxGraphemesRaw)
      : undefined;

  const enabledLocalePolicies = [];
  if (qs("opt-policy-print").checked) enabledLocalePolicies.push("print_opt_in");
  if (qs("opt-policy-postal").checked) enabledLocalePolicies.push("postal_opt_in");
  if (qs("opt-policy-topo").checked) enabledLocalePolicies.push("topographic_style_review");

  const formatOpts = {
    language: qs("opt-lang").value,
    omitCountryForDomestic: qs("opt-omit-country").checked,
    maxGraphemes,
    localeRuleCatalog: localeRuleCatalog ?? undefined,
    enabledLocalePolicies,
  };

  const variants = formatAllLocalityVariants(record, formatOpts);

  const grid = qs("variants-grid");
  clearEl(grid);

  const profiles = [
    ["detailed", "詳細（detailed）"],
    ["standard", "標準（standard）"],
    ["compact", "短縮（compact）"],
  ];

  for (const [key, label] of profiles) {
    const res = variants[key];
    const card = document.createElement("article");
    card.className = selectedProfile === key ? "variant-card selected" : "variant-card";

    const head = document.createElement("div");
    head.className = "panel-head";
    const title = document.createElement("strong");
    title.textContent = label;
    const fitBadge = document.createElement("span");
    fitBadge.textContent = res.fit;
    fitBadge.className =
      res.fit === "fits"
        ? "badge badge-ok"
        : res.fit === "over_budget"
          ? "badge badge-err"
          : "badge badge-neutral";
    head.appendChild(title);
    head.appendChild(fitBadge);
    card.appendChild(head);

    const pre = document.createElement("pre");
    pre.className = "variant-text";
    pre.textContent = res.text;
    card.appendChild(pre);

    const meta = document.createElement("div");
    meta.className = "helper";
    meta.textContent = `表示文字数: ${res.graphemeCount} ／ 印刷確定可: ${res.printReady ? "はい" : "いいえ（未確認または制約未達）"}`;
    card.appendChild(meta);

    if (res.changes.length > 0) {
      const ul = document.createElement("ul");
      ul.className = "change-list";
      for (const ch of res.changes) {
        const li = document.createElement("li");
        li.textContent = `[${ch.ruleId}] ${ch.field}: "${ch.from}" → "${ch.to || "(省略)"}"`;
        ul.appendChild(li);
      }
      card.appendChild(ul);
    }

    if (res.warnings.length > 0) {
      const wList = document.createElement("div");
      wList.className = "chip-list";
      for (const w of res.warnings) wList.appendChild(makeChip(w, true));
      card.appendChild(wList);
    }

    const selectBtn = document.createElement("button");
    selectBtn.type = "button";
    selectBtn.className = selectedProfile === key ? "primary small-btn" : "secondary small-btn";
    selectBtn.textContent = selectedProfile === key ? "選択中" : "この版を選択";
    selectBtn.addEventListener("click", () => {
      selectedProfile = key;
      refreshOutputs();
    });
    card.appendChild(selectBtn);

    grid.appendChild(card);
  }

  const chosen = variants[selectedProfile];
  const sharePayload = createPublicSharePayload(record, chosen, {
    hideNaturalFeature: qs("share-hide-feature").checked,
    hideSiteNote: qs("share-hide-note").checked,
    formatOptions: formatOpts,
  });
  qs("out-share-preview").textContent = sharePayload.text;

  const ledgerPayload = createLedgerJsonExport(
    {
      measurement: recordedMeasurement,
      placeCandidates: currentResolveResult,
      confirmedLocality: record,
      labelVariants: variants,
    },
    { includeCoordinates: qs("export-include-coords").checked },
  );
  qs("out-json-preview").textContent = JSON.stringify(ledgerPayload, null, 2);

  qs("btn-copy-print").onclick = async () => {
    const printPayload = createPrintLabelPayload(record, chosen);
    try {
      await navigator.clipboard.writeText(printPayload.text);
      qs("copy-feedback").textContent = `コピーしました（座標なし）: ${printPayload.text}`;
    } catch {
      qs("copy-feedback").textContent = `コピー失敗（上の文字列を手動コピーしてください）`;
    }
  };

  qs("btn-copy-json").onclick = async () => {
    try {
      await navigator.clipboard.writeText(qs("out-json-preview").textContent);
      qs("copy-feedback").textContent = "JSONをコピーしました";
    } catch {
      qs("copy-feedback").textContent = "JSONコピーに失敗しました";
    }
  };
}

function applySampleRecord(sample) {
  qs("in-country-code").value = sample.countryCode;
  qs("in-country-name").value = sample.countryName;
  qs("in-country-ja").value = sample.countryNameJa;
  qs("in-admin1").value = sample.admin1;
  qs("in-admin1-ja").value = sample.admin1Ja;
  qs("in-admin2").value = sample.admin2;
  qs("in-admin2-ja").value = sample.admin2Ja;
  qs("in-feature-type").value = sample.featureType;
  qs("in-feature-name").value = sample.featureName;
  qs("in-feature-ja").value = sample.featureNameJa;
  qs("in-short-name").value = sample.registeredShortName;
  qs("in-cardinal").value = sample.confirmedCardinal;
  qs("in-site-note").value = sample.siteNote;
  qs("in-site-note-ja").value = sample.siteNoteJa;
  qs("in-verbatim").value = sample.verbatimText;
  qs("in-confirmed").checked = sample.confirmed;
  qs("in-disambig").checked = sample.disambiguationRequired;
  activeSource = sample.source;
  refreshOutputs();
}

function loadFujiSample() {
  applySampleRecord(FUJI_SAMPLE);
}

function initScenarios() {
  const container = qs("synthetic-scenarios");
  for (const sc of SYNTHETIC_SCENARIOS) {
    const btn = document.createElement("button");
    btn.type = "button";
    btn.className = "scenario-btn";
    btn.textContent = sc.label;
    btn.addEventListener("click", () => {
      if (currentMode !== "synthetic") return;
      const now = Date.now();
      renderEvaluation(evaluateFixQuality(sc.makeObs(now), now));
    });
    container.appendChild(btn);
  }
}

function startCapture() {
  if (currentMode === "synthetic") {
    const now = Date.now();
    renderEvaluation(evaluateFixQuality(SYNTHETIC_SCENARIOS[0].makeObs(now), now));
    return;
  }

  captureSession = createLocationCaptureSession({
    geolocation: getBrowserGeolocation(),
    clock: {
      now: () => Date.now(),
      setTimeout: (cb, ms) => window.setTimeout(cb, ms),
      clearTimeout: (handle) => window.clearTimeout(handle),
    },
    onChange: (state) => {
      renderEvaluation(state.evaluation, state.status);
    },
  });
  captureSession.start();
}

function bindEvents() {
  for (const radio of document.querySelectorAll('input[name="capture-mode"]')) {
    radio.addEventListener("change", (ev) => {
      stopActiveCapture();
      currentMode = ev.target.value;
      const isSyn = currentMode === "synthetic";
      qs("synthetic-scenarios").hidden = !isSyn;
      qs("mode-note").textContent = isSyn
        ? "架空測位モードでは、下のシナリオボタンで測位品質と境界照合を安全に試せます。"
        : "実測位モード: セキュアコンテキスト（HTTPS または localhost）と本人の許可が必要です。測位中のみ監視し、画面離脱で停止します。";
    });
  }

  qs("btn-measure").addEventListener("click", startCapture);
  qs("btn-remeasure").addEventListener("click", startCapture);
  qs("btn-stop").addEventListener("click", stopActiveCapture);
  qs("btn-manual").addEventListener("click", () => {
    stopActiveCapture();
    recordedMeasurement = null;
    currentResolveResult = null;
    activeSource = { datasetId: "manual", dataVersion: "user", recordId: "manual-1" };
    qs("in-confirmed").checked = false;
    qs("in-feature-name").focus();
    refreshOutputs();
  });

  qs("btn-record-fix").addEventListener("click", () => {
    if (!currentEvaluation?.selectedMeasurement || !resolver) return;
    recordedMeasurement = currentEvaluation.selectedMeasurement;
    renderResolveResult(resolver.resolve(recordedMeasurement));
  });

  qs("btn-record-weak").addEventListener("click", () => {
    if (!currentEvaluation?.fallbackCandidate || !resolver) return;
    recordedMeasurement = currentEvaluation.fallbackCandidate;
    renderResolveResult(resolver.resolve(recordedMeasurement));
  });

  qs("btn-load-fuji").addEventListener("click", loadFujiSample);
  qs("btn-load-ca").addEventListener("click", () => applySampleRecord(ADDON_SAMPLES.ca));
  qs("btn-load-us").addEventListener("click", () => applySampleRecord(ADDON_SAMPLES.us));
  qs("btn-load-my").addEventListener("click", () => applySampleRecord(ADDON_SAMPLES.my));
  qs("btn-load-vn").addEventListener("click", () => applySampleRecord(ADDON_SAMPLES.vn));
  qs("btn-load-dz").addEventListener("click", () => applySampleRecord(ADDON_SAMPLES.dz));

  const formInputs = [
    "in-country-code",
    "in-country-name",
    "in-country-ja",
    "in-admin1",
    "in-admin1-ja",
    "in-admin2",
    "in-admin2-ja",
    "in-feature-type",
    "in-feature-name",
    "in-feature-ja",
    "in-short-name",
    "in-cardinal",
    "in-site-note",
    "in-site-note-ja",
    "in-verbatim",
    "in-confirmed",
    "in-disambig",
    "opt-lang",
    "opt-omit-country",
    "opt-max-graphemes",
    "opt-policy-print",
    "opt-policy-postal",
    "opt-policy-topo",
    "share-hide-feature",
    "share-hide-note",
    "export-include-coords",
  ];
  for (const id of formInputs) {
    qs(id).addEventListener("input", refreshOutputs);
    qs(id).addEventListener("change", refreshOutputs);
  }

  // Never track in background
  window.addEventListener("pagehide", stopActiveCapture);
  document.addEventListener("visibilitychange", () => {
    if (document.hidden) stopActiveCapture();
  });
}

async function bootstrap() {
  initScenarios();
  bindEvents();
  loadFujiSample();

  try {
    const [geoRes, rulesRes, countsRes] = await Promise.all([
      fetch("./fixtures/synthetic-geo-dataset.json"),
      fetch("./data-packages/specimen-locale-rules-data/locale-rules-addon.tsv"),
      fetch("./data-packages/specimen-natural-places-data/natural-counts.json"),
    ]);
    if (!geoRes.ok) throw new Error(`HTTP ${geoRes.status}`);
    const dataset = await geoRes.json();
    resolver = createLocalGeoResolver(dataset);

    let addonSummary = "追加パック未読込";
    if (rulesRes.ok) {
      const rulesText = await rulesRes.text();
      localeRuleCatalog = createLocaleRuleCatalog(parseLocaleRulesTsv(rulesText));
      addonSummary = `国別ルール ${localeRuleCatalog.rules.length} 行（9か国・地域）読込済み`;
    }
    if (countsRes.ok) {
      const counts = await countsRes.json();
      addonSummary += ` ／ 自然地名追加索引 ${counts.new_place_rows.toLocaleString("en-US")} 件（${counts.distinct_upstream_code_values} 国・地域コード）※Node.js ローダーから参照可`;
    }
    qs("addon-stats").textContent = addonSummary;
    refreshOutputs();

    // Expose read-only handle for automated parity verification
    Object.defineProperty(window, "__FIELD_LABEL_DEMO__", {
      value: Object.freeze({
        dataVersion: dataset.manifest.dataVersion,
        resolve: (m, opts) => resolver.resolve(m, opts),
        formatAll: (rec, opts) => formatAllLocalityVariants(rec, opts),
      }),
      writable: false,
      configurable: false,
    });
  } catch (err) {
    qs("mode-note").textContent = `ローカル辞書初期化エラー: ${err instanceof Error ? err.message : String(err)}`;
  }
}

bootstrap();
