"""Phase 3 Pandas 기반 청년 고용·임금 통계 연산 엔진.

설계 원칙:
1. 서버 시작 시 표준 CSV 3종을 메모리에 1회 캐싱한다.
2. 대한민국(KOR) 기준값과 OECD 38개국 평균값을 사전 계산(Pre-compute)한다.
3. 모든 반환 객체는 순수 Python 기본 타입(int, float, str, bool, list, dict)으로 변환하여
   Flask JSON 직렬화 및 향후 AI Tool Calling에서 타입 충돌이 없도록 보장한다.
"""

from __future__ import annotations

import json
from typing import Any

import pandas as pd

import config

METRIC_COLUMN_MAP: dict[str, str] = {
    "employment": "youth_employment_rate",
    "youth_employment_rate": "youth_employment_rate",
    "unemployment": "youth_unemployment_rate",
    "youth_unemployment_rate": "youth_unemployment_rate",
    "wage_nominal": "avg_wage_nominal_usd",
    "avg_wage_nominal_usd": "avg_wage_nominal_usd",
    "wage_ppp": "avg_wage_ppp_usd",
    "avg_wage_ppp_usd": "avg_wage_ppp_usd",
}


class StatsEngine:
    """표준 CSV 3종 인메모리 캐시 및 거시·직무 비교/랭킹 연산 엔진."""

    def __init__(self) -> None:
        self.macro_df: pd.DataFrame = pd.read_csv(config.OECD_PLUS_MACRO_CSV, encoding="utf-8")
        self.jobs_macro_df: pd.DataFrame = pd.read_csv(config.COUNTRY_JOBS_MACRO_CSV, encoding="utf-8")
        self.jobs_detail_df: pd.DataFrame = pd.read_csv(config.COUNTRY_JOBS_DETAIL_CSV, encoding="utf-8")

        self.macro_df["iso_code"] = self.macro_df["iso_code"].astype(str).str.strip().str.upper()
        self.jobs_macro_df["iso_code"] = self.jobs_macro_df["iso_code"].astype(str).str.strip().str.upper()
        self.jobs_detail_df["iso_code"] = self.jobs_detail_df["iso_code"].astype(str).str.strip().str.upper()

        # 대한민국(KOR) 기준값 사전 계산
        kor_series = self.macro_df.loc[self.macro_df["iso_code"] == "KOR"].iloc[0]
        self.kor_baseline: dict[str, Any] = {
            "iso_code": "KOR",
            "country_kr": str(kor_series["country_kr"]),
            "youth_age_range": str(kor_series["youth_age_range"]),
            "youth_employment_rate": round(float(kor_series["youth_employment_rate"]), 1),
            "youth_unemployment_rate": round(float(kor_series["youth_unemployment_rate"]), 1),
            "avg_wage_nominal_usd": int(kor_series["avg_wage_nominal_usd"]),
            "avg_wage_ppp_usd": int(kor_series["avg_wage_ppp_usd"]),
            "data_year": int(kor_series["data_year"]),
            "source": str(kor_series["source"]),
        }

        # OECD 38개국 평균값 사전 계산
        oecd_df = self.macro_df.loc[self.macro_df["is_oecd"] == True]  # noqa: E712
        self.oecd_average: dict[str, Any] = {
            "country_count": int(len(oecd_df)),
            "label": "OECD 38개국 단순평균",
            "youth_employment_rate": round(float(oecd_df["youth_employment_rate"].mean()), 1),
            "youth_unemployment_rate": round(float(oecd_df["youth_unemployment_rate"].mean()), 1),
            "avg_wage_nominal_usd": int(round(float(oecd_df["avg_wage_nominal_usd"].mean()))),
            "avg_wage_ppp_usd": int(round(float(oecd_df["avg_wage_ppp_usd"].mean()))),
            "employment_note": "OECD 공식 'OECD average country'(회원국 단순평균) 값. 인구로 가중한 OECD 전체 값은 2025년 고용률 54.8%, 실업률 9.1%.",
            "wage_note": "앱에 들어간 38개국 값의 단순평균",
        }

        # 빠른 조회를 위한 국가별 세부 직무 인덱스 {(iso_code, job_group_id): [detail_dict, ...]}
        self._detail_by_country_group: dict[tuple[str, str], list[dict[str, Any]]] = {}
        self._detail_countries: set[str] = set()
        for _, d_row in self.jobs_detail_df.iterrows():
            iso = str(d_row["iso_code"])
            jg_id = str(d_row["job_group_id"])
            self._detail_countries.add(iso)
            key = (iso, jg_id)
            is_usa = iso == "USA"
            self._detail_by_country_group.setdefault(key, []).append({
                "detail_code": str(d_row["detail_code"]),
                "detail_job_kr": str(d_row["detail_job_kr"]),
                "detail_job_en": str(d_row["detail_job_en"]),
                "avg_wage_usd": int(d_row["avg_wage_usd"]),
                "entry_wage_usd": int(d_row["entry_wage_usd"]),
                "wage_type": "median_bls_2023_05" if is_usa else "estimated",
                "wage_label": "중위 연봉(BLS, 2023년 5월)" if is_usa else "추정 평균 연봉",
                "entry_wage_type": "estimated",
                "entry_wage_label": "추정 신입 초봉",
                "demand_level": str(d_row["demand_level"]),
                "note": str(d_row["note"]),
            })

        # 국가별 청년(15~24세, 이스라엘 24세 미만) 월평균 PPP 임금 메타데이터 로드 (정규식 파싱 금지 준수)
        self._youth_monthly_wages: dict[str, dict[str, int | str | None]] = self._load_youth_monthly_wages()

        # 국가별 워킹홀리데이·YMS 비자 메타데이터 단일 로드 (data/working_holiday.json)
        self._working_holiday_by_iso: dict[str, dict[str, Any]] = self._load_working_holiday_data()

        # 한국산업인력공단 해외취업 통계(2013~2025년) 단일 로드 및 '10개국 + 기타 = 계' 무결성 검증
        self.hrdk_data, self._hrdk_by_iso = self._load_hrdk_overseas_data()

        # 세부 직무 미수록 26개국 포함 공식 청년·주니어(Eurostat 30세 미만 / OECD·ILO 15~24세) 직무군 연봉 기준선 캐시
        self._youth_benchmarks: dict[tuple[str, str], dict[str, Any]] = self._build_youth_benchmarks()

    def _load_youth_monthly_wages(self) -> dict[str, dict[str, int | str | None]]:
        """data/youth_wage_monthly_ppp.csv에서 43개국 청년 월평균 임금(2021 PPP 달러)·연도·출처를 로드한다."""
        wages_by_iso: dict[str, dict[str, int | str | None]] = {}
        csv_path = config.YOUTH_WAGE_MONTHLY_CSV
        if csv_path.exists():
            yw_df = pd.read_csv(csv_path, encoding="utf-8")
            for _, r in yw_df.iterrows():
                iso = str(r["iso_code"]).strip().upper()
                raw_w = r.get("youth_wage_ppp_monthly")
                raw_y = r.get("youth_wage_year")
                raw_s = r.get("youth_wage_source")
                raw_n = r.get("youth_wage_note")
                has_val = pd.notna(raw_w) and str(raw_w).strip() != ""
                wages_by_iso[iso] = {
                    "youth_wage_ppp_monthly": int(round(float(raw_w))) if has_val else None,
                    "youth_wage_year": int(round(float(raw_y))) if (has_val and pd.notna(raw_y)) else None,
                    "youth_wage_source": str(raw_s).strip() if (has_val and pd.notna(raw_s) and str(raw_s).strip()) else None,
                    "youth_wage_note": str(raw_n).strip() if (has_val and pd.notna(raw_n) and str(raw_n).strip()) else "",
                }
        for iso in config.ALL_43_ISO3:
            wages_by_iso.setdefault(
                iso,
                {
                    "youth_wage_ppp_monthly": None,
                    "youth_wage_year": None,
                    "youth_wage_source": None,
                    "youth_wage_note": "",
                },
            )
        return wages_by_iso

    def _load_working_holiday_data(self) -> dict[str, dict[str, Any]]:
        """data/working_holiday.json에서 43개국 워킹홀리데이·YMS 비자 정보를 로드한다."""
        default_source = "재외동포청 워킹홀리데이 인포센터, 2026년 7월 기준"
        default_url = "https://whic.mofa.go.kr/whic/notice/data_view.jsp?idx=16941"
        raw_countries: dict[str, Any] = {}

        json_path = config.WORKING_HOLIDAY_JSON
        if json_path.exists():
            payload = json.loads(json_path.read_text(encoding="utf-8"))
            meta = payload.get("meta") or {}
            default_source = str(meta.get("wh_source") or default_source)
            default_url = str(meta.get("wh_source_url") or default_url)
            raw_countries = payload.get("countries") or {}

        wh_by_iso: dict[str, dict[str, Any]] = {}
        for iso in config.ALL_43_ISO3:
            item = raw_countries.get(iso)
            if item and item.get("wh_status"):
                quota_val = item.get("wh_quota")
                wh_by_iso[iso] = {
                    "wh_status": str(item["wh_status"]),
                    "wh_program": str(item["wh_program"]) if item.get("wh_program") else None,
                    "wh_age_min": int(item["wh_age_min"]) if item.get("wh_age_min") is not None else None,
                    "wh_age_max": int(item["wh_age_max"]) if item.get("wh_age_max") is not None else None,
                    "wh_age_note": str(item.get("wh_age_note") or ""),
                    "wh_quota_text": str(item["wh_quota_text"]) if item.get("wh_quota_text") else None,
                    "wh_quota": int(quota_val) if quota_val is not None else None,
                    "wh_apply_period": str(item["wh_apply_period"]) if item.get("wh_apply_period") else None,
                    "wh_stay_text": str(item["wh_stay_text"]) if item.get("wh_stay_text") else "최대 1년",
                    "wh_work_limit": str(item["wh_work_limit"]) if item.get("wh_work_limit") else None,
                    "wh_study_limit": str(item["wh_study_limit"]) if item.get("wh_study_limit") else None,
                    "wh_source": default_source,
                    "wh_source_url": default_url,
                }
            else:
                wh_by_iso[iso] = {
                    "wh_status": None,
                    "wh_program": None,
                    "wh_age_min": None,
                    "wh_age_max": None,
                    "wh_age_note": "",
                    "wh_quota_text": None,
                    "wh_quota": None,
                    "wh_apply_period": None,
                    "wh_stay_text": None,
                    "wh_work_limit": None,
                    "wh_study_limit": None,
                    "wh_source": default_source,
                    "wh_source_url": default_url,
                }
        return wh_by_iso

    def _load_hrdk_overseas_data(self) -> tuple[dict[str, Any], dict[str, dict[str, Any]]]:
        """data/hrdk_overseas_employment_2013_2025.csv를 로드하고 매년 '10개국 + 기타 = 계'를 검증한다."""
        col_to_iso: list[tuple[str, str]] = [
            ("일본", "JPN"),
            ("미국", "USA"),
            ("싱가포르", "SGP"),
            ("호주", "AUS"),
            ("아랍에미리트", "ARE"),
            ("중국", "CHN"),
            ("캐나다", "CAN"),
            ("베트남", "VNM"),
            ("인도네시아", "IDN"),
            ("독일", "DEU"),
        ]
        source_title = "한국산업인력공단_해외취업 통계정보(공공데이터포털, 2013~2025년)"
        source_url = "https://www.data.go.kr/data/15083272/fileData.do"

        csv_path = config.HRDK_OVERSEAS_CSV
        years_list: list[dict[str, Any]] = []
        cumulative_by_iso: dict[str, int] = {iso: 0 for _, iso in col_to_iso}
        cumulative_total = 0
        cumulative_etc = 0
        integrity_ok = True
        integrity_errors: list[str] = []

        if csv_path.exists():
            hrdk_df = pd.read_csv(csv_path, encoding="utf-8")
            hrdk_df.columns = [str(c).strip() for c in hrdk_df.columns]
            hrdk_df = hrdk_df.sort_values("연도")

            for _, r in hrdk_df.iterrows():
                yr = int(r["연도"])
                tot = int(r["계"])
                etc = int(r["기타"])
                c_counts: dict[str, int] = {}
                sum_10 = 0
                for col_kr, iso in col_to_iso:
                    v = int(r[col_kr])
                    c_counts[iso] = v
                    sum_10 += v
                    cumulative_by_iso[iso] += v

                if sum_10 + etc != tot:
                    integrity_ok = False
                    warn_msg = f"{yr}년 합계 불일치: 10개국({sum_10}) + 기타({etc}) = {sum_10 + etc} != 계({tot})"
                    integrity_errors.append(warn_msg)
                    print(f"[HRDK WARNING] {warn_msg}", flush=True)

                cumulative_total += tot
                cumulative_etc += etc
                years_list.append({
                    "year": yr,
                    "total": tot,
                    "etc": etc,
                    "countries": c_counts,
                })

        latest_entry = years_list[-1] if years_list else None
        latest_year = int(latest_entry["year"]) if latest_entry else 2025
        latest_total = int(latest_entry["total"]) if latest_entry else 0

        hrdk_by_iso: dict[str, dict[str, Any]] = {}
        top10_iso_set = {iso for _, iso in col_to_iso}
        for iso in config.ALL_43_ISO3:
            if iso in top10_iso_set and latest_entry:
                cnt_2025 = int(latest_entry["countries"][iso])
                share_2025 = round(cnt_2025 / latest_total * 100.0, 1) if latest_total > 0 else 0.0
                hrdk_by_iso[iso] = {
                    "hrdk_is_top10": True,
                    "hrdk_latest_year": latest_year,
                    "hrdk_2025_count": cnt_2025,
                    "hrdk_2025_share_pct": share_2025,
                    "hrdk_cumulative_count": int(cumulative_by_iso[iso]),
                    "hrdk_yearly": [
                        {"year": int(y_row["year"]), "count": int(y_row["countries"][iso])}
                        for y_row in years_list
                    ],
                }
            elif iso == "KOR" and years_list:
                hrdk_by_iso[iso] = {
                    "hrdk_is_top10": False,
                    "hrdk_latest_year": latest_year,
                    "hrdk_2025_count": None,
                    "hrdk_2025_share_pct": None,
                    "hrdk_cumulative_count": cumulative_total,
                    "hrdk_yearly": [
                        {"year": int(y_row["year"]), "count": int(y_row["total"])}
                        for y_row in years_list
                    ],
                }
            else:
                hrdk_by_iso[iso] = {
                    "hrdk_is_top10": False,
                    "hrdk_latest_year": latest_year,
                    "hrdk_2025_count": None,
                    "hrdk_2025_share_pct": None,
                    "hrdk_cumulative_count": None,
                    "hrdk_yearly": None,
                }

        hrdk_summary: dict[str, Any] = {
            "source_title": source_title,
            "source_url": source_url,
            "updated_date": "2026-09-07",
            "integrity_ok": integrity_ok,
            "integrity_errors": integrity_errors,
            "countries_meta": [
                {"iso_code": iso, "country_kr": col_kr}
                for col_kr, iso in col_to_iso
            ],
            "years": years_list,
            "cumulative_total": cumulative_total,
            "cumulative_etc": cumulative_etc,
            "cumulative_by_iso": cumulative_by_iso,
        }
        return hrdk_summary, hrdk_by_iso

    def _build_youth_benchmarks(self) -> dict[tuple[str, str], dict[str, Any]]:
        """data/raw/ 공식 청년 연령대 임금 원본(Eurostat 30세 미만 / OECD·ILO 15~24세)으로 직무군별 초년생 연봉 기준선을 구축한다."""
        benchmarks: dict[tuple[str, str], dict[str, Any]] = {}
        eu_path = config.RAW_DATA_DIR / "Eurostat_30세미만_직종별_연평균임금_2022.csv"
        oecd_yw_path = config.RAW_DATA_DIR / "OECD_청년고용_국가별_2022-2025_청년임금반영.csv"

        oc_label_kr: dict[str, str] = {
            "OC1": "관리자",
            "OC2": "전문가",
            "OC3": "기술자 및 준전문가",
            "OC4": "사무 종사자",
            "OC5": "서비스·판매 종사자",
            "OC7": "기능원 및 관련 기능 종사자",
            "OC8": "장치·기계 조작 및 조립 종사자",
            "OC9": "단순노무 종사자",
        }

        def _oc_codes_from_isco(job_group_id: str, isco_text: str) -> list[str]:
            """직무군별 대표 ISCO 대분류(1자리) 목록을 우선순위에 맞춰 추출한다."""
            # 마케팅·영업(ISCO-243/52)은 청년층 종사 비중이 높은 판매직(OC5)을 주 실측 대분류로 우선 연결하고 OC2를 병기
            if job_group_id == "MKT_SALES":
                return ["OC5", "OC2"]
            raw = str(isco_text).upper().replace("ISCO-", "").strip()
            codes: list[str] = []
            for part in raw.split("/"):
                part = part.strip()
                if part and part[0].isdigit():
                    oc = f"OC{part[0]}"
                    if oc not in codes:
                        codes.append(oc)
            return codes

        eu_piv: pd.DataFrame | None = None
        if eu_path.exists():
            eu_df = pd.read_csv(eu_path, encoding="utf-8-sig")
            eu_piv = eu_df.pivot(
                index="국가코드(ISO3)",
                columns="직종코드(ISCO-08)",
                values="30세미만_연평균총임금_상여금포함(2021 PPP 달러)",
            )

        oecd_yw_by_iso: dict[str, tuple[int, float, str]] = {}
        if oecd_yw_path.exists():
            oy_df = pd.read_csv(oecd_yw_path, encoding="utf-8-sig")
            valid_oy = oy_df[oy_df["청년(15-24세)_월평균임금(2021 PPP 달러)"].notna()].sort_values("연도")
            for iso_k, grp in valid_oy.groupby("국가코드"):
                r = grp.iloc[-1]
                oecd_yw_by_iso[str(iso_k).strip()] = (
                    int(r["연도"]),
                    float(r["청년(15-24세)_월평균임금(2021 PPP 달러)"]),
                    str(r["임금_출처"]).strip(),
                )

        macro_by_iso = self.macro_df.set_index("iso_code").to_dict("index")

        for _, g_row in self.jobs_macro_df.iterrows():
            iso = str(g_row["iso_code"])
            jg_id = str(g_row["job_group_id"])
            m_info = macro_by_iso.get(iso)
            if not m_info:
                continue

            macro_nom = float(m_info["avg_wage_nominal_usd"])
            macro_ppp = float(m_info["avg_wage_ppp_usd"])
            # PPP 실측치를 명목 USD로 보여줄 때 쓰는 국가별 명목/PPP 환산 비율 (참고용)
            nom_per_ppp = (macro_nom / macro_ppp) if macro_ppp > 0 else 1.0
            grp_nom = float(g_row["avg_wage_usd"])
            grp_ppp = float(g_row["avg_wage_ppp_usd"])

            # 1순위: 유럽 19개국 — Eurostat SES 30세 미만 대분류 실측 + 직무군 청년 환산 추정치 병기
            if eu_piv is not None and iso in eu_piv.index and pd.notna(eu_piv.loc[iso, "TOTAL"]):
                u30_tot = float(eu_piv.loc[iso, "TOTAL"])
                oc_codes = _oc_codes_from_isco(jg_id, str(g_row["isco_code"]))

                measured: list[tuple[str, float]] = [
                    (oc, float(eu_piv.loc[iso, oc]))
                    for oc in oc_codes
                    if oc in eu_piv.columns and pd.notna(eu_piv.loc[iso, oc])
                ]

                if measured:
                    main_oc, main_val = measured[0]
                    scope_label = f"{oc_label_kr.get(main_oc, main_oc)}({main_oc}) 30세 미만 공통 실측"
                    extra = [
                        f"{oc_label_kr.get(oc, oc)}({oc}) 연 ${int(round(v)):,} PPP"
                        for oc, v in measured[1:]
                    ]
                    ref_txt = (
                        f"Eurostat SES 2022 30세 미만 실측(상여금 포함): "
                        f"{oc_label_kr.get(main_oc, main_oc)}({main_oc}) 연 ${int(round(main_val)):,} PPP"
                    )
                    if extra:
                        ref_txt += f" · 함께 포함된 대분류 {', '.join(extra)}"
                    ref_txt += f" · 30세 미만 전직종 평균 연 ${int(round(u30_tot)):,} PPP"
                else:
                    main_val = u30_tot
                    scope_label = "30세 미만 전직종 평균 실측 (해당 대분류 비공개)"
                    ref_txt = (
                        f"Eurostat SES 2022 30세 미만 실측(상여금 포함): 해당 직종 대분류는 표본 부족으로 비공개 · "
                        f"30세 미만 전직종 평균 연 ${int(round(u30_tot)):,} PPP"
                    )

                youth_ratio = (u30_tot / macro_ppp) if macro_ppp > 0 else 0.80
                est_ppp = int(round((grp_ppp * youth_ratio) / 100.0) * 100)
                est_nom = int(round((grp_nom * youth_ratio) / 100.0) * 100)
                meas_ppp = int(round(main_val))
                meas_nom = int(round(main_val * nom_per_ppp))

                benchmarks[(iso, jg_id)] = {
                    "age_band_label": "만 30세 미만 (주니어·초년생)",
                    "is_measured": True,
                    "is_official_source": True,
                    "measured_badge_label": "공식 실측치",
                    "measure_scope": scope_label,
                    "measured_wage_ppp_usd": meas_ppp,
                    "measured_wage_usd": meas_nom,
                    "estimated_wage_ppp_usd": est_ppp,
                    "estimated_wage_usd": est_nom,
                    "youth_to_all_age_ratio_pct": round(youth_ratio * 100.0, 1),
                    # 하위 호환용 필드 유지
                    "youth_wage_ppp_usd": meas_ppp,
                    "youth_wage_usd": meas_nom,
                    "ratio_vs_all_age_pct": int(round(meas_ppp / grp_ppp * 100)) if grp_ppp > 0 else 0,
                    "official_ref_text": ref_txt,
                    "source_org": "Eurostat 임금구조조사(SES 2022, 30세 미만 직종 대분류 실측)",
                }
            # 2순위: 비유럽 7개국 등 — 15~24세(이스라엘은 24세 미만 민간조사) 전직종 실측 + 직무군 청년 환산 추정치 병기
            elif iso in oecd_yw_by_iso:
                yw_yr, mo_ppp, yw_src = oecd_yw_by_iso[iso]
                ann_ppp = mo_ppp * 12.0
                youth_ratio = (ann_ppp / macro_ppp) if macro_ppp > 0 else 0.58
                est_ppp = int(round((grp_ppp * youth_ratio) / 100.0) * 100)
                est_nom = int(round((grp_nom * youth_ratio) / 100.0) * 100)
                meas_ppp = int(round(ann_ppp))
                meas_nom = int(round(ann_ppp * nom_per_ppp))

                if iso == "ISR":
                    age_band_label = "만 24세 미만 (민간 조사·추정)"
                    is_official_source = False
                    measured_badge_label = "민간 조사(Paylab)"
                    measure_scope = "24세 미만 전직종 평균 (Paylab 민간 조사, 직무군별 미제공)"
                    ref_txt = (
                        f"민간 조사(Paylab) 24세 미만 전직종 월평균 ${int(round(mo_ppp)):,} PPP × 12개월 = "
                        f"연 ${meas_ppp:,} PPP (2026-12-01 조회, {yw_yr}년 세계은행 PPP 환산). "
                        f"공식 통계에 연령별 청년 임금이 없어 민간 조사 결과와 직무군 환산 추정치를 함께 제공합니다"
                    )
                    source_org = "청년 임금: Paylab(민간), 2026-12-01 조회"
                elif iso == "AUS":
                    age_band_label = "만 15~24세 (청년 공식·추정)"
                    is_official_source = True
                    measured_badge_label = "공식 실측치"
                    measure_scope = "15~24세 전직종 중위임금(월 환산) 실측 (직무군별 청년 임금 미공표)"
                    ref_txt = (
                        f"공식 청년(15~24세) 전직종 중위임금(월 환산, ABS 주당 중위임금 기반) ${int(round(mo_ppp)):,} PPP × 12개월 = "
                        f"연 ${meas_ppp:,} PPP ({yw_yr}년). 직무군별 청년 임금은 미공표되어 전직종 중위임금(월 환산)과 "
                        f"직무군 환산 추정치를 함께 제공합니다"
                    )
                    source_org = "호주 통계청 ABS Employee Earnings (주당 중위임금 월 환산)"
                elif iso == "JPN":
                    age_band_label = "만 15~24세 (청년 공식·추정)"
                    is_official_source = True
                    measured_badge_label = "공식 실측치"
                    measure_scope = "15~24세 전직종 평균 실측 (일반+단시간 근로자 합산, 직무군별 미공표)"
                    ref_txt = (
                        f"공식 청년(15~24세) 전직종 월평균 ${int(round(mo_ppp)):,} PPP × 12개월 = "
                        f"연 ${meas_ppp:,} PPP ({yw_yr}년, 후생노동성 임금구조기본통계조사 일반 근로자+단시간 근로자 합산 가중평균 ÷ 세계은행 PPP). "
                        f"직무군별 청년 임금은 미공표되어 전직종 실측과 직무군 환산 추정치를 함께 제공합니다"
                    )
                    source_org = "후생노동성 임금구조기본통계조사 (일반 근로자+단시간 근로자 합산)"
                elif iso == "KOR":
                    age_band_label = "만 15~24세 (청년 공식·추정)"
                    is_official_source = True
                    measured_badge_label = "공식 실측치"
                    measure_scope = "15~24세 전직종 평균 실측 (상용 5인 이상, 직무군별 청년 임금 미공표)"
                    ref_txt = (
                        f"공식 청년(15~24세) 전직종 월평균 ${int(round(mo_ppp)):,} PPP × 12개월 = "
                        f"연 ${meas_ppp:,} PPP ({yw_yr}년, KOSIS 고용형태별노동실태조사, 19세 이하·20~24세 가중평균 ÷ 세계은행 PPP). "
                        f"직무군별 청년 임금은 미공표되어 전직종 실측과 직무군 환산 추정치를 함께 제공합니다"
                    )
                    source_org = "KOSIS 고용형태별노동실태조사 (19세 이하·20~24세 가중평균 ÷ 세계은행 PPP)"
                else:
                    age_band_label = "만 15~24세 (청년 공식·추정)"
                    is_official_source = True
                    measured_badge_label = "공식 실측치"
                    measure_scope = "15~24세 전직종 평균 실측 (직무군별 청년 임금 미공표)"
                    ref_txt = (
                        f"공식 청년(15~24세) 전직종 월평균 ${int(round(mo_ppp)):,} PPP × 12개월 = "
                        f"연 ${meas_ppp:,} PPP ({yw_yr}년). 직무군별 청년 임금은 미공표되어 전직종 실측과 "
                        f"직무군 환산 추정치를 함께 제공합니다"
                    )
                    source_org = yw_src.split("(")[0].strip() or "OECD · ILOSTAT 공식 청년임금"

                benchmarks[(iso, jg_id)] = {
                    "age_band_label": age_band_label,
                    "is_measured": True,
                    "is_official_source": is_official_source,
                    "measured_badge_label": measured_badge_label,
                    "measure_scope": measure_scope,
                    "measured_wage_ppp_usd": meas_ppp,
                    "measured_wage_usd": meas_nom,
                    "estimated_wage_ppp_usd": est_ppp,
                    "estimated_wage_usd": est_nom,
                    "youth_to_all_age_ratio_pct": round(youth_ratio * 100.0, 1),
                    "youth_wage_ppp_usd": meas_ppp,
                    "youth_wage_usd": meas_nom,
                    "ratio_vs_all_age_pct": int(round(meas_ppp / grp_ppp * 100)) if grp_ppp > 0 else 0,
                    "official_ref_text": ref_txt,
                    "source_org": source_org,
                }

        return benchmarks

    @staticmethod
    def resolve_metric_col(metric: str | None) -> tuple[str, str]:
        """외부 metric 파라미터를 정규화된 키와 실제 DataFrame 컬럼명으로 변환한다."""
        key = (metric or "employment").strip().lower()
        if key not in METRIC_COLUMN_MAP:
            raise ValueError(
                f"지원하지 않는 metric 값입니다: '{metric}'. "
                f"허용값: employment, wage_nominal, wage_ppp"
            )
        col = METRIC_COLUMN_MAP[key]
        canonical_map = {
            "youth_employment_rate": "employment",
            "youth_unemployment_rate": "unemployment",
            "avg_wage_nominal_usd": "wage_nominal",
            "avg_wage_ppp_usd": "wage_ppp",
        }
        return canonical_map[col], col

    def get_overview(self, metric: str = "employment") -> list[dict[str, Any]]:
        """지도 시각화용 43개국 전체 지표 리스트를 반환한다."""
        _, col = self.resolve_metric_col(metric)
        is_int_metric = col in {"avg_wage_nominal_usd", "avg_wage_ppp_usd"}

        records: list[dict[str, Any]] = []
        for _, row in self.macro_df.iterrows():
            iso = str(row["iso_code"])
            raw_val = row[col]
            val: int | float = int(raw_val) if is_int_metric else round(float(raw_val), 1)
            yw_meta = self._youth_monthly_wages.get(iso, {})
            wh_meta = self._working_holiday_by_iso.get(iso, {})
            hrdk_meta = self._hrdk_by_iso.get(iso, {})
            records.append({
                "iso_code": iso,
                "country_kr": str(row["country_kr"]),
                "echarts_name": str(row["echarts_name"]),
                "value": val,
                "is_oecd": bool(row["is_oecd"]),
                "region": str(row["region"]),
                "youth_age_range": str(row["youth_age_range"]),
                "youth_employment_rate": round(float(row["youth_employment_rate"]), 1),
                "youth_unemployment_rate": round(float(row["youth_unemployment_rate"]), 1),
                "avg_wage_nominal_usd": int(row["avg_wage_nominal_usd"]),
                "avg_wage_ppp_usd": int(row["avg_wage_ppp_usd"]),
                "youth_wage_ppp_monthly": yw_meta.get("youth_wage_ppp_monthly"),
                "youth_wage_year": yw_meta.get("youth_wage_year"),
                "youth_wage_source": yw_meta.get("youth_wage_source"),
                "youth_wage_note": yw_meta.get("youth_wage_note", ""),
                **wh_meta,
                **hrdk_meta,
                "lat": round(float(row["lat"]), 4),
                "lon": round(float(row["lon"]), 4),
                "is_small_marker": bool(row["is_small_marker"]),
                "data_year": int(row["data_year"]),
                "source": str(row["source"]),
            })
        return records

    def _compute_comparisons(
        self,
        emp: float,
        unemp: float,
        nom_usd: int,
        ppp_usd: int,
    ) -> tuple[dict[str, Any], dict[str, Any]]:
        """한국 대비 배수·격차 및 OECD 38개국 평균 대비 편차를 계산한다."""
        kor_emp = float(self.kor_baseline["youth_employment_rate"])
        kor_unemp = float(self.kor_baseline["youth_unemployment_rate"])
        kor_nom = float(self.kor_baseline["avg_wage_nominal_usd"])
        kor_ppp = float(self.kor_baseline["avg_wage_ppp_usd"])

        vs_korea = {
            "nominal_wage_multiple": round(nom_usd / kor_nom, 2) if kor_nom > 0 else 1.0,
            "ppp_wage_multiple": round(ppp_usd / kor_ppp, 2) if kor_ppp > 0 else 1.0,
            "nominal_wage_gap_pct": round((nom_usd - kor_nom) / kor_nom * 100.0, 1) if kor_nom > 0 else 0.0,
            "ppp_wage_gap_pct": round((ppp_usd - kor_ppp) / kor_ppp * 100.0, 1) if kor_ppp > 0 else 0.0,
            "employment_diff_pp": round(emp - kor_emp, 1),
            "unemployment_diff_pp": round(unemp - kor_unemp, 1),
            "kor_youth_age_range": self.kor_baseline["youth_age_range"],
        }

        oecd_emp = float(self.oecd_average["youth_employment_rate"])
        oecd_unemp = float(self.oecd_average["youth_unemployment_rate"])
        oecd_nom = float(self.oecd_average["avg_wage_nominal_usd"])
        oecd_ppp = float(self.oecd_average["avg_wage_ppp_usd"])

        vs_oecd = {
            "employment_diff_pp": round(emp - oecd_emp, 1),
            "unemployment_diff_pp": round(unemp - oecd_unemp, 1),
            "nominal_wage_diff_usd": int(round(nom_usd - oecd_nom)),
            "nominal_wage_gap_pct": round((nom_usd - oecd_nom) / oecd_nom * 100.0, 1) if oecd_nom > 0 else 0.0,
            "ppp_wage_diff_usd": int(round(ppp_usd - oecd_ppp)),
            "ppp_wage_gap_pct": round((ppp_usd - oecd_ppp) / oecd_ppp * 100.0, 1) if oecd_ppp > 0 else 0.0,
            "oecd_average": dict(self.oecd_average),
        }
        return vs_korea, vs_oecd

    def get_country_detail(self, iso_code: str) -> dict[str, Any] | None:
        """단일 국가 거시 요약, 한국/OECD 비교 지표, 10개 공통 직무군 및 하위 세부 직무 반환."""
        if not iso_code or not str(iso_code).strip():
            return None
        target_iso = str(iso_code).strip().upper()

        matched = self.macro_df.loc[self.macro_df["iso_code"] == target_iso]
        if matched.empty:
            return None

        row = matched.iloc[0]
        emp = round(float(row["youth_employment_rate"]), 1)
        unemp = round(float(row["youth_unemployment_rate"]), 1)
        nom_usd = int(row["avg_wage_nominal_usd"])
        ppp_usd = int(row["avg_wage_ppp_usd"])
        is_oecd = bool(row["is_oecd"])

        age_range = str(row["youth_age_range"])
        data_year = int(row["data_year"])
        kor_age_range = str(self.kor_baseline["youth_age_range"])

        vs_korea, vs_oecd = self._compute_comparisons(emp, unemp, nom_usd, ppp_usd)
        vs_korea["age_warning"] = (
            f"연령 기준이 달라 직접 비교에 주의 (이 나라: {age_range} / 한국: {kor_age_range})"
            if target_iso != "KOR" and age_range != kor_age_range
            else ""
        )
        vs_korea["year_notice"] = f"{data_year}년 자료" if data_year != 2025 else ""

        country_groups_df = self.jobs_macro_df.loc[self.jobs_macro_df["iso_code"] == target_iso]
        job_groups: list[dict[str, Any]] = []
        for _, g_row in country_groups_df.iterrows():
            jg_id = str(g_row["job_group_id"])
            detail_list = self._detail_by_country_group.get((target_iso, jg_id), [])
            job_groups.append({
                "job_group_id": jg_id,
                "job_group_kr": str(g_row["job_group_kr"]),
                "isco_code": str(g_row["isco_code"]),
                "youth_share_pct": round(float(g_row["youth_share_pct"]), 1),
                "avg_wage_usd": int(g_row["avg_wage_usd"]),
                "avg_wage_ppp_usd": int(g_row["avg_wage_ppp_usd"]),
                "growth_outlook": str(g_row["growth_outlook"]),
                "detail_jobs": list(detail_list),
                "youth_benchmark": self._youth_benchmarks.get((target_iso, jg_id)),
            })

        has_details = target_iso in self._detail_countries

        detail_fallback_notice = ""
        if not has_details:
            if target_iso == "ISR":
                detail_fallback_notice = (
                    "공식 세부 직무 통계 미제공 국가입니다. 민간 조사(Paylab) 24세 미만 기준선 및 직무군 추정치를 확인하거나 AI 챗봇에서 최신 채용 정보를 검색해 보세요."
                )
            else:
                detail_fallback_notice = (
                    "공식 세부 직무 통계 미제공 국가입니다. AI 챗봇에서 최신 현지 채용 정보를 검색해 보세요."
                )

        yw_meta = self._youth_monthly_wages.get(target_iso, {})
        wh_meta = self._working_holiday_by_iso.get(target_iso, {})
        hrdk_meta = self._hrdk_by_iso.get(target_iso, {})

        return {
            "iso_code": target_iso,
            "country_kr": str(row["country_kr"]),
            "echarts_name": str(row["echarts_name"]),
            "is_oecd": is_oecd,
            "oecd_label": "OECD 회원국" if is_oecd else "비OECD 주요 진출국",
            "region": str(row["region"]),
            "youth_age_range": age_range,
            "youth_employment_rate": emp,
            "youth_unemployment_rate": unemp,
            "avg_wage_nominal_usd": nom_usd,
            "avg_wage_ppp_usd": ppp_usd,
            "youth_wage_ppp_monthly": yw_meta.get("youth_wage_ppp_monthly"),
            "youth_wage_year": yw_meta.get("youth_wage_year"),
            "youth_wage_source": yw_meta.get("youth_wage_source"),
            "youth_wage_note": yw_meta.get("youth_wage_note", ""),
            **wh_meta,
            **hrdk_meta,
            "lat": round(float(row["lat"]), 4),
            "lon": round(float(row["lon"]), 4),
            "is_small_marker": bool(row["is_small_marker"]),
            "data_year": data_year,
            "year_badge_label": f"{data_year}년 자료" if data_year != 2025 else "",
            "source": str(row["source"]),
            "has_detail_jobs": has_details,
            "detail_fallback_notice": detail_fallback_notice,
            "vs_korea": vs_korea,
            "vs_oecd": vs_oecd,
            "kor_baseline": dict(self.kor_baseline),
            "job_groups": job_groups,
        }

    def rank_countries(
        self,
        metric: str = "wage_ppp",
        min_employment: float | None = None,
        min_wage_ratio_vs_kr: float | None = None,
        oecd_only: bool = False,
        top_n: int = 5,
    ) -> list[dict[str, Any]]:
        """조건 필터링 기반 상위 국가 순위 계산 (각 국가의 youth_age_range 필수 포함)."""
        canonical_metric, col = self.resolve_metric_col(metric)
        df = self.macro_df.copy()

        kor_nom = float(self.kor_baseline["avg_wage_nominal_usd"])
        kor_ppp = float(self.kor_baseline["avg_wage_ppp_usd"])
        df["nominal_ratio_vs_kr"] = df["avg_wage_nominal_usd"] / kor_nom
        df["ppp_ratio_vs_kr"] = df["avg_wage_ppp_usd"] / kor_ppp

        if oecd_only:
            df = df.loc[df["is_oecd"] == True]  # noqa: E712
        if min_employment is not None:
            df = df.loc[df["youth_employment_rate"] >= float(min_employment)]
        if min_wage_ratio_vs_kr is not None:
            ratio_col = "ppp_ratio_vs_kr" if canonical_metric == "wage_ppp" else "nominal_ratio_vs_kr"
            df = df.loc[df[ratio_col] >= float(min_wage_ratio_vs_kr)]

        ascending = canonical_metric == "unemployment"
        df = df.sort_values(by=col, ascending=ascending).head(max(1, int(top_n)))

        is_int_col = col in {"avg_wage_nominal_usd", "avg_wage_ppp_usd"}
        results: list[dict[str, Any]] = []
        for rank_idx, (_, row) in enumerate(df.iterrows(), start=1):
            val: int | float = int(row[col]) if is_int_col else round(float(row[col]), 1)
            results.append({
                "rank": rank_idx,
                "iso_code": str(row["iso_code"]),
                "country_kr": str(row["country_kr"]),
                "is_oecd": bool(row["is_oecd"]),
                "region": str(row["region"]),
                "youth_age_range": str(row["youth_age_range"]),
                "metric": canonical_metric,
                "value": val,
                "youth_employment_rate": round(float(row["youth_employment_rate"]), 1),
                "youth_unemployment_rate": round(float(row["youth_unemployment_rate"]), 1),
                "avg_wage_nominal_usd": int(row["avg_wage_nominal_usd"]),
                "avg_wage_ppp_usd": int(row["avg_wage_ppp_usd"]),
                "nominal_wage_multiple_vs_kr": round(float(row["nominal_ratio_vs_kr"]), 2),
                "ppp_wage_multiple_vs_kr": round(float(row["ppp_ratio_vs_kr"]), 2),
                "data_year": int(row["data_year"]),
                "source": str(row["source"]),
            })
        return results

    def _match_job_group_id(self, job_group_kr: str) -> str | None:
        """한글 직무군명(또는 부분 문자열/ID)으로부터 표준 job_group_id를 찾는다."""
        q = job_group_kr.strip()
        if not q:
            return None
        distinct = self.jobs_macro_df[["job_group_id", "job_group_kr"]].drop_duplicates()
        for _, r in distinct.iterrows():
            if q.upper() == str(r["job_group_id"]).upper() or q == str(r["job_group_kr"]):
                return str(r["job_group_id"])
        for _, r in distinct.iterrows():
            if q.lower() in str(r["job_group_kr"]).lower():
                return str(r["job_group_id"])
        return None

    def compare_countries(
        self,
        iso_codes: list[str],
        job_group_kr: str | None = None,
    ) -> dict[str, Any]:
        """최대 5개국의 거시·직무 지표 및 youth_age_range를 다각도로 비교 계산한다."""
        cleaned_codes: list[str] = []
        for code in iso_codes or []:
            c = str(code).strip().upper()
            if c and c not in cleaned_codes:
                cleaned_codes.append(c)
            if len(cleaned_codes) >= 5:
                break

        matched_jg_id = self._match_job_group_id(job_group_kr) if job_group_kr else None
        compared_items: list[dict[str, Any]] = []
        age_definitions: dict[str, str] = {}

        for iso in cleaned_codes:
            detail = self.get_country_detail(iso)
            if detail is None:
                continue
            age_definitions[iso] = detail["youth_age_range"]
            entry: dict[str, Any] = {
                "iso_code": detail["iso_code"],
                "country_kr": detail["country_kr"],
                "is_oecd": detail["is_oecd"],
                "youth_age_range": detail["youth_age_range"],
                "youth_employment_rate": detail["youth_employment_rate"],
                "youth_unemployment_rate": detail["youth_unemployment_rate"],
                "avg_wage_nominal_usd": detail["avg_wage_nominal_usd"],
                "avg_wage_ppp_usd": detail["avg_wage_ppp_usd"],
                "vs_korea": detail["vs_korea"],
                "data_year": detail["data_year"],
                "source": detail["source"],
            }
            if matched_jg_id:
                jg_match = next(
                    (jg for jg in detail["job_groups"] if jg["job_group_id"] == matched_jg_id),
                    None,
                )
                entry["selected_job_group"] = jg_match
            compared_items.append(entry)

        distinct_ages = set(age_definitions.values())
        return {
            "requested_iso_codes": cleaned_codes,
            "job_group_filter": job_group_kr,
            "matched_job_group_id": matched_jg_id,
            "has_different_age_criteria": len(distinct_ages) > 1,
            "youth_age_range_by_country": age_definitions,
            "countries": compared_items,
            "kor_baseline": dict(self.kor_baseline),
            "oecd_average": dict(self.oecd_average),
        }


# 서버 시작 시 싱글톤 캐시 초기화
stats_engine = StatsEngine()


def get_overview(metric: str = "employment") -> list[dict[str, Any]]:
    return stats_engine.get_overview(metric=metric)


def get_country_detail(iso_code: str) -> dict[str, Any] | None:
    return stats_engine.get_country_detail(iso_code=iso_code)


def rank_countries(
    metric: str = "wage_ppp",
    min_employment: float | None = None,
    min_wage_ratio_vs_kr: float | None = None,
    oecd_only: bool = False,
    top_n: int = 5,
) -> list[dict[str, Any]]:
    return stats_engine.rank_countries(
        metric=metric,
        min_employment=min_employment,
        min_wage_ratio_vs_kr=min_wage_ratio_vs_kr,
        oecd_only=oecd_only,
        top_n=top_n,
    )


def compare_countries(
    iso_codes: list[str],
    job_group_kr: str | None = None,
) -> dict[str, Any]:
    return stats_engine.compare_countries(iso_codes=iso_codes, job_group_kr=job_group_kr)
