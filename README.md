# 한국과 세계의 청년 고용 탐색 AI 대시보드 (43개국)

**OECD 38개 회원국 전체 + 비OECD 주요 해외취업 진출국 5개국(싱가포르·베트남·UAE·중국·인도네시아), 총 43개국**의 청년 고용 지표와 직무별 연봉을 탐색하고, **3-Way 하이브리드 AI 챗봇(공식통계 RAG + Pandas 계산 + Serper 실시간 검색)**으로 비교할 수 있는 웹 애플리케이션입니다.

---

## 1. 주요 기능 요약

- **인터랙티브 세계 지도 (Apache ECharts 5 + 로컬 GeoJSON)**
  - `청년 고용률(%)` · `전 연령 명목 평균 임금($)` · `전 연령 물가보정(PPP) 임금($)` 3종 지표 즉시 전환
  - 소형국·주요 관심국 11개국(`KOR, SGP, LUX, ISR, NLD, BEL, CHE, IRL, ARE, DNK, AUT`) 클릭 미스 방지 보조 핀(`effectScatter`) 제공
- **연령·연도 기준 투명 표기 및 비교 주의 경고**
  - 42개국 청년 고용·실업 지표를 `만 15~29세`(법정 최저 취업연령 16세 국가인 스페인·영국·미국·아이슬란드는 `만 16~29세`)로 정렬하고, 통계 미공표국(중국 `만 16~24세`) 및 `2024년 자료` 국가(중국·인도네시아·베트남)는 상세 패널과 순위표에 경고 배너·배지로 안내
- **2-Depth 직무 분석 패널**
  - **1-Depth (`10대 공통 직무군 평균 임금 및 청년 비중 — 추정치`)**: 43개국 10대 공통 직무군의 전 연령 추정 연봉(명목/PPP) 및 청년 취업 비중 가로 막대 차트
  - **2-Depth (세부 직무 수록 17개국)**: 미국(`USA`)은 **중위 연봉(BLS, 2023년 5월)** 및 **추정 신입 초봉**을 표기하며, 나머지 16개국은 **추정 평균 연봉**·**추정 신입 초봉**을 구분 표기 (인도네시아 `note`의 루피아 월급은 BPS 2025년 실측 표 값)
  - **2-Depth (세부 직무 미수록 26개국)**: 유럽 19개국(Eurostat SES 2022 30세 미만 대분류 실측), 비유럽 공식 통계 보유국(ILOSTAT·각국 통계 15~24세 전직종 실측), 이스라엘(`민간 조사(Paylab)` 24세 미만)과 직무군 환산 추정치를 병기하고 원클릭 AI 초봉 실시간 검색을 제공
- **하단 전체 폭(100%) 43개국 심층 비교 2-탭 섹션 & '데이터 출처' 모달**
  - **탭 1 (`전체 순위 비교표`)**: 전체(43)·OECD(38)·비OECD(5) 필터, 검색, 다중 지표 정렬 및 한국(`KOR`) 대비 격차 비교표
  - **탭 2 (`고용률 × 임금 분포 점 그래프`)**: 세로축 청년 고용률(`%`) × 가로축 전 연령 평균 연봉(`PPP($)`/`명목($)`) 산점도, **대한민국(`KOR`) 단독 강조 마커**, **OECD 38개국 단순평균선** 및 기준선 각주 제공
  - **상단·하단 `데이터 출처` 모달**: 원자료 링크 표, 지표 계산식, 데이터 파일 목록 및 데이터 한계를 앱 화면에서 바로 확인 가능
- **3-Way 하이브리드 AI 챗봇**
  1. **공식통계 RAG (`tool_search_official_stats`)**: Zero-Dependency 로컬 NumPy Vector DB(`embeddings.npz` + `documents.json`, 120개 청크) 검색
  2. **Pandas 계산 (`tool_calculate_stats`)**: 다조건 필터링·순위 산출(`rank`) 및 최대 5개국 직접 비교(`compare`)
  3. **실시간 웹 검색 (`tool_search_realtime_web`)**: 비자·체류 요건·현지 물가·최신 채용 동향 질문 시 Serper API 자동 호출 및 클릭 가능한 참고 링크 제시

---

## 2. 데이터 출처 (원자료 링크)

