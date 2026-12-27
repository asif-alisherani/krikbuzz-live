#!/usr/bin/env bash
# Read-only host inspection; no package installation, resource provisioning, or app changes.
set -u
failed=0
check(){ local label=$1; shift; if "$@" >/dev/null 2>&1; then echo "PASS $label"; else echo "FAIL $label"; failed=1; fi; }
echo 'Read-only host preflight (host suitability and spend are not determined by this script).'
if [[ -r /etc/os-release ]]; then . /etc/os-release; echo "OS: ${PRETTY_NAME:-unknown}"; [[ ${ID:-} == ubuntu && ${VERSION_ID:-} == 24.04 ]] && echo 'PASS Ubuntu 24.04' || { echo 'FAIL Ubuntu 24.04'; failed=1; }; else echo 'FAIL OS identification'; failed=1; fi
check 'Docker CLI' command -v docker
check 'Docker Compose plugin' docker compose version
check 'Docker daemon' docker info
check 'Nginx' nginx -v
check 'systemd Docker service enabled' systemctl is-enabled docker
check 'systemd Docker service active' systemctl is-active docker
check 'systemd Nginx service enabled' systemctl is-enabled nginx
check 'systemd Nginx service active' systemctl is-active nginx
check 'PostgreSQL client tools' command -v pg_dump
check 'age encryption' command -v age
check 'curl' command -v curl
printf 'CPU: '; nproc 2>/dev/null || true
printf 'Memory summary: '; awk '/MemTotal:/ {print $2 " kB"}' /proc/meminfo 2>/dev/null || true
df -h / | tail -n 1 || true
if command -v timedatectl >/dev/null; then timedatectl show -p NTPSynchronized --value 2>/dev/null || true; fi
echo 'Confirm VM credits, Azure quotas, actual disk/IOPS, firewall, backups, billing and independent TLS validation separately.'
exit "$failed"
