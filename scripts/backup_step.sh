#!/usr/bin/env zsh
# 로컬 단계별 백업·복원 도우미 (맥 macOS 기준)
# 사용법:
#   ./scripts/backup_step.sh save step1 "메모(선택)"
#   ./scripts/backup_step.sh list
#   ./scripts/backup_step.sh restore step1

set -euo pipefail

PROJECT_DIR="$(cd "$(dirname "$0")/.." && pwd)"
BACKUP_ROOT="${PROJECT_DIR}/backups"

cmd="${1:-list}"
step_name="${2:-}"
memo="${3:-}"

mkdir -p "${BACKUP_ROOT}"

case "${cmd}" in
  save)
    if [[ -z "${step_name}" ]]; then
      echo "사용법: ./scripts/backup_step.sh save <백업이름> [메모]"
      exit 1
    fi
    target_dir="${BACKUP_ROOT}/${step_name}"
    target_zip="${BACKUP_ROOT}/${step_name}.zip"
    rm -rf "${target_dir}" "${target_zip}"
    mkdir -p "${target_dir}"

    rsync -a \
      --exclude='.git/' \
      --exclude='.venv/' \
      --exclude='venv/' \
      --exclude='env/' \
      --exclude='__pycache__/' \
      --exclude='.pytest_cache/' \
      --exclude='.DS_Store' \
      --include='.env.example' \
      --exclude='.env' \
      --exclude='.env.*' \
      --exclude='backups/' \
      "${PROJECT_DIR}/" "${target_dir}/"

    {
      echo "backup_name: ${step_name}"
      echo "saved_at: $(date '+%Y-%m-%d %H:%M:%S %z')"
      if [[ -n "${memo}" ]]; then
        echo "memo: ${memo}"
      fi
    } > "${target_dir}/BACKUP_INFO.txt"

    (
      cd "${BACKUP_ROOT}"
      zip -rq "${target_zip}" "${step_name}"
    )

    echo "[백업 완료] 폴더: ${target_dir}"
    echo "[백업 완료] 압축파일: ${target_zip}"
    ;;

  list)
    echo "=== 저장된 백업 목록 (${BACKUP_ROOT}) ==="
    found=0
    for info_file in "${BACKUP_ROOT}"/*/BACKUP_INFO.txt(N); do
      found=1
      echo "----------------------------------------"
      cat "${info_file}"
    done
    if [[ "${found}" -eq 0 ]]; then
      echo "(저장된 백업이 없습니다)"
    fi
    ;;

  restore)
    if [[ -z "${step_name}" ]]; then
      echo "사용법: ./scripts/backup_step.sh restore <백업이름>"
      exit 1
    fi
    source_dir="${BACKUP_ROOT}/${step_name}"
    if [[ ! -d "${source_dir}" ]]; then
      echo "[오류] '${source_dir}' 백업을 찾을 수 없습니다."
      exit 1
    fi

    rsync -a --delete \
      --exclude='.git/' \
      --exclude='.venv/' \
      --exclude='venv/' \
      --exclude='env/' \
      --exclude='__pycache__/' \
      --exclude='.pytest_cache/' \
      --exclude='.DS_Store' \
      --include='.env.example' \
      --exclude='.env' \
      --exclude='.env.*' \
      --exclude='backups/' \
      --exclude='BACKUP_INFO.txt' \
      --exclude='scripts/backup_step.sh' \
      "${source_dir}/" "${PROJECT_DIR}/"

    echo "[복원 완료] '${step_name}' 상태로 프로젝트 파일을 복원했습니다 (.env, .venv, backups 유지)."
    ;;

  *)
    echo "지원 명령어: save | list | restore"
    exit 1
    ;;
esac