| 데이터 | 기관 | 링크 | 연도 | 연령 | 앱에서 쓰인 곳 |
| :--- | :--- | :--- | :--- | :--- | :--- |
| OECD 청년 고용률·실업률 | OECD | https://data-explorer.oecd.org/vis?df[ds]=dsDisseminateFinalDMZ&df[id]=DSD_LFS%40DF_LFS_INDIC&df[ag]=OECD.ELS.SAE | 2025 | 만 15~29세 (스페인·영국·미국·아이슬란드는 만 16~29세, 참고치 15~24세) | OECD 38개국 청년 고용률·실업률, OECD 38개국 단순평균(53.6%·10.9%), 대한민국 15~24세 참고치(25.3%·6.4%) |
| ILOSTAT 청년 월평균 임금 (`EAR_EMTA_SEX_AGE_CUR_NB_A`) | ILO (ILOSTAT) | https://rplumber.ilo.org/data/indicator/?id=EAR_EMTA_SEX_AGE_CUR_NB_A&format=.csv | 2022~2025 (최신) | 만 15~24세 | 청년(15~24세) 월평균 임금(2021 PPP 달러), 비유럽 청년 연봉 카드 실측치 및 국가 출처 줄 |
| Eurostat 30세 미만 직종별 연봉 (`earn_ses22_28`) | Eurostat | https://ec.europa.eu/eurostat/databrowser/view/earn_ses22_28/default/table?lang=en | 2022 | 만 30세 미만 (10인 이상 사업체, 상여금 포함) | 유럽 25개국 30세 미만 연봉(출처 줄), 세부 직무 미수록 유럽 19개국 청년·주니어 연봉 카드 실측치, 직무군 임금 비율 참고 |
| 세계은행 민간소비 PPP (`PA.NUS.PRVT.PP`) | World Bank | https://data.worldbank.org/indicator/PA.NUS.PRVT.PP | 2022~2025 | - | 각국 통계 대체 청년 임금(한국·일본·호주·뉴질랜드·이스라엘) 및 Eurostat 연봉의 PPP 달러 환산 |
| KOSIS 고용형태별노동실태조사 | 고용노동부 · 통계청(KOSIS) | https://kosis.kr/statHtml/statHtml.do?orgId=118&tblId=DT_118N_PAY0004 | 2025 | 만 19세 이하·20~24세·25~29세 (상용 5인 이상) | 대한민국 15~29세 평균월급(앱 표기 3,285천원 / 원표 가중평균 3,284천원), 15~24세 월임금($2,941 PPP), 한국 10대 직무군 비중·임금비율 가공 |
| 일본 임금구조기본통계조사 | 일본 후생노동성 (e-Stat) | https://www.e-stat.go.jp/stat-search/files?toukei=00450091 | 2025 | 만 19세 이하·20~24세 (일반+단시간 근로자) | 일본 15~24세 월임금($1,590 PPP, 일반 근로자와 단시간 근로자 합산 가중평균 ÷ 세계은행 PPP) |
| 일본 국세조사 추출상세집계 (제20-1표) | 일본 총무성 통계국 (e-Stat) | https://www.e-stat.go.jp/dbview?sid=0003464372 | 2020 | 만 15~24세 | 일본 10대 직무군 청년 취업 비중(2020년 조사, JSOC 57개 직업중분류 합산) |
| 호주 ABS Employee Earnings | 호주 통계청 (ABS) | https://www.abs.gov.au/statistics/labour/earnings-and-working-conditions/employee-earnings/latest-release | 2025 (8월) | 만 15~19세·20~24세 | 호주 15~24세 중위임금 월 환산($2,080 PPP, 주당 중위임금 가중평균 × 52 ÷ 12 ÷ 세계은행 PPP) |
| 뉴질랜드 통계청 (가계노동력조사 소득) | Stats NZ | https://explore.data.stats.govt.nz/ | 2025 (6월) | 만 15~19세·20~24세 | 뉴질랜드 15~24세 월평균 임금($2,423 PPP, 주당 평균 임금 가중평균 × 52 ÷ 12 ÷ 세계은행 PPP) |
| 이스라엘 Paylab 연봉 설문 | Paylab (민간 조사) | https://www.paylab.com/il/salaries-in-country | 2026-12-01 조회 (2025 PPP) | 만 24세 미만 | 이스라엘 청년 연봉 카드 민간 조사치(월 $2,924 PPP / 연 $35,090 PPP) 및 국가 출처 줄 |
| 미국 BLS 직업전망서 (OOH) | 미 노동통계국 (BLS) | https://www.bls.gov/ooh/computer-and-information-technology/software-developers.htm | 2023년 5월 | 전 연령 | 미국(`USA`) 22개 세부 직무 카드의 중위 연봉 (예: 소프트웨어 개발자 `SOC-15-1252` $132,270) |
| 인도네시아 BPS 주별·직종별 평균 월급 | 인도네시아 통계청 (BPS) | https://www.bps.go.id/en/statistics-table/2/NTgzIzI=/rata-rata-upah-gaji-bersih-sebulan-buruh-karyawan-pegawai-menurut-provinsi-dan-jenis-pekerjaan-utama--rupiah-.html | 2025 (2월·8월) | 전 연령 | 인도네시아 세부 직무 카드 설명(`note`)의 자카르타·전국 직종별 루피아 월급(예: 자카르타 전문·기술직 7.42백만 IDR) 및 직종 임금비율 참고 |
| 인도네시아 BPS 2025년 8월 평균 임금 보도자료 | 인도네시아 통계청 (BPS) | https://www.bps.go.id/id/pressrelease/2025/11/05/2479/keadaan-ketenagakerjaan-.html | 2025년 8월 | 전 연령 | 인도네시아 국가 출처 줄의 전국 월평균 임금(3.33백만 IDR) |
| ILOSTAT 연령·직종별 취업자 및 5세 구간 경제활동 | ILO (ILOSTAT) | https://ilostat.ilo.org/ | 2022~2025 | 만 15~29세 / 만 15~24세 | 비OECD 4개국(`ARE, IDN, SGP, VNM`) 15~29세 고용·실업률 가중합산 및 38개국 10대 직무군 청년 취업 비중 산출 |

