from pathlib import Path
import sys
# PostgreSQL may log "authorized" before enforcing the role limit.
events = Path(sys.argv[1]).read_text().split('PILOT_INSTALL_CHECK',1)[0].splitlines()
failed = {line.split()[0] for line in events if 'FATAL:' in line and 'too many connections for role "fixture_runtime"' in line}
opened, active = set(), set()
peak = 0
for line in events:
    if 'user=fixture_runtime ' not in line:
        continue
    sid = line.split()[0]
    if sid in failed:
        continue
    if 'connection authorized:' in line:
        opened.add(sid)
        active.add(sid)
        peak = max(peak,len(active))
    if 'disconnection: session time:' in line:
        active.discard(sid)
print('DIRECT_BACKENDS', 'peak',peak,'opened',len(opened),'failed',len(failed),'remaining',len(active))
assert peak == 2 and not active and len(failed)>=4 and len(opened | failed)==9
print('NO_RETRIES_PASS')
