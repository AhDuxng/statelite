package netclass

import (
	"fmt"
	"net/netip"
	"slices"
	"strings"

	"github.com/statelite/statelite/server/internal/protocol"
)

const StarlinkASN = 14593

type Prefix struct {
	Prefix  netip.Prefix
	Country string
	Region  string
	City    string
	Pop     string
}

type Result struct {
	NetLabel string
	Prefix   *Prefix
	ASN      *int
}

type Table struct {
	SnapshotID int64
	prefixes   []Prefix
	allowlist  []netip.Prefix
}

func NewTable(snapshotID int64, prefixes []Prefix, allowlist []netip.Prefix) *Table {
	sorted := slices.Clone(prefixes)
	slices.SortFunc(sorted, func(a, b Prefix) int { return b.Prefix.Bits() - a.Prefix.Bits() })
	return &Table{SnapshotID: snapshotID, prefixes: sorted, allowlist: allowlist}
}

func (t *Table) Lookup(addr netip.Addr) *Prefix {
	addr = addr.Unmap()
	for i := range t.prefixes {
		if t.prefixes[i].Prefix.Contains(addr) {
			return &t.prefixes[i]
		}
	}
	return nil
}

func (t *Table) Classify(addr netip.Addr) (Result, bool) {
	addr = addr.Unmap()
	match := t.Lookup(addr)
	asn := StarlinkASN
	if match != nil {
		label := protocol.NetStarlinkRoaming
		if match.Country == "VN" {
			label = protocol.NetStarlinkVN
		}
		if t.allowed(addr) {
			label = protocol.NetTest
		}
		return Result{NetLabel: label, Prefix: match, ASN: &asn}, true
	}
	if t.allowed(addr) {
		return Result{NetLabel: protocol.NetTest}, true
	}
	return Result{}, false
}

func (t *Table) allowed(addr netip.Addr) bool {
	for _, p := range t.allowlist {
		if p.Contains(addr) {
			return true
		}
	}
	return false
}

func (t *Table) Len() int { return len(t.prefixes) }

func ParseAllowlist(csv string) ([]netip.Prefix, error) {
	var out []netip.Prefix
	for _, item := range strings.Split(csv, ",") {
		item = strings.TrimSpace(item)
		if item == "" {
			continue
		}
		if !strings.Contains(item, "/") {
			addr, err := netip.ParseAddr(item)
			if err != nil {
				return nil, fmt.Errorf("allowlist %q: %w", item, err)
			}
			item = netip.PrefixFrom(addr, addr.BitLen()).String()
		}
		p, err := netip.ParsePrefix(item)
		if err != nil {
			return nil, fmt.Errorf("allowlist %q: %w", item, err)
		}
		out = append(out, p.Masked())
	}
	return out, nil
}

func ClientPrefix(addr netip.Addr) string {
	addr = addr.Unmap()
	bits := 32
	if addr.Is6() {
		bits = 64
	}
	p, _ := addr.Prefix(bits)
	return p.String()
}

func MaskIP(addr netip.Addr) string {
	addr = addr.Unmap()
	if addr.Is4() {
		b := addr.As4()
		return fmt.Sprintf("%d.%d.x.x", b[0], b[1])
	}
	p, _ := addr.Prefix(48)
	return p.String()
}