---

## 3. 지표 정의와 계산 방법

### 3.1 거시·청년 임금 지표 산식
- **고용률** = `취업자 ÷ 해당 연령 인구 × 100`
- **실업률** = `실업자 ÷ (취업자 + 실업자) × 100`
- **OECD 38개국 단순평균**:
  - 고용률(53.6%)·실업률(10.9%)은 OECD 공식 `'OECD average country'`(회원국 38개국 단순평균) 값입니다. 참고로 **인구로 가중한 OECD 전체 값**은 2025년 고용률 `54.8%`, 실업률 `9.1%`입니다.
  - 점 그래프의 임금 평균선(`PPP $50,739` / `명목 $44,161`)은 앱에 수록된 OECD 38개국 전 연령 연봉 값의 단순평균입니다.
- **청년(15~24세) 연봉** = `월평균 임금(2021 PPP 달러) × 12`
- **각국 통계로 대체한 나라 (한국·일본·호주·뉴질랜드·이스라엘)**:
  - 19세 이하(또는 15~19세)와 20~24세 임금을 근로자 수로 가중평균한 뒤 세계은행 민간소비 PPP(`PA.NUS.PRVT.PP`)로 나누어 산출했습니다.
  - **호주**(중위임금)와 **뉴질랜드**(평균임금)는 `주급 × 52 ÷ 12`로 월급을 환산했습니다.
  - **일본**은 후생노동성 임금구조기본통계조사의 **일반 근로자와 단시간 근로자를 합산**한 가중평균입니다.
  - **한국**의 `15~29세 평균월급 3,285천원(2025)`은 KOSIS 고용형태별노동실태조사(상용 5인 이상) 임금계층 구간 중앙값으로 전처리(`scripts/etl_replace_real_data.py`)에서 근사 산출한 값이며, 원표의 19세 이하·20~24세·25~29세 평균임금을 근로자 수로 직접 가중평균하면 `3,284천원`입니다.
  - **이스라엘**은 공식 연령별 임금 통계 부재로 **민간 조사(Paylab, 24세 미만, 2026-12-01 조회)** 월 평균급여(10,690 ILS)를 2025년 세계은행 PPP로 나눈 값입니다.
- **Eurostat 연봉** = `30세 미만 연평균 총임금(상여금 포함, 10인 이상 사업체) ÷ 세계은행 PPP` (유로 사용 국가는 유로 값, 비유로 국가는 자국 통화 값 사용)
- **청년 비율** = `청년 임금(연 환산 PPP) ÷ 국가 전 연령 평균 연봉(PPP)`
- **직무군 추정치 (세부 직무 미수록 26개국 카드)** = `직무군 전 연령 추정 연봉 × 청년 비율`

