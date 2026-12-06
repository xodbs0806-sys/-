/* ==========================================================================
   한국과 세계의 청년 고용 탐색 AI 대시보드 - 프론트엔드 컨트롤러 (Phase 3)
   엔진: Apache ECharts 5 + 로컬 GeoJSON (/static/geo/world.json)
   ========================================================================== */

(function () {
  "use strict";

  // 전역 활성 국가 상태 (Phase 4 AI 챗봇 컨텍스트 연동용 불변 규격)
  window.ACTIVE_COUNTRY_ISO = "KOR";

  const METRIC_META = {
    employment: {
      label: "청년 고용률 (%)",
      shortLabel: "청년 고용률",
      unit: "%",
      colors: ["#dbeafe", "#93c5fd", "#3b82f6", "#1d4ed8", "#1e3a8a"],
      format: (v) => `${Number(v).toFixed(1)}%`,
    },
    wage_nominal: {
      label: "전 연령 명목 평균 연봉 (USD)",
      shortLabel: "전 연령 명목 평균 임금",
      unit: "USD",
      colors: ["#e0f2fe", "#7dd3fc", "#0284c7", "#0369a1", "#0c4a6e"],
      format: (v) => `$${Math.round(Number(v)).toLocaleString()}`,
    },
    wage_ppp: {
      label: "전 연령 물가보정(PPP) 실질 연봉 (USD)",
      shortLabel: "전 연령 물가보정(PPP) 임금",
      unit: "USD PPP",
      colors: ["#ccfbf1", "#5eead4", "#0d9488", "#0f766e", "#134e4a"],
      format: (v) => `$${Math.round(Number(v)).toLocaleString()}`,
    },
  };

  const METRIC_TO_SORT_COL = {
    employment: "youth_employment_rate",
    wage_nominal: "avg_wage_nominal_usd",
    wage_ppp: "avg_wage_ppp_usd",
  };

  const SORT_COL_META = {
    youth_employment_rate: { label: "청년 고용률 (%)", defaultDir: "desc" },
    youth_unemployment_rate: { label: "청년 실업률 (%)", defaultDir: "asc" },
    avg_wage_nominal_usd: { label: "전 연령 명목 평균 연봉 (USD)", defaultDir: "desc" },
    avg_wage_ppp_usd: { label: "전 연령 PPP 실질 연봉 (USD PPP)", defaultDir: "desc" },
  };

  const DEFAULT_MAP_ZOOM = 1.18;
  const DEFAULT_MAP_CENTER = [16, 22];
  const REGION_FILTER_SPECS = [
    { key: "all", label: "전체", defaultCount: 43, subRegions: null, center: [...DEFAULT_MAP_CENTER], zoom: DEFAULT_MAP_ZOOM },
    { key: "asia", label: "아시아", defaultCount: 6, subRegions: new Set(["동아시아", "동남아시아"]), center: [115, 19], zoom: 2.08 },
    { key: "europe", label: "유럽", defaultCount: 26, subRegions: new Set(["서유럽", "북유럽", "남유럽", "동유럽"]), center: [10, 53], zoom: 3.35 },
    { key: "north_america", label: "북미", defaultCount: 2, subRegions: new Set(["북미"]), center: [-101, 49], zoom: 2.25 },
    { key: "latin_america", label: "중남미", defaultCount: 4, subRegions: new Set(["중남미"]), center: [-83, -11], zoom: 1.82 },
    { key: "oceania", label: "오세아니아", defaultCount: 2, subRegions: new Set(["오세아니아"]), center: [152, -32], zoom: 3.0 },
    { key: "middle_east", label: "중동", defaultCount: 3, subRegions: new Set(["중동", "서아시아"]), center: [42, 31], zoom: 3.8 },
  ];
  const REGION_SPEC_MAP = Object.fromEntries(REGION_FILTER_SPECS.map((r) => [r.key, r]));
  const LARGE_AREA_ISOS = new Set(["USA", "CAN", "AUS", "CHN"]);
  const MEDIUM_LARGE_ISOS = new Set([
    "MEX", "COL", "CHL", "TUR", "IDN", "FRA", "ESP", "SWE",
    "NOR", "FIN", "JPN", "NZL", "POL", "ITA", "GBR", "DEU",
  ]);
  const MICRO_STATE_ISOS = new Set(["SGP", "LUX"]);

  function getCountryTargetZoom(isoCode) {
    const iso = String(isoCode || "").toUpperCase();
    if (MICRO_STATE_ISOS.has(iso)) return 6.8;
    if (LARGE_AREA_ISOS.has(iso)) return 2.65;
    if (MEDIUM_LARGE_ISOS.has(iso)) return 3.7;
    if (iso === "KOR") return 5.0;
    return 4.6;
  }

  const state = {
    currentMetric: "employment",
    currentWageBasis: "nominal", // 'nominal' | 'ppp'
    overviewCountries: [],
    oecdAverage: null,
    korBaseline: null,
    detailSourceExpanded: false,
    echartsNameToIso: {},
    activeDetail: null,
    selectedJobGroupId: null,
    worldMapReady: false,
    mapZoom: DEFAULT_MAP_ZOOM,
    mapCenter: [...DEFAULT_MAP_CENTER],
    regionFilter: "all", // 'all' | 'asia' | 'europe' | 'north_america' | 'latin_america' | 'oceania' | 'middle_east'
    miniRankSortDir: "desc", // 'desc' | 'asc'
    rankSortCol: "youth_employment_rate",
    rankSortDir: "desc", // 'desc' | 'asc'
    rankScope: "all", // 'all' | 'oecd' | 'non_oecd'
    rankSearchKw: "",
    bottomView: "table", // 'table' | 'scatter' | 'custom_rank' | 'compare' | 'hrdk'
    scatterWageBasis: "ppp", // 'ppp' | 'nominal'
    customPreset: "balanced", // 'balanced' | 'easy_job' | 'high_wage' | 'wh_start' | 'custom'
    customWeights: { emp: 5, unemp: 5, wage: 5 },
    customWageMode: "youth", // 'youth' | 'all_age_ppp'
    customView: "list", // 'list' | 'card'
    customSort: "score", // 'score' | 'emp' | 'unemp' | 'wage' | 'name'
    customShowAll: false,
    whOnly: false,
    userAge: null,
    whAgeHintVisible: false,
    compareIsos: [],
    compareUserModified: false,
    compareSearchKw: "",
    hrdkOverseas: null,
    hrdkYear: 2025,
    hrdkLegendSelected: {
      계: true,
      일본: true,
      미국: true,
      호주: true,
      베트남: false,
      싱가포르: false,
      캐나다: false,
      중국: false,
      독일: false,
      아랍에미리트: false,
      인도네시아: false,
      기타: false,
    },
  };

  const CUSTOM_PRESET_WEIGHTS = {
    balanced: { emp: 5, unemp: 5, wage: 5 },
    easy_job: { emp: 8, unemp: 8, wage: 2 },
    high_wage: { emp: 2, unemp: 2, wage: 8 },
  };

  let mapChart = null;
  let jobChart = null;
  let scatterChart = null;
  let compareChart = null;
  let hrdkBarChart = null;
  let hrdkTrendChart = null;
  let detailSparklineChart = null;
  let compareFeedbackTimer = null;
  let compareToastTimer = null;
  let resizeRafId = null;
  let countryRequestSeq = 0;

  function updateMastheadHeightVar() {
    const mastheadEl = document.getElementById("topMasthead") || document.querySelector(".top-masthead");
    if (!mastheadEl) return;
    const h = Math.ceil(mastheadEl.getBoundingClientRect().height);
    if (h > 0) {
      document.documentElement.style.setProperty("--masthead-h", `${h}px`);
    }
  }

  function scheduleChartsResize() {
    updateMastheadHeightVar();
    if (resizeRafId !== null) {
      cancelAnimationFrame(resizeRafId);
    }
    resizeRafId = requestAnimationFrame(() => {
      resizeRafId = null;
      if (mapChart) mapChart.resize();
      if (jobChart) {
        jobChart.resize();
        if (state.activeDetail) {
          renderJobGroupsChart(state.activeDetail);
        }
      }
      if (detailSparklineChart) {
        detailSparklineChart.resize();
      }
      if (scatterChart && state.bottomView === "scatter") {
        scatterChart.resize();
      }
      if (compareChart && state.bottomView === "compare") {
        compareChart.resize();
      }
      if (state.bottomView === "hrdk") {
        if (hrdkBarChart) hrdkBarChart.resize();
        if (hrdkTrendChart) hrdkTrendChart.resize();
      }
    });
  }

  function escapeHtml(value) {
    return String(value ?? "")
      .replace(/&/g, "&amp;")
      .replace(/</g, "&lt;")
      .replace(/>/g, "&gt;")
      .replace(/"/g, "&quot;")
      .replace(/'/g, "&#39;");
  }

  function formatSignedPct(val, suffix = "%") {
    const num = Number(val);
    const sign = num > 0 ? "+" : "";
    return `${sign}${num.toFixed(1)}${suffix}`;
  }

  function setChatbotUnread(hasUnread) {
    const unreadDot = document.getElementById("chatbotUnreadDot");
    if (unreadDot) {
      unreadDot.hidden = !hasUnread;
    }
  }
  window.setChatbotUnread = setChatbotUnread;

  function isChatbotExpanded() {
    const dock = document.getElementById("aiChatbotDock");
    return Boolean(dock && !dock.classList.contains("collapsed"));
  }
  window.isChatbotExpanded = isChatbotExpanded;

  function setChatbotExpanded(expanded, opts = {}) {
    const dock = document.getElementById("aiChatbotDock");
    const fab = document.getElementById("chatbotFab");
    const fabIcon = document.getElementById("chatbotFabIcon");
    const inputEl = document.getElementById("chatInput");
    if (!dock) return;

    const isExpanded = Boolean(expanded);
    dock.classList.toggle("collapsed", !isExpanded);
    dock.setAttribute("aria-hidden", isExpanded ? "false" : "true");

    if (fab) {
      fab.classList.toggle("is-open", isExpanded);
      fab.setAttribute("aria-expanded", isExpanded ? "true" : "false");
      fab.setAttribute(
        "aria-label",
        isExpanded ? "AI에게 질문 대화창 닫기" : "AI에게 질문 대화창 열기"
      );
    }
    if (fabIcon) {
      fabIcon.textContent = isExpanded ? "×" : "💬";
    }

    if (isExpanded) {
      setChatbotUnread(false);
      if (opts.focusInput !== false && inputEl) {
        requestAnimationFrame(() => {
          inputEl.focus();
        });
      }
    } else if (opts.returnFocus && fab) {
      requestAnimationFrame(() => {
        fab.focus();
      });
    }
  }
  window.setChatbotExpanded = setChatbotExpanded;

  const ALLOWED_QUERY_METRICS = new Set(["employment", "wage_nominal", "wage_ppp"]);
  const ALLOWED_QUERY_VIEWS = new Set(["table", "scatter", "custom_rank", "compare", "hrdk"]);

  /* ---------------- 1. 초기화 및 로컬 GeoJSON 로드 ---------------- */
  async function initDashboard() {
    updateMastheadHeightVar();
    const mapDom = document.getElementById("worldMapChart");
    const jobDom = document.getElementById("jobGroupChart");
    mapChart = echarts.init(mapDom);
    jobChart = echarts.init(jobDom);

    const searchParams = new URLSearchParams(window.location.search || "");
    const initialMetricParam = (searchParams.get("metric") || "").trim().toLowerCase();
    const initialViewParam = (searchParams.get("view") || "").trim().toLowerCase();
    const initialCountryParam = (searchParams.get("country") || "").trim().toUpperCase();

    if (ALLOWED_QUERY_METRICS.has(initialMetricParam)) {
      state.currentMetric = initialMetricParam;
      document.querySelectorAll(".metric-toggle-btn").forEach((b) => {
        const active = b.getAttribute("data-metric") === state.currentMetric;
        b.classList.toggle("active", active);
        b.setAttribute("aria-selected", active ? "true" : "false");
      });
    }

    bindUIEvents();

    try {
      const geoResp = await fetch("/static/geo/world.json");
      if (!geoResp.ok) {
        throw new Error(`GeoJSON 로드 실패 (${geoResp.status})`);
      }
      const worldGeoJson = await geoResp.json();
      echarts.registerMap("world", worldGeoJson);
      state.worldMapReady = true;

      await loadOverview(state.currentMetric);
      const hasExplicitView = ALLOWED_QUERY_VIEWS.has(initialViewParam);
      const hashMatched = applyHashRankState({ scrollIfMatched: false });

      if (hasExplicitView && state.bottomView !== initialViewParam) {
        switchBottomView(initialViewParam, { updateHash: !window.location.hash });
      }

      const validCountryHit = initialCountryParam
        ? (state.overviewCountries || []).some((c) => c.iso_code === initialCountryParam)
        : false;
      const startIso = validCountryHit ? initialCountryParam : "KOR";
      await selectCountry(startIso, { skipMapRefresh: false, zoomToCountry: startIso !== "KOR" });

      if ((hasExplicitView && initialViewParam !== "table") || (!hasExplicitView && hashMatched)) {
        const sectionEl = document.getElementById("fullRankingSection");
        if (sectionEl) {
          requestAnimationFrame(() => {
            sectionEl.scrollIntoView({ behavior: "smooth", block: "start" });
          });
        }
      }
    } catch (err) {
      console.error("[Dashboard Init Error]", err);
      mapDom.innerHTML = `<div style="padding:24px;color:#b91c1c;font-weight:700;">세계 지도 데이터를 불러오지 못했습니다: ${escapeHtml(err.message)}</div>`;
    }

    window.addEventListener("resize", scheduleChartsResize);
    if (typeof ResizeObserver !== "undefined") {
      const ro = new ResizeObserver(() => scheduleChartsResize());
      ro.observe(mapDom);
      ro.observe(jobDom);
      const mastheadEl = document.getElementById("topMasthead");
      if (mastheadEl) {
        ro.observe(mastheadEl);
      }
    }
  }

  /* ---------------- 2. /api/overview 로드 및 ECharts 지도 렌더링 ---------------- */
  async function loadOverview(metric) {
    const resp = await fetch(`/api/overview?metric=${encodeURIComponent(metric)}`);
    if (!resp.ok) {
      throw new Error(`Overview API 오류 (${resp.status})`);
    }
    const payload = await resp.json();
    state.currentMetric = payload.metric;
    state.overviewCountries = payload.countries || [];
    state.oecdAverage = payload.oecd_average || state.oecdAverage || null;
    state.korBaseline = payload.kor_baseline || state.korBaseline || null;
    if (payload.hrdk_overseas) {
      state.hrdkOverseas = payload.hrdk_overseas;
      validateAndInitHrdkData(state.hrdkOverseas);
    }

    state.echartsNameToIso = {};
    state.overviewCountries.forEach((c) => {
      state.echartsNameToIso[c.echarts_name] = c.iso_code;
    });

    // 지도 지표 변경 시 미니 순위·하단 전체 순위표 정렬 기준 및 점 그래프 임금 축 자동 동기화
    state.miniRankSortDir = "desc";
    state.rankSortCol = METRIC_TO_SORT_COL[state.currentMetric] || "youth_employment_rate";
    state.rankSortDir = "desc";
    if (state.currentMetric === "wage_nominal" || state.currentMetric === "wage_ppp") {
      state.scatterWageBasis = state.currentMetric === "wage_nominal" ? "nominal" : "ppp";
      document.querySelectorAll(".scatter-basis-btn").forEach((b) => {
        b.classList.toggle("active", b.getAttribute("data-scatter-basis") === state.scatterWageBasis);
      });
    }

    syncRegionFilterChips();
    populateCountryDropdown(state.overviewCountries, document.getElementById("countryFilterInput").value);
    populateComparePicker(state.compareSearchKw);
    syncAgeAndWhInputsToDom();
    renderCompareBasketBtn();
    renderMiniRankList();
    renderFullRankingTable();
    renderCustomRanking();
    renderCompareView({ skipChartResize: state.bottomView !== "compare" });
    renderHrdkView({ skipChartResize: state.bottomView !== "hrdk" });
    if (state.bottomView === "scatter") {
      renderScatterPlot();
    }
    renderWorldMap();
  }

  function matchesRegionFilter(country, regionKey = state.regionFilter) {
    if (!regionKey || regionKey === "all") return true;
    const spec = REGION_SPEC_MAP[regionKey];
    if (!spec || !spec.subRegions) return true;
    return spec.subRegions.has(String((country && country.region) || "").trim());
  }

  function syncRegionFilterChips() {
    const allCountries = state.overviewCountries || [];
    const countByKey = {};
    REGION_FILTER_SPECS.forEach((spec) => {
      countByKey[spec.key] =
        allCountries.length > 0
          ? allCountries.filter((c) => matchesRegionFilter(c, spec.key)).length
          : spec.defaultCount;
    });

    document.querySelectorAll(".region-chip[data-region]").forEach((btn) => {
      const key = btn.getAttribute("data-region");
      const spec = REGION_SPEC_MAP[key];
      if (!spec) return;
      const isActive = key === state.regionFilter;
      btn.classList.toggle("active", isActive);
      btn.setAttribute("aria-pressed", isActive ? "true" : "false");
      btn.textContent = `${spec.label} ${countByKey[key]}`;
    });
  }

  function setRegionFilter(regionKey, opts = {}) {
    const nextKey = REGION_SPEC_MAP[regionKey] ? regionKey : "all";
    const spec = REGION_SPEC_MAP[nextKey];
    state.regionFilter = nextKey;

    if (opts.updateViewport !== false) {
      state.mapCenter = [...spec.center];
      state.mapZoom = spec.zoom;
    }

    syncRegionFilterChips();
    renderMiniRankList();
    renderFullRankingTable();
    renderCustomRanking();
    if (state.bottomView === "scatter") {
      renderScatterPlot(true);
    }
    if (opts.refreshMap !== false) {
      renderWorldMap();
    }
  }

  function renderWorldMap() {
    if (!state.worldMapReady || !mapChart) return;

    const meta = METRIC_META[state.currentMetric] || METRIC_META.employment;
    const values = state.overviewCountries.map((c) => Number(c.value));
    const minVal = values.length ? Math.min(...values) : 0;
    const maxVal = values.length ? Math.max(...values) : 100;
    const hasRegionFilter = state.regionFilter !== "all";

    const activeDescEl = document.getElementById("activeMetricDesc");
    if (activeDescEl) {
      activeDescEl.textContent = "나라를 누르면 오른쪽에 자세히 나와요";
    }

    const mapDefEl = document.getElementById("mapChartDefText");
    const mapSourceEl = document.getElementById("mapChartSourceText");
    if (state.currentMetric === "wage_nominal" || state.currentMetric === "wage_ppp") {
      if (mapDefEl) {
        mapDefEl.textContent =
          "전 연령 평균 연봉 (명목 = 시장 환율 달러, PPP = 나라별 물가 차이를 반영한 달러)";
      }
      if (mapSourceEl) {
        mapSourceEl.textContent =
          "자료: 앱 초기 입력 테이블(data/oecd_plus_macro.csv) — 데이터 출처 창 4번 참고";
      }
    } else {
      if (mapDefEl) {
        mapDefEl.textContent =
          "청년 인구 중 일하는 사람의 비율(%) · 대부분 만 15~29세 (스페인·영국·미국·아이슬란드 16~29세, 중국 16~24세)";
      }
      if (mapSourceEl) {
        mapSourceEl.textContent =
          "자료: OECD Data Explorer 2025(OECD 38개국) · 비OECD 5개국은 데이터 출처 창의 각국 자료(2024~2025)";
      }
    }

    const geoRegions = [];

    // Series 1: 43개국 Choropleth Map 데이터 (지역 필터 활성 시 지역 밖 국가는 투명도 약 0.35로 흐림 처리)
    const mapSeriesData = state.overviewCountries.map((c) => {
      const isSelected = c.iso_code === window.ACTIVE_COUNTRY_ISO;
      const inRegion = matchesRegionFilter(c, state.regionFilter);
      if (hasRegionFilter && !inRegion) {
        geoRegions.push({
          name: c.echarts_name,
          itemStyle: {
            opacity: 0.35,
            borderColor: "#cbd5e1",
            borderWidth: 0.55,
          },
        });
      }
      let itemStyle;
      if (isSelected) {
        itemStyle = {
          borderColor: "#f59e0b",
          borderWidth: 2.3,
          shadowBlur: 8,
          shadowColor: "rgba(245, 158, 11, 0.55)",
          opacity: hasRegionFilter && !inRegion ? 0.55 : 1,
        };
      } else if (hasRegionFilter && !inRegion) {
        itemStyle = {
          opacity: 0.35,
          borderColor: "#cbd5e1",
          borderWidth: 0.55,
        };
      }
      return {
        name: c.echarts_name,
        value: c.value,
        countryData: c,
        itemStyle,
      };
    });

    const isZoomedIn = state.mapZoom >= 2.05;
    const showMinorLabels = state.mapZoom >= 4.5;
    const pinnedEchartsNames = new Set(
      state.overviewCountries.filter((c) => c.is_small_marker).map((c) => c.echarts_name)
    );
    const inRegionEchartsNames = new Set(
      state.overviewCountries
        .filter((c) => matchesRegionFilter(c, state.regionFilter))
        .map((c) => c.echarts_name)
    );

    // Series 2: 선택 지역 내 소형국·핵심 관심국 핀 (물결 효과 유지)
    const scatterData = state.overviewCountries
      .filter((c) => c.is_small_marker && (!hasRegionFilter || matchesRegionFilter(c, state.regionFilter)))
      .map((c) => ({
        name: c.country_kr,
        value: [c.lon, c.lat, c.value],
        countryData: c,
        itemStyle: {
          color: c.iso_code === window.ACTIVE_COUNTRY_ISO ? "#dc2626" : "#f59e0b",
          borderColor: "#ffffff",
          borderWidth: 1.5,
        },
      }));

    // Series 3: 지역 필터 밖 소형국 핀 (클릭 가능하되 투명도 0.35로 흐림 처리)
    const dimmedScatterData = hasRegionFilter
      ? state.overviewCountries
          .filter((c) => c.is_small_marker && !matchesRegionFilter(c, state.regionFilter))
          .map((c) => ({
            name: c.country_kr,
            value: [c.lon, c.lat, c.value],
            countryData: c,
            itemStyle: {
              color: c.iso_code === window.ACTIVE_COUNTRY_ISO ? "#dc2626" : "#f59e0b",
              borderColor: "#ffffff",
              borderWidth: 1,
              opacity: 0.35,
            },
          }))
      : [];

    const tooltipFormatter = (params) => {
      const c = params.data && params.data.countryData;
      if (!c) {
        const koName =
          typeof window.getWorldCountryKoName === "function"
            ? window.getWorldCountryKoName(params.name)
            : params.name;
        return `<div style="font-family:Pretendard,sans-serif;font-size:12.5px;color:#334155;"><strong>${escapeHtml(koName)}</strong><br/><span style="font-size:11.5px;color:#64748b;">분석 대상 외 주변국</span></div>`;
      }
      const badgeBg = c.is_oecd ? "#dbeafe" : "#ccfbf1";
      const badgeFg = c.is_oecd ? "#1d4ed8" : "#0f766e";
      const badgeTxt = c.is_oecd ? "OECD 회원국" : "비OECD 주요 진출국";
      const yrWarnHtml =
        Number(c.data_year) !== 2025
          ? ` · <strong style="color:#b45309;">${Number(c.data_year)}년 자료</strong>`
          : ` · ${Number(c.data_year)}년`;
      return `
        <div style="min-width:240px;font-family:Pretendard,sans-serif;">
          <div style="display:flex;align-items:center;justify-content:space-between;gap:8px;margin-bottom:5px;">
            <strong style="font-size:14px;color:#0f172a;">${escapeHtml(c.country_kr)} (${escapeHtml(c.iso_code)})</strong>
            <span style="font-size:11px;font-weight:700;padding:2px 7px;border-radius:999px;background:${badgeBg};color:${badgeFg};">${badgeTxt}</span>
          </div>
          <div style="font-size:11.5px;color:#64748b;margin-bottom:6px;border-bottom:1px solid #e2e8f0;padding-bottom:4px;">
            청년 기준 연령: <strong style="color:#334155;">${escapeHtml(c.youth_age_range)}</strong>${yrWarnHtml}
          </div>
          <div style="display:grid;grid-template-columns:1fr auto;row-gap:3px;font-size:12.5px;color:#334155;">
            <span>청년 고용률</span><strong>${Number(c.youth_employment_rate).toFixed(1)}%</strong>
            <span>청년 실업률</span><strong>${Number(c.youth_unemployment_rate).toFixed(1)}%</strong>
            <span>전 연령 명목 평균 임금</span><strong>$${Math.round(c.avg_wage_nominal_usd).toLocaleString()}</strong>
            <span>전 연령 물가보정(PPP) 임금</span><strong>$${Math.round(c.avg_wage_ppp_usd).toLocaleString()}</strong>
          </div>
        </div>
      `;
    };

    const option = {
      backgroundColor: "#f8fafc",
      tooltip: {
        trigger: "item",
        backgroundColor: "rgba(255, 255, 255, 0.98)",
        borderColor: "#cbd5e1",
        borderWidth: 1,
        padding: [10, 12],
        extraCssText: "box-shadow: 0 6px 18px rgba(15, 23, 42, 0.14); border-radius: 8px;",
        formatter: tooltipFormatter,
      },
      visualMap: {
        min: minVal,
        max: maxVal,
        left: 14,
        bottom: 14,
        orient: "horizontal",
        itemWidth: 14,
        itemHeight: 110,
        text: ["높음", "낮음"],
        calculable: true,
        seriesIndex: 0,
        inRange: {
          color: meta.colors,
        },
        textStyle: {
          color: "#334155",
          fontSize: 11.5,
          fontWeight: 600,
        },
        formatter: (val) => meta.format(val),
      },
      geo: {
        map: "world",
        roam: true,
        zoom: state.mapZoom,
        center: state.mapCenter,
        scaleLimit: { min: 1.0, max: 12.0 },
        regions: geoRegions,
        label: {
          show: isZoomedIn,
          color: "#1e293b",
          fontSize: 11.5,
          fontWeight: 700,
          fontFamily: "Pretendard, sans-serif",
          textBorderColor: "rgba(255, 255, 255, 0.92)",
          textBorderWidth: 2.5,
          formatter: (params) => {
            const enName = params.name || "";
            if (!enName || pinnedEchartsNames.has(enName)) {
              return "";
            }
            if (hasRegionFilter && !inRegionEchartsNames.has(enName)) {
              return "";
            }
            if (
              !showMinorLabels &&
              window.WORLD_MINOR_TERRITORIES &&
              window.WORLD_MINOR_TERRITORIES.has(enName)
            ) {
              return "";
            }
            return typeof window.getWorldCountryKoName === "function"
              ? window.getWorldCountryKoName(enName)
              : enName;
          },
        },
        itemStyle: {
          areaColor: "#e2e8f0",
          borderColor: "#cbd5e1",
          borderWidth: 0.65,
          opacity: hasRegionFilter ? 0.45 : 1,
        },
        emphasis: {
          label: {
            show: true,
            color: "#0f172a",
            fontSize: 12.5,
            fontWeight: 800,
            fontFamily: "Pretendard, sans-serif",
            textBorderColor: "rgba(255, 255, 255, 0.96)",
            textBorderWidth: 3,
            formatter: (params) => {
              const enName = params.name || "";
              if (!enName || (isZoomedIn && pinnedEchartsNames.has(enName))) {
                return "";
              }
              return typeof window.getWorldCountryKoName === "function"
                ? window.getWorldCountryKoName(enName)
                : enName;
            },
          },
          itemStyle: {
            areaColor: "#fde68a",
            borderColor: "#d97706",
            borderWidth: 1.4,
          },
        },
      },
      series: [
        {
          name: meta.label,
          type: "map",
          map: "world",
          geoIndex: 0,
          data: mapSeriesData,
        },
        {
          name: "소형국·주요 관심국 핀",
          type: "effectScatter",
          coordinateSystem: "geo",
          geoIndex: 0,
          zlevel: 2,
          symbolSize: (val, params) =>
            params.data && params.data.countryData.iso_code === window.ACTIVE_COUNTRY_ISO ? 13 : 9.5,
          showEffectOn: "render",
          rippleEffect: {
            brushType: "stroke",
            scale: 2.8,
            period: 4,
          },
          label: {
            show: true,
            position: "right",
            distance: 4,
            formatter: (p) => {
              const cd = p.data && p.data.countryData;
              if (!cd) return "";
              return isZoomedIn ? cd.country_kr : cd.iso_code;
            },
            fontSize: isZoomedIn ? 11.5 : 10.5,
            fontWeight: 800,
            color: "#0f172a",
            backgroundColor: "rgba(255,255,255,0.88)",
            padding: [1.5, 4.5],
            borderRadius: 3,
          },
          data: scatterData,
        },
        {
          name: "지역 밖 소형국 핀",
          type: "scatter",
          coordinateSystem: "geo",
          geoIndex: 0,
          zlevel: 1,
          symbolSize: 8,
          label: { show: false },
          data: dimmedScatterData,
        },
      ],
    };

    mapChart.setOption(option, { notMerge: false });
  }

  function populateCountryDropdown(countries, filterKeyword = "") {
    const selectEl = document.getElementById("countryQuickSelect");
    const kw = (filterKeyword || "").trim().toLowerCase();

    const sorted = [...countries].sort((a, b) => {
      if (a.iso_code === "KOR") return -1;
      if (b.iso_code === "KOR") return 1;
      if (a.is_oecd !== b.is_oecd) return a.is_oecd ? 1 : -1; // 비OECD 주요 진출국 상단 노출 후 가나다순
      return a.country_kr.localeCompare(b.country_kr, "ko");
    });

    const filtered = sorted.filter((c) => {
      if (!kw) return true;
      return (
        c.country_kr.toLowerCase().includes(kw) ||
        c.iso_code.toLowerCase().includes(kw) ||
        c.echarts_name.toLowerCase().includes(kw)
      );
    });

    if (filtered.length === 0) {
      selectEl.innerHTML = `<option value="">일치하는 국가 없음</option>`;
      return;
    }

    selectEl.innerHTML = filtered
      .map((c) => {
        const tag = c.is_oecd ? "OECD" : "비OECD 진출국";
        const selectedAttr = c.iso_code === window.ACTIVE_COUNTRY_ISO ? "selected" : "";
        return `<option value="${escapeHtml(c.iso_code)}" ${selectedAttr}>${escapeHtml(c.country_kr)} (${escapeHtml(c.iso_code)}) · ${tag}</option>`;
      })
      .join("");
  }

  function renderMiniRankList() {
    const listEl = document.getElementById("miniRankList");
    if (!listEl) return;

    const allCountries = state.overviewCountries || [];
    const metric = state.currentMetric || "employment";
    const meta = METRIC_META[metric] || METRIC_META.employment;
    const shortMetricName = meta.shortLabel || meta.label;
    const regionSpec = REGION_SPEC_MAP[state.regionFilter] || REGION_SPEC_MAP.all;
    const isAsc = state.miniRankSortDir === "asc";

    const sortBtn = document.getElementById("miniRankSortBtn");
    if (sortBtn) {
      sortBtn.textContent = isAsc ? "낮은 순 ▲" : "높은 순 ▼";
    }

    // 43개국 전체 최댓값 고정 (지역을 바꿔도 막대 너비 기준 불변)
    const allVals = allCountries.map((c) => Number(c.value)).filter((v) => Number.isFinite(v));
    const maxVal43 = allVals.length ? Math.max(...allVals) : 0;

    const sortedAllDesc = [...allCountries].sort((a, b) => {
      const diff = Number(b.value) - Number(a.value);
      if (diff !== 0) return diff;
      return a.country_kr.localeCompare(b.country_kr, "ko");
    });

    const jumpBtn = document.getElementById("jumpToFullRankBtn");
    if (jumpBtn) {
      const korIdx = sortedAllDesc.findIndex((c) => c.iso_code === "KOR");
      jumpBtn.textContent =
        korIdx >= 0
          ? `전체 ${allCountries.length || 43}개국 순위 보기 (한국 ${korIdx + 1}위) ↓`
          : "전체 43개국 순위 보기 ↓";
    }

    const regionList = allCountries.filter((c) => matchesRegionFilter(c, state.regionFilter));
    const filterInputEl = document.getElementById("countryFilterInput");
    const kw = (filterInputEl ? filterInputEl.value : "").trim().toLowerCase();
    const filteredList = kw
      ? regionList.filter(
          (c) =>
            c.country_kr.toLowerCase().includes(kw) ||
            c.iso_code.toLowerCase().includes(kw) ||
            c.echarts_name.toLowerCase().includes(kw)
        )
      : regionList;

    const titleEl = document.getElementById("topRankLabel");
    if (titleEl) {
      titleEl.textContent = `${shortMetricName} 순위 · ${regionSpec.label} ${filteredList.length}개국`;
    }
    const guideEl = document.getElementById("activeMetricDesc");
    if (guideEl) {
      guideEl.textContent = "나라를 누르면 오른쪽에 자세히 나와요";
    }

    const sortedList = [...filteredList].sort((a, b) => {
      const diff = Number(a.value) - Number(b.value);
      if (diff !== 0) return isAsc ? diff : -diff;
      return a.country_kr.localeCompare(b.country_kr, "ko");
    });

    const buildMiniRowHtml = (c, rankLabel, opts = {}) => {
      const isKor = c.iso_code === "KOR";
      const isRef = Boolean(opts.isRef);
      const isSelected = c.iso_code === window.ACTIVE_COUNTRY_ISO;
      const valNum = Number(c.value);
      const barPct =
        maxVal43 > 0 && Number.isFinite(valNum)
          ? Math.max(0, Math.min(100, (valNum / maxVal43) * 100))
          : 0;
      const rowCls = [
        "mini-rank-row",
        isKor && !isRef ? "is-kor" : "",
        isRef ? "is-kor-ref" : "",
        isSelected ? "is-selected" : "",
      ]
        .filter(Boolean)
        .join(" ");
      const korBadgeHtml = isKor
        ? `<span class="mini-rank-badge ${isRef ? "ref" : "kor"}">기준</span>`
        : "";

      return `
        <button
          type="button"
          class="${rowCls}"
          data-iso="${escapeHtml(c.iso_code)}"
          title="${escapeHtml(c.country_kr)} 상세 보기"
        >
          <span class="mini-rank-bar" style="width: ${barPct.toFixed(2)}%;" aria-hidden="true"></span>
          <span class="mini-rank-rank">${escapeHtml(String(rankLabel))}</span>
          <span class="mini-rank-country">
            <span class="mini-rank-name">${escapeHtml(c.country_kr)}</span>
            <span class="mini-rank-iso">${escapeHtml(c.iso_code)}</span>
            ${korBadgeHtml}
          </span>
          <strong class="mini-rank-val">${escapeHtml(meta.format(c.value))}</strong>
        </button>
      `;
    };

    const korObj = allCountries.find((c) => c.iso_code === "KOR") || null;
    const hasKorInList = sortedList.some((c) => c.iso_code === "KOR");

    let html = "";
    if (sortedList.length === 0) {
      html = `<div class="mini-rank-empty">${kw ? "검색 결과가 없어요" : "해당하는 나라가 없어요"}</div>`;
      if (korObj) {
        html += buildMiniRowHtml(korObj, "기준", { isRef: true });
      }
    } else {
      html = sortedList.map((c, idx) => buildMiniRowHtml(c, idx + 1, { isRef: false })).join("");
      if (!hasKorInList && korObj) {
        html += buildMiniRowHtml(korObj, "기준", { isRef: true });
      }
    }

    listEl.innerHTML = html;
  }

  function buildVsKoreaCellHtml(country, korBaseline, sortCol) {
    if (!korBaseline || country.iso_code === "KOR") {
      return '<span class="kpi-delta neutral">한국 기준값</span>';
    }
    const korAge = korBaseline.youth_age_range || "만 15~29세";
    const hasAgeDiff = country.youth_age_range && country.youth_age_range !== korAge;
    const ageWarnMsg = hasAgeDiff
      ? `연령 기준이 달라 직접 비교에 주의 (이 나라: ${country.youth_age_range} / 한국: ${korAge})`
      : "";
    const warnIconHtml = hasAgeDiff
      ? ` <span class="vs-age-warn-chip" title="${escapeHtml(ageWarnMsg)}">연령주의</span>`
      : "";

    if (sortCol === "youth_employment_rate") {
      const diff = Number(country.youth_employment_rate) - Number(korBaseline.youth_employment_rate);
      const cls = diff > 0 ? "positive" : diff < 0 ? "negative" : "neutral";
      return `<span class="kpi-delta ${cls}">${formatSignedPct(diff, "%p")}</span>${warnIconHtml}`;
    }
    if (sortCol === "youth_unemployment_rate") {
      const diff = Number(country.youth_unemployment_rate) - Number(korBaseline.youth_unemployment_rate);
      const cls = diff < 0 ? "positive" : diff > 0 ? "negative" : "neutral";
      return `<span class="kpi-delta ${cls}">${formatSignedPct(diff, "%p")}</span>${warnIconHtml}`;
    }
    if (sortCol === "avg_wage_nominal_usd") {
      const korNom = Number(korBaseline.avg_wage_nominal_usd) || 1;
      const mult = Number(country.avg_wage_nominal_usd) / korNom;
      const gap = (mult - 1) * 100;
      const cls = gap > 0 ? "positive" : gap < 0 ? "negative" : "neutral";
      return `<span class="kpi-delta ${cls}">${mult.toFixed(2)}배 (${formatSignedPct(gap, "%")})</span>`;
    }
    const korPpp = Number(korBaseline.avg_wage_ppp_usd) || 1;
    const mult = Number(country.avg_wage_ppp_usd) / korPpp;
    const gap = (mult - 1) * 100;
    const cls = gap > 0 ? "positive" : gap < 0 ? "negative" : "neutral";
    return `<span class="kpi-delta ${cls}">${mult.toFixed(2)}배 (${formatSignedPct(gap, "%")})</span>`;
  }

  function buildFullTableWhCellHtml(c) {
    if (c.wh_status === "시행") {
      const progTitle = c.wh_program || "워킹홀리데이";
      const isYms = c.wh_program === "청년교류제도(YMS)";
      return `<span class="wh-table-badge ${isYms ? "yms" : "active"}" title="${escapeHtml(progTitle)}">${Number(c.wh_age_min)}~${Number(c.wh_age_max)}세</span>`;
    }
    if (c.wh_status === "발효 예정") {
      return '<span class="wh-table-badge pending" title="협정 발효 예정">예정</span>';
    }
    return '<span class="wh-table-dash">-</span>';
  }

  function renderFullRankingTable() {
    const tbody = document.getElementById("fullRankingTableBody");
    if (!tbody) return;

    const allCountries = state.overviewCountries || [];
    if (allCountries.length === 0) {
      tbody.innerHTML = '<tr><td colspan="10" class="ranking-empty-cell">데이터가 없습니다.</td></tr>';
      return;
    }

    const sortCol = state.rankSortCol || "youth_employment_rate";
    const isAsc = state.rankSortDir === "asc";
    const sortMeta = SORT_COL_META[sortCol] || SORT_COL_META.youth_employment_rate;
    const korObj = allCountries.find((c) => c.iso_code === "KOR") || null;

    const comparator = (a, b) => {
      const diff = Number(a[sortCol]) - Number(b[sortCol]);
      if (diff !== 0) {
        return isAsc ? diff : -diff;
      }
      return a.country_kr.localeCompare(b.country_kr, "ko");
    };

    // 전체 43개국 및 OECD 38개국 내 대한민국 현재 순위 계산
    const allSorted = [...allCountries].sort(comparator);
    const oecdSorted = allCountries.filter((c) => c.is_oecd).sort(comparator);
    const korAllRank = allSorted.findIndex((c) => c.iso_code === "KOR") + 1;
    const korOecdRank = oecdSorted.findIndex((c) => c.iso_code === "KOR") + 1;

    const korBadgeEl = document.getElementById("korRankSummaryBadge");
    if (korBadgeEl && korAllRank > 0 && (state.bottomView === "table" || state.bottomView === "scatter")) {
      korBadgeEl.textContent =
        `현재 정렬(${sortMeta.label}) 기준 대한민국: 전체 ${korAllRank}위/${allCountries.length}개국 · OECD ${korOecdRank}위/${oecdSorted.length}개국`;
    }

    const captionEl = document.getElementById("rankingSortCaption");
    if (captionEl && state.bottomView === "table") {
      const dirTxt = isAsc ? "낮은 순(오름차순 ▲)" : "높은 순(내림차순 ▼)";
      captionEl.innerHTML =
        `현재 정렬 기준: <strong>${escapeHtml(sortMeta.label)} · ${dirTxt}</strong> — 열 제목 클릭 시 정렬 전환, 국가 행 클릭 시 상단 상세 패널·지도와 연동됩니다.`;
    }

    // 테이블 헤더 활성 정렬 표시 및 화살표 동기화
    document.querySelectorAll("#fullRankingTable thead th.sortable").forEach((th) => {
      const col = th.getAttribute("data-sort-col");
      const active = col === sortCol;
      th.classList.toggle("active-sort", active);
      const arrowEl = th.querySelector(".sort-arrow");
      if (arrowEl) {
        arrowEl.textContent = active ? (isAsc ? "▲" : "▼") : "↕";
      }
    });

    // 1) 그룹 범위(전체 / OECD / 비OECD) 및 지역 필터 후 순위 부여
    const scopedList = allCountries
      .filter((c) => {
        if (!matchesRegionFilter(c, state.regionFilter)) return false;
        if (state.rankScope === "oecd") return Boolean(c.is_oecd);
        if (state.rankScope === "non_oecd") return !c.is_oecd;
        return true;
      })
      .sort(comparator)
      .map((c, idx) => ({ country: c, rank: idx + 1 }));

    // 2) 검색어 필터링 (원래 순위 번호는 그대로 보존)
    const kw = (state.rankSearchKw || "").trim().toLowerCase();
    const visibleRows = kw
      ? scopedList.filter(({ country: c }) =>
          c.country_kr.toLowerCase().includes(kw) ||
          c.iso_code.toLowerCase().includes(kw) ||
          c.echarts_name.toLowerCase().includes(kw) ||
          c.region.toLowerCase().includes(kw)
        )
      : scopedList;

    const buildTableRowHtml = (c, rank, opts = {}) => {
      const isKorRef = Boolean(opts.isKorRef);
      const isKor = c.iso_code === "KOR";
      const isSelected = c.iso_code === window.ACTIVE_COUNTRY_ISO;
      const rowClasses = [
        isKorRef ? "is-kor-ref-row" : isKor ? "is-kor-row" : "",
        isSelected ? "is-active-row" : "",
      ]
        .filter(Boolean)
        .join(" ");

      const rankCls = isKorRef
        ? "ref-pill"
        : rank === 1
          ? "top-1"
          : rank === 2
            ? "top-2"
            : rank === 3
              ? "top-3"
              : "";
      const rankLabelTxt = isKorRef ? "기준" : `${rank}위`;
      const groupCls = c.is_oecd ? "oecd" : "non-oecd";
      const groupTxt = c.is_oecd ? "OECD" : "비OECD 진출국";
      const ageIsDiff = c.youth_age_range !== "만 15~29세";

      const empCls = sortCol === "youth_employment_rate" ? "sorted-cell" : "";
      const unempCls = sortCol === "youth_unemployment_rate" ? "sorted-cell" : "";
      const nomCls = sortCol === "avg_wage_nominal_usd" ? "sorted-cell" : "";
      const pppCls = sortCol === "avg_wage_ppp_usd" ? "sorted-cell" : "";

      const isNot2025 = Number(c.data_year) !== 2025;
      const korTagHtml = isKorRef
        ? '<span class="row-tag-pill ref">기준국</span>'
        : isKor
          ? '<span class="row-tag-pill kor">기준국</span>'
          : "";

      return `
        <tr class="${rowClasses}" data-iso="${escapeHtml(c.iso_code)}" title="${escapeHtml(c.country_kr)} 상세 보기">
          <td class="col-rank">
            <span class="rank-num-pill ${rankCls}">${escapeHtml(rankLabelTxt)}</span>
          </td>
          <td>
            <div class="rank-country-cell">
              <span class="rank-country-kr">${escapeHtml(c.country_kr)}</span>
              <span class="rank-iso-code">(${escapeHtml(c.iso_code)})</span>
              ${korTagHtml}
              ${isNot2025 ? `<span class="row-tag-pill year-warn">${Number(c.data_year)}년 자료</span>` : ""}
              ${isSelected ? '<span class="row-tag-pill selected">선택됨</span>' : ""}
            </div>
          </td>
          <td>
            <div class="rank-group-cell">
              <span class="mini-group-badge ${groupCls}">${groupTxt}</span>
              <span class="rank-region-txt">${escapeHtml(c.region)}</span>
            </div>
          </td>
          <td class="col-wh">${buildFullTableWhCellHtml(c)}</td>
          <td>
            <span class="age-criteria-pill ${ageIsDiff ? "diff" : ""}">${escapeHtml(c.youth_age_range)}</span>
          </td>
          <td class="col-num ${empCls}">${Number(c.youth_employment_rate).toFixed(1)}%</td>
          <td class="col-num ${unempCls}">${Number(c.youth_unemployment_rate).toFixed(1)}%</td>
          <td class="col-num ${nomCls}">$${Math.round(c.avg_wage_nominal_usd).toLocaleString()}</td>
          <td class="col-num ${pppCls}">$${Math.round(c.avg_wage_ppp_usd).toLocaleString()}</td>
          <td class="col-vs-kr">${buildVsKoreaCellHtml(c, korObj, sortCol)}</td>
        </tr>
      `;
    };

    if (visibleRows.length === 0) {
      const emptyHtml = '<tr><td colspan="10" class="ranking-empty-cell">해당하는 나라가 없어요</td></tr>';
      const korRefHtml = korObj ? buildTableRowHtml(korObj, "기준", { isKorRef: true }) : "";
      tbody.innerHTML = emptyHtml + korRefHtml;
      return;
    }

    const hasKorInVisible = visibleRows.some(({ country: c }) => c.iso_code === "KOR");
    const rowsHtml = visibleRows
      .map(({ country: c, rank }) => buildTableRowHtml(c, rank, { isKorRef: false }))
      .join("");
    const korRefHtml = !hasKorInVisible && korObj ? buildTableRowHtml(korObj, "기준", { isKorRef: true }) : "";

    tbody.innerHTML = rowsHtml + korRefHtml;
  }

  function ensureScatterChart() {
    if (scatterChart) return scatterChart;
    const dom = document.getElementById("wageEmploymentScatterChart");
    if (!dom) return null;
    scatterChart = echarts.init(dom);
    scatterChart.on("click", (params) => {
      const c = params.data && params.data.countryData;
      if (c && c.iso_code) {
        selectCountry(c.iso_code);
        window.scrollTo({ top: 0, behavior: "smooth" });
      }
    });
    return scatterChart;
  }

  function switchBottomView(viewMode, opts = {}) {
    if (
      viewMode !== "table" &&
      viewMode !== "scatter" &&
      viewMode !== "custom_rank" &&
      viewMode !== "compare" &&
      viewMode !== "hrdk"
    ) {
      return;
    }
    state.bottomView = viewMode;

    document.querySelectorAll(".bottom-view-tab").forEach((btn) => {
      const active = btn.getAttribute("data-view") === viewMode;
      btn.classList.toggle("active", active);
      btn.setAttribute("aria-selected", active ? "true" : "false");
    });

    const tablePane = document.getElementById("bottomTablePane");
    const scatterPane = document.getElementById("bottomScatterPane");
    const customPane = document.getElementById("bottomCustomRankPane");
    const comparePane = document.getElementById("bottomComparePane");
    const hrdkPane = document.getElementById("bottomHrdkPane");
    const extraControls = document.getElementById("scatterExtraControls");
    const scopeTabs = document.querySelector(".rank-scope-tabs");
    const bottomRegionRow = document.getElementById("bottomRegionChipsRow");
    const rankSearchEl = document.getElementById("rankTableSearchInput");

    const isScatter = viewMode === "scatter";
    const isCustom = viewMode === "custom_rank";
    const isCompare = viewMode === "compare";
    const isHrdk = viewMode === "hrdk";

    if (tablePane) tablePane.hidden = viewMode !== "table";
    if (scatterPane) scatterPane.hidden = !isScatter;
    if (customPane) customPane.hidden = !isCustom;
    if (comparePane) comparePane.hidden = !isCompare;
    if (hrdkPane) hrdkPane.hidden = !isHrdk;
    if (extraControls) extraControls.hidden = !isScatter;
    if (scopeTabs) scopeTabs.hidden = isCompare || isHrdk;
    if (bottomRegionRow) bottomRegionRow.hidden = isCompare || isHrdk;
    if (rankSearchEl) rankSearchEl.hidden = isCustom || isCompare || isHrdk;

    if (!opts.keepFeedback) {
      hideCompareFeedbackBanner();
    }

    if (isScatter) {
      if (opts.updateHash !== false) {
        syncUrlHash();
      }
      const chart = ensureScatterChart();
      renderScatterPlot();
      requestAnimationFrame(() => {
        if (chart) chart.resize();
      });
    } else if (isCustom) {
      renderCustomRanking();
      if (opts.updateHash !== false) {
        syncUrlHash();
      }
    } else if (isCompare) {
      renderCompareView();
      if (opts.updateHash !== false) {
        syncUrlHash();
      }
      requestAnimationFrame(() => {
        if (compareChart) compareChart.resize();
      });
    } else if (isHrdk) {
      renderHrdkView();
      if (opts.updateHash !== false) {
        syncUrlHash();
      }
      requestAnimationFrame(() => {
        if (hrdkBarChart) hrdkBarChart.resize();
        if (hrdkTrendChart) hrdkTrendChart.resize();
      });
    } else {
      if (opts.updateHash !== false) {
        syncUrlHash();
      }
      renderFullRankingTable();
    }
  }

  /* ---------------- 2-B. '나만의 국가 순위' 정규화·가중치·워홀 연산 및 공유 링크 ---------------- */
  function detectCustomPresetKey(emp, unemp, wage, whOnly = state.whOnly) {
    if (emp === 5 && unemp === 5 && wage === 5) {
      return whOnly ? "wh_start" : "balanced";
    }
    if (emp === 8 && unemp === 8 && wage === 2) return "easy_job";
    if (emp === 2 && unemp === 2 && wage === 8) return "high_wage";
    return "custom";
  }

  function isCountryWhAgeEligible(c, age) {
    if (!c || c.wh_status !== "시행") return false;
    if (age === null || age === undefined || !Number.isFinite(Number(age))) {
      return true;
    }
    const n = Number(age);
    return n >= Number(c.wh_age_min) && n <= Number(c.wh_age_max);
  }

  function buildCustomRowWhBadgeHtml(c) {
    if (!c || !c.wh_status) return "";
    if (c.wh_status === "시행") {
      const isYms = c.wh_program === "청년교류제도(YMS)";
      const prefix = isYms ? "YMS" : "워홀";
      return `<span class="wh-row-badge ${isYms ? "yms" : "wh"}">${prefix} ${Number(c.wh_age_min)}~${Number(c.wh_age_max)}세</span>`;
    }
    if (c.wh_status === "발효 예정") {
      return '<span class="wh-row-badge pending">워홀 발효 예정</span>';
    }
    return "";
  }

  function syncAgeAndWhInputsToDom() {
    const ageValStr = state.userAge !== null && Number.isFinite(state.userAge) ? String(state.userAge) : "";
    const userAgeEl = document.getElementById("userAgeInput");
    const compareAgeEl = document.getElementById("compareAgeInput");
    const whCheckEl = document.getElementById("whOnlyCheckbox");
    const hintEl = document.getElementById("whAgePromptHint");

    if (userAgeEl && document.activeElement !== userAgeEl) {
      userAgeEl.value = ageValStr;
    } else if (userAgeEl && ageValStr === "" && userAgeEl.value !== "") {
      userAgeEl.value = "";
    }
    if (compareAgeEl && document.activeElement !== compareAgeEl) {
      compareAgeEl.value = ageValStr;
    } else if (compareAgeEl && ageValStr === "" && compareAgeEl.value !== "") {
      compareAgeEl.value = "";
    }
    if (whCheckEl) {
      whCheckEl.checked = Boolean(state.whOnly);
    }
    if (hintEl) {
      hintEl.hidden = !(state.whAgeHintVisible && state.userAge === null);
    }
  }

  function isDefaultCustomRankSetting() {
    const { emp, unemp, wage } = state.customWeights;
    return emp === 5 && unemp === 5 && wage === 5 && state.customWageMode === "youth";
  }

  function syncUrlHash() {
    const { emp, unemp, wage } = state.customWeights;
    const modeToken = state.customWageMode === "all_age_ppp" ? "all" : "youth";
    const rankSegment = `rank=${emp},${unemp},${wage},${modeToken}`;
    const rawCurrentHash = window.location.hash || "";

    if (state.bottomView === "custom_rank") {
      const parts = [rankSegment];
      if (state.whOnly) {
        parts.push("wh=1");
      }
      if (state.userAge !== null && Number.isFinite(state.userAge)) {
        parts.push(`age=${state.userAge}`);
      }
      if (state.compareUserModified && state.compareIsos.length > 0) {
        parts.push(`compare=${state.compareIsos.join(",")}`);
      }
      const nextHash = `#${parts.join("&")}`;
      if (rawCurrentHash !== nextHash) {
        window.history.replaceState(null, "", nextHash);
      }
      return;
    }

    if (state.bottomView === "compare") {
      const isos = getEffectiveCompareIsos();
      const parts = [];
      if (!isDefaultCustomRankSetting() || /(?:^#|&)rank=/i.test(rawCurrentHash)) {
        parts.push(rankSegment);
      }
      if (state.whOnly) {
        parts.push("wh=1");
      }
      if (state.userAge !== null && Number.isFinite(state.userAge)) {
        parts.push(`age=${state.userAge}`);
      }
      if (isos.length > 0) {
        parts.push(`compare=${isos.join(",")}`);
      }
      const nextUrl = parts.length
        ? `#${parts.join("&")}`
        : window.location.pathname + window.location.search;
      if (rawCurrentHash !== (parts.length ? `#${parts.join("&")}` : "")) {
        window.history.replaceState(null, "", nextUrl);
      }
      return;
    }

    if (state.bottomView === "hrdk") {
      const parts = [`hrdk=${state.hrdkYear}`];
      if (!isDefaultCustomRankSetting() || /(?:^#|&)rank=/i.test(rawCurrentHash)) {
        parts.push(rankSegment);
      }
      if (state.whOnly) {
        parts.push("wh=1");
      }
      if (state.userAge !== null && Number.isFinite(state.userAge)) {
        parts.push(`age=${state.userAge}`);
      }
      const nextHash = `#${parts.join("&")}`;
      if (rawCurrentHash !== nextHash) {
        window.history.replaceState(null, "", nextHash);
      }
      return;
    }

    if (/^#(?:rank|compare|wh|age|hrdk)=/i.test(rawCurrentHash)) {
      window.history.replaceState(null, "", window.location.pathname + window.location.search);
    }
  }

  function syncCustomRankHash() {
    syncUrlHash();
  }

  function applyHashRankState(opts = {}) {
    const rawHash = (window.location.hash || "").replace(/^#/, "").trim();
    if (!rawHash) return false;

    const params = {};
    rawHash.split("&").forEach((seg) => {
      const eqIdx = seg.indexOf("=");
      if (eqIdx > 0) {
        const k = seg.slice(0, eqIdx).trim().toLowerCase();
        const v = seg.slice(eqIdx + 1).trim();
        params[k] = v;
      }
    });

    let hasWhOrAge = false;
    if (params.wh !== undefined) {
      state.whOnly = params.wh === "1" || params.wh.toLowerCase() === "true";
      hasWhOrAge = true;
    } else if (params.rank !== undefined || params.compare !== undefined) {
      state.whOnly = false;
    }

    if (params.age !== undefined) {
      const parsedAge = parseInt(params.age, 10);
      if (Number.isFinite(parsedAge) && parsedAge >= 15 && parsedAge <= 45) {
        state.userAge = parsedAge;
      } else {
        state.userAge = null;
      }
      hasWhOrAge = true;
    } else if (params.rank !== undefined || params.compare !== undefined) {
      state.userAge = null;
    }
    state.whAgeHintVisible = false;

    let hasRank = false;
    if (params.rank) {
      const match = /^(\d{1,2}),(\d{1,2}),(\d{1,2}),([a-z_]+)$/i.exec(params.rank);
      if (match) {
        const clampW = (v) => Math.max(0, Math.min(10, parseInt(v, 10) || 0));
        const emp = clampW(match[1]);
        const unemp = clampW(match[2]);
        const wage = clampW(match[3]);
        const rawMode = match[4].toLowerCase();
        const wageMode = rawMode === "all" || rawMode === "all_age_ppp" ? "all_age_ppp" : "youth";

        state.customWeights = { emp, unemp, wage };
        state.customWageMode = wageMode;

        const empSlider = document.getElementById("weightEmpSlider");
        const unempSlider = document.getElementById("weightUnempSlider");
        const wageSlider = document.getElementById("weightWageSlider");
        if (empSlider) empSlider.value = String(emp);
        if (unempSlider) unempSlider.value = String(unemp);
        if (wageSlider) wageSlider.value = String(wage);
        hasRank = true;
      }
    }

    state.customPreset = detectCustomPresetKey(
      state.customWeights.emp,
      state.customWeights.unemp,
      state.customWeights.wage,
      state.whOnly
    );

    let hasCompare = false;
    if (params.compare !== undefined) {
      const knownIsos = new Set((state.overviewCountries || []).map((c) => c.iso_code));
      const parsedIsos = [];
      params.compare
        .split(",")
        .map((s) => s.trim().toUpperCase())
        .forEach((iso) => {
          if (iso && knownIsos.has(iso) && !parsedIsos.includes(iso) && parsedIsos.length < 3) {
            parsedIsos.push(iso);
          }
        });
      if (parsedIsos.length > 0) {
        state.compareIsos = parsedIsos;
        state.compareUserModified = true;
        hasCompare = true;
      }
    }

    let hasHrdk = false;
    if (params.hrdk !== undefined) {
      const parsedYr = parseInt(params.hrdk, 10);
      if (Number.isFinite(parsedYr) && parsedYr >= 2013 && parsedYr <= 2025) {
        state.hrdkYear = parsedYr;
      }
      hasHrdk = true;
    }

    if (!hasRank && !hasCompare && !hasWhOrAge && !hasHrdk) return false;

    syncAgeAndWhInputsToDom();
    renderCustomRanking();
    renderCompareView({ skipChartResize: true });
    renderHrdkView({ skipChartResize: true });
    if (state.activeDetail) {
      renderDetailWorkingHolidayCard(state.activeDetail);
    }

    if (hasHrdk && !hasCompare) {
      switchBottomView("hrdk", { updateHash: false });
    } else if (hasCompare) {
      switchBottomView("compare", { updateHash: false });
    } else {
      switchBottomView("custom_rank", { updateHash: false });
    }

    if (opts.scrollIfMatched) {
      const sectionEl = document.getElementById("fullRankingSection");
      if (sectionEl) {
        requestAnimationFrame(() => {
          sectionEl.scrollIntoView({ behavior: "smooth", block: "start" });
        });
      }
    }
    return true;
  }

  /**
   * 43개국 전체 기준으로 각 지표를 0~100점으로 min-max 정규화하는 공통 함수.
   * '나만의 국가 순위'와 '나라 비교'(가로 막대 그래프)가 동일한 이 함수를 함께 호출한다.
   */
  function computeNormalizedCountryScores(allCountries, wageMode = "youth") {
    const list = allCountries || [];
    const useAllAgeWage = wageMode === "all_age_ppp";
    const getRawWage = (c) => {
      const v = useAllAgeWage ? c.avg_wage_ppp_usd : c.youth_wage_ppp_monthly;
      return v !== null && v !== undefined && Number.isFinite(Number(v)) ? Number(v) : null;
    };

    const empVals = list
      .map((c) => Number(c.youth_employment_rate))
      .filter((v) => Number.isFinite(v));
    const unempVals = list
      .map((c) => Number(c.youth_unemployment_rate))
      .filter((v) => Number.isFinite(v));
    const wageVals = list
      .map(getRawWage)
      .filter((v) => v !== null && Number.isFinite(v));

    const empMin = empVals.length ? Math.min(...empVals) : 0;
    const empMax = empVals.length ? Math.max(...empVals) : 100;
    const unempMin = unempVals.length ? Math.min(...unempVals) : 0;
    const unempMax = unempVals.length ? Math.max(...unempVals) : 100;
    const wageMin = wageVals.length ? Math.min(...wageVals) : 0;
    const wageMax = wageVals.length ? Math.max(...wageVals) : 100;

    const scoreByIso = new Map();
    list.forEach((c) => {
      const rawEmp = Number(c.youth_employment_rate);
      const rawUnemp = Number(c.youth_unemployment_rate);
      const rawWage = getRawWage(c);

      const sEmp =
        Number.isFinite(rawEmp) && empMax > empMin
          ? ((rawEmp - empMin) / (empMax - empMin)) * 100
          : null;
      const sUnemp =
        Number.isFinite(rawUnemp) && unempMax > unempMin
          ? ((unempMax - rawUnemp) / (unempMax - unempMin)) * 100
          : null;
      const sWage =
        rawWage !== null && wageMax > wageMin
          ? ((rawWage - wageMin) / (wageMax - wageMin)) * 100
          : null;

      scoreByIso.set(c.iso_code, { sEmp, sUnemp, sWage, rawWage });
    });

    return scoreByIso;
  }

  function computeCustomRankings(opts = {}) {
    const allCountries = state.overviewCountries || [];
    const { emp: wEmp, unemp: wUnemp, wage: wWage } = state.customWeights;
    const totalWeight = wEmp + wUnemp + wWage;
    const wageMode = opts.wageModeOverride || state.customWageMode;
    const useAllAgeWage = wageMode === "all_age_ppp";
    const activeScope = opts.scopeOverride || state.rankScope;
    const activeRegion = opts.regionOverride || (opts.scopeOverride === "all" ? "all" : state.regionFilter);
    const applyWhFilter = opts.ignoreWhFilter ? false : Boolean(state.whOnly);

    // 1) 필터와 무관하게 43개국 전체 기준으로 각 지표 min-max 산출 (공통 정규화 함수 호출 — 점수 기준 불변)
    const normMap = computeNormalizedCountryScores(allCountries, wageMode);

    // 대한민국 기준 점수 (워홀 필터 시 상단 회색 줄 '기준: 대한민국 53.1점' 표시용)
    let korRefScore = null;
    if (totalWeight > 0) {
      const korNorm = normMap.get("KOR");
      if (
        korNorm &&
        (wEmp === 0 || korNorm.sEmp !== null) &&
        (wUnemp === 0 || korNorm.sUnemp !== null) &&
        (wWage === 0 || korNorm.sWage !== null)
      ) {
        korRefScore =
          ((wEmp > 0 ? wEmp * korNorm.sEmp : 0) +
            (wUnemp > 0 ? wUnemp * korNorm.sUnemp : 0) +
            (wWage > 0 ? wWage * korNorm.sWage : 0)) /
          totalWeight;
      }
    }

    // 2) 그룹 필터(전체 / OECD / 비OECD) 적용 (점수·순위 번호 계산은 지역 필터 전 전체 범위 기준 유지)
    const scopedCountries = allCountries.filter((c) => {
      if (activeScope === "oecd") return Boolean(c.is_oecd);
      if (activeScope === "non_oecd") return !c.is_oecd;
      return true;
    });

    if (totalWeight === 0) {
      return {
        allZeroWeights: true,
        totalWeight: 0,
        ranked: [],
        excluded: [],
        overallRankedCount: 0,
        normMap,
        korRefScore: null,
      };
    }

    const ranked = [];
    const excluded = [];

    scopedCountries.forEach((c) => {
      const norm = normMap.get(c.iso_code) || { sEmp: null, sUnemp: null, sWage: null, rawWage: null };
      const { sEmp, sUnemp, sWage, rawWage } = norm;

      // 워킹홀리데이 필터 켜짐: wh_status === '시행' 및(나이 입력 시) 나이 조건 충족 국가만 순위에 유지
      if (applyWhFilter) {
        if (c.iso_code === "KOR") {
          // 대한민국은 순위에서 빠지고 목록 맨 위 회색 기준 줄에 표시
          return;
        }
        if (c.wh_status === "발효 예정") {
          excluded.push({
            country: c,
            reason: "협정 발효 예정",
          });
          return;
        }
        if (c.wh_status !== "시행") {
          excluded.push({
            country: c,
            reason: "워홀 협정 없음",
          });
          return;
        }
        if (state.userAge !== null && !isCountryWhAgeEligible(c, state.userAge)) {
          if (c.iso_code === "JPN" && Number(state.userAge) > Number(c.wh_age_max)) {
            excluded.push({
              country: c,
              reason: "원칙적으로 만 25세까지 (부득이한 사정이 인정되면 30세)",
            });
          } else {
            excluded.push({
              country: c,
              reason: `나이 조건 안 맞음 (만 ${Number(c.wh_age_min)}~${Number(c.wh_age_max)}세)`,
            });
          }
          return;
        }
      }

      // 중요도가 0보다 큰 지표에 값이 없는 나라는 순위에서 제외
      const missingReasons = [];
      if (wEmp > 0 && sEmp === null) {
        missingReasons.push("청년 고용률 자료 없음");
      }
      if (wUnemp > 0 && sUnemp === null) {
        missingReasons.push("청년 실업률 자료 없음");
      }
      if (wWage > 0 && sWage === null) {
        missingReasons.push(useAllAgeWage ? "전 연령 연봉 자료 없음" : "청년 임금 자료 없음");
      }

      if (missingReasons.length > 0) {
        excluded.push({
          country: c,
          reason: missingReasons.join(", "),
        });
        return;
      }

      // 중요도가 0인 지표는 계산에서 완전히 제외
      const contribEmp = wEmp > 0 ? (wEmp * sEmp) / totalWeight : 0;
      const contribUnemp = wUnemp > 0 ? (wUnemp * sUnemp) / totalWeight : 0;
      const contribWage = wWage > 0 ? (wWage * sWage) / totalWeight : 0;
      const totalScore = contribEmp + contribUnemp + contribWage;

      ranked.push({
        country: c,
        sEmp,
        sUnemp,
        sWage,
        contribEmp,
        contribUnemp,
        contribWage,
        totalScore,
        rawWage,
      });
    });

    ranked.sort((a, b) => {
      if (Math.abs(b.totalScore - a.totalScore) > 1e-12) {
        return b.totalScore - a.totalScore;
      }
      return a.country.country_kr.localeCompare(b.country.country_kr, "ko");
    });

    ranked.forEach((item, idx) => {
      item.rank = idx + 1;
    });

    const overallRankedCount = ranked.length;
    const finalRanked =
      activeRegion && activeRegion !== "all"
        ? ranked.filter((item) => matchesRegionFilter(item.country, activeRegion))
        : ranked;
    const finalExcluded =
      activeRegion && activeRegion !== "all"
        ? excluded.filter((ex) => matchesRegionFilter(ex.country, activeRegion))
        : excluded;

    return {
      allZeroWeights: false,
      totalWeight,
      ranked: finalRanked,
      excluded: finalExcluded,
      overallRankedCount,
      normMap,
      korRefScore,
    };
  }

  function formatCustomRawMetrics(c, useAllAgeWage) {
    const empStr = `고용률 ${Number(c.youth_employment_rate).toFixed(1)}%`;
    const unempStr = `실업률 ${Number(c.youth_unemployment_rate).toFixed(1)}%`;
    let wageStr = "";
    if (useAllAgeWage) {
      wageStr = `전 연령 연봉 $${Math.round(Number(c.avg_wage_ppp_usd)).toLocaleString()}`;
    } else if (c.youth_wage_ppp_monthly !== null && c.youth_wage_ppp_monthly !== undefined) {
      wageStr = `청년 임금 월 $${Math.round(Number(c.youth_wage_ppp_monthly)).toLocaleString()}`;
    } else {
      wageStr = "청년 임금 자료 없음";
    }
    return `${empStr} · ${unempStr} · ${wageStr}`;
  }

  function renderCustomRanking() {
    const listEl = document.getElementById("customRankList");
    if (!listEl) return;

    const { emp: wEmp, unemp: wUnemp, wage: wWage } = state.customWeights;
    const totalWeight = wEmp + wUnemp + wWage;
    const useAllAgeWage = state.customWageMode === "all_age_ppp";
    const isCardView = state.customView === "card";
    const sortMode = state.customSort || "score";

    // 컨트롤 UI 상태 동기화
    syncAgeAndWhInputsToDom();
    document.querySelectorAll(".custom-preset-btn").forEach((btn) => {
      btn.classList.toggle("active", btn.getAttribute("data-preset") === state.customPreset);
    });
    document.querySelectorAll(".custom-wage-mode-btn").forEach((btn) => {
      btn.classList.toggle("active", btn.getAttribute("data-custom-wage") === state.customWageMode);
    });
    const allAgeNoticeEl = document.getElementById("customAllAgeNotice");
    if (allAgeNoticeEl) {
      allAgeNoticeEl.hidden = !useAllAgeWage;
    }

    // 결과 도구줄(정렬 선택지 이름·선택값 및 목록/카드 버튼 상태) 동기화
    const wageOptEl = document.getElementById("customSortWageOption");
    if (wageOptEl) {
      wageOptEl.textContent = useAllAgeWage ? "전 연령 연봉 높은 순" : "청년 임금 높은 순";
    }
    const sortSelectEl = document.getElementById("customSortSelect");
    if (sortSelectEl && sortSelectEl.value !== sortMode) {
      sortSelectEl.value = sortMode;
    }
    document.querySelectorAll(".custom-view-btn[data-custom-view]").forEach((btn) => {
      const active = btn.getAttribute("data-custom-view") === state.customView;
      btn.classList.toggle("active", active);
      btn.setAttribute("aria-pressed", active ? "true" : "false");
    });

    listEl.classList.toggle("is-list-view", !isCardView);
    listEl.classList.toggle("is-card-view", isCardView);

    const fmtWeightHtml = (w) => {
      const pct = totalWeight > 0 ? Math.round((w / totalWeight) * 100) : 0;
      return `<strong class="weight-num-circle">${w}</strong> <em>(${pct}%)</em>`;
    };
    const empDisp = document.getElementById("weightEmpDisplay");
    const unempDisp = document.getElementById("weightUnempDisplay");
    const wageDisp = document.getElementById("weightWageDisplay");
    if (empDisp) empDisp.innerHTML = fmtWeightHtml(wEmp);
    if (unempDisp) unempDisp.innerHTML = fmtWeightHtml(wUnemp);
    if (wageDisp) wageDisp.innerHTML = fmtWeightHtml(wWage);

    const { allZeroWeights, ranked, excluded, overallRankedCount, korRefScore } = computeCustomRankings();

    const toolbarSummaryEl = document.getElementById("customToolbarSummary");
    const whKorRefEl = document.getElementById("customWhKorRefBar");
    const korPinEl = document.getElementById("customKorPinnedBanner");
    const showAllWrap = document.getElementById("customShowAllWrap");
    const showAllBtn = document.getElementById("toggleCustomShowAllBtn");
    const korBadgeEl = document.getElementById("korRankSummaryBadge");
    const captionEl = document.getElementById("rankingSortCaption");

    const sortSummaryLabels = {
      score: "종합 점수",
      emp: "청년 고용률 높은 순",
      unemp: "청년 실업률 낮은 순",
      wage: useAllAgeWage ? "전 연령 연봉 높은 순" : "청년 임금 높은 순",
      name: "이름순(가나다)",
    };
    const sortSummaryTxt = sortSummaryLabels[sortMode] || "종합 점수";

    // 제외된 나라 섹션 갱신 ('비교에 추가(＋)' 버튼 함께 제공)
    const exSummaryEl = document.getElementById("customExcludedSummary");
    const exListEl = document.getElementById("customExcludedList");
    if (exSummaryEl) {
      exSummaryEl.textContent =
        excluded.length > 0
          ? `제외된 나라 (${excluded.length}개국)`
          : "제외된 나라 (0개국 — 모든 국가 포함)";
    }
    if (exListEl) {
      exListEl.innerHTML =
        excluded.length > 0
          ? excluded
              .map(
                (ex) =>
                  `<li class="excluded-country-item"><span><strong>${escapeHtml(ex.country.country_kr)}</strong>: ${escapeHtml(ex.reason)}</span><button type="button" class="row-add-compare-btn sm" data-add-compare-iso="${escapeHtml(ex.country.iso_code)}">비교에 추가(＋)</button></li>`
              )
              .join("")
          : '<li class="excluded-empty-msg">현재 조건에서 제외된 나라가 없습니다.</li>';
    }

    if (allZeroWeights) {
      if (toolbarSummaryEl) {
        toolbarSummaryEl.textContent = `0개국 · 정렬: ${sortSummaryTxt}`;
      }
      if (whKorRefEl) whKorRefEl.hidden = true;
      if (korPinEl) korPinEl.hidden = true;
      if (showAllWrap) showAllWrap.hidden = true;
      if (korBadgeEl && state.bottomView === "custom_rank") {
        korBadgeEl.textContent = "나만의 국가 순위: 중요도를 설정해 주세요";
      }
      if (captionEl && state.bottomView === "custom_rank") {
        captionEl.innerHTML = "슬라이더 중요도를 하나 이상 올리면 맞춤형 국가 순위가 계산됩니다.";
      }
      listEl.innerHTML = '<div class="custom-zero-msg">중요도를 하나 이상 올려 주세요</div>';
      return;
    }

    const korItem = ranked.find((item) => item.country.iso_code === "KOR") || null;
    const totalScopeCount = overallRankedCount || ranked.length;

    // 워홀만 보기 또는 지역·범위 필터로 대한민국이 순위 목록에서 빠졌을 때 맨 위 회색 줄 '기준: 대한민국 53.1점' 유지
    if (whKorRefEl) {
      if ((state.whOnly || !korItem) && korRefScore !== null) {
        whKorRefEl.textContent = `기준: 대한민국 ${korRefScore.toFixed(1)}점`;
        whKorRefEl.hidden = false;
      } else {
        whKorRefEl.hidden = true;
      }
    }
    if (korBadgeEl && state.bottomView === "custom_rank") {
      if (state.whOnly) {
        const ageSummary = state.userAge !== null ? `만 ${state.userAge}세 · ` : "";
        korBadgeEl.textContent =
          korRefScore !== null
            ? `워홀 가능국 ${ranked.length}개국 (${ageSummary}기준: 대한민국 ${korRefScore.toFixed(1)}점)`
            : `워홀 가능국 ${ranked.length}개국`;
      } else {
        korBadgeEl.textContent = korItem
          ? `대한민국: ${totalScopeCount}개국 중 ${korItem.rank}위 (종합 ${korItem.totalScore.toFixed(1)}점)`
          : `현재 필터 대상: ${ranked.length}개국`;
      }
    }
    if (captionEl && state.bottomView === "custom_rank") {
      const wageLabel = useAllAgeWage ? "전 연령 평균 연봉(PPP)" : "청년 임금(15~24세)";
      const whTag = state.whOnly
        ? ` · <strong>워홀·YMS 가능국 필터 켜짐${state.userAge !== null ? `(만 ${state.userAge}세)` : ""}</strong>`
        : "";
      captionEl.innerHTML =
        `현재 가중치: <strong>고용률 ${wEmp} · 실업률 ${wUnemp} · ${escapeHtml(wageLabel)} ${wWage}</strong>${whTag} — 항목을 클릭하면 해당 국가 상세 패널로 이동합니다.`;
    }

    // 보이는 순서만 정렬 전환 (item.rank 종합 점수 순위 번호는 항상 그대로 보존)
    const sortedRanked = [...ranked].sort((a, b) => {
      if (sortMode === "emp") {
        const diff = Number(b.country.youth_employment_rate) - Number(a.country.youth_employment_rate);
        if (Math.abs(diff) > 1e-9) return diff;
      } else if (sortMode === "unemp") {
        const diff = Number(a.country.youth_unemployment_rate) - Number(b.country.youth_unemployment_rate);
        if (Math.abs(diff) > 1e-9) return diff;
      } else if (sortMode === "wage") {
        const aHas = a.rawWage !== null && Number.isFinite(a.rawWage);
        const bHas = b.rawWage !== null && Number.isFinite(b.rawWage);
        if (aHas !== bHas) return aHas ? -1 : 1;
        if (aHas && bHas) {
          const diff = Number(b.rawWage) - Number(a.rawWage);
          if (Math.abs(diff) > 1e-9) return diff;
        }
      } else if (sortMode === "name") {
        return a.country.country_kr.localeCompare(b.country.country_kr, "ko");
      }
      return a.rank - b.rank;
    });

    const visibleItems = state.customShowAll ? sortedRanked : sortedRanked.slice(0, 10);

    if (toolbarSummaryEl) {
      if (sortedRanked.length === 0) {
        toolbarSummaryEl.textContent = `0개국 · 정렬: ${sortSummaryTxt}`;
      } else if (!state.customShowAll && sortedRanked.length > 10) {
        toolbarSummaryEl.textContent = `${sortedRanked.length}개국 중 상위 ${visibleItems.length}개 · 정렬: ${sortSummaryTxt}`;
      } else {
        toolbarSummaryEl.textContent = `${sortedRanked.length}개국 모두 · 정렬: ${sortSummaryTxt}`;
      }
    }

    const activeCompareSet = new Set(getEffectiveCompareIsos());
    const korVisibleInSlice = visibleItems.some((item) => item.country.iso_code === "KOR");

    // 대한민국이 현재 상위 10개 표시 범위 밖이고 접힌 상태일 때 상단 고정 배너 표시 (목록·카드 두 보기 공통)
    if (korPinEl) {
      if (!state.whOnly && korItem && !state.customShowAll && !korVisibleInSlice) {
        const korWageScoreTxt =
          korItem.sWage !== null ? ` · ${useAllAgeWage ? "전 연령 연봉" : "청년 임금"} ${korItem.sWage.toFixed(1)}` : "";
        const korInCompare = activeCompareSet.has("KOR");
        korPinEl.dataset.iso = "KOR";
        korPinEl.innerHTML = `
          <div class="kor-pin-main">
            <span class="row-tag-pill kor">기준국</span>
            <strong>대한민국: ${totalScopeCount}개국 중 ${korItem.rank}위</strong>
            <span class="kor-pin-score">${korItem.totalScore.toFixed(1)}점</span>
          </div>
          <div class="kor-pin-sub">
            <span>${escapeHtml(formatCustomRawMetrics(korItem.country, useAllAgeWage))}</span>
            <span class="kor-pin-norm">(지표 점수: 고용률 ${korItem.sEmp.toFixed(1)} · 실업률 ${korItem.sUnemp.toFixed(1)}${escapeHtml(korWageScoreTxt)})</span>
            <button
              type="button"
              class="row-add-compare-btn ${korInCompare ? "in-compare" : ""}"
              data-add-compare-iso="KOR"
              title="대한민국을 나라 비교 목록에 추가"
            >
              비교에 추가(＋)
            </button>
          </div>
        `;
        korPinEl.hidden = false;
      } else {
        korPinEl.hidden = true;
      }
    }

    if (visibleItems.length === 0) {
      listEl.innerHTML = state.whOnly
        ? '<div class="custom-zero-msg wh-empty-msg">입력한 나이로 갈 수 있는 워킹홀리데이 나라가 없어요. 대부분 만 18~30세이고, 일부 나라는 34·35세까지예요.</div>'
        : '<div class="custom-zero-msg">조건에 해당하는 국가가 없습니다.</div>';
      if (showAllWrap) showAllWrap.hidden = true;
      return;
    }

    const useOverallPrefix = sortMode !== "score" || state.regionFilter !== "all";

    listEl.innerHTML = visibleItems
      .map((item) => {
        const c = item.country;
        const isKor = c.iso_code === "KOR";
        const isSelected = c.iso_code === window.ACTIVE_COUNTRY_ISO;
        const inCompare = activeCompareSet.has(c.iso_code);
        const rankCls = item.rank === 1 ? "top-1" : item.rank === 2 ? "top-2" : item.rank === 3 ? "top-3" : "";
        const rankBadgeText = useOverallPrefix ? `종합 ${item.rank}위` : `${item.rank}위`;
        const groupCls = c.is_oecd ? "oecd" : "non-oecd";
        const groupTxt = c.is_oecd ? "OECD" : "비OECD";
        const isNot2025 = Number(c.data_year) !== 2025;
        const whRowBadgeHtml = buildCustomRowWhBadgeHtml(c);

        const wScorePart =
          item.sWage !== null
            ? ` · ${useAllAgeWage ? "전 연령 연봉" : "청년 임금"} ${item.sWage.toFixed(1)}`
            : "";
        const barTooltip = `지표별 점수(0~100): 고용률 ${item.sEmp.toFixed(1)} · 실업률 ${item.sUnemp.toFixed(1)}${wScorePart}`;

        if (isCardView) {
          const cardTopBandCls =
            item.rank === 1 ? "card-top-1" : item.rank === 2 ? "card-top-2" : item.rank === 3 ? "card-top-3" : "";
          let cardWageLabel = "청년 임금";
          let cardWageVal = "자료 없음";
          if (useAllAgeWage) {
            cardWageLabel = "전 연령 연봉";
            cardWageVal = `$${Math.round(Number(c.avg_wage_ppp_usd)).toLocaleString()}`;
          } else if (c.youth_wage_ppp_monthly !== null && c.youth_wage_ppp_monthly !== undefined) {
            cardWageVal = `월 $${Math.round(Number(c.youth_wage_ppp_monthly)).toLocaleString()}`;
          }

          return `
            <div
              class="custom-rank-card ${cardTopBandCls} ${isKor ? "is-kor-card" : ""} ${isSelected ? "is-active-card" : ""}"
              role="listitem"
              tabindex="0"
              data-iso="${escapeHtml(c.iso_code)}"
              title="${escapeHtml(c.country_kr)} 상세 패널 열기"
            >
              <div class="custom-card-head">
                <span class="rank-num-pill ${rankCls}">${escapeHtml(rankBadgeText)}</span>
                <strong class="custom-card-score">${item.totalScore.toFixed(1)}<span class="custom-card-score-unit">점</span></strong>
              </div>

              <div class="custom-card-identity">
                <div class="custom-card-name-row">
                  <span class="rank-country-kr">${escapeHtml(c.country_kr)}</span>
                  <span class="rank-iso-code">(${escapeHtml(c.iso_code)})</span>
                  ${isKor ? '<span class="row-tag-pill kor">대한민국 강조</span>' : ""}
                </div>
                <div class="custom-card-badges">
                  <span class="mini-group-badge ${groupCls}">${groupTxt}</span>
                  ${whRowBadgeHtml}
                  ${isNot2025 ? `<span class="row-tag-pill year-warn">${Number(c.data_year)}년 자료</span>` : ""}
                </div>
              </div>

              <div class="custom-card-bar-wrap" title="${escapeHtml(barTooltip)}">
                <div class="custom-score-track">
                  ${item.contribEmp > 0 ? `<span class="score-seg emp" style="width:${item.contribEmp.toFixed(3)}%"></span>` : ""}
                  ${item.contribUnemp > 0 ? `<span class="score-seg unemp" style="width:${item.contribUnemp.toFixed(3)}%"></span>` : ""}
                  ${item.contribWage > 0 ? `<span class="score-seg wage" style="width:${item.contribWage.toFixed(3)}%"></span>` : ""}
                </div>
              </div>

              <div class="custom-card-metrics">
                <div class="custom-card-metric-item">
                  <span class="ccm-label">고용률</span>
                  <strong class="ccm-val">${Number(c.youth_employment_rate).toFixed(1)}%</strong>
                </div>
                <div class="custom-card-metric-item">
                  <span class="ccm-label">실업률</span>
                  <strong class="ccm-val">${Number(c.youth_unemployment_rate).toFixed(1)}%</strong>
                </div>
                <div class="custom-card-metric-item">
                  <span class="ccm-label">${escapeHtml(cardWageLabel)}</span>
                  <strong class="ccm-val">${escapeHtml(cardWageVal)}</strong>
                </div>
              </div>

              <div class="custom-card-footer">
                <button
                  type="button"
                  class="row-add-compare-btn custom-card-compare-btn ${inCompare ? "in-compare" : ""}"
                  data-add-compare-iso="${escapeHtml(c.iso_code)}"
                  title="${escapeHtml(c.country_kr)} 비교에 추가"
                >
                  비교에 추가(＋)
                </button>
              </div>
            </div>
          `;
        }

        return `
          <div
            class="custom-rank-row ${isKor ? "is-kor-row" : ""} ${isSelected ? "is-active-row" : ""}"
            role="listitem"
            tabindex="0"
            data-iso="${escapeHtml(c.iso_code)}"
            title="${escapeHtml(c.country_kr)} 상세 패널 열기"
          >
            <div class="custom-row-left">
              <span class="rank-num-pill ${rankCls}">${escapeHtml(rankBadgeText)}</span>
              <div class="custom-country-meta">
                <div class="custom-country-line">
                  <span class="rank-country-kr">${escapeHtml(c.country_kr)}</span>
                  <span class="rank-iso-code">(${escapeHtml(c.iso_code)})</span>
                  <span class="mini-group-badge ${groupCls}">${groupTxt}</span>
                  ${whRowBadgeHtml}
                  ${isKor ? '<span class="row-tag-pill kor">대한민국 강조</span>' : ""}
                  ${isNot2025 ? `<span class="row-tag-pill year-warn">${Number(c.data_year)}년 자료</span>` : ""}
                </div>
                <span class="custom-sub-scores">지표 점수: 고용률 ${item.sEmp.toFixed(1)} · 실업률 ${item.sUnemp.toFixed(1)}${escapeHtml(wScorePart)}</span>
              </div>
            </div>

            <div class="custom-row-bar-col" title="${escapeHtml(barTooltip)}">
              <div class="custom-score-track">
                ${item.contribEmp > 0 ? `<span class="score-seg emp" style="width:${item.contribEmp.toFixed(3)}%"></span>` : ""}
                ${item.contribUnemp > 0 ? `<span class="score-seg unemp" style="width:${item.contribUnemp.toFixed(3)}%"></span>` : ""}
                ${item.contribWage > 0 ? `<span class="score-seg wage" style="width:${item.contribWage.toFixed(3)}%"></span>` : ""}
              </div>
              <strong class="custom-total-score">${item.totalScore.toFixed(1)}</strong>
            </div>

            <div class="custom-row-right-group">
              <div class="custom-row-raw-vals">
                ${escapeHtml(formatCustomRawMetrics(c, useAllAgeWage))}
              </div>
              <button
                type="button"
                class="row-add-compare-btn ${inCompare ? "in-compare" : ""}"
                data-add-compare-iso="${escapeHtml(c.iso_code)}"
                title="${escapeHtml(c.country_kr)} 비교에 추가"
              >
                비교에 추가(＋)
              </button>
            </div>
          </div>
        `;
      })
      .join("");

    if (showAllWrap && showAllBtn) {
      if (sortedRanked.length > 10) {
        showAllWrap.hidden = false;
        showAllBtn.textContent = state.customShowAll
          ? "상위 10개만 보기 ▲"
          : `전체 보기 (${sortedRanked.length}개국 모두 보기 ▼)`;
      } else {
        showAllWrap.hidden = true;
      }
    }
  }

  /* ---------------- 2-C. '나라 비교' 설정 배열·자동 요약·경고·가로 막대 그래프 ---------------- */
  const COMPARE_NON_KOR_PALETTE = ["#1d4ed8", "#0d9488", "#d97706"];

  function hasFinalBatchim(word) {
    const str = String(word || "").trim();
    if (!str) return false;
    const code = str.charCodeAt(str.length - 1);
    if (code >= 0xac00 && code <= 0xd7a3) {
      return (code - 0xac00) % 28 !== 0;
    }
    return false;
  }

  function withTopicParticle(word) {
    return `${word}${hasFinalBatchim(word) ? "은" : "는"}`;
  }

  function withObjectParticle(word) {
    return `${word}${hasFinalBatchim(word) ? "을" : "를"}`;
  }

  function formatDollarDiffWithMultiple(val, baseVal) {
    if (val === null || baseVal === null || !Number.isFinite(val) || !Number.isFinite(baseVal) || baseVal <= 0) {
      return null;
    }
    const diff = Math.round(val - baseVal);
    const mult = (val / baseVal).toFixed(2);
    let diffTxt = "$0";
    if (diff > 0) {
      diffTxt = `+$${diff.toLocaleString()}`;
    } else if (diff < 0) {
      diffTxt = `-$${Math.abs(diff).toLocaleString()}`;
    }
    return {
      diff,
      text: `${diffTxt} (${mult}배)`,
    };
  }

  /**
   * '나라 비교' 표의 행 정의 단일 설정 배열.
   * 추후 워킹홀리데이 가능 여부, 한국 청년 해외취업자 수, 세후 연봉, 직무별 인력 부족도 등
   * 신규 행을 추가할 때는 이 배열에 설정 객체 하나만 추가하면 표 전체에 자동 반영된다.
   */
  const COMPARE_ROW_SPECS = [
    {
      id: "youth_employment_rate",
      label: "청년 고용률",
      subLabel: "높을수록 좋음 (%)",
      highlightBest: true,
      higherIsBetter: true,
      precision: 1,
      getNumeric: (c) => {
        const v = Number(c.youth_employment_rate);
        return Number.isFinite(v) ? v : null;
      },
      renderValueHtml: (c) => {
        const v = Number(c.youth_employment_rate);
        if (!Number.isFinite(v)) return '<span class="cmp-missing">자료 없음</span>';
        return `<strong class="cmp-main-val">${v.toFixed(1)}%</strong>`;
      },
      renderDiffHtml: (c, base) => {
        const v = Number(c.youth_employment_rate);
        const bv = Number(base.youth_employment_rate);
        if (!Number.isFinite(v) || !Number.isFinite(bv)) return "";
        const diff = v - bv;
        const cls = diff > 0 ? "diff-good" : diff < 0 ? "diff-bad" : "diff-neutral";
        return `<span class="cmp-diff ${cls}">${escapeHtml(formatSignedPct(diff, "%p"))}</span>`;
      },
    },
    {
      id: "youth_unemployment_rate",
      label: "청년 실업률",
      subLabel: "낮을수록 좋음 (%)",
      highlightBest: true,
      higherIsBetter: false,
      precision: 1,
      getNumeric: (c) => {
        const v = Number(c.youth_unemployment_rate);
        return Number.isFinite(v) ? v : null;
      },
      renderValueHtml: (c) => {
        const v = Number(c.youth_unemployment_rate);
        if (!Number.isFinite(v)) return '<span class="cmp-missing">자료 없음</span>';
        return `<strong class="cmp-main-val">${v.toFixed(1)}%</strong>`;
      },
      renderDiffHtml: (c, base) => {
        const v = Number(c.youth_unemployment_rate);
        const bv = Number(base.youth_unemployment_rate);
        if (!Number.isFinite(v) || !Number.isFinite(bv)) return "";
        const diff = v - bv;
        // 실업률은 올라가면 나빠지므로 빨강(diff-bad), 내려가면 초록(diff-good)
        const cls = diff < 0 ? "diff-good" : diff > 0 ? "diff-bad" : "diff-neutral";
        return `<span class="cmp-diff ${cls}">${escapeHtml(formatSignedPct(diff, "%p"))}</span>`;
      },
    },
    {
      id: "youth_wage_ppp_monthly",
      label: "청년 임금",
      subLabel: "15~24세 월평균 (2021 PPP)",
      highlightBest: true,
      higherIsBetter: true,
      precision: 0,
      getNumeric: (c) => {
        const v = c.youth_wage_ppp_monthly;
        return v !== null && v !== undefined && Number.isFinite(Number(v)) ? Number(v) : null;
      },
      renderValueHtml: (c) => {
        const raw = c.youth_wage_ppp_monthly;
        if (raw === null || raw === undefined || !Number.isFinite(Number(raw))) {
          return '<span class="cmp-missing">자료 없음</span>';
        }
        const val = Math.round(Number(raw));
        const wy = c.youth_wage_year ? Number(c.youth_wage_year) : null;
        const dy = Number(c.data_year);
        const yrSuffix = wy && Number.isFinite(dy) && wy !== dy ? ` <span class="cmp-year-tag">(${wy}년)</span>` : "";
        return `<strong class="cmp-main-val">월 $${val.toLocaleString()}</strong>${yrSuffix}`;
      },
      renderDiffHtml: (c, base) => {
        const v = c.youth_wage_ppp_monthly !== null && c.youth_wage_ppp_monthly !== undefined ? Number(c.youth_wage_ppp_monthly) : null;
        const bv = base.youth_wage_ppp_monthly !== null && base.youth_wage_ppp_monthly !== undefined ? Number(base.youth_wage_ppp_monthly) : null;
        const res = formatDollarDiffWithMultiple(v, bv);
        if (!res) return "";
        const cls = res.diff > 0 ? "diff-good" : res.diff < 0 ? "diff-bad" : "diff-neutral";
        return `<span class="cmp-diff ${cls}">${escapeHtml(res.text)}</span>`;
      },
    },
    {
      id: "all_age_wage_ppp",
      label: "전 연령 평균 연봉",
      subLabel: "전 연령 PPP 실질 · 명목 병기",
      highlightBest: true,
      higherIsBetter: true,
      precision: 0,
      getNumeric: (c) => {
        const v = Number(c.avg_wage_ppp_usd);
        return Number.isFinite(v) ? v : null;
      },
      renderValueHtml: (c) => {
        const ppp = Number(c.avg_wage_ppp_usd);
        const nom = Number(c.avg_wage_nominal_usd);
        if (!Number.isFinite(ppp)) {
          return '<span class="cmp-missing">자료 없음</span>';
        }
        const nomHtml = Number.isFinite(nom)
          ? `<span class="cmp-sub-nominal">명목 $${Math.round(nom).toLocaleString()}</span>`
          : "";
        return `<div class="cmp-all-age-stack"><strong class="cmp-main-val">$${Math.round(ppp).toLocaleString()}</strong>${nomHtml}</div>`;
      },
      renderDiffHtml: (c, base) => {
        const v = Number(c.avg_wage_ppp_usd);
        const bv = Number(base.avg_wage_ppp_usd);
        const res = formatDollarDiffWithMultiple(v, bv);
        if (!res) return "";
        const cls = res.diff > 0 ? "diff-good" : res.diff < 0 ? "diff-bad" : "diff-neutral";
        return `<span class="cmp-diff ${cls}">${escapeHtml(res.text)}</span>`;
      },
    },
    {
      id: "custom_rank_score",
      label: "나만의 순위 점수",
      getSubLabel: (ctx) => {
        const { emp, unemp, wage } = state.customWeights;
        const modeTxt = state.customWageMode === "all_age_ppp" ? "전 연령 연봉" : "청년 임금";
        return `중요도 ${emp}·${unemp}·${wage} (${modeTxt})`;
      },
      highlightBest: true,
      higherIsBetter: true,
      precision: 1,
      getNumeric: (c, ctx) => {
        if (ctx.customAllRanking.allZeroWeights) return null;
        const item = ctx.rankedByIso.get(c.iso_code);
        return item ? item.totalScore : null;
      },
      renderValueHtml: (c, ctx) => {
        if (ctx.customAllRanking.allZeroWeights) {
          return '<span class="cmp-missing">중요도를 하나 이상 올려 주세요</span>';
        }
        const item = ctx.rankedByIso.get(c.iso_code);
        if (item) {
          return `<strong class="cmp-main-val">${item.totalScore.toFixed(1)}점</strong> <span class="cmp-rank-meta">· ${ctx.totalRankedCount}개국 중 ${item.rank}위</span>`;
        }
        const ex = ctx.excludedByIso.get(c.iso_code);
        if (ex) {
          return `<span class="cmp-excluded-reason">순위 제외(${escapeHtml(ex.reason)})</span>`;
        }
        return '<span class="cmp-missing">자료 없음</span>';
      },
      renderDiffHtml: (c, base, ctx) => {
        if (ctx.customAllRanking.allZeroWeights) return "";
        const item = ctx.rankedByIso.get(c.iso_code);
        const baseItem = ctx.rankedByIso.get(base.iso_code);
        if (!item || !baseItem) return "";
        const diff = Number(item.totalScore.toFixed(1)) - Number(baseItem.totalScore.toFixed(1));
        const sign = diff > 0 ? "+" : "";
        const cls = diff > 0 ? "diff-good" : diff < 0 ? "diff-bad" : "diff-neutral";
        return `<span class="cmp-diff ${cls}">${sign}${diff.toFixed(1)}점</span>`;
      },
    },
    {
      id: "hrdk_overseas_2025",
      label: "한국 청년 해외취업자(2025년)",
      subLabel: "공단 지원 기준 · 최다 표시",
      highlightBest: false,
      highlightMost: true,
      higherIsBetter: null,
      precision: 0,
      getNumeric: (c) => {
        if (!c.hrdk_is_top10) return null;
        const v = Number(c.hrdk_2025_count);
        return Number.isFinite(v) ? v : null;
      },
      renderValueHtml: (c) => {
        if (c.iso_code === "KOR") {
          return '<span class="cmp-wh-dash">-</span>';
        }
        if (!c.hrdk_is_top10 || c.hrdk_2025_count === null || c.hrdk_2025_count === undefined) {
          return '<span class="cmp-missing">기타에 포함</span>';
        }
        const cnt = Math.round(Number(c.hrdk_2025_count));
        const pct = Number(c.hrdk_2025_share_pct);
        return `<strong class="cmp-main-val">${cnt.toLocaleString()}명</strong> <span class="cmp-rank-meta">(${pct.toFixed(1)}%)</span>`;
      },
      renderDiffHtml: () => "",
    },
    {
      id: "working_holiday",
      label: "워킹홀리데이",
      getSubLabel: () =>
        state.userAge !== null
          ? `내 조건 만 ${state.userAge}세 반영 (최고 비교 제외)`
          : "연령 · 인원 · 신청 · 체류기간",
      highlightBest: false,
      higherIsBetter: null,
      getNumeric: () => null,
      getCellClass: (c) => {
        if (c.iso_code === "KOR" || c.wh_status !== "시행") return "";
        return isCountryWhAgeEligible(c, state.userAge)
          ? "is-wh-eligible-cell"
          : "is-wh-ineligible-cell";
      },
      renderValueHtml: (c) => {
        if (c.iso_code === "KOR") {
          return '<span class="cmp-wh-dash">-</span>';
        }
        if (c.wh_status === "발효 예정") {
          return '<span class="cmp-wh-pending">협정 발효 예정</span>';
        }
        if (c.wh_status !== "시행") {
          return '<span class="cmp-wh-none">협정 없음</span>';
        }
        const detailSummary = `만 ${Number(c.wh_age_min)}~${Number(c.wh_age_max)}세 · ${c.wh_quota_text} · ${c.wh_apply_period} · ${c.wh_stay_text}`;
        const jpnNoteHtml = c.wh_age_note
          ? `<span class="cmp-wh-subnote">${escapeHtml(c.wh_age_note)}</span>`
          : "";
        if (state.userAge === null) {
          return `<div class="cmp-wh-stack"><span class="cmp-wh-ok">가능 · ${escapeHtml(detailSummary)}</span>${jpnNoteHtml}</div>`;
        }
        if (isCountryWhAgeEligible(c, state.userAge)) {
          return `<div class="cmp-wh-stack"><span class="cmp-wh-ok">✓ 가능 · ${escapeHtml(detailSummary)}</span>${jpnNoteHtml}</div>`;
        }
        return `<div class="cmp-wh-stack"><span class="cmp-wh-fail">✗ 나이 조건 안 맞음 · ${escapeHtml(detailSummary)}</span>${jpnNoteHtml}</div>`;
      },
      renderDiffHtml: () => "",
    },
    {
      id: "data_criteria",
      label: "자료 기준",
      subLabel: "청년 연령 · 연도 · 임금 출처",
      highlightBest: false,
      higherIsBetter: null,
      getNumeric: () => null,
      renderValueHtml: (c, ctx) => {
        const base = ctx.baseCountry;
        const ageDiff = base && c.iso_code !== base.iso_code && c.youth_age_range !== base.youth_age_range;
        const yearWarn = Number(c.data_year) !== 2025 || (base && Number(c.data_year) !== Number(base.data_year));
        const wageSource = c.youth_wage_source
          ? `${c.youth_wage_source}${c.youth_wage_year && Number(c.youth_wage_year) !== Number(c.data_year) ? ` (${Number(c.youth_wage_year)}년)` : ""}`
          : "자료 없음";
        const noteHtml = c.youth_wage_note
          ? `<p class="cmp-wage-note">${escapeHtml(c.youth_wage_note)}</p>`
          : "";
        return `
          <div class="cmp-criteria-list">
            <div class="cmp-criteria-line">
              <span class="cmp-crit-k">청년 연령</span>
              <strong class="cmp-crit-v ${ageDiff ? "warn" : ""}">${escapeHtml(c.youth_age_range || "자료 없음")}</strong>
            </div>
            <div class="cmp-criteria-line">
              <span class="cmp-crit-k">기준연도</span>
              <strong class="cmp-crit-v ${yearWarn ? "warn" : ""}">${Number(c.data_year)}년</strong>
            </div>
            <div class="cmp-criteria-line">
              <span class="cmp-crit-k">청년 임금 출처</span>
              <strong class="cmp-crit-v">${escapeHtml(wageSource)}</strong>
            </div>
            ${noteHtml}
          </div>
        `;
      },
      renderDiffHtml: () => "",
    },
  ];

  function getDefaultCompareIsos() {
    const allCountries = state.overviewCountries || [];
    if (allCountries.length === 0) return ["KOR"];

    const { ranked } = computeCustomRankings({ scopeOverride: "all" });
    const picks = ["KOR"];
    for (const item of ranked) {
      const iso = item.country.iso_code;
      if (iso !== "KOR" && !picks.includes(iso)) {
        picks.push(iso);
      }
      if (picks.length >= 3) break;
    }

    // 모든 중요도가 0이어서 순위가 비어 있을 때의 안전한 기본값 폴백
    for (const fallbackIso of ["NLD", "DEU"]) {
      if (picks.length >= 3) break;
      if (!picks.includes(fallbackIso) && allCountries.some((c) => c.iso_code === fallbackIso)) {
        picks.push(fallbackIso);
      }
    }
    return picks.slice(0, 3);
  }

  function getEffectiveCompareIsos() {
    if (state.compareUserModified) {
      return state.compareIsos;
    }
    return getDefaultCompareIsos();
  }

  function getCompareColorMap(isos) {
    const map = new Map();
    let paletteIdx = 0;
    isos.forEach((iso) => {
      if (iso === "KOR") {
        map.set(iso, "#dc2626");
      } else {
        map.set(iso, COMPARE_NON_KOR_PALETTE[paletteIdx % COMPARE_NON_KOR_PALETTE.length]);
        paletteIdx += 1;
      }
    });
    return map;
  }

  function openCompareTabAndScroll() {
    hideCompareToast();
    switchBottomView("compare");
    const sectionEl = document.getElementById("fullRankingSection");
    if (sectionEl) {
      sectionEl.scrollIntoView({ behavior: "smooth", block: "start" });
    }
  }

  function renderCompareBasketBtn() {
    const btnEl = document.getElementById("compareBasketBtn");
    if (!btnEl) return;
    const allCountries = state.overviewCountries || [];
    const byIso = new Map(allCountries.map((c) => [c.iso_code, c]));
    const isos =
      allCountries.length > 0
        ? getEffectiveCompareIsos().filter((iso) => byIso.has(iso))
        : ["KOR", "NLD", "DEU"];
    const colorMap = getCompareColorMap(isos);

    const numEl = document.getElementById("compareBasketCountNum");
    const dotsEl = document.getElementById("compareBasketDots");
    if (numEl) {
      numEl.textContent = String(isos.length);
    }
    if (dotsEl) {
      dotsEl.innerHTML = isos
        .slice(0, 3)
        .map((iso) => {
          const cObj = byIso.get(iso);
          const color = colorMap.get(iso) || "#1d4ed8";
          const titleAttr = cObj ? `${cObj.country_kr} (${iso})` : iso;
          return `<span class="cb-dot" style="background:${color};" title="${escapeHtml(titleAttr)}"></span>`;
        })
        .join("");
    }
    btnEl.setAttribute("aria-label", `비교 중인 나라 ${isos.length}개, 비교 화면으로 이동`);
  }

  function hideCompareToast() {
    const toastEl = document.getElementById("compareToast");
    if (toastEl) {
      toastEl.hidden = true;
      toastEl.innerHTML = "";
    }
    if (compareToastTimer) {
      clearTimeout(compareToastTimer);
      compareToastTimer = null;
    }
  }

  function showRichCompareToast(innerHtml, tone = "ok", durationMs = 3800) {
    const toastEl = document.getElementById("compareToast");
    if (!toastEl) return;
    toastEl.innerHTML = `
      <div class="compare-toast-inner">
        ${innerHtml}
        <button type="button" class="toast-close-btn" data-toast-action="close" aria-label="알림 닫기" title="닫기">×</button>
      </div>
    `;
    toastEl.className = `compare-toast ${tone}`;
    toastEl.hidden = false;
    if (compareToastTimer) clearTimeout(compareToastTimer);
    compareToastTimer = setTimeout(() => {
      toastEl.hidden = true;
    }, durationMs);
  }

  function showSimpleToast(message, tone = "ok", durationMs = 2800) {
    showRichCompareToast(
      `<span class="toast-msg-text">${escapeHtml(message)}</span>`,
      tone,
      durationMs
    );
  }

  function hideCompareFeedbackBanner() {
    const bannerEl = document.getElementById("compareFeedbackBanner");
    if (bannerEl) {
      bannerEl.hidden = true;
      bannerEl.textContent = "";
    }
    if (compareFeedbackTimer) {
      clearTimeout(compareFeedbackTimer);
      compareFeedbackTimer = null;
    }
  }

  function showCompareFeedback(message, tone = "warn") {
    const bannerEl = document.getElementById("compareFeedbackBanner");
    if (bannerEl) {
      bannerEl.textContent = message;
      bannerEl.className = `compare-feedback-banner ${tone}`;
      bannerEl.hidden = false;
      if (compareFeedbackTimer) clearTimeout(compareFeedbackTimer);
      compareFeedbackTimer = setTimeout(() => {
        bannerEl.hidden = true;
      }, 4800);
    }
  }

  function replaceCountryInCompare(removeIsoCode, addIsoCode) {
    const remIso = String(removeIsoCode || "").trim().toUpperCase();
    const addIso = String(addIsoCode || "").trim().toUpperCase();
    const addCountryObj = (state.overviewCountries || []).find((c) => c.iso_code === addIso);
    if (!remIso || !addIso || !addCountryObj) return false;

    const current = [...getEffectiveCompareIsos()];
    const remaining = current.filter((item) => item !== remIso && item !== addIso);
    const next = [...remaining, addIso].slice(0, 3);

    state.compareIsos = next;
    state.compareUserModified = true;
    hideCompareFeedbackBanner();

    renderCustomRanking();
    renderCompareView();
    renderHrdkView({ skipChartResize: state.bottomView !== "hrdk" });
    syncUrlHash();

    showRichCompareToast(
      `<span class="toast-msg-text">${escapeHtml(withObjectParticle(addCountryObj.country_kr))} 비교에 담았어요 (${next.length}/3)</span>
       <button type="button" class="toast-action-btn" data-toast-action="open-compare">비교 보기</button>`,
      "ok",
      4000
    );
    return true;
  }

  function addCountryToCompare(isoCode, opts = {}) {
    const iso = String(isoCode || "").trim().toUpperCase();
    if (!iso) return false;

    const countryObj = (state.overviewCountries || []).find((c) => c.iso_code === iso);
    if (!countryObj) return false;

    const fromCompareTab = Boolean(opts.fromCompareTab);
    const current = [...getEffectiveCompareIsos()];
    const byIso = new Map((state.overviewCountries || []).map((c) => [c.iso_code, c]));

    if (current.includes(iso)) {
      if (fromCompareTab) {
        showCompareFeedback("이미 비교 중이에요", "warn");
      } else {
        showRichCompareToast(
          `<span class="toast-msg-text">이미 비교 중이에요</span>
           <button type="button" class="toast-action-btn" data-toast-action="open-compare">비교 보기</button>`,
          "warn",
          4000
        );
      }
      return false;
    }

    if (current.length >= 3) {
      if (fromCompareTab) {
        showCompareFeedback("최대 3개국까지 비교할 수 있어요. 하나를 빼고 다시 추가해 주세요", "warn");
      } else {
        const swapBtnsHtml = current
          .map((curIso) => {
            const cObj = byIso.get(curIso);
            const cName = cObj ? cObj.country_kr : curIso;
            return `<button type="button" class="toast-swap-chip" data-toast-swap-remove="${escapeHtml(curIso)}" data-toast-swap-add="${escapeHtml(iso)}">${escapeHtml(cName)} ×</button>`;
          })
          .join("");
        showRichCompareToast(
          `<div class="toast-full-wrap">
             <span class="toast-msg-text">비교는 3개국까지예요. 대신 뺄 나라를 골라 주세요</span>
             <div class="toast-swap-chips" role="group" aria-label="비교에서 뺄 나라 선택">${swapBtnsHtml}</div>
           </div>`,
          "warn",
          8000
        );
      }
      return false;
    }

    current.push(iso);
    state.compareIsos = current;
    state.compareUserModified = true;
    hideCompareFeedbackBanner();

    renderCustomRanking();
    renderCompareView();
    renderHrdkView({ skipChartResize: state.bottomView !== "hrdk" });
    syncUrlHash();

    if (!fromCompareTab) {
      showRichCompareToast(
        `<span class="toast-msg-text">${escapeHtml(withObjectParticle(countryObj.country_kr))} 비교에 담았어요 (${current.length}/3)</span>
         <button type="button" class="toast-action-btn" data-toast-action="open-compare">비교 보기</button>`,
        "ok",
        4000
      );
    }
    return true;
  }

  function removeCountryFromCompare(isoCode) {
    const iso = String(isoCode || "").trim().toUpperCase();
    const current = [...getEffectiveCompareIsos()];
    const next = current.filter((item) => item !== iso);
    state.compareIsos = next;
    state.compareUserModified = true;
    hideCompareFeedbackBanner();
    renderCustomRanking();
    renderCompareView();
    renderHrdkView({ skipChartResize: state.bottomView !== "hrdk" });
    syncUrlHash();
  }

  function setCompareBaseline(isoCode) {
    const iso = String(isoCode || "").trim().toUpperCase();
    const current = [...getEffectiveCompareIsos()];
    if (!current.includes(iso) || current[0] === iso) return;
    state.compareIsos = [iso, ...current.filter((item) => item !== iso)];
    state.compareUserModified = true;
    hideCompareFeedbackBanner();
    renderCompareView();
    syncUrlHash();
  }

  function resetCompareToDefault() {
    state.compareUserModified = false;
    state.compareIsos = [];
    state.compareSearchKw = "";
    const searchInput = document.getElementById("compareCountrySearchInput");
    if (searchInput) searchInput.value = "";
    hideCompareFeedbackBanner();
    renderCustomRanking();
    renderCompareView();
    renderHrdkView({ skipChartResize: state.bottomView !== "hrdk" });
    syncUrlHash();
  }

  function populateComparePicker(filterKeyword = "") {
    const selectEl = document.getElementById("compareCountrySelect");
    const dropdownEl = document.getElementById("compareSearchDropdown");
    if (!selectEl) return;

    const allCountries = state.overviewCountries || [];
    const activeSet = new Set(getEffectiveCompareIsos());
    const kw = String(filterKeyword || "").trim().toLowerCase();

    const sorted = [...allCountries].sort((a, b) => {
      if (a.iso_code === "KOR") return -1;
      if (b.iso_code === "KOR") return 1;
      return a.country_kr.localeCompare(b.country_kr, "ko");
    });

    const filtered = sorted.filter((c) => {
      if (!kw) return true;
      return (
        c.country_kr.toLowerCase().includes(kw) ||
        c.iso_code.toLowerCase().includes(kw) ||
        c.echarts_name.toLowerCase().includes(kw) ||
        c.region.toLowerCase().includes(kw)
      );
    });

    if (filtered.length === 0) {
      selectEl.innerHTML = '<option value="">일치하는 나라 없음</option>';
      if (dropdownEl) {
        dropdownEl.innerHTML = '<div class="compare-search-empty">검색 결과가 없어요</div>';
      }
      return;
    }

    const prevVal = selectEl.value;
    const preferredDefault =
      filtered.find((c) => c.iso_code === prevVal) ||
      (kw ? filtered[0] : filtered.find((c) => !activeSet.has(c.iso_code)) || filtered[0]);

    selectEl.innerHTML = filtered
      .map((c) => {
        const groupLabel = c.is_oecd ? "OECD" : "비OECD";
        const inTag = activeSet.has(c.iso_code) ? " · [비교 중]" : "";
        const sel = preferredDefault && c.iso_code === preferredDefault.iso_code ? "selected" : "";
        return `<option value="${escapeHtml(c.iso_code)}" ${sel}>${escapeHtml(c.country_kr)} (${escapeHtml(c.iso_code)}) · ${groupLabel}${inTag}</option>`;
      })
      .join("");

    if (dropdownEl) {
      dropdownEl.innerHTML = filtered
        .map((c) => {
          const inCompare = activeSet.has(c.iso_code);
          const groupLabel = c.is_oecd ? "OECD" : "비OECD";
          return `
            <button
              type="button"
              class="compare-search-item ${inCompare ? "is-in-compare" : ""}"
              role="option"
              data-pick-iso="${escapeHtml(c.iso_code)}"
            >
              <span class="csi-left">
                <strong>${escapeHtml(c.country_kr)}</strong>
                <span class="csi-iso">(${escapeHtml(c.iso_code)} · ${groupLabel})</span>
              </span>
              <span class="csi-status">${inCompare ? "비교 중" : "＋ 추가"}</span>
            </button>
          `;
        })
        .join("");
    }
  }

  function buildCompareWarnings(countries) {
    if (!countries || countries.length < 2) return [];
    const warnings = [];
    const base = countries[0];

    const distinctAges = new Set(countries.map((c) => c.youth_age_range).filter(Boolean));
    if (distinctAges.size > 1) {
      const diffAgeCountries = countries.slice(1).filter((c) => c.youth_age_range !== base.youth_age_range);
      const diffAgePart = diffAgeCountries
        .map((c) => `${c.country_kr}: ${c.youth_age_range}`)
        .join(", ");
      warnings.push(
        `연령 기준이 달라요 (${diffAgePart} / ${base.country_kr}: ${base.youth_age_range}). 직접 비교에 주의하세요.`
      );
    }

    const distinctYears = new Set(countries.map((c) => Number(c.data_year)).filter((y) => Number.isFinite(y)));
    if (distinctYears.size > 1) {
      const non2025 = countries.filter((c) => Number(c.data_year) !== 2025);
      if (non2025.length > 0 && non2025.length < countries.length) {
        const yrPart = non2025.map((c) => `${c.country_kr}: ${Number(c.data_year)}년`).join(", ");
        warnings.push(`기준연도가 달라요 (${yrPart}).`);
      } else {
        const yrPart = countries.map((c) => `${c.country_kr}: ${Number(c.data_year)}년`).join(" / ");
        warnings.push(`기준연도가 달라요 (${yrPart}).`);
      }
    }

    return warnings;
  }

  function buildCompareAutoSummaries(countries) {
    if (!countries || countries.length < 2) return [];
    const base = countries[0];
    const baseEmp = Number(base.youth_employment_rate);
    const baseUnemp = Number(base.youth_unemployment_rate);
    const baseWage =
      base.youth_wage_ppp_monthly !== null &&
      base.youth_wage_ppp_monthly !== undefined &&
      Number.isFinite(Number(base.youth_wage_ppp_monthly))
        ? Number(base.youth_wage_ppp_monthly)
        : null;

    return countries.slice(1).map((c) => {
      const empDiff = Number(c.youth_employment_rate) - baseEmp;
      const unempDiff = Number(c.youth_unemployment_rate) - baseUnemp;
      const cWage =
        c.youth_wage_ppp_monthly !== null &&
        c.youth_wage_ppp_monthly !== undefined &&
        Number.isFinite(Number(c.youth_wage_ppp_monthly))
          ? Number(c.youth_wage_ppp_monthly)
          : null;

      const subj = withTopicParticle(c.country_kr);
      const empClause =
        empDiff > 0
          ? `청년 고용률이 ${Math.abs(empDiff).toFixed(1)}%p 높고`
          : empDiff < 0
            ? `청년 고용률이 ${Math.abs(empDiff).toFixed(1)}%p 낮고`
            : "청년 고용률이 같고";

      if (cWage !== null && baseWage !== null && baseWage > 0) {
        const wDiff = Math.round(cWage - baseWage);
        const mult = (cWage / baseWage).toFixed(2);
        const wageClause =
          wDiff > 0
            ? `청년 임금은 월 $${Math.abs(wDiff).toLocaleString()}(${mult}배) 많아요.`
            : wDiff < 0
              ? `청년 임금은 월 $${Math.abs(wDiff).toLocaleString()}(${mult}배) 적어요.`
              : `청년 임금은 같아요(${mult}배).`;
        const unempSentence =
          unempDiff > 0
            ? `청년 실업률은 ${Math.abs(unempDiff).toFixed(1)}%p 높아요.`
            : unempDiff < 0
              ? `청년 실업률은 ${Math.abs(unempDiff).toFixed(1)}%p 낮아요.`
              : "청년 실업률은 같아요.";

        return {
          iso: c.iso_code,
          text: `${subj} ${base.country_kr}보다 ${empClause}, ${wageClause} ${unempSentence}`,
        };
      }

      const unempClause =
        unempDiff > 0
          ? `청년 실업률은 ${Math.abs(unempDiff).toFixed(1)}%p 높아요.`
          : unempDiff < 0
            ? `청년 실업률은 ${Math.abs(unempDiff).toFixed(1)}%p 낮아요.`
            : "청년 실업률은 같아요.";

      return {
        iso: c.iso_code,
        text: `${subj} ${base.country_kr}보다 ${empClause}, ${unempClause} 청년 임금 자료가 없어요.`,
      };
    });
  }

  function ensureCompareChart() {
    if (compareChart) return compareChart;
    const dom = document.getElementById("compareScoresChart");
    if (!dom) return null;
    compareChart = echarts.init(dom);
    return compareChart;
  }

  function renderCompareScoresChart(countries, colorMap) {
    const chartSection = document.getElementById("compareChartSection");
    if (!chartSection) return;
    if (!countries || countries.length === 0) {
      chartSection.hidden = true;
      return;
    }
    chartSection.hidden = false;

    const chart = ensureCompareChart();
    if (!chart) return;

    // '나만의 국가 순위'와 동일한 공통 정규화 함수를 그대로 호출하여 0~100점 지표 점수 산출
    const youthScoreMap = computeNormalizedCountryScores(state.overviewCountries || [], "youth");
    const categoryLabels = ["청년 고용률", "청년 실업률", "청년 임금"];

    const series = countries.map((c) => {
      const sc = youthScoreMap.get(c.iso_code) || { sEmp: null, sUnemp: null, sWage: null };
      const toVal = (v) => (v !== null && Number.isFinite(v) ? Number(v.toFixed(1)) : null);
      const color = colorMap.get(c.iso_code) || "#1d4ed8";
      return {
        name: `${c.country_kr} (${c.iso_code})`,
        type: "bar",
        barMaxWidth: 20,
        barGap: "20%",
        itemStyle: {
          color,
          borderRadius: [0, 5, 5, 0],
        },
        label: {
          show: true,
          position: "right",
          fontFamily: "Pretendard, sans-serif",
          fontSize: 11.5,
          fontWeight: 700,
          color: "#1e293b",
          formatter: (p) =>
            p.value === null || p.value === undefined ? "자료 없음" : `${Number(p.value).toFixed(1)}점`,
        },
        data: [toVal(sc.sEmp), toVal(sc.sUnemp), toVal(sc.sWage)],
      };
    });

    const missingWageCountries = countries.filter((c) => {
      const sc = youthScoreMap.get(c.iso_code);
      return !sc || sc.sWage === null;
    });

    const option = {
      backgroundColor: "#ffffff",
      legend: {
        top: 6,
        left: 8,
        itemWidth: 12,
        itemHeight: 12,
        textStyle: {
          fontFamily: "Pretendard, sans-serif",
          fontSize: 12.5,
          fontWeight: 700,
          color: "#1e293b",
        },
      },
      tooltip: {
        trigger: "axis",
        axisPointer: { type: "shadow" },
        backgroundColor: "rgba(255, 255, 255, 0.98)",
        borderColor: "#cbd5e1",
        borderWidth: 1,
        formatter: (params) => {
          const axisName = params[0] ? params[0].axisValue : "";
          const lines = countries.map((c) => {
            const sc = youthScoreMap.get(c.iso_code) || { sEmp: null, sUnemp: null, sWage: null };
            let v = null;
            if (axisName === "청년 고용률") v = sc.sEmp;
            else if (axisName === "청년 실업률") v = sc.sUnemp;
            else v = sc.sWage;
            const dotColor = colorMap.get(c.iso_code) || "#1d4ed8";
            const valStr = v === null || v === undefined ? "자료 없음" : `${v.toFixed(1)}점 / 100점`;
            return `<div style="display:flex;align-items:center;justify-content:space-between;gap:14px;margin-top:3px;"><span><i style="display:inline-block;width:9px;height:9px;border-radius:50%;background:${dotColor};margin-right:6px;"></i>${escapeHtml(c.country_kr)}</span><strong>${valStr}</strong></div>`;
          });
          return `<div style="font-family:Pretendard,sans-serif;font-size:12.5px;color:#0f172a;"><strong>${escapeHtml(axisName)} 정규화 점수</strong>${lines.join("")}</div>`;
        },
      },
      graphic:
        missingWageCountries.length > 0
          ? [
              {
                type: "text",
                right: 14,
                top: 10,
                style: {
                  text: `* 청년 임금 자료 없음: ${missingWageCountries.map((c) => c.country_kr).join(", ")}`,
                  fill: "#b45309",
                  font: "600 11.5px Pretendard, sans-serif",
                },
              },
            ]
          : [],
      grid: {
        top: 44,
        left: 98,
        right: 68,
        bottom: 28,
      },
      xAxis: {
        type: "value",
        min: 0,
        max: 100,
        splitLine: { lineStyle: { color: "#e2e8f0", type: "dashed" } },
        axisLabel: {
          fontFamily: "Pretendard, sans-serif",
          fontSize: 11.5,
          color: "#64748b",
          formatter: (v) => `${v}점`,
        },
      },
      yAxis: {
        type: "category",
        inverse: true,
        data: categoryLabels,
        axisTick: { show: false },
        axisLine: { lineStyle: { color: "#cbd5e1" } },
        axisLabel: {
          fontFamily: "Pretendard, sans-serif",
          fontSize: 12.5,
          fontWeight: 800,
          color: "#0f172a",
        },
      },
      series,
    };

    chart.setOption(option, { notMerge: true });
  }

  function renderCompareView(opts = {}) {
    const headEl = document.getElementById("compareTableHead");
    const bodyEl = document.getElementById("compareTableBody");
    if (!headEl || !bodyEl) return;

    const allCountries = state.overviewCountries || [];
    if (allCountries.length === 0) return;

    const byIso = new Map(allCountries.map((c) => [c.iso_code, c]));
    const compareIsos = getEffectiveCompareIsos().filter((iso) => byIso.has(iso));
    const countries = compareIsos.map((iso) => byIso.get(iso));
    const colorMap = getCompareColorMap(compareIsos);

    populateComparePicker(state.compareSearchKw);
    syncAgeAndWhInputsToDom();
    renderCompareBasketBtn();

    const countBadgeEl = document.getElementById("compareCountBadge");
    if (countBadgeEl) {
      countBadgeEl.textContent = `${countries.length} / 3개국 비교 중`;
    }

    const korBadgeEl = document.getElementById("korRankSummaryBadge");
    const captionEl = document.getElementById("rankingSortCaption");
    if (state.bottomView === "compare") {
      if (korBadgeEl) {
        korBadgeEl.textContent =
          countries.length > 0
            ? `기준 나라: ${countries[0].country_kr}(${countries[0].iso_code}) · 총 ${countries.length}개국 비교`
            : "나라 비교: 나라를 추가해 주세요";
      }
      if (captionEl) {
        captionEl.innerHTML =
          countries.length > 0
            ? `1번 칸(<strong>${escapeHtml(countries[0].country_kr)}</strong>)이 <strong>기준 나라</strong>이며, 다른 나라 칸의 차이는 기준 나라와 비교해 계산됩니다.`
            : "위 검색 드롭다운이나 순위 목록·상세 패널의 '비교에 추가' 버튼으로 최대 3개국까지 나란히 비교할 수 있습니다.";
      }
    }

    const warningsEl = document.getElementById("compareWarningsBox");
    const summaryEl = document.getElementById("compareSummaryBox");

    if (countries.length === 0) {
      if (warningsEl) warningsEl.hidden = true;
      if (summaryEl) summaryEl.hidden = true;
      headEl.innerHTML = "";
      bodyEl.innerHTML =
        '<tr><td class="compare-empty-cell">비교 중인 나라가 없어요. 위 나라 선택 칸에서 비교할 나라를 추가해 주세요.</td></tr>';
      renderCompareScoresChart([], colorMap);
      return;
    }

    // 1) 표 위 경고 (연령 기준 차이 / 기준연도 차이 — 해당할 때만 노출)
    const warnings = buildCompareWarnings(countries);
    if (warningsEl) {
      if (warnings.length > 0) {
        warningsEl.innerHTML = warnings
          .map((msg) => `<div class="compare-warn-item">⚠️ ${escapeHtml(msg)}</div>`)
          .join("");
        warningsEl.hidden = false;
      } else {
        warningsEl.innerHTML = "";
        warningsEl.hidden = true;
      }
    }

    // 2) 표 위 자동 요약 문장 (2개국 이상일 때 '⇆ 1·2번 바꾸기' 버튼 제공)
    const summaries = buildCompareAutoSummaries(countries);
    if (summaryEl) {
      if (summaries.length > 0) {
        const swapBtnHtml =
          countries.length >= 2
            ? `<button
                 type="button"
                 id="swapTopTwoCompareBtn"
                 class="compare-swap-12-btn"
                 data-swap-second-iso="${escapeHtml(countries[1].iso_code)}"
                 title="1번 기준 나라(${escapeHtml(countries[0].country_kr)})와 2번 나라(${escapeHtml(countries[1].country_kr)}) 순서를 바꿉니다"
               >
                 ⇆ 1·2번 바꾸기
               </button>`
            : "";
        summaryEl.innerHTML = `
          <div class="compare-summary-head">
            <div class="compare-summary-label">기준 나라(${escapeHtml(countries[0].country_kr)}) 대비 자동 요약</div>
            ${swapBtnHtml}
          </div>
          <ul class="compare-summary-list">
            ${summaries
              .map((s) => {
                const dotColor = colorMap.get(s.iso) || "#1d4ed8";
                return `<li><i class="cmp-country-dot" style="background:${dotColor};"></i><span>${escapeHtml(s.text)}</span></li>`;
              })
              .join("")}
          </ul>
        `;
        summaryEl.hidden = false;
      } else {
        summaryEl.innerHTML = `
          <div class="compare-summary-label">기준 나라(${escapeHtml(countries[0].country_kr)}) 단독 표시 중</div>
          <p class="compare-summary-single">비교할 나라를 하나 더 추가하면 기준 나라와의 차이가 자동으로 요약됩니다.</p>
        `;
        summaryEl.hidden = false;
      }
    }

    // 3) 나만의 순위 전체(43개국) 평가 컨텍스트 준비 (점수·순위 기준은 워홀 필터와 무관하게 그대로 유지)
    const customAllRanking = computeCustomRankings({ scopeOverride: "all", ignoreWhFilter: true });
    const rankedByIso = new Map(customAllRanking.ranked.map((item) => [item.country.iso_code, item]));
    const excludedByIso = new Map(customAllRanking.excluded.map((ex) => [ex.country.iso_code, ex]));
    const baseCountry = countries[0];
    const rowCtx = {
      baseCountry,
      customAllRanking,
      rankedByIso,
      excludedByIso,
      totalRankedCount: customAllRanking.ranked.length,
    };

    // 4) 테이블 헤더 렌더링 (1번 칸 = 기준 나라 + 각 칸에 '기준으로', '빼기(×)' 버튼)
    headEl.innerHTML = `
      <tr>
        <th class="compare-metric-th">비교 지표</th>
        ${countries
          .map((c, idx) => {
            const isBase = idx === 0;
            const dotColor = colorMap.get(c.iso_code) || "#1d4ed8";
            const groupCls = c.is_oecd ? "oecd" : "non-oecd";
            const groupTxt = c.is_oecd ? "OECD" : "비OECD";
            return `
              <th class="compare-country-th ${isBase ? "is-base-col" : ""}">
                <div class="compare-th-top">
                  <span class="compare-slot-badge ${isBase ? "base" : ""}">
                    ${isBase ? "1번 · 기준 나라" : `${idx + 1}번 나라`}
                  </span>
                  <div class="compare-slot-actions">
                    <button
                      type="button"
                      class="compare-set-base-btn ${isBase ? "active" : ""}"
                      data-set-base-iso="${escapeHtml(c.iso_code)}"
                      ${isBase ? "disabled" : ""}
                      title="${isBase ? "현재 기준 나라입니다" : `${c.country_kr}을(를) 기준 나라(1번 칸)로 변경`}"
                    >
                      ⇆ 기준으로
                    </button>
                    <button
                      type="button"
                      class="compare-remove-btn"
                      data-remove-iso="${escapeHtml(c.iso_code)}"
                      title="${escapeHtml(c.country_kr)} 비교에서 빼기"
                    >
                      빼기(×)
                    </button>
                  </div>
                </div>
                <div class="compare-th-country">
                  <button
                    type="button"
                    class="compare-country-link"
                    data-open-iso="${escapeHtml(c.iso_code)}"
                    title="${escapeHtml(c.country_kr)} 상세 패널 열기"
                  >
                    <i class="cmp-country-dot" style="background:${dotColor};"></i>
                    <span class="cmp-th-kr">${escapeHtml(c.country_kr)}</span>
                    <span class="cmp-th-iso">(${escapeHtml(c.iso_code)})</span>
                  </button>
                  <span class="mini-group-badge ${groupCls}">${groupTxt}</span>
                </div>
              </th>
            `;
          })
          .join("")}
      </tr>
    `;

    // 5) 단일 설정 배열(COMPARE_ROW_SPECS) 순회하여 6개 지표 행 렌더링
    bodyEl.innerHTML = COMPARE_ROW_SPECS.map((spec) => {
      const numericVals = countries.map((c) => spec.getNumeric(c, rowCtx));
      const roundFn =
        spec.precision !== undefined ? (v) => Number(v.toFixed(spec.precision)) : (v) => v;
      const validRounded = numericVals
        .filter((v) => v !== null && Number.isFinite(v))
        .map(roundFn);

      let bestVal = null;
      if (spec.highlightBest && countries.length >= 2 && validRounded.length > 0) {
        bestVal = spec.higherIsBetter
          ? Math.max(...validRounded)
          : Math.min(...validRounded);
      }

      let mostVal = null;
      if (spec.highlightMost && countries.length >= 2 && validRounded.length > 0) {
        mostVal = Math.max(...validRounded);
      }

      const subLabelTxt =
        typeof spec.getSubLabel === "function" ? spec.getSubLabel(rowCtx) : spec.subLabel || "";

      const cellsHtml = countries
        .map((c, colIdx) => {
          const isBase = colIdx === 0;
          const rawNum = numericVals[colIdx];
          const isBest =
            bestVal !== null &&
            rawNum !== null &&
            Number.isFinite(rawNum) &&
            Math.abs(roundFn(rawNum) - bestVal) < 1e-9;
          const isMost =
            mostVal !== null &&
            rawNum !== null &&
            Number.isFinite(rawNum) &&
            Math.abs(roundFn(rawNum) - mostVal) < 1e-9;

          const mainHtml = spec.renderValueHtml(c, rowCtx);
          const diffHtml = !isBase ? spec.renderDiffHtml(c, baseCountry, rowCtx) : "";
          const badgeHtml = isBest
            ? '<span class="best-badge">최고</span>'
            : isMost
              ? '<span class="most-badge">최다</span>'
              : "";
          const extraCellCls = typeof spec.getCellClass === "function" ? spec.getCellClass(c, rowCtx) : "";

          return `
            <td class="compare-val-cell ${isBase ? "is-base-col" : ""} ${isBest ? "is-best-cell" : ""} ${extraCellCls}">
              <div class="cmp-val-top">
                ${mainHtml}
                ${badgeHtml}
              </div>
              ${diffHtml ? `<div class="cmp-diff-line">${diffHtml}</div>` : ""}
            </td>
          `;
        })
        .join("");

      return `
        <tr data-row-id="${escapeHtml(spec.id)}">
          <th scope="row" class="compare-row-th">
            <span class="cmp-row-title">${escapeHtml(spec.label)}</span>
            ${subLabelTxt ? `<span class="cmp-row-sub">${escapeHtml(subLabelTxt)}</span>` : ""}
          </th>
          ${cellsHtml}
        </tr>
      `;
    }).join("");

    // 6) 표 아래 지표 점수 가로 막대 그래프 렌더링
    renderCompareScoresChart(countries, colorMap);
    if (!opts.skipChartResize && state.bottomView === "compare" && compareChart) {
      requestAnimationFrame(() => {
        if (compareChart) compareChart.resize();
      });
    }
  }

  /* ---------------- 2-D. '한국 청년 해외취업 현황' (2013~2025) ---------------- */
  const HRDK_SERIES_COLORS = {
    계: "#0f172a",
    일본: "#dc2626",
    미국: "#1d4ed8",
    호주: "#0d9488",
    베트남: "#059669",
    싱가포르: "#7c3aed",
    캐나다: "#d97706",
    중국: "#ea580c",
    독일: "#2563eb",
    아랍에미리트: "#0891b2",
    인도네시아: "#65a30d",
    기타: "#94a3b8",
  };

  function validateAndInitHrdkData(hrdk) {
    if (!hrdk || !Array.isArray(hrdk.years)) return;

    // 프론트엔드에서도 전 연도 '10개국 + 기타 = 계' 무결성 이중 검사 (불일치 시 콘솔 경고)
    let allValid = true;
    hrdk.years.forEach((yrRow) => {
      const cMap = yrRow.countries || {};
      const sum10 = Object.values(cMap).reduce((acc, v) => acc + Number(v || 0), 0);
      const etc = Number(yrRow.etc || 0);
      const tot = Number(yrRow.total || 0);
      if (sum10 + etc !== tot) {
        allValid = false;
        console.warn(
          `[HRDK 무결성 경고] ${yrRow.year}년: 10개국 합(${sum10}) + 기타(${etc}) = ${sum10 + etc} !== 계(${tot})`
        );
      }
    });
    window.HRDK_INTEGRITY_OK = allValid;

    // 연도 선택 드롭다운 초기화 (2013~2025 내림차순 노출, 기본값 2025)
    const selectEl = document.getElementById("hrdkYearSelect");
    if (selectEl) {
      const yearsDesc = [...hrdk.years].map((r) => Number(r.year)).sort((a, b) => b - a);
      if (!yearsDesc.includes(state.hrdkYear) && yearsDesc.length > 0) {
        state.hrdkYear = yearsDesc[0];
      }
      selectEl.innerHTML = yearsDesc
        .map(
          (yr) =>
            `<option value="${yr}" ${yr === state.hrdkYear ? "selected" : ""}>${yr}년</option>`
        )
        .join("");
    }

    const cumBadgeEl = document.getElementById("hrdkCumulativeBadge");
    if (cumBadgeEl && hrdk.cumulative_by_iso) {
      const cumTot = Number(hrdk.cumulative_total || 0).toLocaleString();
      const cumJpn = Number(hrdk.cumulative_by_iso.JPN || 0).toLocaleString();
      const cumUsa = Number(hrdk.cumulative_by_iso.USA || 0).toLocaleString();
      cumBadgeEl.textContent = `2013~2025년 누적 계 ${cumTot}명 (일본 ${cumJpn}명 · 미국 ${cumUsa}명)`;
    }
  }

  function ensureHrdkBarChart() {
    if (hrdkBarChart) return hrdkBarChart;
    const dom = document.getElementById("hrdkBarChart");
    if (!dom) return null;
    hrdkBarChart = echarts.init(dom);
    hrdkBarChart.on("click", (params) => {
      const iso = params.data && params.data.isoCode;
      if (iso) {
        selectCountry(iso);
        window.scrollTo({ top: 0, behavior: "smooth" });
      }
    });
    return hrdkBarChart;
  }

  function ensureHrdkTrendChart() {
    if (hrdkTrendChart) return hrdkTrendChart;
    const dom = document.getElementById("hrdkTrendChart");
    if (!dom) return null;
    hrdkTrendChart = echarts.init(dom);
    hrdkTrendChart.on("legendselectchanged", (params) => {
      if (params && params.selected) {
        state.hrdkLegendSelected = { ...params.selected };
      }
    });
    return hrdkTrendChart;
  }

  function renderHrdkView(opts = {}) {
    const hrdk = state.hrdkOverseas;
    if (!hrdk || !Array.isArray(hrdk.years) || hrdk.years.length === 0) return;

    const yearsAsc = [...hrdk.years].sort((a, b) => Number(a.year) - Number(b.year));
    const selectedYear = Number(state.hrdkYear) || 2025;
    const selectEl = document.getElementById("hrdkYearSelect");
    if (selectEl && selectEl.value !== String(selectedYear)) {
      selectEl.value = String(selectedYear);
    }

    const prevBtn = document.getElementById("hrdkPrevYearBtn");
    const nextBtn = document.getElementById("hrdkNextYearBtn");
    const minYr = Number(yearsAsc[0].year);
    const maxYr = Number(yearsAsc[yearsAsc.length - 1].year);
    if (prevBtn) prevBtn.disabled = selectedYear <= minYr;
    if (nextBtn) nextBtn.disabled = selectedYear >= maxYr;

    const currEntry = yearsAsc.find((r) => Number(r.year) === selectedYear) || yearsAsc[yearsAsc.length - 1];
    const prevEntry = yearsAsc.find((r) => Number(r.year) === selectedYear - 1) || null;
    const cMeta = hrdk.countries_meta || [];
    const countryByIso = new Map((state.overviewCountries || []).map((c) => [c.iso_code, c]));

    // 상단 배지·캡션 동기화
    const korBadgeEl = document.getElementById("korRankSummaryBadge");
    const captionEl = document.getElementById("rankingSortCaption");
    if (state.bottomView === "hrdk") {
      if (korBadgeEl) {
        korBadgeEl.textContent = `${selectedYear}년 해외취업 ${Number(currEntry.total).toLocaleString()}명 · 2013~2025 누적 ${Number(hrdk.cumulative_total).toLocaleString()}명`;
      }
      if (captionEl) {
        captionEl.innerHTML =
          `한국산업인력공단 해외취업 지원 실적(2013~2025년)과 <strong>'나만의 국가 순위'</strong> 점수를 나란히 비교합니다 (이 인원수는 순위 점수 계산에 포함되지 않습니다).`;
      }
    }

    // 10개국 현재 선택 연도 인원 내림차순 정렬
    const sorted10 = cMeta
      .map((m) => {
        const count = Number((currEntry.countries && currEntry.countries[m.iso_code]) || 0);
        const sharePct = currEntry.total > 0 ? (count / Number(currEntry.total)) * 100 : 0;
        const cumCount = Number((hrdk.cumulative_by_iso && hrdk.cumulative_by_iso[m.iso_code]) || 0);
        return {
          iso_code: m.iso_code,
          country_kr: m.country_kr,
          count,
          sharePct,
          cumCount,
          overviewObj: countryByIso.get(m.iso_code) || null,
        };
      })
      .sort((a, b) => {
        if (b.count !== a.count) return b.count - a.count;
        return a.country_kr.localeCompare(b.country_kr, "ko");
      });

    // ---------------- 1) 요약 카드 4개 렌더링 ----------------
    const yearsByTotalDesc = [...yearsAsc].sort((a, b) => Number(b.total) - Number(a.total));
    const totalRank = yearsByTotalDesc.findIndex((r) => Number(r.year) === selectedYear) + 1;
    const topYearEntry = yearsByTotalDesc[0];

    const cardTotalEl = document.getElementById("hrdkCardTotal");
    if (cardTotalEl) {
      const rankSubTxt =
        totalRank === 1
          ? `2013년 이후 1위 (역대 최다 기록)`
          : `2013년 이후 ${totalRank}위 (1위 ${topYearEntry.year}년 ${Number(topYearEntry.total).toLocaleString()}명)`;
      cardTotalEl.innerHTML = `
        <span class="hrdk-card-label">해외취업 청년 수 · 역대 순위</span>
        <strong class="hrdk-card-val">${selectedYear}년 ${Number(currEntry.total).toLocaleString()}명</strong>
        <span class="hrdk-card-sub">${escapeHtml(rankSubTxt)}</span>
      `;
    }

    const cardTop1El = document.getElementById("hrdkCardTop1");
    if (cardTop1El && sorted10.length > 0) {
      const top1 = sorted10[0];
      const top2 = sorted10[1];
      cardTop1El.innerHTML = `
        <span class="hrdk-card-label">${selectedYear}년 최다 취업 1위 나라</span>
        <strong class="hrdk-card-val">1위 ${escapeHtml(top1.country_kr)} ${top1.count.toLocaleString()}명 (${top1.sharePct.toFixed(1)}%)</strong>
        <span class="hrdk-card-sub">${top2 ? `2위 ${escapeHtml(top2.country_kr)} ${top2.count.toLocaleString()}명 (${top2.sharePct.toFixed(1)}%)` : ""}</span>
      `;
    }

    // 전년 대비 가장 많이 늘어난 / 줄어든 나라 (2013년 선택 시 숨김)
    const yoyCardEl = document.getElementById("hrdkYoyCard");
    if (yoyCardEl) {
      if (!prevEntry || selectedYear === 2013) {
        yoyCardEl.hidden = true;
      } else {
        const diffs = cMeta.map((m) => {
          const currV = Number(currEntry.countries[m.iso_code] || 0);
          const prevV = Number(prevEntry.countries[m.iso_code] || 0);
          const diff = currV - prevV;
          const pct = prevV > 0 ? (diff / prevV) * 100 : 0;
          return { ...m, currV, prevV, diff, pct };
        });
        const sortedInc = [...diffs].sort((a, b) => b.diff - a.diff);
        const sortedDec = [...diffs].sort((a, b) => a.diff - b.diff);
        const maxInc = sortedInc[0];
        const maxDec = sortedDec[0];

        const incHtml =
          maxInc && maxInc.diff > 0
            ? `<div class="hrdk-yoy-line good">최대 증가: <strong>${escapeHtml(maxInc.country_kr)} +${maxInc.diff.toLocaleString()}명 (+${maxInc.pct.toFixed(1)}%)</strong></div>`
            : `<div class="hrdk-yoy-line neutral">전년 대비 증가 국가 없음</div>`;
        const decHtml =
          maxDec && maxDec.diff < 0
            ? `<div class="hrdk-yoy-line bad">최대 감소: <strong>${escapeHtml(maxDec.country_kr)} ${maxDec.diff.toLocaleString()}명 (${maxDec.pct.toFixed(1)}%)</strong></div>`
            : `<div class="hrdk-yoy-line neutral">전년 대비 감소 국가 없음</div>`;

        yoyCardEl.innerHTML = `
          <span class="hrdk-card-label">전년(${selectedYear - 1}년) 대비 최대 증감</span>
          <div class="hrdk-yoy-stack">
            ${incHtml}
            ${decHtml}
          </div>
        `;
        yoyCardEl.hidden = false;
      }
    }

    // 역대 최고를 기록한 나라: 2013년부터 선택 연도까지 중 그해 값이 가장 큰 나라 ('기타' 제외)
    const cardRecordEl = document.getElementById("hrdkCardRecord");
    if (cardRecordEl) {
      const rowsUpToYear = yearsAsc.filter((r) => Number(r.year) <= selectedYear);
      if (selectedYear === 2013) {
        cardRecordEl.innerHTML = `
          <span class="hrdk-card-label">역대 최고를 기록한 나라</span>
          <strong class="hrdk-card-val sm">집계 시작 연도 (2013년 기준점)</strong>
          <span class="hrdk-card-sub">2014년 이후부터 이전 기간 대비 최고 경신 국가를 표시합니다.</span>
        `;
      } else {
        const recordCountries = sorted10.filter((item) => {
          const maxUpToYear = Math.max(
            ...rowsUpToYear.map((r) => Number((r.countries && r.countries[item.iso_code]) || 0))
          );
          const prevMax = Math.max(
            ...rowsUpToYear
              .slice(0, -1)
              .map((r) => Number((r.countries && r.countries[item.iso_code]) || 0))
          );
          return item.count > 0 && item.count >= maxUpToYear && item.count >= prevMax;
        });

        const recordTxt =
          recordCountries.length > 0
            ? recordCountries
                .map((rc) => `${rc.country_kr} ${rc.count.toLocaleString()}명`)
                .join(", ")
            : "해당 연도 최고 기록 국가 없음";

        cardRecordEl.innerHTML = `
          <span class="hrdk-card-label">역대 최고를 기록한 나라 (2013~${selectedYear}년)</span>
          <strong class="hrdk-card-val sm">${escapeHtml(recordTxt)}</strong>
          <span class="hrdk-card-sub">2013년부터 ${selectedYear}년까지 중 가장 큰 인원을 기록한 나라 ('기타' 제외)</span>
        `;
      }
    }

    // ---------------- 2) 가로 막대 그래프 (10개국 인원순 + 맨 아래 회색 '기타') ----------------
    const barTitleEl = document.getElementById("hrdkBarChartTitle");
    if (barTitleEl) {
      barTitleEl.textContent = `${selectedYear}년 국가별 해외취업 인원 및 비중`;
    }

    const barChart = ensureHrdkBarChart();
    if (barChart) {
      const etcCount = Number(currEntry.etc || 0);
      const etcPct = currEntry.total > 0 ? (etcCount / Number(currEntry.total)) * 100 : 0;
      const barItems = [
        ...sorted10.map((it) => ({
          label: it.country_kr,
          value: it.count,
          pct: it.sharePct,
          isoCode: it.iso_code,
          isEtc: false,
          color: it.overviewObj && !it.overviewObj.is_oecd ? "#0d9488" : "#1d4ed8",
        })),
        {
          label: "기타",
          value: etcCount,
          pct: etcPct,
          isoCode: null,
          isEtc: true,
          color: "#94a3b8",
        },
      ];

      barChart.setOption(
        {
          backgroundColor: "#ffffff",
          tooltip: {
            trigger: "axis",
            axisPointer: { type: "shadow" },
            backgroundColor: "rgba(255, 255, 255, 0.98)",
            borderColor: "#cbd5e1",
            borderWidth: 1,
            formatter: (params) => {
              const p = params[0] && params[0].data;
              if (!p) return "";
              const sub = p.isEtc
                ? "상위 10개국을 제외한 나머지 국가 합계"
                : "클릭하여 국가 상세 패널 열기";
              return `<div style="font-family:Pretendard,sans-serif;font-size:12.5px;color:#0f172a;"><strong>${escapeHtml(p.label)} (${selectedYear}년)</strong><br/>해외취업자: <strong>${Number(p.value).toLocaleString()}명 (${p.pct.toFixed(1)}%)</strong><br/><span style="font-size:11px;color:#64748b;">${sub}</span></div>`;
            },
          },
          grid: {
            top: 10,
            left: 86,
            right: 118,
            bottom: 22,
          },
          xAxis: {
            type: "value",
            splitLine: { lineStyle: { color: "#e2e8f0", type: "dashed" } },
            axisLabel: {
              fontFamily: "Pretendard, sans-serif",
              fontSize: 11,
              color: "#64748b",
              formatter: (v) => `${Number(v).toLocaleString()}`,
            },
          },
          yAxis: {
            type: "category",
            inverse: true,
            data: barItems.map((b) => b.label),
            axisTick: { show: false },
            axisLine: { lineStyle: { color: "#cbd5e1" } },
            axisLabel: {
              fontFamily: "Pretendard, sans-serif",
              fontSize: 12,
              fontWeight: 700,
              color: (val) => (val === "기타" ? "#64748b" : "#0f172a"),
            },
          },
          series: [
            {
              type: "bar",
              barWidth: 17,
              data: barItems.map((b) => ({
                value: b.value,
                label: b.label,
                pct: b.pct,
                isoCode: b.isoCode,
                isEtc: b.isEtc,
                cursor: b.isEtc ? "default" : "pointer",
                itemStyle: {
                  color: b.color,
                  borderRadius: [0, 5, 5, 0],
                },
              })),
              label: {
                show: true,
                position: "right",
                fontFamily: "Pretendard, sans-serif",
                fontSize: 11.5,
                fontWeight: 700,
                color: "#1e293b",
                formatter: (p) => {
                  const d = p.data;
                  return `${Number(d.value).toLocaleString()}명 (${d.pct.toFixed(1)}%)`;
                },
              },
            },
          ],
        },
        { notMerge: true }
      );
    }

    // ---------------- 3) 2013~2025 추이 선 그래프 (코로나19 음영 + 범례 토글) ----------------
    const trendChart = ensureHrdkTrendChart();
    if (trendChart) {
      const yearLabels = yearsAsc.map((r) => String(r.year));
      const seriesDefs = [
        {
          name: "계",
          data: yearsAsc.map((r) => Number(r.total)),
          color: HRDK_SERIES_COLORS.계,
          lineWidth: 2.8,
          isTotal: true,
        },
        ...cMeta.map((m) => ({
          name: m.country_kr,
          data: yearsAsc.map((r) => Number((r.countries && r.countries[m.iso_code]) || 0)),
          color: HRDK_SERIES_COLORS[m.country_kr] || "#2563eb",
          lineWidth: 2.1,
          isTotal: false,
        })),
        {
          name: "기타",
          data: yearsAsc.map((r) => Number(r.etc || 0)),
          color: HRDK_SERIES_COLORS.기타,
          lineWidth: 1.8,
          isTotal: false,
        },
      ];

      trendChart.setOption(
        {
          backgroundColor: "#ffffff",
          tooltip: {
            trigger: "axis",
            backgroundColor: "rgba(255, 255, 255, 0.98)",
            borderColor: "#cbd5e1",
            borderWidth: 1,
            formatter: (params) => {
              if (!params || params.length === 0) return "";
              const yrTxt = params[0].axisValue;
              const rowsHtml = params
                .map(
                  (p) =>
                    `<div style="display:flex;align-items:center;justify-content:space-between;gap:14px;margin-top:2px;"><span>${p.marker}${escapeHtml(p.seriesName)}</span><strong>${Number(p.value).toLocaleString()}명</strong></div>`
                )
                .join("");
              return `<div style="font-family:Pretendard,sans-serif;font-size:12px;color:#0f172a;"><strong>${escapeHtml(yrTxt)}년 해외취업자</strong>${rowsHtml}</div>`;
            },
          },
          legend: {
            top: 2,
            left: 4,
            right: 4,
            type: "plain",
            selected: state.hrdkLegendSelected,
            itemWidth: 12,
            itemHeight: 8,
            textStyle: {
              fontFamily: "Pretendard, sans-serif",
              fontSize: 11.5,
              fontWeight: 600,
              color: "#334155",
            },
          },
          grid: {
            top: 58,
            left: 52,
            right: 20,
            bottom: 28,
          },
          xAxis: {
            type: "category",
            boundaryGap: false,
            data: yearLabels,
            axisLine: { lineStyle: { color: "#cbd5e1" } },
            axisLabel: {
              fontFamily: "Pretendard, sans-serif",
              fontSize: 11,
              color: "#475569",
            },
          },
          yAxis: {
            type: "value",
            splitLine: { lineStyle: { color: "#e2e8f0", type: "dashed" } },
            axisLabel: {
              fontFamily: "Pretendard, sans-serif",
              fontSize: 11,
              color: "#64748b",
              formatter: (v) => `${Number(v).toLocaleString()}`,
            },
          },
          series: seriesDefs.map((s, idx) => ({
            name: s.name,
            type: "line",
            smooth: 0.15,
            symbol: "circle",
            symbolSize: s.isTotal ? 6 : 5,
            itemStyle: { color: s.color },
            lineStyle: { width: s.lineWidth, color: s.color },
            data: s.data,
            markArea:
              idx === 0
                ? {
                    silent: true,
                    itemStyle: {
                      color: "rgba(245, 158, 11, 0.13)",
                      borderColor: "rgba(217, 119, 6, 0.35)",
                      borderWidth: 1,
                      borderType: "dashed",
                    },
                    label: {
                      show: true,
                      position: "insideTop",
                      formatter: "코로나19 시기",
                      color: "#b45309",
                      fontFamily: "Pretendard, sans-serif",
                      fontSize: 11,
                      fontWeight: 800,
                    },
                    data: [[{ xAxis: "2020" }, { xAxis: "2021" }]],
                  }
                : undefined,
          })),
        },
        { notMerge: true }
      );
    }

    // ---------------- 4) '많이 가는 나라 vs 나만의 순위' 표 ----------------
    const yearColEl = document.getElementById("hrdkSelectedYearColLabel");
    if (yearColEl) {
      yearColEl.textContent = `${selectedYear}년 인원 (비율)`;
    }
    const vsCaptionEl = document.getElementById("hrdkVsRankCaption");
    if (vsCaptionEl) {
      const { emp, unemp, wage } = state.customWeights;
      const wageLabel = state.customWageMode === "all_age_ppp" ? "전 연령 연봉" : "청년 임금";
      vsCaptionEl.textContent = `${selectedYear}년 해외취업 인원순 정렬 · 나만의 순위는 현재 중요도(${emp}·${unemp}·${wage}, ${wageLabel}) 기준입니다.`;
    }

    const vsTbody = document.getElementById("hrdkVsRankTableBody");
    if (vsTbody) {
      const customAll = computeCustomRankings({ scopeOverride: "all", ignoreWhFilter: true });
      const rankedByIso = new Map(customAll.ranked.map((it) => [it.country.iso_code, it]));
      const excludedByIso = new Map(customAll.excluded.map((ex) => [ex.country.iso_code, ex]));
      const totalRankedCount = customAll.ranked.length;
      const activeCompareSet = new Set(getEffectiveCompareIsos());

      vsTbody.innerHTML = sorted10
        .map((item, idx) => {
          const c = item.overviewObj;
          const rItem = rankedByIso.get(item.iso_code);
          const exItem = excludedByIso.get(item.iso_code);

          let scoreCellHtml = '<span class="cmp-missing">자료 없음</span>';
          if (customAll.allZeroWeights) {
            scoreCellHtml = '<span class="cmp-missing">중요도를 하나 이상 올려 주세요</span>';
          } else if (rItem) {
            scoreCellHtml = `<strong>${rItem.totalScore.toFixed(1)}점</strong> <span class="cmp-rank-meta">· ${totalRankedCount}개국 중 ${rItem.rank}위</span>`;
          } else if (exItem) {
            scoreCellHtml = `<span class="cmp-excluded-reason">순위 제외(${escapeHtml(exItem.reason)})</span>`;
          }

          let whCellHtml = '<span class="wh-table-dash">협정 없음</span>';
          if (c && c.wh_status === "시행") {
            const ageRange = `만 ${Number(c.wh_age_min)}~${Number(c.wh_age_max)}세`;
            if (state.userAge !== null) {
              const ok = isCountryWhAgeEligible(c, state.userAge);
              whCellHtml = ok
                ? `<span class="wh-row-badge wh">✓ 가능 (${ageRange})</span>`
                : `<span class="cmp-wh-fail">✗ 나이 조건 안 맞음 (${ageRange})</span>`;
            } else {
              whCellHtml = `<span class="wh-row-badge wh">가능 (${ageRange})</span>`;
            }
          } else if (c && c.wh_status === "발효 예정") {
            whCellHtml = '<span class="wh-row-badge pending">발효 예정</span>';
          }

          const inCompare = activeCompareSet.has(item.iso_code);
          const groupCls = c && c.is_oecd ? "oecd" : "non-oecd";
          const groupTxt = c && c.is_oecd ? "OECD" : "비OECD";

          return `
            <tr class="hrdk-vs-row" data-iso="${escapeHtml(item.iso_code)}" title="${escapeHtml(item.country_kr)} 상세 패널 열기">
              <td>
                <div class="rank-country-cell">
                  <span class="rank-num-pill ${idx < 3 ? `top-${idx + 1}` : ""}">${idx + 1}</span>
                  <span class="rank-country-kr">${escapeHtml(item.country_kr)}</span>
                  <span class="rank-iso-code">(${escapeHtml(item.iso_code)})</span>
                  <span class="mini-group-badge ${groupCls}">${groupTxt}</span>
                </div>
              </td>
              <td class="col-num"><strong>${item.count.toLocaleString()}명</strong> <span class="cmp-rank-meta">(${item.sharePct.toFixed(1)}%)</span></td>
              <td class="col-num">${item.cumCount.toLocaleString()}명</td>
              <td>${scoreCellHtml}</td>
              <td>${whCellHtml}</td>
              <td class="col-action">
                <button
                  type="button"
                  class="row-add-compare-btn ${inCompare ? "in-compare" : ""}"
                  data-add-compare-iso="${escapeHtml(item.iso_code)}"
                >
                  비교에 추가
                </button>
              </td>
            </tr>
          `;
        })
        .join("");
    }

    if (!opts.skipChartResize && state.bottomView === "hrdk") {
      requestAnimationFrame(() => {
        if (hrdkBarChart) hrdkBarChart.resize();
        if (hrdkTrendChart) hrdkTrendChart.resize();
      });
    }
  }

  function renderScatterPlot(resetZoom = false) {
    const chart = ensureScatterChart();
    if (!chart) return;

    const allCountries = state.overviewCountries || [];
    if (allCountries.length === 0) return;

    const useNominal = state.scatterWageBasis === "nominal";
    const wageCol = useNominal ? "avg_wage_nominal_usd" : "avg_wage_ppp_usd";
    const xAxisName = useNominal
      ? "전 연령 명목 평균 연봉 (USD)"
      : "전 연령 물가보정(PPP) 실질 연봉 (USD PPP)";

    const korObj = allCountries.find((c) => c.iso_code === "KOR") || null;
    const oecdCountries = allCountries.filter((c) => c.is_oecd);
    const oecdAvgWage = oecdCountries.length
      ? Math.round(oecdCountries.reduce((acc, c) => acc + Number(c[wageCol]), 0) / oecdCountries.length)
      : 50000;
    const oecdAvgEmp = oecdCountries.length
      ? Number(
          (
            oecdCountries.reduce((acc, c) => acc + Number(c.youth_employment_rate), 0) /
            oecdCountries.length
          ).toFixed(1)
        )
      : 45.0;

    const captionEl = document.getElementById("rankingSortCaption");
    if (captionEl && state.bottomView === "scatter") {
      captionEl.innerHTML =
        `현재 분포 기준: <strong>세로축 청년 고용률(%) × 가로축 ${escapeHtml(xAxisName)}</strong> — OECD 38개국 단순평균($${oecdAvgWage.toLocaleString()}, ${oecdAvgEmp}%) 기준 4분면 비교`;
    }

    const kw = (state.rankSearchKw || "").trim().toLowerCase();
    const matchesKeyword = (c) => {
      if (!kw) return true;
      return (
        c.country_kr.toLowerCase().includes(kw) ||
        c.iso_code.toLowerCase().includes(kw) ||
        c.echarts_name.toLowerCase().includes(kw) ||
        c.region.toLowerCase().includes(kw)
      );
    };

    const scoped = allCountries.filter((c) => {
      if (c.iso_code === "KOR") return true; // 한국 기준점은 모든 필터 범위·지역에서 항상 유지
      if (!matchesRegionFilter(c, state.regionFilter)) return false;
      if (state.rankScope === "oecd") return Boolean(c.is_oecd);
      if (state.rankScope === "non_oecd") return !c.is_oecd;
      return true;
    });

    // 일반 점 생성 (한국을 제외한 OECD / 비OECD 국가는 모두 균일한 크기의 일반 점으로 표현)
    const makeRegularPoint = (c, baseColor, labelColor) => {
      const matched = matchesKeyword(c);
      return {
        name: c.country_kr,
        value: [Number(c[wageCol]), Number(c.youth_employment_rate)],
        countryData: c,
        itemStyle: {
          color: baseColor,
          borderColor: "#ffffff",
          borderWidth: 1.5,
          opacity: matched ? 0.9 : 0.16,
        },
        label: {
          show: matched,
          color: labelColor,
        },
      };
    };

    const oecdPoints = scoped
      .filter((c) => c.is_oecd && c.iso_code !== "KOR")
      .map((c) => makeRegularPoint(c, "#2563eb", "#334155"));

    const nonOecdPoints = scoped
      .filter((c) => !c.is_oecd && c.iso_code !== "KOR")
      .map((c) => makeRegularPoint(c, "#0d9488", "#0f766e"));

    const korPoints = korObj
      ? [
          {
            name: korObj.country_kr,
            value: [Number(korObj[wageCol]), Number(korObj.youth_employment_rate)],
            countryData: korObj,
          },
        ]
      : [];

    const scatterTooltipFormatter = (params) => {
      if (params.componentType === "markLine") {
        const lineData = params.data || {};
        if (lineData.yAxis !== undefined) {
          return `
            <div style="max-width:300px;font-family:Pretendard,sans-serif;font-size:12px;line-height:1.45;color:#0f172a;">
              <strong>OECD 38개국 단순평균 고용률 (${oecdAvgEmp}%)</strong><br/>
              OECD 공식 'OECD average country'(회원국 단순평균) 값.<br/>
              인구로 가중한 OECD 전체 값은 2025년 고용률 54.8%, 실업률 9.1%.
            </div>
          `;
        }
        return `
          <div style="max-width:300px;font-family:Pretendard,sans-serif;font-size:12px;line-height:1.45;color:#0f172a;">
            <strong>OECD 38개국 단순평균 $${oecdAvgWage.toLocaleString()}</strong><br/>
            앱에 들어간 38개국 값의 단순평균 (전 연령 연봉 기준).
          </div>
        `;
      }
      const c = params.data && params.data.countryData;
      if (!c) return "";
      const badgeBg = c.is_oecd ? "#dbeafe" : "#ccfbf1";
      const badgeFg = c.is_oecd ? "#1d4ed8" : "#0f766e";
      const badgeTxt = c.is_oecd ? "OECD 회원국" : "비OECD 주요 진출국";
      const yrWarnTxt = Number(c.data_year) !== 2025 ? ` · <strong style="color:#b45309;">${Number(c.data_year)}년 자료</strong>` : ` · ${Number(c.data_year)}년`;

      let vsKorHtml = "";
      if (korObj && c.iso_code !== "KOR") {
        const empDiff = Number(c.youth_employment_rate) - Number(korObj.youth_employment_rate);
        const wageMult = Number(c[wageCol]) / (Number(korObj[wageCol]) || 1);
        const ageDiffHtml =
          c.youth_age_range !== korObj.youth_age_range
            ? `<div style="margin-top:3px;color:#b45309;font-weight:600;">⚠ 연령 기준이 달라 직접 비교에 주의 (이 나라: ${escapeHtml(c.youth_age_range)} / 한국: ${escapeHtml(korObj.youth_age_range)})</div>`
            : "";
        vsKorHtml = `
          <div style="margin-top:6px;padding-top:5px;border-top:1px dashed #cbd5e1;font-size:11.5px;color:#475569;">
            한국 대비: 고용률 <strong>${formatSignedPct(empDiff, "%p")}</strong> · 전 연령 임금 <strong>${wageMult.toFixed(2)}배</strong>
            ${ageDiffHtml}
          </div>
        `;
      }

      return `
        <div style="min-width:245px;font-family:Pretendard,sans-serif;">
          <div style="display:flex;align-items:center;justify-content:space-between;gap:8px;margin-bottom:5px;">
            <strong style="font-size:14px;color:#0f172a;">${escapeHtml(c.country_kr)} (${escapeHtml(c.iso_code)})</strong>
            <span style="font-size:11px;font-weight:700;padding:2px 7px;border-radius:999px;background:${badgeBg};color:${badgeFg};">${badgeTxt}</span>
          </div>
          <div style="font-size:11.5px;color:#64748b;margin-bottom:6px;border-bottom:1px solid #e2e8f0;padding-bottom:4px;">
            청년 기준 연령: <strong style="color:#334155;">${escapeHtml(c.youth_age_range)}</strong>${yrWarnTxt}
          </div>
          <div style="display:grid;grid-template-columns:1fr auto;row-gap:3px;font-size:12.5px;color:#334155;">
            <span>청년 고용률 (세로축)</span><strong>${Number(c.youth_employment_rate).toFixed(1)}%</strong>
            <span>청년 실업률</span><strong>${Number(c.youth_unemployment_rate).toFixed(1)}%</strong>
            <span>전 연령 명목 평균 연봉</span><strong>$${Math.round(c.avg_wage_nominal_usd).toLocaleString()}</strong>
            <span>전 연령 PPP 실질 연봉</span><strong>$${Math.round(c.avg_wage_ppp_usd).toLocaleString()}</strong>
          </div>
          ${vsKorHtml}
        </div>
      `;
    };

    const option = {
      backgroundColor: "#ffffff",
      grid: {
        top: 50,
        left: 64,
        right: 48,
        bottom: 54,
      },
      tooltip: {
        trigger: "item",
        backgroundColor: "rgba(255, 255, 255, 0.98)",
        borderColor: "#cbd5e1",
        borderWidth: 1,
        padding: [10, 12],
        extraCssText: "box-shadow: 0 6px 18px rgba(15, 23, 42, 0.14); border-radius: 8px;",
        formatter: scatterTooltipFormatter,
      },
      dataZoom: [
        { type: "inside", xAxisIndex: 0, filterMode: "none" },
        { type: "inside", yAxisIndex: 0, filterMode: "none" },
      ],
      xAxis: {
        type: "value",
        name: xAxisName,
        nameLocation: "middle",
        nameGap: 34,
        nameTextStyle: {
          fontSize: 12.5,
          fontWeight: 800,
          color: "#1e293b",
        },
        scale: true,
        splitLine: { lineStyle: { color: "#e2e8f0", type: "dashed" } },
        axisLine: { lineStyle: { color: "#94a3b8" } },
        axisLabel: {
          fontSize: 11.5,
          color: "#475569",
          formatter: (val) => `$${Math.round(val).toLocaleString()}`,
        },
      },
      yAxis: {
        type: "value",
        name: "청년 고용률 (%)",
        nameLocation: "middle",
        nameGap: 44,
        nameTextStyle: {
          fontSize: 12.5,
          fontWeight: 800,
          color: "#1e293b",
        },
        scale: true,
        splitLine: { lineStyle: { color: "#e2e8f0", type: "dashed" } },
        axisLine: { lineStyle: { color: "#94a3b8" } },
        axisLabel: {
          fontSize: 11.5,
          color: "#475569",
          formatter: (val) => `${val}%`,
        },
      },
      series: [
        {
          name: "OECD 회원국",
          type: "scatter",
          symbolSize: 11,
          cursor: "pointer",
          data: oecdPoints,
          label: {
            show: true,
            position: "top",
            distance: 4,
            fontSize: 11,
            fontWeight: 600,
            formatter: (p) => (p.data && p.data.countryData ? p.data.countryData.country_kr : ""),
          },
          labelLayout: { hideOverlap: true },
          markLine: {
            silent: false,
            symbol: ["none", "none"],
            lineStyle: {
              color: "#64748b",
              type: "dashed",
              width: 1.4,
            },
            label: {
              fontSize: 11,
              fontWeight: 700,
              color: "#475569",
              backgroundColor: "rgba(248, 250, 252, 0.92)",
              padding: [2, 6],
              borderRadius: 3,
              lineHeight: 14,
            },
            data: [
              {
                xAxis: oecdAvgWage,
                label: {
                  position: "end",
                  formatter: `OECD 38개국 단순평균 $${oecdAvgWage.toLocaleString()}\n(앱에 들어간 38개국 값의 단순평균)`,
                },
              },
              {
                yAxis: oecdAvgEmp,
                label: {
                  position: "insideEndTop",
                  formatter: `OECD 38개국 단순평균 고용률 ${oecdAvgEmp}%`,
                },
              },
            ],
          },
        },
        {
          name: "비OECD 주요 진출국",
          type: "scatter",
          symbolSize: 11,
          cursor: "pointer",
          data: nonOecdPoints,
          label: {
            show: true,
            position: "top",
            distance: 4,
            fontSize: 11,
            fontWeight: 600,
            formatter: (p) => (p.data && p.data.countryData ? p.data.countryData.country_kr : ""),
          },
          labelLayout: { hideOverlap: true },
        },
        {
          // 오직 대한민국(KOR)만 단독으로 눈에 띄는 강조 마커 + 물결 이펙트 적용
          name: "대한민국 (KOR)",
          type: "effectScatter",
          zlevel: 4,
          symbolSize: 19,
          cursor: "pointer",
          showEffectOn: "render",
          rippleEffect: {
            brushType: "stroke",
            scale: 3.1,
            period: 3.4,
          },
          itemStyle: {
            color: "#dc2626",
            borderColor: "#ffffff",
            borderWidth: 2.5,
            shadowBlur: 10,
            shadowColor: "rgba(220, 38, 38, 0.45)",
          },
          label: {
            show: true,
            position: "right",
            distance: 7,
            formatter: "★ 대한민국 (KOR)",
            fontSize: 12,
            fontWeight: 800,
            color: "#991b1b",
            backgroundColor: "#fef2f2",
            borderColor: "#fca5a5",
            borderWidth: 1,
            padding: [3, 7],
            borderRadius: 4,
          },
          data: korPoints,
        },
      ],
    };

    chart.setOption(option, { notMerge: resetZoom });
  }

  /* ---------------- 3. 국가 선택 및 우측 상세 패널 갱신 ---------------- */
  const DEFAULT_OECD_EMP_NOTE =
    "OECD 공식 'OECD average country'(회원국 단순평균) 값. 인구로 가중한 OECD 전체 값은 2025년 고용률 54.8%, 실업률 9.1%.";

  function updateYouthAgeHeaderText(ageRange, dataYear, sourceText, oecdEmpNote) {
    const safeAge = String(ageRange ?? "").trim() || "만 15~29세";
    const safeYear = Number.isFinite(Number(dataYear)) && Number(dataYear) > 1900 ? Number(dataYear) : 2024;
    const safeSource = String(sourceText ?? "").trim() || "OECD / ILOSTAT";
    const safeOecdNote =
      String(
        oecdEmpNote ||
          (state.oecdAverage && state.oecdAverage.employment_note) ||
          DEFAULT_OECD_EMP_NOTE
      ).trim();

    const metaEl = document.getElementById("detailYouthAgeMeta");
    if (metaEl) {
      metaEl.replaceChildren();
      const parenIdx = safeSource.indexOf("(");
      const shortSource = parenIdx >= 0 ? safeSource.slice(0, parenIdx).trim() : safeSource;
      const sourceDisplayText = `출처: ${shortSource || safeSource}`;
      const sourceFullText = `출처: ${safeSource}`;
      const tagItems = [
        { text: `청년 집계 기준: ${safeAge}`, isSource: false },
        { text: `기준연도: ${safeYear}년`, isSource: false },
        { text: sourceDisplayText, isSource: true, title: sourceFullText },
      ];
      tagItems.forEach((item, idx) => {
        if (idx > 0) {
          metaEl.appendChild(document.createTextNode(" "));
        }
        const tagSpan = document.createElement("span");
        tagSpan.className = item.isSource ? "data-tag data-tag-source" : "data-tag";
        tagSpan.textContent = item.text;
        if (item.title) {
          tagSpan.setAttribute("title", item.title);
        }
        metaEl.appendChild(tagSpan);
      });
    }
    const srcEl = document.getElementById("detailSourceText");
    if (srcEl) {
      srcEl.textContent = safeSource;
    }
    const oecdNoteEl = document.getElementById("detailOecdNoteText");
    if (oecdNoteEl) {
      oecdNoteEl.textContent = safeOecdNote;
    }
  }

  async function selectCountry(isoCode, opts = {}) {
    if (!isoCode) return;
    const cleanIso = String(isoCode).trim().toUpperCase();
    const mySeq = ++countryRequestSeq;

    // Overview 캐시 기반 즉시(0ms) 상단 헤더·청년 집계 기준·출처 상자 선반영 (전환 지연·깜빡임 방지)
    const cachedOverview = state.overviewCountries.find((c) => c.iso_code === cleanIso);
    if (cachedOverview) {
      document.getElementById("detailCountryName").textContent = cachedOverview.country_kr;
      document.getElementById("detailIsoCode").textContent = cachedOverview.iso_code;
      updateYouthAgeHeaderText(
        cachedOverview.youth_age_range,
        cachedOverview.data_year,
        cachedOverview.source,
        state.oecdAverage && state.oecdAverage.employment_note
      );
      const yearBadgePre = document.getElementById("detailYearBadge");
      if (yearBadgePre) {
        if (Number(cachedOverview.data_year) !== 2025) {
          yearBadgePre.textContent = `${Number(cachedOverview.data_year)}년 자료`;
          yearBadgePre.hidden = false;
        } else {
          yearBadgePre.hidden = true;
        }
      }
    }

    const resp = await fetch(`/api/country/${encodeURIComponent(cleanIso)}`);
    if (mySeq !== countryRequestSeq) {
      return; // 빠른 연속 클릭 시 이전 응답 폐기
    }
    if (!resp.ok) {
      console.warn(`국가 상세 로드 실패: ${cleanIso} (${resp.status})`);
      return;
    }
    const detail = await resp.json();
    if (mySeq !== countryRequestSeq) {
      return;
    }
    state.activeDetail = detail;
    window.ACTIVE_COUNTRY_ISO = detail.iso_code;
    window.ACTIVE_COUNTRY_KR = detail.country_kr;

    // 드롭다운 및 챗봇 컨텍스트 배지 실시간 동기화
    const selectEl = document.getElementById("countryQuickSelect");
    if (selectEl && [...selectEl.options].some((o) => o.value === detail.iso_code)) {
      selectEl.value = detail.iso_code;
    }
    const ctxBadge = document.getElementById("chatbotContextBadge");
    if (ctxBadge) {
      ctxBadge.textContent = `현재 연동 국가: ${detail.country_kr}(${detail.iso_code})`;
    }
    window.dispatchEvent(
      new CustomEvent("dashboard:countryChanged", {
        detail: { iso_code: detail.iso_code, country_kr: detail.country_kr },
      })
    );

    renderCountryDetail(detail);
    renderMiniRankList();
    renderFullRankingTable();
    if (state.bottomView === "custom_rank") {
      renderCustomRanking();
    }

    if (opts.zoomToCountry !== false) {
      const lonVal = Number(detail.lon);
      const latVal = Number(detail.lat);
      if (Number.isFinite(lonVal) && Number.isFinite(latVal)) {
        state.mapCenter = [lonVal, latVal];
        state.mapZoom = getCountryTargetZoom(detail.iso_code);
      }
    }

    if (!opts.skipMapRefresh) {
      renderWorldMap();
    }
  }

  function getDeltaDir(diffVal) {
    const rounded = Number(Number(diffVal || 0).toFixed(1));
    if (Math.abs(rounded) < 0.05) return "flat";
    return rounded > 0 ? "up" : "down";
  }

  function setDeltaBadge(el, text, polarity, dir = "flat", titleText = "") {
    if (!el) return;
    el.textContent = text;
    el.className = `kpi-delta ${polarity}`;
    if (dir) {
      el.dataset.dir = dir;
    } else {
      delete el.dataset.dir;
    }
    if (titleText) {
      el.setAttribute("title", titleText);
    } else {
      el.removeAttribute("title");
    }
  }

  function renderCountryDetail(d) {
    document.getElementById("detailCountryName").textContent = d.country_kr;
    document.getElementById("detailIsoCode").textContent = d.iso_code;

    const badgeEl = document.getElementById("detailOecdBadge");
    badgeEl.textContent = d.oecd_label;
    badgeEl.className = `membership-badge ${d.is_oecd ? "oecd" : "non-oecd"}`;

    document.getElementById("detailRegionTag").textContent = d.region;

    const yearBadgeEl = document.getElementById("detailYearBadge");
    if (yearBadgeEl) {
      if (Number(d.data_year) !== 2025) {
        yearBadgeEl.textContent = `${Number(d.data_year)}년 자료`;
        yearBadgeEl.hidden = false;
      } else {
        yearBadgeEl.hidden = true;
      }
    }

    const vo = d.vs_oecd || {};
    const oecdAvg = vo.oecd_average || state.oecdAverage || {};

    // 불변 규칙: 국가 상세 패널 상단 12px 보조 텍스트로 청년 집계 기준 표시 + 접이식 산정 방식·출처 갱신
    updateYouthAgeHeaderText(
      d.youth_age_range,
      d.data_year,
      d.source,
      oecdAvg.employment_note
    );

    const vk = d.vs_korea || {};
    const kb = d.kor_baseline || state.korBaseline || {};
    const isKor = d.iso_code === "KOR";
    const korAgeRange = kb.youth_age_range || vk.kor_youth_age_range || "만 15~29세";

    // 연령 기준 및 기준연도 차이 경고 배너 렌더링
    const alertsBox = document.getElementById("detailComparisonAlerts");
    if (alertsBox) {
      const alertItems = [];
      if (!isKor && d.youth_age_range && d.youth_age_range !== korAgeRange) {
        const ageMsg =
          vk.age_warning ||
          `연령 기준이 달라 직접 비교에 주의 (이 나라: ${d.youth_age_range} / 한국: ${korAgeRange})`;
        alertItems.push(`<div class="comp-alert-item age-warn">⚠️ ${escapeHtml(ageMsg)}</div>`);
      }
      if (Number(d.data_year) !== 2025) {
        alertItems.push(
          `<div class="comp-alert-item year-warn">📅 <strong>${Number(d.data_year)}년 자료</strong> — 한국 기준연도(2025년)와 조사 연도가 달라 비교 시 주의가 필요합니다.</div>`
        );
      }
      if (alertItems.length > 0) {
        alertsBox.innerHTML = alertItems.join("");
        alertsBox.hidden = false;
      } else {
        alertsBox.innerHTML = "";
        alertsBox.hidden = true;
      }
    }

    // 직무군 차트 정의 한 줄 (일본 2020 국세조사 표기만 토글해 '직종 배수 ⓘ' 버튼 유지)
    const jgJapanNoteEl = document.getElementById("jobGroupJapanNote");
    if (jgJapanNoteEl) {
      jgJapanNoteEl.hidden = d.iso_code !== "JPN";
    } else {
      const jgCaptionEl = document.getElementById("jobGroupSectionCaption");
      if (jgCaptionEl) {
        jgCaptionEl.textContent =
          d.iso_code === "JPN"
            ? "직무군 평균 연봉(나라 전 연령 평균 연봉 × 직종 배수로 만든 추정치)과 청년(15~24세) 취업자 비중 · 일본 비중은 2020년 국세조사 기준"
            : "직무군 평균 연봉(나라 전 연령 평균 연봉 × 직종 배수로 만든 추정치)과 청년(15~24세) 취업자 비중";
      }
    }

    // KPI 카드 4개 갱신
    document.getElementById("kpiEmploymentVal").textContent = `${Number(d.youth_employment_rate).toFixed(1)}%`;
    document.getElementById("kpiUnemploymentVal").textContent = `${Number(d.youth_unemployment_rate).toFixed(1)}%`;
    document.getElementById("kpiNominalWageVal").textContent = `$${Math.round(d.avg_wage_nominal_usd).toLocaleString()}`;
    document.getElementById("kpiPppWageVal").textContent = `$${Math.round(d.avg_wage_ppp_usd).toLocaleString()}`;

    if (isKor) {
      const empOecdDiff = Number(vo.employment_diff_pp);
      const unempOecdDiff = Number(vo.unemployment_diff_pp);
      const nomOecdGap = Number(vo.nominal_wage_gap_pct);
      const pppOecdGap = Number(vo.ppp_wage_gap_pct);

      setDeltaBadge(
        document.getElementById("kpiEmploymentGap"),
        `OECD 평균 대비 ${formatSignedPct(empOecdDiff, "%p")}`,
        "neutral",
        getDeltaDir(empOecdDiff),
        `한국 기준 (OECD 38개국 단순평균 대비 ${formatSignedPct(empOecdDiff, "%p")})`
      );
      setDeltaBadge(
        document.getElementById("kpiUnemploymentGap"),
        `OECD 평균 대비 ${formatSignedPct(unempOecdDiff, "%p")}`,
        "neutral",
        getDeltaDir(unempOecdDiff),
        `한국 기준 (OECD 38개국 단순평균 대비 ${formatSignedPct(unempOecdDiff, "%p")})`
      );
      setDeltaBadge(
        document.getElementById("kpiNominalWageGap"),
        `OECD 평균 대비 ${formatSignedPct(nomOecdGap, "%")}`,
        "neutral",
        getDeltaDir(nomOecdGap),
        `한국 기준 (OECD 38개국 단순평균 대비 ${formatSignedPct(nomOecdGap, "%")})`
      );
      setDeltaBadge(
        document.getElementById("kpiPppWageGap"),
        `OECD 평균 대비 ${formatSignedPct(pppOecdGap, "%")}`,
        "neutral",
        getDeltaDir(pppOecdGap),
        `한국 기준 (OECD 38개국 단순평균 대비 ${formatSignedPct(pppOecdGap, "%")})`
      );
    } else {
      const empDiff = Number(vk.employment_diff_pp);
      setDeltaBadge(
        document.getElementById("kpiEmploymentGap"),
        `한국 대비 ${formatSignedPct(empDiff, "%p")}`,
        empDiff > 0 ? "positive" : empDiff < 0 ? "negative" : "neutral",
        getDeltaDir(empDiff)
      );

      // 실업률은 한국보다 낮으면 초록(positive), 화살표는 수치 부호(dir)에 따라 표시
      const unempDiff = Number(vk.unemployment_diff_pp);
      setDeltaBadge(
        document.getElementById("kpiUnemploymentGap"),
        `한국 대비 ${formatSignedPct(unempDiff, "%p")}`,
        unempDiff < 0 ? "positive" : unempDiff > 0 ? "negative" : "neutral",
        getDeltaDir(unempDiff)
      );

      const nomGap = Number(vk.nominal_wage_gap_pct);
      setDeltaBadge(
        document.getElementById("kpiNominalWageGap"),
        `한국 대비 ${formatSignedPct(nomGap, "%")} (${Number(vk.nominal_wage_multiple).toFixed(2)}배)`,
        nomGap > 0 ? "positive" : nomGap < 0 ? "negative" : "neutral",
        getDeltaDir(nomGap)
      );

      const pppGap = Number(vk.ppp_wage_gap_pct);
      setDeltaBadge(
        document.getElementById("kpiPppWageGap"),
        `한국 대비 ${formatSignedPct(pppGap, "%")} (${Number(vk.ppp_wage_multiple).toFixed(2)}배)`,
        pppGap > 0 ? "positive" : pppGap < 0 ? "negative" : "neutral",
        getDeltaDir(pppGap)
      );
    }

    renderJobGroupsChart(d);
    renderDetailJobsArea(d, state.selectedJobGroupId);
    renderDetailHrdkCard(d);
    renderDetailWorkingHolidayCard(d);
  }

  function renderDetailHrdkCard(d) {
    const cardEl = document.getElementById("detailHrdkCard");
    if (!cardEl || !d) return;

    if (detailSparklineChart) {
      detailSparklineChart.dispose();
      detailSparklineChart = null;
    }

    const hrdkUrl = "https://www.data.go.kr/data/15083272/fileData.do";

    if (!d.hrdk_is_top10 && d.iso_code !== "KOR") {
      cardEl.innerHTML = `
        <div class="detail-wh-head">
          <div class="detail-wh-title-group">
            <h3 class="detail-wh-title">한국 청년 해외취업자 (공단 지원 기준)</h3>
            <span class="detail-wh-status-pill none">기타 포함</span>
          </div>
          <a href="${hrdkUrl}" target="_blank" rel="noopener noreferrer" class="wh-official-link">
            통계 출처 ↗
          </a>
        </div>
        <p class="detail-wh-empty-msg">이 통계에서는 '기타'로 묶여 있어서 나라별 숫자가 없어요.</p>
      `;
      return;
    }

    if (d.iso_code === "KOR") {
      const hrdk = state.hrdkOverseas;
      const tot2025 =
        hrdk && Array.isArray(hrdk.years) && hrdk.years.length > 0
          ? Number(hrdk.years[hrdk.years.length - 1].total || 0)
          : 6607;
      const cumTot = Number(d.hrdk_cumulative_count || (hrdk && hrdk.cumulative_total) || 59658);
      cardEl.innerHTML = `
        <div class="detail-wh-head">
          <div class="detail-wh-title-group">
            <h3 class="detail-wh-title">한국 청년 해외취업자 (공단 지원 기준)</h3>
            <span class="detail-wh-status-pill active">전체 합계</span>
          </div>
          <button type="button" id="detailJumpHrdkTabBtn" class="row-add-compare-btn sm">
            해외취업 현황 탭 보기 ↓
          </button>
        </div>
        <div class="detail-hrdk-summary-line">
          전체 해외취업 청년 수: <strong>2025년 ${tot2025.toLocaleString()}명 · 2013~2025년 누적 ${cumTot.toLocaleString()}명</strong>
        </div>
        <div id="detailHrdkSparkline" class="detail-hrdk-sparkline"></div>
      `;
      const jumpBtn = document.getElementById("detailJumpHrdkTabBtn");
      if (jumpBtn) {
        jumpBtn.addEventListener("click", () => {
          switchBottomView("hrdk");
          document.getElementById("fullRankingSection")?.scrollIntoView({ behavior: "smooth", block: "start" });
        });
      }
    } else {
      const cnt2025 = Number(d.hrdk_2025_count || 0);
      const pct2025 = Number(d.hrdk_2025_share_pct || 0);
      const cumCnt = Number(d.hrdk_cumulative_count || 0);
      cardEl.innerHTML = `
        <div class="detail-wh-head">
          <div class="detail-wh-title-group">
            <h3 class="detail-wh-title">한국 청년 해외취업자 (공단 지원 기준)</h3>
            <span class="detail-wh-status-pill active">주요 10개국</span>
          </div>
          <a href="${hrdkUrl}" target="_blank" rel="noopener noreferrer" class="wh-official-link">
            통계 출처 ↗
          </a>
        </div>
        <div class="detail-hrdk-summary-line">
          <strong>2025년 ${cnt2025.toLocaleString()}명 · 전체의 ${pct2025.toFixed(1)}% · 2013~2025년 누적 ${cumCnt.toLocaleString()}명</strong>
        </div>
        <div id="detailHrdkSparkline" class="detail-hrdk-sparkline"></div>
      `;
    }

    const sparkDom = document.getElementById("detailHrdkSparkline");
    const yearly = Array.isArray(d.hrdk_yearly) ? d.hrdk_yearly : [];
    if (sparkDom && yearly.length > 0) {
      detailSparklineChart = echarts.init(sparkDom);
      const lineColor = d.iso_code === "KOR" ? "#dc2626" : "#1d4ed8";
      const fillRgba = d.iso_code === "KOR" ? "rgba(220, 38, 38, 0.12)" : "rgba(29, 78, 216, 0.12)";
      detailSparklineChart.setOption({
        grid: { top: 8, left: 32, right: 12, bottom: 20 },
        tooltip: {
          trigger: "axis",
          backgroundColor: "rgba(255, 255, 255, 0.96)",
          borderColor: "#cbd5e1",
          borderWidth: 1,
          padding: [4, 8],
          textStyle: { fontFamily: "Pretendard, sans-serif", fontSize: 11.5, color: "#0f172a" },
          formatter: (params) => {
            const p = params[0];
            if (!p) return "";
            return `<strong>${escapeHtml(p.axisValue)}년</strong>: ${Number(p.value).toLocaleString()}명`;
          },
        },
        xAxis: {
          type: "category",
          boundaryGap: false,
          data: yearly.map((y) => String(y.year)),
          axisTick: { show: false },
          axisLine: { lineStyle: { color: "#cbd5e1" } },
          axisLabel: {
            fontSize: 10,
            color: "#64748b",
            interval: (idx) => idx === 0 || idx === 6 || idx === yearly.length - 1,
          },
        },
        yAxis: {
          type: "value",
          splitNumber: 2,
          splitLine: { lineStyle: { color: "#e2e8f0", type: "dashed" } },
          axisLabel: {
            fontSize: 9.5,
            color: "#94a3b8",
            formatter: (v) => (v >= 1000 ? `${(v / 1000).toFixed(1)}k` : `${v}`),
          },
        },
        series: [
          {
            type: "line",
            smooth: 0.2,
            symbol: "circle",
            symbolSize: 4,
            itemStyle: { color: lineColor },
            lineStyle: { width: 2, color: lineColor },
            areaStyle: { color: fillRgba },
            data: yearly.map((y) => Number(y.count)),
          },
        ],
      });
    }
  }

  function renderDetailWorkingHolidayCard(d) {
    const cardEl = document.getElementById("detailWorkingHolidayCard");
    if (!cardEl || !d) return;

    const whSource = d.wh_source || "재외동포청 워킹홀리데이 인포센터, 2026년 7월 기준";
    const whUrl = d.wh_source_url || "https://whic.mofa.go.kr/whic/notice/data_view.jsp?idx=16941";
    const commonNoticeHtml = `
      <ul class="detail-wh-common-notes">
        <li>워킹홀리데이는 관광·단기 취업·어학연수를 함께 할 수 있는 비자로, 정식 취업비자와 달라요.</li>
        <li>모집인원과 신청기간은 해마다 바뀔 수 있어요. 신청 전에 대사관과 워킹홀리데이 인포센터 공지를 꼭 확인하세요.</li>
      </ul>
    `;

    if (!d.wh_status) {
      const noWhMsg =
        d.iso_code === "KOR"
          ? "대한민국은 출발 기준 국가예요. 우리나라 청년은 현재 앱 수록국 중 23개국(발효 예정 핀란드 포함 24개국)으로 워킹홀리데이·청년교류제도(YMS)를 신청할 수 있어요."
          : "우리나라와 워킹홀리데이 협정이 없어요. 일하려면 그 나라의 취업비자가 필요해요.";
      const badgeTxt = d.iso_code === "KOR" ? "출발 기준국" : "협정 없음";
      cardEl.innerHTML = `
        <div class="detail-wh-head">
          <div class="detail-wh-title-group">
            <h3 class="detail-wh-title">워킹홀리데이</h3>
            <span class="detail-wh-status-pill none">${escapeHtml(badgeTxt)}</span>
          </div>
          <a href="${escapeHtml(whUrl)}" target="_blank" rel="noopener noreferrer" class="wh-official-link">
            공식 안내 보기 ↗
          </a>
        </div>
        <p class="detail-wh-empty-msg">${escapeHtml(noWhMsg)}</p>
        ${commonNoticeHtml}
      `;
      return;
    }

    const isPending = d.wh_status === "발효 예정";
    let statusBadgeCls = isPending ? "pending" : "active";
    let statusBadgeTxt = isPending ? "발효 예정" : "시행";
    if (!isPending && state.userAge !== null) {
      const ok = isCountryWhAgeEligible(d, state.userAge);
      statusBadgeCls = ok ? "active" : "ineligible";
      statusBadgeTxt = ok ? `시행 · 만 ${state.userAge}세 가능 ✓` : `만 ${state.userAge}세 나이 조건 안 맞음 ✗`;
    }

    const ageText =
      d.wh_age_min !== null && d.wh_age_max !== null
        ? `만 ${Number(d.wh_age_min)}~${Number(d.wh_age_max)}세`
        : "-";
    const ageNoteHtml = d.wh_age_note
      ? `<div class="detail-wh-age-note">* ${escapeHtml(d.wh_age_note)}</div>`
      : "";
    const pendingBannerHtml = isPending
      ? '<div class="detail-wh-pending-banner">협정 발효 예정 국가로 아직 신청할 수 없어요.</div>'
      : "";

    cardEl.innerHTML = `
      <div class="detail-wh-head">
        <div class="detail-wh-title-group">
          <h3 class="detail-wh-title">워킹홀리데이</h3>
          <span class="detail-wh-status-pill ${statusBadgeCls}">${escapeHtml(statusBadgeTxt)}</span>
        </div>
        <a href="${escapeHtml(whUrl)}" target="_blank" rel="noopener noreferrer" class="wh-official-link">
          공식 안내 보기 ↗
        </a>
      </div>
      ${pendingBannerHtml}
      <dl class="detail-wh-grid">
        <div class="detail-wh-item">
          <dt>프로그램</dt>
          <dd>${escapeHtml(d.wh_program || "워킹홀리데이")}</dd>
        </div>
        <div class="detail-wh-item">
          <dt>만 나이</dt>
          <dd>${escapeHtml(ageText)}${ageNoteHtml}</dd>
        </div>
        <div class="detail-wh-item">
          <dt>모집인원</dt>
          <dd>${escapeHtml(d.wh_quota_text || (isPending ? "미정 (발효 예정)" : "-"))}</dd>
        </div>
        <div class="detail-wh-item">
          <dt>신청기간</dt>
          <dd>${escapeHtml(d.wh_apply_period || "발효 예정")}</dd>
        </div>
        <div class="detail-wh-item">
          <dt>체류기간</dt>
          <dd>${escapeHtml(d.wh_stay_text || "최대 1년")}</dd>
        </div>
        <div class="detail-wh-item">
          <dt>취업 제한</dt>
          <dd>${escapeHtml(d.wh_work_limit || (isPending ? "발효 후 공지 예정" : "-"))}</dd>
        </div>
        <div class="detail-wh-item">
          <dt>어학연수 제한</dt>
          <dd>${escapeHtml(d.wh_study_limit || (isPending ? "발효 후 공지 예정" : "-"))}</dd>
        </div>
        <div class="detail-wh-item">
          <dt>출처</dt>
          <dd>${escapeHtml(whSource)}</dd>
        </div>
      </dl>
      ${commonNoticeHtml}
    `;
  }

  /* ---------------- 4. 2-Depth 직무군 가로 막대 차트 및 세부 직무 카드 ---------------- */
  function renderJobGroupsChart(detail) {
    if (!jobChart || !detail || !Array.isArray(detail.job_groups)) return;

    const usePpp = state.currentWageBasis === "ppp";
    const wageField = usePpp ? "avg_wage_ppp_usd" : "avg_wage_usd";

    // 가로 막대 차트 상단에 고연봉 직무군이 오도록 오름차순 정렬
    const sortedGroups = [...detail.job_groups].sort((a, b) => Number(a[wageField]) - Number(b[wageField]));

    const yLabels = sortedGroups.map((g) => g.job_group_kr);
    const barData = sortedGroups.map((g) => {
      const isSelected = g.job_group_id === state.selectedJobGroupId;
      return {
        value: Number(g[wageField]),
        groupObj: g,
        itemStyle: {
          color: isSelected ? "#d97706" : usePpp ? "#0d9488" : "#1d4ed8",
          borderRadius: [0, 5, 5, 0],
        },
      };
    });

    const chartWidth = jobChart.getWidth() || 460;
    const rightMargin = chartWidth < 400 ? 96 : 118;
    const leftMargin = chartWidth < 400 ? 94 : 108;

    const option = {
      grid: {
        top: 8,
        left: leftMargin,
        right: rightMargin,
        bottom: 18,
      },
      tooltip: {
        trigger: "axis",
        axisPointer: { type: "shadow" },
        backgroundColor: "rgba(255, 255, 255, 0.98)",
        borderColor: "#cbd5e1",
        borderWidth: 1,
        formatter: (params) => {
          const item = params[0] && params[0].data && params[0].data.groupObj;
          if (!item) return "";
          const clickHint = detail.has_detail_jobs
            ? "클릭하여 하위 세부 직무 보기 ▼"
            : detail.iso_code === "ISR"
              ? "클릭하여 청년 연봉(민간 조사·추정) 및 AI 초봉 검색 보기 ▼"
              : "클릭하여 청년 연봉(실측·추정) 및 AI 초봉 검색 보기 ▼";
          const shareLabel =
            detail.iso_code === "JPN" ? "청년 취업 비중(2020년 국세조사)" : "청년 취업 비중";
          return `
            <div style="font-family:Pretendard,sans-serif;font-size:12.5px;color:#0f172a;">
              <strong>${escapeHtml(item.job_group_kr)}</strong><br/>
              전 연령 추정 명목 연봉: <strong>$${Math.round(item.avg_wage_usd).toLocaleString()}</strong><br/>
              전 연령 추정 PPP 연봉: <strong>$${Math.round(item.avg_wage_ppp_usd).toLocaleString()}</strong><br/>
              ${shareLabel}: <strong>${Number(item.youth_share_pct).toFixed(1)}%</strong><br/>
              <span style="font-size:11px;color:#1d4ed8;">${clickHint}</span>
            </div>
          `;
        },
      },
      xAxis: {
        type: "value",
        splitLine: { lineStyle: { color: "#e2e8f0", type: "dashed" } },
        axisLabel: {
          fontSize: 10.5,
          color: "#64748b",
          formatter: (v) => `$${Math.round(v / 1000)}k`,
        },
      },
      yAxis: {
        type: "category",
        data: yLabels,
        axisTick: { show: false },
        axisLine: { lineStyle: { color: "#cbd5e1" } },
        axisLabel: {
          fontSize: 12,
          fontWeight: 700,
          color: "#1e293b",
        },
      },
      series: [
        {
          type: "bar",
          barWidth: 16,
          cursor: "pointer",
          data: barData,
          label: {
            show: true,
            position: "right",
            fontSize: 11,
            fontWeight: 700,
            color: "#334155",
            formatter: (p) => {
              const g = p.data.groupObj;
              return `$${Math.round(p.value).toLocaleString()} (${Number(g.youth_share_pct).toFixed(1)}%)`;
            },
          },
        },
      ],
    };

    jobChart.setOption(option, { notMerge: true });
  }

  function renderDetailJobsArea(detail, jobGroupId) {
    const container = document.getElementById("detailJobsContainer");
    if (!detail) return;

    if (!jobGroupId) {
      let guideText = "";
      if (detail.has_detail_jobs) {
        guideText =
          detail.iso_code === "USA"
            ? `위 차트에서 관심 직무군 막대를 클릭하면 <strong>미국</strong>의 세부 직무(2-Depth) <strong>중위 연봉(BLS, 2023년 5월)·추정 신입 초봉</strong>·채용 요건이 펼쳐집니다.`
            : `위 차트에서 관심 직무군 막대를 클릭하면 <strong>${escapeHtml(detail.country_kr)}</strong>의 세부 직무(2-Depth) <strong>추정 평균 연봉·추정 신입 초봉</strong>·채용 요건이 펼쳐집니다.`;
      } else {
        guideText =
          detail.iso_code === "ISR"
            ? `위 차트에서 관심 직무군 막대를 클릭하면 <strong>이스라엘</strong>의 <strong>민간 조사(Paylab) 24세 미만 연봉 · 직무군 추정치</strong>와 <strong>원클릭 AI 초봉 검색</strong>이 펼쳐집니다.`
            : `위 차트에서 관심 직무군 막대를 클릭하면 <strong>${escapeHtml(detail.country_kr)}</strong>의 <strong>청년·주니어 실측 연봉 · 직무군 추정치</strong>와 <strong>원클릭 AI 초봉 검색</strong>이 펼쳐집니다.`;
      }
      container.innerHTML = `<div class="detail-jobs-placeholder">${guideText}</div>`;
      return;
    }

    const groupObj = (detail.job_groups || []).find((g) => g.job_group_id === jobGroupId);
    if (!groupObj) return;

    // 세부 직무 미수록 26개국: 청년·주니어 직무군 연봉 기준선 요약 카드 + 원클릭 AI 초봉 검색 버튼 제공
    if (!detail.has_detail_jobs || !groupObj.detail_jobs || groupObj.detail_jobs.length === 0) {
      const bm = groupObj.youth_benchmark;
      const aiPrompt = `${detail.country_kr}(${detail.iso_code}) ${groupObj.job_group_kr} 분야의 주요 세부 직무별 현지 신입 초봉(Entry-level 연봉) 수준과 채용·비자 여건을 검색해서 참고 링크와 함께 알려줘`;

      const isOfficialBm = bm ? bm.is_official_source !== false : true;
      const badgeLabel = bm
        ? bm.measured_badge_label || (isOfficialBm ? "공식 실측치" : "민간 조사(Paylab)")
        : "공식 실측치";
      const subboxMod = isOfficialBm ? "measured" : "private-survey";
      const cardHeadingSuffix = isOfficialBm ? "(실측 + 직무군 추정)" : "(민간 조사 + 직무군 추정)";
      const bannerSuffix = isOfficialBm ? "(실측 + 추정)" : "(민간 조사 + 추정)";
      const pricePrefix = isOfficialBm ? "PPP 실측" : "PPP 조사치";
      const followUpGuidance = isOfficialBm
        ? "같은 대분류 직무군은 좌측 공식 실측치가 공통 적용되며, 직무군 간 임금 격차는 우측 환산 추정치로 함께 확인하세요."
        : "좌측 민간 조사(Paylab) 수치가 전 직무군에 공통 적용되며, 직무군 간 임금 격차는 우측 환산 추정치로 함께 확인하세요.";

      const isEurostatBm = Boolean(bm && String(bm.source_org || "").includes("Eurostat"));
      const estReasonText = !bm
        ? ""
        : isEurostatBm
          ? `유럽 통계청(Eurostat) 원자료는 큰 직종 묶음(${bm.measure_scope})까지만 제공하고, '${groupObj.job_group_kr}' 분야만 따로 떼어낸 청년 연봉 통계는 없기 때문이에요.`
          : detail.iso_code === "ISR"
            ? `민간 설문(Paylab)은 전직종 평균만 제공하고, '${groupObj.job_group_kr}' 분야별 청년 연봉 통계는 따로 없기 때문이에요.`
            : `공식 통계에는 청년 전직종 평균만 있고, '${groupObj.job_group_kr}' 분야만 따로 떼어낸 청년 연봉 통계는 공표되지 않았기 때문이에요.`;
      const ratioPctStr = bm ? Number(bm.youth_to_all_age_ratio_pct).toFixed(1) : "0.0";

      const benchmarkCardHtml = bm
        ? `
          <article class="detail-job-card youth-benchmark-card">
            <div class="detail-job-top">
              <div>
                <h4 class="detail-job-kr">${escapeHtml(groupObj.job_group_kr)} 청년·주니어 연봉 ${cardHeadingSuffix}</h4>
                <p class="detail-job-en">${escapeHtml(bm.source_org)}</p>
              </div>
              <span class="demand-pill high">${escapeHtml(bm.age_band_label)}</span>
            </div>
            <div class="benchmark-dual-grid">
              <div class="benchmark-subbox ${subboxMod}">
                <div class="benchmark-subbox-head">
                  <span class="bm-badge ${subboxMod}">${escapeHtml(badgeLabel)}</span>
                  <span class="bm-scope-text">${escapeHtml(bm.measure_scope)}</span>
                </div>
                <div class="bm-price-line">
                  <span>${pricePrefix} <strong>$${Math.round(bm.measured_wage_ppp_usd).toLocaleString()}</strong></span>
                  <span class="bm-sub-nom">명목 환산 $${Math.round(bm.measured_wage_usd).toLocaleString()}</span>
                </div>
              </div>
              <div class="benchmark-subbox estimated">
                <div class="benchmark-subbox-head">
                  <button
                    type="button"
                    id="bmEstHelpBtn"
                    class="bm-badge estimated bm-est-help-btn"
                    aria-expanded="false"
                    aria-controls="bmEstHelpBox"
                    title="직무군 환산이 추정인 이유 보기"
                  >
                    직무군 환산 (추정) ⓘ
                  </button>
                  <span class="bm-scope-text">전 연령 직무군(추정) × 청년 비율 ${ratioPctStr}%</span>
                </div>
                <div class="bm-price-line">
                  <span>PPP 추정 <strong>$${Math.round(bm.estimated_wage_ppp_usd).toLocaleString()}</strong></span>
                  <span class="bm-sub-nom">명목 추정 $${Math.round(bm.estimated_wage_usd).toLocaleString()}</span>
                </div>
              </div>
            </div>
            <div id="bmEstHelpBox" class="inline-term-help-box amber" role="region" aria-label="직무군 환산 추정 이유 안내" hidden>
              <div class="inline-term-help-head">
                <strong>왜 '직무군 환산 (추정)'인가요?</strong>
                <button type="button" id="closeBmEstHelpBtn" class="inline-term-close-btn" aria-label="추정 이유 설명 닫기">닫기 ✕</button>
              </div>
              <p class="inline-term-help-lead">
                ${escapeHtml(estReasonText)}
              </p>
              <div class="inline-term-help-subhead">어떻게 계산했나요? (${escapeHtml(detail.country_kr)} · ${escapeHtml(groupObj.job_group_kr)})</div>
              <ul class="inline-term-help-list">
                <li><strong>전 연령 직무군 연봉(추정):</strong> PPP $${Math.round(groupObj.avg_wage_ppp_usd).toLocaleString()} (현재환율 $${Math.round(groupObj.avg_wage_usd).toLocaleString()})</li>
                <li><strong>청년 비율 (${ratioPctStr}%):</strong> ${escapeHtml(detail.country_kr)} 청년·주니어 평균 임금 ÷ 전 연령 평균 임금</li>
                <li><strong>곱해서 환산:</strong> PPP $${Math.round(groupObj.avg_wage_ppp_usd).toLocaleString()} × ${ratioPctStr}% ≈ <strong>$${Math.round(bm.estimated_wage_ppp_usd).toLocaleString()}</strong></li>
              </ul>
              <p class="inline-term-help-foot">
                왼쪽 '${escapeHtml(badgeLabel)}' 상자에서 실제 조사된 기준선 값을, 오른쪽 상자에서 직무별 격차를 반영한 환산 값을 함께 비교해 보세요.
              </p>
            </div>
            <p class="detail-job-note">
              ${escapeHtml(bm.official_ref_text)}. ${followUpGuidance} 세부 소분류(4자리) 직업별 초봉은 아래 버튼으로 실시간 검색할 수 있습니다.
            </p>
            <button type="button" id="askAiEntryWageBtn" class="ai-entry-search-btn" data-ai-prompt="${escapeHtml(aiPrompt)}">
              🔍 AI 챗봇으로 '${escapeHtml(detail.country_kr)} ${escapeHtml(groupObj.job_group_kr)}' 세부 신입 초봉·채용 검색
            </button>
          </article>
        `
        : `
          <div class="detail-jobs-empty-notice">
            공식 세부 직무 통계 미제공 국가입니다.
            <button type="button" id="askAiEntryWageBtn" class="ai-entry-search-btn" data-ai-prompt="${escapeHtml(aiPrompt)}">
              🔍 AI 챗봇으로 '${escapeHtml(detail.country_kr)} ${escapeHtml(groupObj.job_group_kr)}' 신입 초봉 검색
            </button>
          </div>
        `;

      container.innerHTML = `
        <div class="detail-group-banner">
          <span class="detail-group-title">
            [${escapeHtml(detail.country_kr)}] ${escapeHtml(groupObj.job_group_kr)} 청년 연봉 ${bannerSuffix}
          </span>
          <button type="button" id="closeDetailJobsBtn" class="btn-outline-sm" style="height:26px;font-size:11px;padding:0 8px;">
            접기
          </button>
        </div>
        <div class="detail-cards-list">${benchmarkCardHtml}</div>
      `;

      const closeBtn = document.getElementById("closeDetailJobsBtn");
      if (closeBtn) {
        closeBtn.addEventListener("click", () => {
          state.selectedJobGroupId = null;
          renderJobGroupsChart(state.activeDetail);
          renderDetailJobsArea(state.activeDetail, null);
        });
      }

      const bmEstHelpBtn = document.getElementById("bmEstHelpBtn");
      const bmEstHelpBox = document.getElementById("bmEstHelpBox");
      const closeBmEstHelpBtn = document.getElementById("closeBmEstHelpBtn");
      if (bmEstHelpBtn && bmEstHelpBox) {
        bmEstHelpBtn.addEventListener("click", (e) => {
          e.stopPropagation();
          const willOpen = bmEstHelpBox.hidden;
          bmEstHelpBox.hidden = !willOpen;
          bmEstHelpBtn.setAttribute("aria-expanded", willOpen ? "true" : "false");
        });
        if (closeBmEstHelpBtn) {
          closeBmEstHelpBtn.addEventListener("click", () => {
            bmEstHelpBox.hidden = true;
            bmEstHelpBtn.setAttribute("aria-expanded", "false");
            bmEstHelpBtn.focus();
          });
        }
      }

      const aiBtn = document.getElementById("askAiEntryWageBtn");
      if (aiBtn) {
        aiBtn.addEventListener("click", () => {
          const promptText = aiBtn.getAttribute("data-ai-prompt");
          if (promptText && typeof window.sendDashboardChatPrompt === "function") {
            window.sendDashboardChatPrompt(promptText);
            const dockEl = document.getElementById("aiChatbotDock");
            if (dockEl) {
              dockEl.scrollIntoView({ behavior: "smooth", block: "nearest" });
            }
          }
        });
      }
      return;
    }

    const cardsHtml = groupObj.detail_jobs
      .map((dj) => {
        const wageLabel =
          dj.wage_label ||
          (detail.iso_code === "USA" ? "중위 연봉(BLS, 2023년 5월)" : "추정 평균 연봉");
        const entryLabel = dj.entry_wage_label || "추정 신입 초봉";
        return `
          <article class="detail-job-card">
            <div class="detail-job-top">
              <div>
                <h4 class="detail-job-kr">${escapeHtml(dj.detail_job_kr)}</h4>
                <p class="detail-job-en">${escapeHtml(dj.detail_job_en)}</p>
              </div>
            </div>
            <div class="detail-wage-row">
              <span>${escapeHtml(wageLabel)} <strong>$${Math.round(dj.avg_wage_usd).toLocaleString()}</strong></span>
              <span>${escapeHtml(entryLabel)} <strong>$${Math.round(dj.entry_wage_usd).toLocaleString()}</strong></span>
            </div>
            <p class="detail-job-note">${escapeHtml(dj.note)}</p>
          </article>
        `;
      })
      .join("");

    let detailBannerNote = "달러 연봉·초봉: 추정";
    if (detail.iso_code === "USA") {
      detailBannerNote = "중위 연봉: BLS 2023년 5월 · 신입 초봉: 추정";
    } else if (detail.iso_code === "IDN") {
      detailBannerNote = "달러 연봉·초봉: 추정 · 설명 내 루피아 월급: BPS 2025";
    }

    container.innerHTML = `
      <div class="detail-group-banner">
        <span class="detail-group-title">
          [${escapeHtml(detail.country_kr)}] ${escapeHtml(groupObj.job_group_kr)} 세부 직무 (${groupObj.detail_jobs.length}개 · ${escapeHtml(detailBannerNote)})
        </span>
        <button type="button" id="closeDetailJobsBtn" class="btn-outline-sm" style="height:26px;font-size:11px;padding:0 8px;">
          접기
        </button>
      </div>
      <div class="detail-cards-list">${cardsHtml}</div>
    `;

    const closeBtn = document.getElementById("closeDetailJobsBtn");
    if (closeBtn) {
      closeBtn.addEventListener("click", () => {
        state.selectedJobGroupId = null;
        renderJobGroupsChart(state.activeDetail);
        renderDetailJobsArea(state.activeDetail, null);
      });
    }
  }

  /* ---------------- 5. 이벤트 바인딩 ---------------- */
  function bindUIEvents() {
    // 상단 지도 지표 토글 버튼
    document.querySelectorAll(".metric-toggle-btn").forEach((btn) => {
      btn.addEventListener("click", async () => {
        const metric = btn.getAttribute("data-metric");
        if (!metric || metric === state.currentMetric) return;

        document.querySelectorAll(".metric-toggle-btn").forEach((b) => {
          const active = b === btn;
          b.classList.toggle("active", active);
          b.setAttribute("aria-selected", active ? "true" : "false");
        });
        await loadOverview(metric);
      });
    });

    // 통합 검색창(#countryFilterInput): 나라 찾기 추천 목록(listbox) + AI 바로 질문
    const filterInput = document.getElementById("countryFilterInput");
    const omniWrapEl = document.getElementById("omniSearchWrap");
    const omniListboxEl = document.getElementById("countrySearchListbox");
    const slashHintEl = document.getElementById("omniSlashHint");
    let filterAutoTimer = null;
    let omniActiveIdx = -1;
    let omniCurrentOptions = [];

    const updateSlashHintVisibility = () => {
      if (!slashHintEl || !filterInput) return;
      slashHintEl.hidden = Boolean(filterInput.value);
    };

    const getMatchedOmniCountries = (rawQuery) => {
      const kw = String(rawQuery || "").trim().toLowerCase();
      if (!kw) return [];
      const matches = (state.overviewCountries || []).filter(
        (c) =>
          c.country_kr.toLowerCase().includes(kw) ||
          c.iso_code.toLowerCase().includes(kw) ||
          c.echarts_name.toLowerCase().includes(kw)
      );
      return matches
        .sort((a, b) => {
          const aExact =
            a.country_kr.toLowerCase() === kw ||
            a.iso_code.toLowerCase() === kw ||
            a.echarts_name.toLowerCase() === kw;
          const bExact =
            b.country_kr.toLowerCase() === kw ||
            b.iso_code.toLowerCase() === kw ||
            b.echarts_name.toLowerCase() === kw;
          if (aExact !== bExact) return aExact ? -1 : 1;

          const aStarts =
            a.country_kr.toLowerCase().startsWith(kw) ||
            a.iso_code.toLowerCase().startsWith(kw) ||
            a.echarts_name.toLowerCase().startsWith(kw);
          const bStarts =
            b.country_kr.toLowerCase().startsWith(kw) ||
            b.iso_code.toLowerCase().startsWith(kw) ||
            b.echarts_name.toLowerCase().startsWith(kw);
          if (aStarts !== bStarts) return aStarts ? -1 : 1;

          if (a.iso_code === "KOR") return -1;
          if (b.iso_code === "KOR") return 1;
          return a.country_kr.localeCompare(b.country_kr, "ko");
        })
        .slice(0, 5);
    };

    const isLikelyAiQuestion = (rawQuery) => {
      const q = String(rawQuery || "").trim();
      if (!q) return false;
      if (q.endsWith("?") || q.endsWith("？")) return true;
      if (/(뭐|어디|어느|어떤|얼마|몇|알려|추천|비교|가능|왜)/.test(q)) return true;
      const words = q.split(/\s+/).filter(Boolean);
      return words.length >= 2;
    };

    const closeOmniListbox = () => {
      omniActiveIdx = -1;
      omniCurrentOptions = [];
      if (omniListboxEl) {
        omniListboxEl.hidden = true;
      }
      if (filterInput) {
        filterInput.setAttribute("aria-expanded", "false");
        filterInput.removeAttribute("aria-activedescendant");
      }
    };

    const syncOmniActiveOption = () => {
      if (!omniListboxEl || !filterInput) return;
      const optEls = omniListboxEl.querySelectorAll('[role="option"][data-omni-idx]');
      let activeId = "";
      optEls.forEach((el) => {
        const idx = parseInt(el.getAttribute("data-omni-idx"), 10);
        const isActive = idx === omniActiveIdx;
        el.classList.toggle("is-active", isActive);
        el.setAttribute("aria-selected", isActive ? "true" : "false");
        if (isActive && el.id) {
          activeId = el.id;
        }
      });
      if (activeId) {
        filterInput.setAttribute("aria-activedescendant", activeId);
      } else {
        filterInput.removeAttribute("aria-activedescendant");
      }
    };

    const renderOmniListbox = (rawQuery) => {
      updateSlashHintVisibility();
      if (!omniListboxEl || !filterInput) return;
      const q = String(rawQuery || "").trim();
      if (!q) {
        closeOmniListbox();
        return;
      }

      const matches = getMatchedOmniCountries(q);
      const meta = METRIC_META[state.currentMetric] || METRIC_META.employment;
      omniCurrentOptions = [];
      const htmlParts = [];

      if (matches.length === 0) {
        htmlParts.push('<div class="omni-suggest-empty" role="presentation">일치하는 나라가 없어요</div>');
      } else {
        matches.forEach((c, idx) => {
          const optId = `omniOptCountry-${idx}`;
          omniCurrentOptions.push({
            id: optId,
            type: "country",
            iso: c.iso_code,
          });
          htmlParts.push(`
            <div
              id="${optId}"
              class="omni-suggest-item omni-country-opt"
              role="option"
              aria-selected="false"
              data-omni-idx="${idx}"
            >
              <span class="omni-opt-country-main">
                <strong>${escapeHtml(c.country_kr)}</strong>
                <span class="omni-opt-iso">(${escapeHtml(c.iso_code)})</span>
              </span>
              <strong class="omni-opt-metric">${escapeHtml(meta.format(c.value))}</strong>
            </div>
          `);
        });
      }

      const aiIdx = omniCurrentOptions.length;
      omniCurrentOptions.push({
        id: "omniOptAi",
        type: "ai",
        query: q,
      });
      htmlParts.push(`
        <div
          id="omniOptAi"
          class="omni-suggest-item omni-ai-opt"
          role="option"
          aria-selected="false"
          data-omni-idx="${aiIdx}"
        >
          🤖 AI에게 물어보기: “${escapeHtml(q)}”
        </div>
      `);

      omniActiveIdx = -1;
      omniListboxEl.innerHTML = htmlParts.join("");
      omniListboxEl.hidden = false;
      filterInput.setAttribute("aria-expanded", "true");
      filterInput.removeAttribute("aria-activedescendant");
    };

    const submitOmniAiQuestion = (questionText) => {
      const cleanQ = String(questionText || "").trim();
      if (!cleanQ) return;
      if (filterAutoTimer) {
        clearTimeout(filterAutoTimer);
        filterAutoTimer = null;
      }
      filterInput.value = "";
      updateSlashHintVisibility();
      closeOmniListbox();
      populateCountryDropdown(state.overviewCountries, "");
      renderMiniRankList();
      if (typeof window.sendDashboardChatPrompt === "function") {
        window.sendDashboardChatPrompt(cleanQ);
      } else {
        setChatbotExpanded(true);
      }
    };

    const executeOmniOption = (opt) => {
      if (!opt) return;
      if (opt.type === "country" && opt.iso) {
        if (filterAutoTimer) {
          clearTimeout(filterAutoTimer);
          filterAutoTimer = null;
        }
        closeOmniListbox();
        selectCountry(opt.iso, { zoomToCountry: true });
      } else if (opt.type === "ai" && opt.query) {
        submitOmniAiQuestion(opt.query);
      }
    };

    filterInput.addEventListener("focus", () => {
      if (filterInput.value.trim()) {
        renderOmniListbox(filterInput.value);
      }
    });

    filterInput.addEventListener("input", (e) => {
      const rawVal = e.target.value || "";
      populateCountryDropdown(state.overviewCountries, rawVal);
      renderMiniRankList();
      renderOmniListbox(rawVal);

      if (filterAutoTimer) {
        clearTimeout(filterAutoTimer);
        filterAutoTimer = null;
      }
      const trimmed = rawVal.trim().toLowerCase();
      if (!trimmed) return;
      const exactHit = state.overviewCountries.find(
        (c) =>
          c.country_kr.toLowerCase() === trimmed ||
          c.iso_code.toLowerCase() === trimmed ||
          c.echarts_name.toLowerCase() === trimmed
      );
      if (exactHit) {
        filterAutoTimer = setTimeout(() => {
          selectCountry(exactHit.iso_code, { zoomToCountry: true });
        }, 240);
      }
    });

    filterInput.addEventListener("keydown", (e) => {
      if (e.key === "ArrowDown") {
        if (filterInput.value.trim() && omniListboxEl && omniListboxEl.hidden) {
          renderOmniListbox(filterInput.value);
        }
        if (omniCurrentOptions.length > 0) {
          e.preventDefault();
          omniActiveIdx = (omniActiveIdx + 1) % omniCurrentOptions.length;
          syncOmniActiveOption();
        }
        return;
      }
      if (e.key === "ArrowUp") {
        if (omniCurrentOptions.length > 0) {
          e.preventDefault();
          omniActiveIdx =
            omniActiveIdx <= 0 ? omniCurrentOptions.length - 1 : omniActiveIdx - 1;
          syncOmniActiveOption();
        }
        return;
      }
      if (e.key === "Escape") {
        if (omniListboxEl && !omniListboxEl.hidden) {
          e.preventDefault();
          e.stopPropagation();
          closeOmniListbox();
        }
        return;
      }
      if (e.key === "Enter") {
        e.preventDefault();
        if (filterAutoTimer) {
          clearTimeout(filterAutoTimer);
          filterAutoTimer = null;
        }
        if (
          omniListboxEl &&
          !omniListboxEl.hidden &&
          omniActiveIdx >= 0 &&
          omniCurrentOptions[omniActiveIdx]
        ) {
          executeOmniOption(omniCurrentOptions[omniActiveIdx]);
          return;
        }

        const rawQ = (filterInput.value || "").trim();
        if (!rawQ) return;
        const lowerQ = rawQ.toLowerCase();

        // ① 나라 이름·ISO·영문 이름과 정확히 같으면 그 나라 선택
        const exactHit = (state.overviewCountries || []).find(
          (c) =>
            c.country_kr.toLowerCase() === lowerQ ||
            c.iso_code.toLowerCase() === lowerQ ||
            c.echarts_name.toLowerCase() === lowerQ
        );
        if (exactHit) {
          closeOmniListbox();
          selectCountry(exactHit.iso_code, { zoomToCountry: true });
          return;
        }

        // ② 2단어 이상 문장, '?' 끝남, 또는 질문 낱말 포함 시 AI에게 전송하고 떠 있는 챗봇 열기
        if (isLikelyAiQuestion(rawQ)) {
          submitOmniAiQuestion(rawQ);
          return;
        }

        // ③ 그 밖에 일치하는 나라가 있으면 첫 번째 나라 선택
        const matches = getMatchedOmniCountries(rawQ);
        if (matches.length > 0) {
          closeOmniListbox();
          selectCountry(matches[0].iso_code, { zoomToCountry: true });
          return;
        }

        // ④ 아무것도 없으면 추천 목록에 '일치하는 나라가 없어요'와 AI 물어보기 항목 표시
        renderOmniListbox(rawQ);
      }
    });

    if (omniListboxEl) {
      omniListboxEl.addEventListener("mousedown", (e) => {
        if (e.target.closest('[role="option"][data-omni-idx]')) {
          e.preventDefault();
        }
      });
      omniListboxEl.addEventListener("click", (e) => {
        const optEl = e.target.closest('[role="option"][data-omni-idx]');
        if (!optEl) return;
        const idx = parseInt(optEl.getAttribute("data-omni-idx"), 10);
        if (Number.isFinite(idx) && omniCurrentOptions[idx]) {
          executeOmniOption(omniCurrentOptions[idx]);
        }
      });
    }

    document.addEventListener("click", (e) => {
      if (omniListboxEl && !omniListboxEl.hidden && omniWrapEl && !omniWrapEl.contains(e.target)) {
        closeOmniListbox();
      }
    });

    // 국가 빠른 검색 드롭다운 변경 -> 해당 국가로 선택 및 지도 확대
    document.getElementById("countryQuickSelect").addEventListener("change", (e) => {
      if (e.target.value) {
        closeOmniListbox();
        selectCountry(e.target.value, { zoomToCountry: true });
      }
    });

    // KOR 기준 복귀 버튼
    document.getElementById("resetKorBtn").addEventListener("click", () => {
      filterInput.value = "";
      updateSlashHintVisibility();
      closeOmniListbox();
      populateCountryDropdown(state.overviewCountries, "");
      selectCountry("KOR", { zoomToCountry: true });
    });

    // 전체 지도 보기(배율·중심점 및 지역 필터 '전체' 초기화) 버튼
    const resetWorldZoomBtn = document.getElementById("resetWorldZoomBtn");
    if (resetWorldZoomBtn) {
      resetWorldZoomBtn.addEventListener("click", () => {
        setRegionFilter("all", { updateViewport: true, refreshMap: true });
      });
    }

    // 지도 보조줄 및 하단 순위 영역 공통 지역 필터 칩 클릭 동기화
    document.querySelectorAll(".region-chip[data-region]").forEach((chip) => {
      chip.addEventListener("click", () => {
        const regionKey = chip.getAttribute("data-region");
        if (!regionKey) return;
        setRegionFilter(regionKey, { updateViewport: true, refreshMap: true });
      });
    });

    // 지도 하단 미니 순위 목록 정렬 토글 및 국가 행 클릭 위임
    const miniRankSortBtn = document.getElementById("miniRankSortBtn");
    if (miniRankSortBtn) {
      miniRankSortBtn.addEventListener("click", () => {
        state.miniRankSortDir = state.miniRankSortDir === "desc" ? "asc" : "desc";
        renderMiniRankList();
      });
    }

    const miniRankListEl = document.getElementById("miniRankList");
    if (miniRankListEl) {
      miniRankListEl.addEventListener("click", (e) => {
        const rowBtn = e.target.closest(".mini-rank-row[data-iso]");
        if (rowBtn && rowBtn.dataset.iso) {
          selectCountry(rowBtn.dataset.iso, {
            zoomToCountry: state.regionFilter === "all",
          });
        }
      });
    }

    // 상단 '나에게 맞는 나라 찾기 ↓' 및 '⚖️ 비교 바구니' 바로가기 버튼
    const jumpCustomBtn = document.getElementById("jumpToCustomRankBtn");
    if (jumpCustomBtn) {
      jumpCustomBtn.addEventListener("click", () => {
        switchBottomView("custom_rank");
        const sectionEl = document.getElementById("fullRankingSection");
        if (sectionEl) {
          sectionEl.scrollIntoView({ behavior: "smooth", block: "start" });
        }
      });
    }

    const compareBasketBtn = document.getElementById("compareBasketBtn");
    if (compareBasketBtn) {
      compareBasketBtn.addEventListener("click", () => {
        openCompareTabAndScroll();
      });
    }

    // 대화형 #compareToast 버튼 위임 (비교 보기 / 3개국 중 교체 선택 / 닫기)
    const compareToastEl = document.getElementById("compareToast");
    if (compareToastEl) {
      compareToastEl.addEventListener("click", (e) => {
        const swapBtn = e.target.closest("[data-toast-swap-remove]");
        if (swapBtn) {
          replaceCountryInCompare(
            swapBtn.getAttribute("data-toast-swap-remove"),
            swapBtn.getAttribute("data-toast-swap-add")
          );
          return;
        }
        const actionBtn = e.target.closest("[data-toast-action]");
        if (!actionBtn) return;
        const act = actionBtn.getAttribute("data-toast-action");
        if (act === "open-compare") {
          openCompareTabAndScroll();
        } else if (act === "close") {
          hideCompareToast();
        }
      });
    }

    // 지도 하단 '전체 43개국 순위 보기 ↓' 바로가기 버튼
    const jumpRankBtn = document.getElementById("jumpToFullRankBtn");
    if (jumpRankBtn) {
      jumpRankBtn.addEventListener("click", () => {
        const sectionEl = document.getElementById("fullRankingSection");
        if (sectionEl) {
          sectionEl.scrollIntoView({ behavior: "smooth", block: "start" });
        }
      });
    }

    // 전체 순위표 우측 '지도·상세 패널 ↑' 복귀 버튼
    const scrollTopBtn = document.getElementById("scrollToTopMapBtn");
    if (scrollTopBtn) {
      scrollTopBtn.addEventListener("click", () => {
        window.scrollTo({ top: 0, behavior: "smooth" });
      });
    }

    // 하단 섹션 뷰 전환 탭 (전체 순위 비교표 <-> 고용률 × 임금 점 그래프)
    document.querySelectorAll(".bottom-view-tab").forEach((btn) => {
      btn.addEventListener("click", () => {
        const viewMode = btn.getAttribute("data-view");
        if (viewMode && viewMode !== state.bottomView) {
          switchBottomView(viewMode);
        }
      });
    });

    // 점 그래프 가로축 임금 기준 스위치 (PPP / 명목)
    document.querySelectorAll(".scatter-basis-btn").forEach((btn) => {
      btn.addEventListener("click", () => {
        const basis = btn.getAttribute("data-scatter-basis");
        if (!basis || basis === state.scatterWageBasis) return;
        state.scatterWageBasis = basis;
        document.querySelectorAll(".scatter-basis-btn").forEach((b) =>
          b.classList.toggle("active", b === btn)
        );
        renderScatterPlot(true);
      });
    });

    // 점 그래프 확대·축소 초기화 버튼
    const resetZoomBtn = document.getElementById("resetScatterZoomBtn");
    if (resetZoomBtn) {
      resetZoomBtn.addEventListener("click", () => {
        renderScatterPlot(true);
      });
    }

    // 전체 순위표 & 점 그래프 공통 그룹 필터 탭 (전체 / OECD / 비OECD)
    document.querySelectorAll(".rank-scope-btn").forEach((btn) => {
      btn.addEventListener("click", () => {
        const scope = btn.getAttribute("data-scope");
        if (!scope || scope === state.rankScope) return;
        state.rankScope = scope;
        document.querySelectorAll(".rank-scope-btn").forEach((b) => {
          const active = b === btn;
          b.classList.toggle("active", active);
          b.setAttribute("aria-selected", active ? "true" : "false");
        });
        renderFullRankingTable();
        if (state.bottomView === "scatter") {
          renderScatterPlot(true);
        } else if (state.bottomView === "custom_rank") {
          renderCustomRanking();
        }
      });
    });

    // '나만의 국가 순위' 프리셋·내 조건(만 나이·워홀)·슬라이더·임금 기준·목록 이벤트 바인딩
    document.querySelectorAll(".custom-preset-btn").forEach((btn) => {
      btn.addEventListener("click", () => {
        const presetKey = btn.getAttribute("data-preset");
        if (!presetKey) return;

        if (presetKey === "wh_start") {
          state.customWeights = { emp: 5, unemp: 5, wage: 5 };
          state.whOnly = true;
          state.customPreset = "wh_start";
          const empS = document.getElementById("weightEmpSlider");
          const unempS = document.getElementById("weightUnempSlider");
          const wageS = document.getElementById("weightWageSlider");
          if (empS) empS.value = "5";
          if (unempS) unempS.value = "5";
          if (wageS) wageS.value = "5";

          if (state.userAge === null) {
            state.whAgeHintVisible = true;
            const ageInputEl = document.getElementById("userAgeInput");
            if (ageInputEl) {
              requestAnimationFrame(() => ageInputEl.focus());
            }
          }
        } else {
          if (CUSTOM_PRESET_WEIGHTS[presetKey]) {
            const w = CUSTOM_PRESET_WEIGHTS[presetKey];
            state.customWeights = { emp: w.emp, unemp: w.unemp, wage: w.wage };
            const empS = document.getElementById("weightEmpSlider");
            const unempS = document.getElementById("weightUnempSlider");
            const wageS = document.getElementById("weightWageSlider");
            if (empS) empS.value = String(w.emp);
            if (unempS) unempS.value = String(w.unemp);
            if (wageS) wageS.value = String(w.wage);
          }
          state.customPreset =
            presetKey === "balanced" && state.whOnly ? "wh_start" : presetKey;
        }

        renderCustomRanking();
        renderCompareView({ skipChartResize: state.bottomView !== "compare" });
        renderHrdkView({ skipChartResize: state.bottomView !== "hrdk" });
        syncCustomRankHash();
      });
    });

    const whOnlyCheckboxEl = document.getElementById("whOnlyCheckbox");
    if (whOnlyCheckboxEl) {
      whOnlyCheckboxEl.addEventListener("change", () => {
        state.whOnly = Boolean(whOnlyCheckboxEl.checked);
        if (!state.whOnly) {
          state.whAgeHintVisible = false;
        }
        state.customPreset = detectCustomPresetKey(
          state.customWeights.emp,
          state.customWeights.unemp,
          state.customWeights.wage,
          state.whOnly
        );
        renderCustomRanking();
        renderCompareView({ skipChartResize: state.bottomView !== "compare" });
        renderHrdkView({ skipChartResize: state.bottomView !== "hrdk" });
        syncCustomRankHash();
      });
    }

    const handleAgeChange = (inputEl, clampOutOfBounds = false) => {
      if (!inputEl) return;
      const raw = String(inputEl.value || "").trim();
      if (raw === "") {
        state.userAge = null;
      } else {
        const parsed = parseInt(raw, 10);
        if (!Number.isFinite(parsed)) {
          state.userAge = null;
          if (clampOutOfBounds) inputEl.value = "";
        } else if (parsed >= 15 && parsed <= 45) {
          state.userAge = parsed;
          state.whAgeHintVisible = false;
          if (clampOutOfBounds) inputEl.value = String(parsed);
        } else if (clampOutOfBounds) {
          const clamped = Math.max(15, Math.min(45, parsed));
          state.userAge = clamped;
          state.whAgeHintVisible = false;
          inputEl.value = String(clamped);
        } else {
          // 두 자리 나이(예: 26) 입력 도중 첫 글자 '2' 상태에서는 입력창 값을 덮어쓰지 않고 대기
          return;
        }
      }
      syncAgeAndWhInputsToDom();
      renderCustomRanking();
      renderCompareView({ skipChartResize: state.bottomView !== "compare" });
      renderHrdkView({ skipChartResize: state.bottomView !== "hrdk" });
      if (state.activeDetail) {
        renderDetailWorkingHolidayCard(state.activeDetail);
      }
      syncUrlHash();
    };

    const userAgeInputEl = document.getElementById("userAgeInput");
    const compareAgeInputEl = document.getElementById("compareAgeInput");
    if (userAgeInputEl) {
      userAgeInputEl.addEventListener("input", () => handleAgeChange(userAgeInputEl, false));
      userAgeInputEl.addEventListener("change", () => handleAgeChange(userAgeInputEl, true));
    }
    if (compareAgeInputEl) {
      compareAgeInputEl.addEventListener("input", () => handleAgeChange(compareAgeInputEl, false));
      compareAgeInputEl.addEventListener("change", () => handleAgeChange(compareAgeInputEl, true));
    }

    const bindWeightSlider = (sliderId, fieldKey) => {
      const el = document.getElementById(sliderId);
      if (!el) return;
      el.addEventListener("input", () => {
        state.customWeights[fieldKey] = Math.max(0, Math.min(10, parseInt(el.value, 10) || 0));
        // 슬라이더를 직접 움직이면 '직접 설정'이 자동 선택됨
        state.customPreset = "custom";
        renderCustomRanking();
        renderCompareView({ skipChartResize: state.bottomView !== "compare" });
        renderHrdkView({ skipChartResize: state.bottomView !== "hrdk" });
        syncCustomRankHash();
      });
    };
    bindWeightSlider("weightEmpSlider", "emp");
    bindWeightSlider("weightUnempSlider", "unemp");
    bindWeightSlider("weightWageSlider", "wage");

    document.querySelectorAll(".custom-wage-mode-btn").forEach((btn) => {
      btn.addEventListener("click", () => {
        const mode = btn.getAttribute("data-custom-wage");
        if (!mode || mode === state.customWageMode) return;
        state.customWageMode = mode;
        renderCustomRanking();
        renderCompareView({ skipChartResize: state.bottomView !== "compare" });
        renderHrdkView({ skipChartResize: state.bottomView !== "hrdk" });
        syncCustomRankHash();
      });
    });

    // '한국 청년 해외취업 현황' 연도 선택 및 비교표 이벤트 바인딩
    const hrdkYearSelectEl = document.getElementById("hrdkYearSelect");
    if (hrdkYearSelectEl) {
      hrdkYearSelectEl.addEventListener("change", (e) => {
        const yr = parseInt(e.target.value, 10);
        if (Number.isFinite(yr)) {
          state.hrdkYear = yr;
          renderHrdkView();
          syncUrlHash();
        }
      });
    }

    const hrdkPrevBtn = document.getElementById("hrdkPrevYearBtn");
    const hrdkNextBtn = document.getElementById("hrdkNextYearBtn");
    if (hrdkPrevBtn) {
      hrdkPrevBtn.addEventListener("click", () => {
        if (state.hrdkYear > 2013) {
          state.hrdkYear -= 1;
          renderHrdkView();
          syncUrlHash();
        }
      });
    }
    if (hrdkNextBtn) {
      hrdkNextBtn.addEventListener("click", () => {
        if (state.hrdkYear < 2025) {
          state.hrdkYear += 1;
          renderHrdkView();
          syncUrlHash();
        }
      });
    }

    const hrdkVsTbodyEl = document.getElementById("hrdkVsRankTableBody");
    if (hrdkVsTbodyEl) {
      hrdkVsTbodyEl.addEventListener("click", (e) => {
        const addBtn = e.target.closest("[data-add-compare-iso]");
        if (addBtn) {
          e.stopPropagation();
          addCountryToCompare(addBtn.getAttribute("data-add-compare-iso"), {
            fromCompareTab: false,
          });
          return;
        }
        const tr = e.target.closest("tr[data-iso]");
        if (tr && tr.dataset.iso) {
          selectCountry(tr.dataset.iso);
          window.scrollTo({ top: 0, behavior: "smooth" });
        }
      });
    }

    const customSortSelectEl = document.getElementById("customSortSelect");
    if (customSortSelectEl) {
      customSortSelectEl.addEventListener("change", (e) => {
        state.customSort = e.target.value || "score";
        renderCustomRanking();
      });
    }

    document.querySelectorAll(".custom-view-btn[data-custom-view]").forEach((btn) => {
      btn.addEventListener("click", () => {
        const nextView = btn.getAttribute("data-custom-view");
        if (!nextView || nextView === state.customView) return;
        state.customView = nextView;
        renderCustomRanking();
      });
    });

    const toggleShowAllBtn = document.getElementById("toggleCustomShowAllBtn");
    if (toggleShowAllBtn) {
      toggleShowAllBtn.addEventListener("click", () => {
        state.customShowAll = !state.customShowAll;
        renderCustomRanking();
      });
    }

    const openCountryFromCustomItem = (iso) => {
      if (!iso) return;
      selectCountry(iso);
      window.scrollTo({ top: 0, behavior: "smooth" });
    };

    const customListEl = document.getElementById("customRankList");
    if (customListEl) {
      customListEl.addEventListener("click", (e) => {
        const addBtn = e.target.closest("[data-add-compare-iso]");
        if (addBtn) {
          e.stopPropagation();
          addCountryToCompare(addBtn.getAttribute("data-add-compare-iso"), {
            fromCompareTab: false,
          });
          return;
        }
        const itemEl = e.target.closest(".custom-rank-row[data-iso], .custom-rank-card[data-iso]");
        if (itemEl && itemEl.dataset.iso) {
          openCountryFromCustomItem(itemEl.dataset.iso);
        }
      });
      customListEl.addEventListener("keydown", (e) => {
        if (e.target.closest("[data-add-compare-iso]")) return;
        if (e.key === "Enter" || e.key === " ") {
          const itemEl = e.target.closest(".custom-rank-row[data-iso], .custom-rank-card[data-iso]");
          if (itemEl && itemEl.dataset.iso) {
            e.preventDefault();
            openCountryFromCustomItem(itemEl.dataset.iso);
          }
        }
      });
    }

    const korPinBanner = document.getElementById("customKorPinnedBanner");
    if (korPinBanner) {
      korPinBanner.addEventListener("click", (e) => {
        const addBtn = e.target.closest("[data-add-compare-iso]");
        if (addBtn) {
          e.stopPropagation();
          addCountryToCompare(addBtn.getAttribute("data-add-compare-iso"), {
            fromCompareTab: false,
          });
          return;
        }
        openCountryFromCustomItem("KOR");
      });
      korPinBanner.addEventListener("keydown", (e) => {
        if (e.target.closest("[data-add-compare-iso]")) return;
        if (e.key === "Enter" || e.key === " ") {
          e.preventDefault();
          openCountryFromCustomItem("KOR");
        }
      });
    }

    const customExcludedListEl = document.getElementById("customExcludedList");
    if (customExcludedListEl) {
      customExcludedListEl.addEventListener("click", (e) => {
        const addBtn = e.target.closest("[data-add-compare-iso]");
        if (addBtn) {
          addCountryToCompare(addBtn.getAttribute("data-add-compare-iso"), {
            fromCompareTab: false,
          });
        }
      });
    }

    // 국가 상세 패널 'ⓘ 산정 방식·출처' 접기/펼치기 토글 (국가 전환 시에도 상태 유지)
    const toggleDetailSourceBtn = document.getElementById("toggleDetailSourceBtn");
    const detailSourceCollapseBox = document.getElementById("detailSourceCollapseBox");
    if (toggleDetailSourceBtn && detailSourceCollapseBox) {
      toggleDetailSourceBtn.addEventListener("click", () => {
        state.detailSourceExpanded = !state.detailSourceExpanded;
        toggleDetailSourceBtn.setAttribute(
          "aria-expanded",
          state.detailSourceExpanded ? "true" : "false"
        );
        detailSourceCollapseBox.hidden = !state.detailSourceExpanded;
      });
    }

    // 10대 직무군 차트 '직종 배수 ⓘ' 펼침 설명 상자 토글
    const jobMultHelpBtn = document.getElementById("jobMultHelpBtn");
    const jobMultHelpBox = document.getElementById("jobMultHelpBox");
    const closeJobMultHelpBtn = document.getElementById("closeJobMultHelpBtn");
    const setJobMultHelpOpen = (open, opts = {}) => {
      if (!jobMultHelpBtn || !jobMultHelpBox) return;
      const isOpen = Boolean(open);
      jobMultHelpBox.hidden = !isOpen;
      jobMultHelpBtn.setAttribute("aria-expanded", isOpen ? "true" : "false");
      if (!isOpen && opts.returnFocus) {
        jobMultHelpBtn.focus();
      }
    };
    if (jobMultHelpBtn && jobMultHelpBox) {
      jobMultHelpBtn.addEventListener("click", (e) => {
        e.stopPropagation();
        setJobMultHelpOpen(jobMultHelpBox.hidden);
      });
      if (closeJobMultHelpBtn) {
        closeJobMultHelpBtn.addEventListener("click", () => {
          setJobMultHelpOpen(false, { returnFocus: true });
        });
      }
      document.addEventListener("click", (e) => {
        if (
          !jobMultHelpBox.hidden &&
          !jobMultHelpBox.contains(e.target) &&
          !jobMultHelpBtn.contains(e.target)
        ) {
          setJobMultHelpOpen(false);
        }
        const bmBox = document.getElementById("bmEstHelpBox");
        const bmBtn = document.getElementById("bmEstHelpBtn");
        if (bmBox && bmBtn && !bmBox.hidden && !bmBox.contains(e.target) && !bmBtn.contains(e.target)) {
          bmBox.hidden = true;
          bmBtn.setAttribute("aria-expanded", "false");
        }
      });
    }

    // 국가 상세 패널 '비교에 추가' 버튼 (탭 전환·스크롤 없이 알림 토스트 표시)
    const detailAddCompareBtn = document.getElementById("detailAddCompareBtn");
    if (detailAddCompareBtn) {
      detailAddCompareBtn.addEventListener("click", () => {
        addCountryToCompare(window.ACTIVE_COUNTRY_ISO, {
          fromCompareTab: false,
        });
      });
    }

    // '나라 비교' 탭 내부 검색 드롭다운·버튼·표 액션 바인딩
    const compareSearchInput = document.getElementById("compareCountrySearchInput");
    const compareSearchDropdown = document.getElementById("compareSearchDropdown");
    const compareSelectEl = document.getElementById("compareCountrySelect");
    const compareAddBtn = document.getElementById("compareAddCountryBtn");
    const compareResetBtn = document.getElementById("compareResetDefaultBtn");
    const compareComboboxWrap = document.getElementById("compareComboboxWrap");

    if (compareSearchInput) {
      compareSearchInput.addEventListener("focus", () => {
        populateComparePicker(compareSearchInput.value);
        if (compareSearchDropdown) compareSearchDropdown.hidden = false;
      });
      compareSearchInput.addEventListener("input", (e) => {
        state.compareSearchKw = e.target.value || "";
        populateComparePicker(state.compareSearchKw);
    syncAgeAndWhInputsToDom();
    renderCompareBasketBtn();
        if (compareSearchDropdown) compareSearchDropdown.hidden = false;
      });
      compareSearchInput.addEventListener("keydown", (e) => {
        if (e.key === "Enter") {
          e.preventDefault();
          const targetIso = compareSelectEl ? compareSelectEl.value : "";
          if (targetIso) {
            const added = addCountryToCompare(targetIso, { fromCompareTab: true });
            if (added) {
              state.compareSearchKw = "";
              compareSearchInput.value = "";
              populateComparePicker("");
            }
            if (compareSearchDropdown) compareSearchDropdown.hidden = true;
          }
        } else if (e.key === "Escape") {
          if (compareSearchDropdown) compareSearchDropdown.hidden = true;
        }
      });
    }

    if (compareSearchDropdown) {
      compareSearchDropdown.addEventListener("click", (e) => {
        const itemBtn = e.target.closest("[data-pick-iso]");
        if (!itemBtn) return;
        const iso = itemBtn.getAttribute("data-pick-iso");
        if (compareSelectEl && iso) {
          compareSelectEl.value = iso;
        }
        const added = addCountryToCompare(iso, { fromCompareTab: true });
        if (added && compareSearchInput) {
          state.compareSearchKw = "";
          compareSearchInput.value = "";
          populateComparePicker("");
        }
        compareSearchDropdown.hidden = true;
      });
    }

    document.addEventListener("click", (e) => {
      if (compareSearchDropdown && compareComboboxWrap && !compareComboboxWrap.contains(e.target)) {
        compareSearchDropdown.hidden = true;
      }
    });

    if (compareAddBtn) {
      compareAddBtn.addEventListener("click", () => {
        const targetIso = compareSelectEl ? compareSelectEl.value : "";
        if (targetIso) {
          const added = addCountryToCompare(targetIso, { fromCompareTab: true });
          if (added && compareSearchInput) {
            state.compareSearchKw = "";
            compareSearchInput.value = "";
            populateComparePicker("");
          }
          if (compareSearchDropdown) compareSearchDropdown.hidden = true;
        }
      });
    }

    if (compareResetBtn) {
      compareResetBtn.addEventListener("click", () => {
        resetCompareToDefault();
      });
    }

    const compareSummaryBoxEl = document.getElementById("compareSummaryBox");
    if (compareSummaryBoxEl) {
      compareSummaryBoxEl.addEventListener("click", (e) => {
        const swapBtn = e.target.closest("[data-swap-second-iso]");
        if (swapBtn) {
          setCompareBaseline(swapBtn.getAttribute("data-swap-second-iso"));
        }
      });
    }

    const compareTableEl = document.getElementById("compareTable");
    if (compareTableEl) {
      compareTableEl.addEventListener("click", (e) => {
        const setBaseBtn = e.target.closest("[data-set-base-iso]");
        if (setBaseBtn && !setBaseBtn.disabled) {
          setCompareBaseline(setBaseBtn.getAttribute("data-set-base-iso"));
          return;
        }
        const removeBtn = e.target.closest("[data-remove-iso]");
        if (removeBtn) {
          removeCountryFromCompare(removeBtn.getAttribute("data-remove-iso"));
          return;
        }
        const openBtn = e.target.closest("[data-open-iso]");
        if (openBtn) {
          selectCountry(openBtn.getAttribute("data-open-iso"));
          window.scrollTo({ top: 0, behavior: "smooth" });
        }
      });
    }

    window.addEventListener("hashchange", () => {
      applyHashRankState({ scrollIfMatched: false });
    });

    // 전체 순위표 & 점 그래프 공통 검색어 입력 필터
    const rankSearchEl = document.getElementById("rankTableSearchInput");
    if (rankSearchEl) {
      rankSearchEl.addEventListener("input", (e) => {
        state.rankSearchKw = e.target.value;
        renderFullRankingTable();
        if (state.bottomView === "scatter") {
          renderScatterPlot(false);
        }
      });
    }

    // 전체 순위표 컬럼 헤더 클릭 정렬 토글
    const rankTableThead = document.querySelector("#fullRankingTable thead");
    if (rankTableThead) {
      rankTableThead.addEventListener("click", (e) => {
        const th = e.target.closest("th.sortable");
        if (!th) return;
        const col = th.getAttribute("data-sort-col");
        if (!col) return;
        if (state.rankSortCol === col) {
          state.rankSortDir = state.rankSortDir === "desc" ? "asc" : "desc";
        } else {
          state.rankSortCol = col;
          state.rankSortDir = (SORT_COL_META[col] && SORT_COL_META[col].defaultDir) || "desc";
        }
        renderFullRankingTable();
      });
    }

    // 전체 순위표 국가 행 클릭 -> 상단 상세 패널·지도 전환 및 스크롤 이동
    const rankTableTbody = document.getElementById("fullRankingTableBody");
    if (rankTableTbody) {
      rankTableTbody.addEventListener("click", (e) => {
        const tr = e.target.closest("tr[data-iso]");
        if (tr && tr.dataset.iso) {
          selectCountry(tr.dataset.iso);
          window.scrollTo({ top: 0, behavior: "smooth" });
        }
      });
    }

    // 세계 지도 클릭 (Choropleth 폴리곤 + effectScatter 핀 공통) -> 선택 및 해당 국가로 확대
    mapChart.on("click", (params) => {
      const c = params.data && params.data.countryData;
      const iso = c ? c.iso_code : state.echartsNameToIso[params.name];
      if (iso) {
        selectCountry(iso, { zoomToCountry: true });
      }
    });

    // 마우스 휠 확대·축소 및 드래그 이동(georoam) 시 뷰포트 상태 동기화 및 주변국 한글 라벨 자동 표시 전환
    mapChart.on("georoam", () => {
      const curOpt = mapChart.getOption();
      const geoState = curOpt && curOpt.geo && curOpt.geo[0];
      if (!geoState) return;

      const prevZoomed = state.mapZoom >= 2.05;
      const prevMinor = state.mapZoom >= 4.5;

      if (typeof geoState.zoom === "number" && Number.isFinite(geoState.zoom)) {
        state.mapZoom = geoState.zoom;
      }
      if (Array.isArray(geoState.center) && geoState.center.length === 2) {
        state.mapCenter = [geoState.center[0], geoState.center[1]];
      }

      const nowZoomed = state.mapZoom >= 2.05;
      const nowMinor = state.mapZoom >= 4.5;
      if (prevZoomed !== nowZoomed || prevMinor !== nowMinor) {
        renderWorldMap();
      }
    });

    // 직무 차트 명목/PPP 스위치
    document.querySelectorAll(".basis-btn").forEach((btn) => {
      btn.addEventListener("click", () => {
        const basis = btn.getAttribute("data-basis");
        if (!basis || basis === state.currentWageBasis) return;
        state.currentWageBasis = basis;
        document.querySelectorAll(".basis-btn").forEach((b) => b.classList.toggle("active", b === btn));
        renderJobGroupsChart(state.activeDetail);
      });
    });

    // 2-Depth 직무군 막대 클릭 -> 세부 직무 펼침
    jobChart.on("click", (params) => {
      const g = params.data && params.data.groupObj;
      if (!g || !state.activeDetail) return;
      state.selectedJobGroupId = g.job_group_id;
      renderJobGroupsChart(state.activeDetail);
      renderDetailJobsArea(state.activeDetail, g.job_group_id);
    });

    // 우측 하단 떠 있는 AI 챗봇 버튼(#chatbotFab), 닫기(×) 버튼(#chatbotToggleBtn) 및 TOP 이동 버튼(#scrollTopFab)
    const chatbotFabEl = document.getElementById("chatbotFab");
    const chatbotCloseBtn = document.getElementById("chatbotToggleBtn");
    const scrollTopFabEl = document.getElementById("scrollTopFab");

    if (chatbotFabEl) {
      chatbotFabEl.addEventListener("click", () => {
        const willOpen = !isChatbotExpanded();
        setChatbotExpanded(willOpen, { returnFocus: false });
      });
    }
    if (chatbotCloseBtn) {
      chatbotCloseBtn.addEventListener("click", (e) => {
        e.stopPropagation();
        setChatbotExpanded(false, { returnFocus: true });
      });
    }

    const syncScrollTopFab = () => {
      if (!scrollTopFabEl) return;
      scrollTopFabEl.hidden = window.scrollY < 600;
    };
    syncScrollTopFab();
    window.addEventListener("scroll", syncScrollTopFab, { passive: true });
    if (scrollTopFabEl) {
      scrollTopFabEl.addEventListener("click", () => {
        window.scrollTo({ top: 0, behavior: "smooth" });
      });
    }

    // 데이터 출처 모달 열기/닫기 및 전역 단축키(Esc / '/') 이벤트
    const dsModal = document.getElementById("dataSourcesModal");
    const openDsBtn = document.getElementById("openDataSourcesBtn");
    const openDsFooterBtn = document.getElementById("openDataSourcesFooterBtn");
    const closeDsBtn = document.getElementById("closeDataSourcesBtn");
    const dsBackdrop = document.getElementById("dataSourcesBackdrop");

    let pseudoFullscreenCardId = null;

    const setDataSourcesModalOpen = (open) => {
      if (!dsModal) return;
      if (open) {
        if (document.fullscreenElement || document.webkitFullscreenElement) {
          if (document.exitFullscreen) {
            document.exitFullscreen().catch(() => {});
          } else if (document.webkitExitFullscreen) {
            document.webkitExitFullscreen();
          }
        }
        if (pseudoFullscreenCardId) {
          const prevEl = document.getElementById(pseudoFullscreenCardId);
          if (prevEl) prevEl.classList.remove("is-pseudo-fullscreen");
          pseudoFullscreenCardId = null;
          document.body.classList.remove("chart-pseudo-fs-open");
          scheduleChartsResize();
        }
      }
      dsModal.hidden = !open;
      document.body.classList.toggle("modal-open", Boolean(open));
      if (open && closeDsBtn) {
        closeDsBtn.focus();
      }
    };

    if (openDsBtn) {
      openDsBtn.addEventListener("click", () => setDataSourcesModalOpen(true));
    }
    if (openDsFooterBtn) {
      openDsFooterBtn.addEventListener("click", () => setDataSourcesModalOpen(true));
    }
    if (closeDsBtn) {
      closeDsBtn.addEventListener("click", () => setDataSourcesModalOpen(false));
    }
    if (dsBackdrop) {
      dsBackdrop.addEventListener("click", () => setDataSourcesModalOpen(false));
    }

    // 차트 아래 '출처 자세히' 링크 및 차트 도구(⬇ 이미지 저장 · 🔗 링크 복사 · ⛶ 전체화면) 위임
    const CHART_TOOL_SPECS = {
      world_map: {
        cardId: "worldMapCard",
        getChart: () => mapChart,
        getFilename: () =>
          state.currentMetric === "wage_ppp"
            ? "청년고용_지도_PPP임금.png"
            : state.currentMetric === "wage_nominal"
              ? "청년고용_지도_명목임금.png"
              : "청년고용_지도_청년고용률.png",
        getSourceLine: () =>
          document.getElementById("mapChartSourceText")?.textContent?.trim() ||
          "자료: OECD Data Explorer 2025",
        restore: () => renderWorldMap(),
      },
      job_groups: {
        cardId: "jobGroupChartCard",
        getChart: () => jobChart,
        getFilename: () => `청년고용_10대직무군_${(window.ACTIVE_COUNTRY_ISO || "KOR").toUpperCase()}.png`,
        getSourceLine: () =>
          "자료: 청년 비중: ILOSTAT 직업별 취업자(ISCO-08 2자리, 15~24세) 등 · 연봉: 앱 추정치",
        restore: () => {
          if (state.activeDetail) renderJobGroupsChart(state.activeDetail);
        },
      },
      scatter: {
        cardId: "scatterChartCard",
        getChart: () => ensureScatterChart(),
        getFilename: () =>
          `청년고용_고용률임금분포_${state.scatterWageBasis === "nominal" ? "명목" : "PPP"}.png`,
        getSourceLine: () =>
          "자료: 고용률: OECD 2025 등 · 연봉: 앱 초기 입력값(OECD 공식 통계와 기준 다름)",
        restore: () => renderScatterPlot(false),
      },
      compare_scores: {
        cardId: "compareChartSection",
        getChart: () => ensureCompareChart(),
        getFilename: () => `청년고용_나라비교점수_${getEffectiveCompareIsos().join("_") || "KOR"}.png`,
        getSourceLine: () =>
          "자료: 고용률·실업률: OECD 2025(15~29세) · 청년 임금: ILOSTAT·각국 통계(15~24세, 2021 PPP 달러)",
        restore: () => renderCompareView({ skipChartResize: true }),
      },
      hrdk_bar: {
        cardId: "hrdkBarChartCard",
        getChart: () => ensureHrdkBarChart(),
        getFilename: () => `해외취업_${state.hrdkYear}_나라별.png`,
        getSourceLine: () =>
          "자료: 한국산업인력공단_해외취업 통계정보 (공공데이터포털 15083272, 2013~2025년)",
        restore: () => renderHrdkView({ skipChartResize: true }),
      },
      hrdk_trend: {
        cardId: "hrdkTrendChartCard",
        getChart: () => ensureHrdkTrendChart(),
        getFilename: () => "해외취업_2013_2025_추이.png",
        getSourceLine: () =>
          "자료: 한국산업인력공단_해외취업 통계정보 (공공데이터포털 15083272, 2013~2025년)",
        restore: () => renderHrdkView({ skipChartResize: true }),
      },
    };

    const downloadChartAsPng = (chartKey) => {
      const spec = CHART_TOOL_SPECS[chartKey];
      if (!spec) return;
      const chart = spec.getChart();
      if (!chart) return;

      const sourceLine = spec.getSourceLine();
      let dataUrl = "";
      try {
        if (sourceLine) {
          chart.setOption({
            graphic: [
              {
                id: "__export_source_watermark__",
                type: "text",
                right: 12,
                bottom: 4,
                z: 100,
                silent: true,
                style: {
                  text: sourceLine,
                  fill: "#64748b",
                  font: "600 10.5px Pretendard, sans-serif",
                  backgroundColor: "rgba(255, 255, 255, 0.9)",
                  padding: [2, 6],
                },
              },
            ],
          });
        }
        dataUrl = chart.getDataURL({
          type: "png",
          pixelRatio: 2,
          backgroundColor: "#ffffff",
        });
      } finally {
        try {
          chart.setOption({
            graphic: [{ id: "__export_source_watermark__", $action: "remove" }],
          });
        } catch (_e) {
          // ignore
        }
        if (typeof spec.restore === "function") {
          spec.restore();
        }
      }

      if (!dataUrl) return;
      const filename = spec.getFilename();
      window.__LAST_EXPORTED_PNG = {
        chartKey,
        filename,
        pixelRatio: 2,
        width: Math.round(chart.getWidth() * 2),
        height: Math.round(chart.getHeight() * 2),
        dataUrlLength: dataUrl.length,
      };
      const linkEl = document.createElement("a");
      linkEl.href = dataUrl;
      linkEl.download = filename;
      document.body.appendChild(linkEl);
      linkEl.click();
      linkEl.remove();
    };

    const copyDashboardShareLink = async () => {
      const url = new URL(window.location.href);
      url.searchParams.set("view", state.bottomView || "table");
      url.searchParams.set("country", (window.ACTIVE_COUNTRY_ISO || "KOR").toUpperCase());
      url.searchParams.set("metric", state.currentMetric || "employment");
      const shareUrl = url.toString();

      let copied = false;
      if (navigator.clipboard && typeof navigator.clipboard.writeText === "function") {
        try {
          await navigator.clipboard.writeText(shareUrl);
          copied = true;
        } catch (_err) {
          copied = false;
        }
      }
      if (!copied) {
        const ta = document.createElement("textarea");
        ta.value = shareUrl;
        ta.setAttribute("readonly", "");
        ta.style.position = "fixed";
        ta.style.opacity = "0";
        ta.style.pointerEvents = "none";
        document.body.appendChild(ta);
        ta.focus();
        ta.select();
        try {
          document.execCommand("copy");
        } catch (_e) {
          // ignore
        }
        ta.remove();
      }
      window.__LAST_COPIED_SHARE_URL = shareUrl;
      showSimpleToast("링크를 복사했어요", "ok", 2800);
    };

    const syncFullscreenButtonsAndResize = () => {
      const fsEl = document.fullscreenElement || document.webkitFullscreenElement;
      const activeCardId = (fsEl && fsEl.id) || pseudoFullscreenCardId || null;
      document.querySelectorAll('.chart-tool-btn[data-chart-action="fullscreen"]').forEach((btn) => {
        const key = btn.getAttribute("data-chart-key");
        const spec = CHART_TOOL_SPECS[key];
        const active = Boolean(activeCardId && spec && activeCardId === spec.cardId);
        btn.classList.toggle("active", active);
        btn.setAttribute("title", active ? "전체화면 종료 (Esc)" : "전체화면");
      });
      scheduleChartsResize();
      setTimeout(scheduleChartsResize, 120);
    };

    const exitPseudoFullscreen = () => {
      if (!pseudoFullscreenCardId) return;
      const prevEl = document.getElementById(pseudoFullscreenCardId);
      if (prevEl) {
        prevEl.classList.remove("is-pseudo-fullscreen");
      }
      pseudoFullscreenCardId = null;
      document.body.classList.remove("chart-pseudo-fs-open");
      syncFullscreenButtonsAndResize();
    };

    const enterPseudoFullscreen = (cardEl) => {
      if (!cardEl || !cardEl.id) return;
      if (pseudoFullscreenCardId && pseudoFullscreenCardId !== cardEl.id) {
        const prevEl = document.getElementById(pseudoFullscreenCardId);
        if (prevEl) prevEl.classList.remove("is-pseudo-fullscreen");
      }
      pseudoFullscreenCardId = cardEl.id;
      cardEl.classList.add("is-pseudo-fullscreen");
      document.body.classList.add("chart-pseudo-fs-open");
      syncFullscreenButtonsAndResize();
    };

    const toggleChartCardFullscreen = (chartKey) => {
      const spec = CHART_TOOL_SPECS[chartKey];
      if (!spec) return;
      const cardEl = document.getElementById(spec.cardId);
      if (!cardEl) return;

      const fsEl = document.fullscreenElement || document.webkitFullscreenElement;
      if (fsEl === cardEl) {
        if (document.exitFullscreen) {
          document.exitFullscreen().catch(() => {});
        } else if (document.webkitExitFullscreen) {
          document.webkitExitFullscreen();
        }
        return;
      }
      if (pseudoFullscreenCardId === cardEl.id) {
        exitPseudoFullscreen();
        return;
      }
      if (pseudoFullscreenCardId) {
        exitPseudoFullscreen();
      }

      const fallbackIfNotFullscreen = () => {
        const nowFs = document.fullscreenElement || document.webkitFullscreenElement;
        if (nowFs !== cardEl && pseudoFullscreenCardId !== cardEl.id) {
          enterPseudoFullscreen(cardEl);
        }
      };

      if (cardEl.requestFullscreen) {
        try {
          const req = cardEl.requestFullscreen();
          if (req && typeof req.then === "function") {
            req
              .then(() => {
                setTimeout(fallbackIfNotFullscreen, 60);
              })
              .catch(() => {
                enterPseudoFullscreen(cardEl);
              });
          } else {
            setTimeout(fallbackIfNotFullscreen, 60);
          }
        } catch (_err) {
          enterPseudoFullscreen(cardEl);
        }
      } else if (cardEl.webkitRequestFullscreen) {
        try {
          cardEl.webkitRequestFullscreen();
          setTimeout(fallbackIfNotFullscreen, 60);
        } catch (_err) {
          enterPseudoFullscreen(cardEl);
        }
      } else {
        enterPseudoFullscreen(cardEl);
      }
    };

    const handleFullscreenStateChange = () => {
      const fsEl = document.fullscreenElement || document.webkitFullscreenElement;
      if (fsEl && pseudoFullscreenCardId) {
        const prevEl = document.getElementById(pseudoFullscreenCardId);
        if (prevEl) prevEl.classList.remove("is-pseudo-fullscreen");
        pseudoFullscreenCardId = null;
        document.body.classList.remove("chart-pseudo-fs-open");
      }
      syncFullscreenButtonsAndResize();
    };
    document.addEventListener("fullscreenchange", handleFullscreenStateChange);
    document.addEventListener("webkitfullscreenchange", handleFullscreenStateChange);

    document.addEventListener("click", (e) => {
      const dsLinkBtn = e.target.closest("[data-open-data-sources]");
      if (dsLinkBtn) {
        setDataSourcesModalOpen(true);
        return;
      }
      const chartToolBtn = e.target.closest(".chart-tool-btn[data-chart-action]");
      if (chartToolBtn) {
        const action = chartToolBtn.getAttribute("data-chart-action");
        const chartKey = chartToolBtn.getAttribute("data-chart-key");
        if (action === "download") {
          downloadChartAsPng(chartKey);
        } else if (action === "share") {
          copyDashboardShareLink();
        } else if (action === "fullscreen") {
          toggleChartCardFullscreen(chartKey);
        }
      }
    });

    const isEditableElement = (el) => {
      if (!el || !(el instanceof HTMLElement)) return false;
      const tag = el.tagName;
      if (tag === "TEXTAREA" || tag === "SELECT") return true;
      if (tag === "INPUT") {
        const t = (el.getAttribute("type") || "text").toLowerCase();
        return t !== "checkbox" && t !== "radio" && t !== "button" && t !== "submit";
      }
      return Boolean(el.isContentEditable);
    };

    document.addEventListener("keydown", (e) => {
      if (e.key === "Escape") {
        if (dsModal && !dsModal.hidden) {
          setDataSourcesModalOpen(false);
          return;
        }
        if (pseudoFullscreenCardId) {
          e.preventDefault();
          exitPseudoFullscreen();
          return;
        }
        if (isChatbotExpanded()) {
          e.preventDefault();
          setChatbotExpanded(false, { returnFocus: true });
          return;
        }
        if (jobMultHelpBox && !jobMultHelpBox.hidden) {
          e.preventDefault();
          setJobMultHelpOpen(false, { returnFocus: true });
          return;
        }
        const bmBoxOnEsc = document.getElementById("bmEstHelpBox");
        const bmBtnOnEsc = document.getElementById("bmEstHelpBtn");
        if (bmBoxOnEsc && !bmBoxOnEsc.hidden) {
          e.preventDefault();
          bmBoxOnEsc.hidden = true;
          if (bmBtnOnEsc) {
            bmBtnOnEsc.setAttribute("aria-expanded", "false");
            bmBtnOnEsc.focus();
          }
        }
        return;
      }

      if (
        e.key === "/" &&
        !e.ctrlKey &&
        !e.metaKey &&
        !e.altKey &&
        !(dsModal && !dsModal.hidden) &&
        !isEditableElement(e.target) &&
        !isEditableElement(document.activeElement)
      ) {
        e.preventDefault();
        if (filterInput) {
          filterInput.focus();
          filterInput.select();
        }
      }
    });

    // Phase 4 연동 전 기본 폼 핸들러 (Phase 4에서 window.handleDashboardChat으로 확장 가능)
    document.getElementById("chatForm").addEventListener("submit", async (e) => {
      e.preventDefault();
      if (typeof window.handleDashboardChat === "function") {
        await window.handleDashboardChat(e);
        return;
      }
      const inputEl = document.getElementById("chatInput");
      const msg = inputEl.value.trim();
      if (!msg) return;
      inputEl.value = "";
      const log = document.getElementById("chatMessages");
      log.insertAdjacentHTML("beforeend", `<div class="chat-bubble user">${escapeHtml(msg)}</div>`);
      log.insertAdjacentHTML(
        "beforeend",
        `<div class="chat-bubble assistant">[현재 컨텍스트: ${escapeHtml(window.ACTIVE_COUNTRY_ISO)}] AI RAG·실시간 검색 백엔드는 Phase 4에서 연결됩니다.</div>`
      );
      log.scrollTop = log.scrollHeight;
    });
  }

  document.addEventListener("DOMContentLoaded", initDashboard);
})();
