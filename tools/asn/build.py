#!/usr/bin/env python3
"""Regenerate config/starlink-as14593.txt: the IPv4 and IPv6 prefixes registered with origin AS14593
in the IRR (RADB mirror of APNIC, ARIN, RIPE, LACNIC, AFRINIC), collapsed. The node uses it to tell
which traceroute hops are inside Starlink's network (docs/05 section 8.2). Run by hand; no runtime fetch."""
import ipaddress
import pathlib
import subprocess
import sys

out = pathlib.Path(__file__).resolve().parents[2] / "config" / "starlink-as14593.txt"
raw = subprocess.run(["whois", "-h", "whois.radb.net", "--", "-i origin AS14593"], capture_output=True, text=True, check=True).stdout
nets = []
for line in raw.splitlines():
    key, _, value = line.partition(":")
    if key in ("route", "route6"):
        nets.append(ipaddress.ip_network(value.strip(), strict=False))
if not nets:
    sys.exit("no route objects returned")
v4 = ipaddress.collapse_addresses(n for n in nets if n.version == 4)
v6 = ipaddress.collapse_addresses(n for n in nets if n.version == 6)
lines = [str(n) for n in v4] + [str(n) for n in v6]
out.write_text("# origin AS14593 route objects from whois.radb.net, collapsed; regenerate with tools/asn/build.py\n" + "\n".join(lines) + "\n")
print(f"{out}: {len(lines)} prefixes")