### 3.2 10대 공통 직무군(`country_jobs_macro.csv`) 구성 및 계산 방식
1. **청년 취업 비중 (`youth_share_pct`, 10개 직무군 합계 100% 정규화)**
   - **38개국 (ILOSTAT ISCO-08 2자리 실측 합산)**: `data/raw/03_40countries_youth_isco2digit_official.csv`(`EMP_TEMP_AGE_OC2_NB_A`, 15~24세/16~24세)에서 아래 ISCO-08 2자리 중분류 취업자 수를 합산한 뒤, **포함된 10개 직무군 합계를 모수(100%)로 정규화**했습니다 (`SVK` IT_SW 1.8%, `LVA` DESIGN_MEDIA 1.6%, `LUX` LOGI_TRADE 2.4%는 표본은닉 0% 칸 보정 후 재정규화).
     - `IT_SW` (IT·소프트웨어): `ISCO-25` (정보통신 전문가) + `ISCO-35` (정보통신 기술자)
     - `BIZ_FIN` (경영·금융·회계): `ISCO-12` (행정·상업 관리자) + `ISCO-24` (경영·행정 전문가) + `ISCO-33` (경영·행정 준전문가)
     - `ENG_MFG` (엔지니어링·제조): `ISCO-21` + `ISCO-31` + `ISCO-72` + `ISCO-74` + `ISCO-81` + `ISCO-82`
     - `HEALTH_MED` (보건·의료): `ISCO-22` (보건 전문가) + `ISCO-32` (보건 준전문가) + `ISCO-53` (돌봄·요양 서비스직)
     - `MKT_SALES` (마케팅·영업): `ISCO-52` (판매 종사자)
     - `DESIGN_MEDIA` (디자인·미디어): `ISCO-26` (법률·사회·문화 전문가) + `ISCO-34` (법률·사회·문화 준전문가)
     - `EDU_RES` (교육·연구): `ISCO-23` (교육 전문가)
     - `LOGI_TRADE` (물류·무역): `ISCO-43` (수치·자재기록 사무직) + `ISCO-83` (운전·이동장비 조작원)
     - `LAW_ADMIN` (법률·행정): `ISCO-11` + `ISCO-13` + `ISCO-41` + `ISCO-42` + `ISCO-44`
     - `TOUR_SVC` (관광·서비스): `ISCO-14` (숙박·음식·소매 관리자) + `ISCO-51` (개인 서비스 종사자)
     - *제외된 중분류*: 군인(`01~03`), 보안서비스(`54`), 농림어업(`61~62`), 건설기능(`71`), 수공예·식품가공(`73, 75`), 단순노무(`91~96`)
   - **대한민국 (`KOR`)**: `scripts/etl_replace_real_data.py`의 `_load_kor_2025_youth_occ_stats()`에서 KOSIS 고용형태별노동실태조사(2025년, 만 15~29세, 상용 5인 이상) KSCO 1자리 대분류 인원(`전문가 p`, `사무 c`, `관리자 m`, `서비스 s`, `판매 sl`, `기능원 cr`, `장치·기계조작 pl`)에 임의 배분 가중치(예: `ENG_MFG = 0.23p + 0.06c + 1.00cr + 0.82pl`, `LAW_ADMIN = 0.015p + 0.36c + 0.30m` 등)를 곱해 산출했습니다. 이 때문에 ILOSTAT 15~24세 원자료(사무직 33.2% 1위)와 달리 앱에서는 `엔지니어링·제조(27.4%)`가 1위로 표시됩니다.
   - **일본 (`JPN`)**: 2020년 일본 국세조사 추출상세집계(제20-1표, `sid=0003464372`)의 15~24세 JSOC 57개 중분류 취업자 수를 10대 직무군으로 매핑(`06_技術者`는 IT 46%·엔지니어링 54% 분할)했습니다.
   - **캐나다 (`CAN`)**: 캐나다 통계청(StatCan) `98-10-0591-01`(2021년 인구총조사 15~24세 NOC-2021 2자리) 취업자 수를 10대 직무군으로 매핑했습니다.
   - **중국 (`CHN`) · 뉴질랜드 (`NZL`)**: UNdata Table 322 인구총조사(`CHN` 2020년 16~24세, `NZL` 2018년 15~24세) ISCO-1 대분류 인원을 10대 직무군으로 배분했습니다(세부 배분 가중치 산출 코드는 레포 내 미수록).
