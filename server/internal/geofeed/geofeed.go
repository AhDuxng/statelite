package geofeed

import (
	"context"
	"crypto/sha256"
	"encoding/csv"
	"fmt"
	"io"
	"net/http"
	"net/netip"
	"strings"
)

type Entry struct {
	Prefix  netip.Prefix
	Country string
	Region  string
	City    string
	Pop     string
}

// Starlink announces nothing wider than /15 and /28 (config/starlink-as14593.txt). A feed that claims more is
// broken, and trusting it would open the test to every network inside that range.
const (
	minBitsV4 = 15
	minBitsV6 = 28
)

func tooWide(p netip.Prefix) bool {
	if p.Addr().Is4() {
		return p.Bits() < minBitsV4
	}
	return p.Bits() < minBitsV6
}

func Parse(feed, pops io.Reader) ([]Entry, error) {
	popByPrefix := map[netip.Prefix]string{}
	if pops != nil {
		rows, err := readRows(pops)
		if err != nil {
			return nil, fmt.Errorf("pops.csv: %w", err)
		}
		for _, row := range rows {
			if len(row) < 2 {
				continue
			}
			p, err := netip.ParsePrefix(strings.TrimSpace(row[0]))
			if err != nil {
				continue
			}
			popByPrefix[p.Masked()] = strings.TrimSpace(row[1])
		}
	}
	rows, err := readRows(feed)
	if err != nil {
		return nil, fmt.Errorf("feed.csv: %w", err)
	}
	entries := make([]Entry, 0, len(rows))
	for _, row := range rows {
		if len(row) < 2 {
			continue
		}
		p, err := netip.ParsePrefix(strings.TrimSpace(row[0]))
		if err != nil {
			continue
		}
		if tooWide(p) || !p.Addr().IsGlobalUnicast() || p.Addr().IsPrivate() {
			return nil, fmt.Errorf("feed.csv: refusing the whole feed, prefix %s cannot be a Starlink customer range", p)
		}
		e := Entry{Prefix: p.Masked(), Country: strings.ToUpper(strings.TrimSpace(row[1]))}
		if len(row) > 2 {
			e.Region = strings.TrimSpace(row[2])
		}
		if len(row) > 3 {
			e.City = strings.TrimSpace(row[3])
		}
		e.Pop = popByPrefix[e.Prefix]
		entries = append(entries, e)
	}
	if len(entries) == 0 {
		return nil, fmt.Errorf("feed.csv has no prefixes")
	}
	return entries, nil
}

func readRows(r io.Reader) ([][]string, error) {
	reader := csv.NewReader(r)
	reader.FieldsPerRecord = -1
	reader.Comment = '#'
	return reader.ReadAll()
}

type Download struct {
	Feed       []byte
	Pops       []byte
	FeedSHA256 [32]byte
	PopsSHA256 [32]byte
}

func Fetch(ctx context.Context, client *http.Client, feedURL, popsURL string) (*Download, error) {
	feed, err := get(ctx, client, feedURL)
	if err != nil {
		return nil, err
	}
	pops, err := get(ctx, client, popsURL)
	if err != nil {
		return nil, err
	}
	return NewDownload(feed, pops), nil
}

func NewDownload(feed, pops []byte) *Download {
	return &Download{Feed: feed, Pops: pops, FeedSHA256: sha256.Sum256(feed), PopsSHA256: sha256.Sum256(pops)}
}

func get(ctx context.Context, client *http.Client, url string) ([]byte, error) {
	req, err := http.NewRequestWithContext(ctx, http.MethodGet, url, nil)
	if err != nil {
		return nil, fmt.Errorf("request %s: %w", url, err)
	}
	req.Header.Set("User-Agent", "statelite-geofeed/1")
	resp, err := client.Do(req)
	if err != nil {
		return nil, fmt.Errorf("get %s: %w", url, err)
	}
	defer resp.Body.Close()
	if resp.StatusCode != http.StatusOK {
		return nil, fmt.Errorf("get %s: status %d", url, resp.StatusCode)
	}
	body, err := io.ReadAll(io.LimitReader(resp.Body, 32<<20))
	if err != nil {
		return nil, fmt.Errorf("read %s: %w", url, err)
	}
	return body, nil
}