2. **직무군 평균 연봉 (`avg_wage_usd`, `avg_wage_ppp_usd`) 및 전망 (`growth_outlook`)**
   - `scripts/etl_replace_real_data.py`의 `_compute_empirical_group_multiplier()`에서 **국가 전 연령 평균 연봉**에 직종 대분류 상대임금 비율(유럽 25개국 Eurostat 30세 미만, 비유럽 10개국 SDG 8.5.1 시급, 한국 KOSIS, 인도네시아 BPS 등 37개국; 65% 가중)과 기본 직무 배수(`input_03_job_groups_430.csv`; 35% 가중)를 결합해 곱한 **모형 추정치**입니다.
   - `growth_outlook`(`매우 높음`/`높음`/`보통`/`완만`)은 공식 전망 통계가 아닌 산업군 프로필 템플릿 값입니다.

---

## 4. 분석용 데이터 파일 목록 (레포지토리 실제 파일명)

### 4.1 웹 서버(`services/`) 및 RAG 인덱서가 직접 읽는 표준 파일
- `data/oecd_plus_macro.csv` (43행): 43개국 청년 고용률·실업률, 전 연령 명목·PPP 연봉, 기준 연령(`youth_age_range`), 연도(`data_year`), 출처 문구
- `data/country_jobs_macro.csv` (430행): 43개국 × 10대 직무군 청년 취업 비중, 추정 명목·PPP 연봉, 전망
- `data/country_jobs_detail.csv` (344행): 주요 17개국 세부 직무 코드·직무명·연봉(미국 BLS 중위연봉 / 타 16개국 추정)·추정 신입 초봉·채용 설명
- `vector_db/embeddings.npz` & `vector_db/documents.json` (120개 청크): AI 챗봇 공식통계 RAG용 로컬 벡터 인덱스
- `static/geo/world.json`: Apache ECharts 5 세계 지도 렌더링용 로컬 GeoJSON

### 4.2 `services/stats_engine.py` 및 `scripts/etl_replace_real_data.py` 참조 원천 파일 (`data/raw/`)
- `data/raw/OECD_청년고용_국가별_2022-2025_청년임금반영.csv`: OECD 38개국 15~29세·15~24세 고용·실업률 및 청년(15~24세) 월임금·출처
- `data/raw/ILO_청년15-24세_연간평균임금_국가별_2022-2025.csv`: 비OECD 포함 청년(15~24세) 연·월평균 PPP 임금
- `data/raw/Eurostat_30세미만_직종별_연평균임금_2022.csv`: 유럽 25개 OECD 회원국 30세 미만 ISCO 대분류별 연평균 총임금(2022)
- `data/raw/직종_연령계층별_임금계층_총액__성별_근로자수_및_근로시간_20261203222146.csv`: 한국 고용형태별노동실태조사(2025, 만 15~29세 상용 5인 이상)
- `data/raw/일본_eStat_국세조사_15_24세_직업중분류_통합본.xlsx`: 2020년 일본 국세조사 제20-1표(`sid=0003464372`) 15~24세 직업중분류
- `data/raw/인도네시아_주별_직종별_월평균임금_2025_한글.csv`: 인도네시아 BPS Sakernas 2025년 2월·8월 주별·직종별 루피아 월임금
- `data/raw/최종_SDG_0851_임금데이터_한글제목_USD_.csv`: UN SDG 8.5.1 직종별 평균 시급(26개국)
- `data/raw/ilostat_POP_XWAP_SEX_AGE_NB_A.csv`, `ilostat_EAP_TEAP_SEX_AGE_NB_A.csv`, `ilostat_UNE_TUNE_SEX_AGE_NB_A.csv`: 비OECD 4개국 15~29세 고용·실업률 산출용 ILOSTAT 5세 구간 원표
- `data/raw/01_43countries_youth_macro_verified_summary.csv` ~ `04_43countries_10jobgroups_youth_emp_unemp_compatible.csv`, `input_01_countries_macro.csv`, `input_03_job_groups_430.csv`: 전처리 중간·초기 입력 테이블

---

## 5. 데이터 한계

1. **연령 기준이 섞여 있음**:
   - 국가 청년 고용·실업률: `만 15~29세`(38개국), `만 16~29세`(스페인·영국·미국·아이슬란드), `만 16~24세`(중국)
   - 청년 임금 및 직무 비중: `만 15~24세`(청년 월평균 임금 및 대다수 직무군 비중), `만 24세 미만`(이스라엘 Paylab), `만 30세 미만`(유럽 Eurostat 직종 연봉)
   - 국가 평균 연봉·직무군 연봉·세부 직무 연봉: `전 연령` 기준
2. **조사 연도가 섞여 있음**:
   - 거시 청년 고용·실업률: `2025년`(OECD 38개국, UAE, 싱가포르), `2024년`(중국, 인도네시아, 베트남)
   - 임금·직무 자료: 청년 임금 `2022~2025년 중 최신`, 유럽 직종 임금 `2022년`, 미국 세부 직무 중위 연봉 `2023년 5월`, 일본 직무 비중 `2020년`
3. **청년 임금 출처와 통계량이 나라마다 다름**:
   - ILOSTAT·한국(상용 5인 이상)·일본(일반+단시간 합산)·뉴질랜드는 평균값이나, **호주만 중위임금**(ABS 주당 중위임금 월 환산)이며, **이스라엘은 민간 설문조사(Paylab)** 값입니다.
4. **이질적 지표 교차 비교**:
   - 하단 점 그래프(산점도)는 세로축 **청년 고용률**과 가로축 **전 연령 평균 연봉**을 함께 비교합니다.
5. **추정·가공 값 안내**:
   - **국가별 전 연령 명목·PPP 평균 연봉 (`oecd_plus_macro.csv`의 `avg_wage_nominal_usd`, `avg_wage_ppp_usd`)**: 초기 입력 테이블(`data/raw/input_01_countries_macro.csv`) 수록치이며, OECD 공식 *Average annual wages*와 기준이 다릅니다(예: 한국 앱 `$49,900` vs OECD 2025년 `$61,259`).
   - **10대 직무군 평균 연봉 (`avg_wage_usd`, `avg_wage_ppp_usd`) 및 전망 (`growth_outlook`)**: 국가 전 연령 평균 연봉에 직종 배수를 곱한 모형 추정치이며, 전망 등급과 한국·중국·뉴질랜드의 대분류→10대 직무군 세부 배분 가중치는 자체 설정 기준입니다.
   - **세부 직무 신입 초봉 전체 (`entry_wage_usd`, 17개국 344개 전 행)** 및 **미국을 제외한 16개국(`KOR, DEU, JPN, SGP, AUS, CAN, CHE, FRA, GBR, IRL, NLD, SWE, ARE, CHN, VNM, IDN`)의 세부 직무 달러 연봉 (`avg_wage_usd`)**: 모형·템플릿 기반 추정치입니다(인도네시아 카드도 `note`의 루피아 월급만 BPS 표 값이고 달러 연봉·초봉은 추정치).

---

## 6. 로컬 실행 및 테스트 방법

### macOS 기준 실행 방법 (`zsh`)
macOS에서는 시스템 AirPlay 수신 모드(`ControlCenter`)가 `5000`번 포트를 점유하므로 `app.py` 기본 포트가 `5001`로 설정되어 있습니다.

```zsh
# 1) 가상환경 생성 및 필수 패키지 설치
/opt/homebrew/bin/python3 -m venv .venv
source .venv/bin/activate
pip install -r requirements.txt

# 2) .env 파일 생성 및 API 키 입력 (지도·통계 조회는 키 없이도 동작)
cp -n .env.example .env
open -a TextEdit .env

# 3) 웹 대시보드 서버 실행
python app.py
```
- **브라우저 접속 주소**: http://127.0.0.1:5001 (`PORT=5000 python app.py`로 포트 변경 가능)

### Windows 기준 실행 방법 (`PowerShell`)
```powershell
python -m venv .venv
.\.venv\Scripts\Activate.ps1
pip install -r requirements.txt
Copy-Item .env.example .env
python app.py
```

### 자동 검증 테스트 실행
```zsh
.venv/bin/python -m unittest discover -s tests -v
```
