package main

import (
	"bufio"
	"bytes"
	"context"
	"crypto/rand"
	"crypto/tls"
	"encoding/base64"
	"encoding/json"
	"errors"
	"flag"
	"fmt"
	"net/http"
	"net/http/cookiejar"
	"os"
	"strings"
	"time"

	"github.com/google/uuid"
	"github.com/jackc/pgx/v5"
	"github.com/riverqueue/river"
	"github.com/riverqueue/river/riverdriver/riverpgxv5"

	"github.com/statelite/statelite/server/internal/client"
	"github.com/statelite/statelite/server/internal/compute"
	"github.com/statelite/statelite/server/internal/config"
	"github.com/statelite/statelite/server/internal/geofeed"
	"github.com/statelite/statelite/server/internal/jobs"
	"github.com/statelite/statelite/server/internal/protocol"
	"github.com/statelite/statelite/server/internal/stats"
	"github.com/statelite/statelite/server/internal/store"
	"github.com/statelite/statelite/server/internal/token"
)

const usage = `stlctl <command>

  migrate up|down
  keys gen
  node add --id ID --name NAME --host HOST [--city C] [--region VN] [--lat X --lon Y] [--max-sessions 2]
  device merge --into ID FROM_ID...   one measuring machine = one device; run aggregate after
  province import FILE.geojson
  geo import-countries FILE.geojson
  geo export-countries OUT.geojson
  geofeed import --feed feed.csv --pops pops.csv
  aggregate
  recompute [--calc-version N]
  status                       nodes, open alerts, reference paths of the last hour
  spool dump FILE.slr [--records]
  run --api https://APP_DOMAIN [--mode speed] [--node ID] [--insecure]
  run --ws wss://NODE --token T --origin ORIGIN [--insecure]
  token mint --node ID [--mode speed] [--params FILE] [--dl-streams N] [--ul-streams N]   (SESSION_SIGNING_KEY)
`

// Island boxes: Vietnam-viewpoint land inside these envelopes is merged into the province that administers it.
var islandBoxes = []struct {
	province                 string
	west, south, east, north float64
}{
	{"48", 111.0, 15.5, 113.0, 17.5},
	{"56", 111.0, 6.0, 117.0, 12.0},
}

func main() {
	if len(os.Args) < 2 {
		fmt.Fprint(os.Stderr, usage)
		os.Exit(2)
	}
	if err := run(context.Background(), os.Args[1], os.Args[2:]); err != nil {
		fmt.Fprintln(os.Stderr, "error:", err)
		os.Exit(1)
	}
}

func sub(args []string) (string, []string) {
	if len(args) == 0 {
		return "", nil
	}
	return args[0], args[1:]
}

func run(ctx context.Context, cmd string, args []string) error {
	switch cmd {
	case "keys":
		if c, _ := sub(args); c != "gen" {
			return errors.New("usage: keys gen")
		}
		priv, pub, err := token.GenerateKeys()
		if err != nil {
			return err
		}
		fmt.Printf("SESSION_SIGNING_KEY=%s\nSESSION_VERIFY_KEY=%s\n", priv, pub)
		return nil
	case "run":
		return runSession(ctx, args)
	case "token":
		c, rest := sub(args)
		if c != "mint" {
			return errors.New("usage: token mint --node ID ...")
		}
		return mintToken(rest)
	case "spool":
		c, rest := sub(args)
		if c != "dump" || len(rest) < 1 || len(rest) > 2 || (len(rest) == 2 && rest[1] != "--records") {
			return errors.New("usage: spool dump FILE.slr [--records]")
		}
		return spoolDump(rest[0], len(rest) == 2)
	}

	dsn := os.Getenv("DATABASE_URL")
	if dsn == "" {
		return errors.New("DATABASE_URL is required")
	}
	pool, err := store.Open(ctx, dsn, 4)
	if err != nil {
		return err
	}
	defer pool.Close()
	st := store.New(pool)

	switch cmd {
	case "migrate":
		dir, _ := sub(args)
		if err := store.Migrate(ctx, pool, dir); err != nil {
			return err
		}
		fmt.Println("migrate", dir, "ok")
		return nil
	case "node":
		c, rest := sub(args)
		if c != "add" {
			return errors.New("usage: node add ...")
		}
		return nodeAdd(ctx, st, rest)
	case "device":
		c, rest := sub(args)
		if c != "merge" || len(rest) < 3 || rest[0] != "--into" {
			return errors.New("usage: device merge --into ID FROM_ID...")
		}
		root, moved, err := st.MergeDevices(ctx, rest[1], rest[2:])
		if err != nil {
			return err
		}
		fmt.Printf("merged %d devices into %s, moved %d sessions\n", len(rest)-2, root, moved)
		return nil
	case "province":
		c, rest := sub(args)
		if c != "import" || len(rest) != 1 {
			return errors.New("usage: province import FILE.geojson")
		}
		return provinceImport(ctx, st, rest[0])
	case "geo":
		c, rest := sub(args)
		switch {
		case c == "import-countries" && len(rest) == 1:
			return countriesImport(ctx, st, rest[0])
		case c == "export-countries" && len(rest) == 1:
			return countriesExport(ctx, st, rest[0])
		}
		return errors.New("usage: geo import-countries FILE | geo export-countries OUT")
	case "geofeed":
		return geofeedImport(ctx, st, args)
	case "aggregate":
		return insertJob(ctx, pool, jobs.AggregateArgs{})
	case "status":
		return status(ctx, st)
	case "recompute":
		fs := flag.NewFlagSet("recompute", flag.ContinueOnError)
		calc := fs.Int("calc-version", protocol.CalcVersion, "recompute sessions whose result is older than this calc version")
		if err := fs.Parse(args); err != nil {
			return err
		}
		ids, err := st.SessionIDsForRecompute(ctx, *calc)
		if err != nil {
			return err
		}
		for _, id := range ids {
			if err := insertJob(ctx, pool, jobs.ComputeResultArgs{SessionID: id}); err != nil {
				return err
			}
		}
		fmt.Printf("queued %d sessions\n", len(ids))
		return nil
	}
	fmt.Fprint(os.Stderr, usage)
	return fmt.Errorf("unknown command %q", cmd)
}

func status(ctx context.Context, st *store.Store) error {
	now := time.Now()
	nodes, err := st.NodeHealth(ctx)
	if err != nil {
		return err
	}
	fmt.Println("NODES")
	for _, n := range nodes {
		seen := "never"
		if n.LastSeenAt != nil {
			seen = now.Sub(*n.LastSeenAt).Round(time.Second).String() + " ago"
		}
		fmt.Printf("  %-8s enabled=%-5v seen=%-12s %s\n", n.ID, n.Enabled, seen, n.LastHeartbeat)
	}
	alerts, err := st.OpenAlerts(ctx)
	if err != nil {
		return err
	}
	fmt.Println("OPEN ALERTS")
	for _, a := range alerts {
		fmt.Printf("  %-16s %-16s since %s %s\n", a.Kind, a.Subject, a.OpenedAt.Local().Format(time.DateTime), a.Detail)
	}
	samples, err := st.RefSamplesSince(ctx, now.Add(-time.Hour))
	if err != nil {
		return err
	}
	type path struct{ node, target string }
	byPath := map[path][]store.RefSample{}
	var order []path
	for _, r := range samples {
		k := path{r.NodeID, r.Target}
		if _, ok := byPath[k]; !ok {
			order = append(order, k)
		}
		byPath[k] = append(byPath[k], r)
	}
	fmt.Println("REFERENCE PATHS (last hour: rounds, round-trip loss, median of round medians, lowest min)")
	for _, k := range order {
		rows := byPath[k]
		sent, received := 0, 0
		var medians, mins []float64
		for _, r := range rows {
			sent += r.Sent
			received += r.Received
			if r.RttMedianMs != nil {
				medians = append(medians, *r.RttMedianMs)
				mins = append(mins, *r.RttMinMs)
			}
		}
		line := fmt.Sprintf("  %s -> %-12s rounds=%-4d loss=%5.1f%%", k.node, k.target, len(rows), 100*float64(sent-received)/float64(sent))
		if len(medians) > 0 {
			line += fmt.Sprintf(" rtt=%.1f ms min=%.1f ms", stats.Median(medians), stats.Min(mins))
		}
		fmt.Println(line)
	}
	return nil
}

func insertJob(ctx context.Context, pool interface {
	Begin(context.Context) (pgx.Tx, error)
}, args river.JobArgs) error {
	client, err := river.NewClient[pgx.Tx](riverpgxv5.New(nil), &river.Config{})
	if err != nil {
		return err
	}
	tx, err := pool.Begin(ctx)
	if err != nil {
		return err
	}
	defer tx.Rollback(ctx) //nolint:errcheck
	if _, err := client.InsertTx(ctx, tx, args, nil); err != nil {
		return fmt.Errorf("insert job: %w", err)
	}
	return tx.Commit(ctx)
}

func nodeAdd(ctx context.Context, st *store.Store, args []string) error {
	fs := flag.NewFlagSet("node add", flag.ContinueOnError)
	id := fs.String("id", "", "node id")
	name := fs.String("name", "", "display name")
	host := fs.String("host", "", "public host[:port]")
	city := fs.String("city", "", "city")
	region := fs.String("region", "VN", "region code")
	lat := fs.Float64("lat", 0, "latitude")
	lon := fs.Float64("lon", 0, "longitude")
	maxSessions := fs.Int("max-sessions", 2, "max concurrent sessions")
	if err := fs.Parse(args); err != nil {
		return err
	}
	if *id == "" || *host == "" {
		return errors.New("--id and --host are required")
	}
	if *name == "" {
		*name = *id
	}
	secret := make([]byte, 32)
	if _, err := rand.Read(secret); err != nil {
		return err
	}
	key := base64.RawURLEncoding.EncodeToString(secret)
	n := store.Node{ID: *id, Name: *name, Region: *region, PublicHost: *host, MaxSessions: *maxSessions, Enabled: true}
	if *city != "" {
		n.City = city
	}
	if *lat != 0 || *lon != 0 {
		n.Lat, n.Lon = lat, lon
	}
	if err := st.UpsertNode(ctx, n, store.HashSecret([]byte(key))); err != nil {
		return fmt.Errorf("upsert node: %w", err)
	}
	fmt.Printf("NODE_ID=%s\nNODE_API_KEY=%s\n", *id, key)
	return nil
}

type featureCollection struct {
	Features []struct {
		Properties map[string]any  `json:"properties"`
		Geometry   json.RawMessage `json:"geometry"`
	} `json:"features"`
}

func readFeatures(path string) (*featureCollection, error) {
	b, err := os.ReadFile(path)
	if err != nil {
		return nil, err
	}
	var fc featureCollection
	if err := json.Unmarshal(b, &fc); err != nil {
		return nil, fmt.Errorf("parse %s: %w", path, err)
	}
	return &fc, nil
}

func prop(p map[string]any, key string) string {
	if v, ok := p[key].(string); ok {
		return strings.TrimSpace(v)
	}
	return ""
}

func provinceImport(ctx context.Context, st *store.Store, path string) error {
	fc, err := readFeatures(path)
	if err != nil {
		return err
	}
	for _, f := range fc.Features {
		p := f.Properties
		if err := st.ImportProvince(ctx, prop(p, "code"), prop(p, "nameVi"), prop(p, "nameEn"), prop(p, "slug"), f.Geometry, prop(p, "source")); err != nil {
			return fmt.Errorf("province %s: %w", prop(p, "code"), err)
		}
	}
	fmt.Printf("imported %d provinces\n", len(fc.Features))
	return mergeIslands(ctx, st)
}

func mergeIslands(ctx context.Context, st *store.Store) error {
	for _, b := range islandBoxes {
		if err := st.MergeIslands(ctx, b.province, b.west, b.south, b.east, b.north); err != nil {
			fmt.Fprintln(os.Stderr, "warning:", err)
			continue
		}
		fmt.Printf("merged island land into province %s\n", b.province)
	}
	return nil
}

func countriesImport(ctx context.Context, st *store.Store, path string) error {
	fc, err := readFeatures(path)
	if err != nil {
		return err
	}
	n := 0
	for _, f := range fc.Features {
		p := f.Properties
		iso2 := prop(p, "ISO_A2")
		if iso2 == "" || iso2 == "-99" {
			iso2 = prop(p, "ISO_A2_EH")
		}
		if len(iso2) != 2 || iso2 == "-9" {
			continue
		}
		nameEn := prop(p, "NAME")
		nameVi := prop(p, "NAME_VI")
		if nameVi == "" {
			nameVi = nameEn
		}
		if err := st.ImportCountry(ctx, iso2, nameVi, nameEn, f.Geometry, "Natural Earth 10m admin 0 (VNM viewpoint)"); err != nil {
			return fmt.Errorf("country %s: %w", iso2, err)
		}
		n++
	}
	fmt.Printf("imported %d countries\n", n)
	return mergeIslands(ctx, st)
}

func countriesExport(ctx context.Context, st *store.Store, out string) error {
	shapes, err := st.CountryShapes(ctx, 0.05, true)
	if err != nil {
		return err
	}
	features := make([]map[string]any, 0, len(shapes))
	for _, c := range shapes {
		features = append(features, map[string]any{
			"type": "Feature", "geometry": c.Geometry,
			"properties": map[string]any{"iso2": c.ISO2, "nameVi": c.NameVi, "nameEn": c.NameEn},
		})
	}
	b, err := json.Marshal(map[string]any{"type": "FeatureCollection", "features": features})
	if err != nil {
		return err
	}
	if err := os.WriteFile(out, b, 0o644); err != nil {
		return err
	}
	fmt.Printf("wrote %d countries to %s (%d KB)\n", len(features), out, len(b)/1024)
	return nil
}

func geofeedImport(ctx context.Context, st *store.Store, args []string) error {
	c, rest := sub(args)
	if c != "import" {
		return errors.New("usage: geofeed import --feed FILE --pops FILE")
	}
	fs := flag.NewFlagSet("geofeed import", flag.ContinueOnError)
	feedPath := fs.String("feed", "", "feed.csv")
	popsPath := fs.String("pops", "", "pops.csv")
	if err := fs.Parse(rest); err != nil {
		return err
	}
	feed, err := os.ReadFile(*feedPath)
	if err != nil {
		return err
	}
	pops, err := os.ReadFile(*popsPath)
	if err != nil {
		return err
	}
	dl := geofeed.NewDownload(feed, pops)
	id, created, err := jobs.SaveGeofeed(ctx, st, dl)
	if err != nil {
		return err
	}
	fmt.Printf("geofeed snapshot %d (new=%v)\n", id, created)
	return nil
}

func spoolDump(path string, records bool) error {
	b, err := os.ReadFile(path)
	if err != nil {
		return err
	}
	sp, err := protocol.DecodeSpool(b)
	if err != nil {
		return err
	}
	w := bufio.NewWriter(os.Stdout)
	defer w.Flush()
	enc := json.NewEncoder(w)
	enc.SetIndent("", "  ")
	out := map[string]any{"header": sp.Header, "result": compute.Compute(sp), "dumpedAt": time.Now().UTC()}
	if records {
		out["conns"], out["tcp"], out["probes"], out["phases"] = sp.Conns, sp.TCP, sp.Probes, sp.Phases
		out["udpProbes"], out["udpStatus"], out["udpReport"] = sp.UDPProbes, sp.UDPStatus, sp.UDPReport
		out["hops"], out["pathStatus"] = sp.Hops, sp.PathStatus
	}
	return enc.Encode(out)
}

func runSession(ctx context.Context, args []string) error {
	fs := flag.NewFlagSet("run", flag.ContinueOnError)
	apiBase := fs.String("api", "", "app origin, e.g. https://statelite.example")
	mode := fs.String("mode", protocol.ModeSpeed, "test mode")
	nodeID := fs.String("node", "", "node id (default: API chooses)")
	insecure := fs.Bool("insecure", false, "skip TLS verification (dev self-signed node)")
	udp := fs.Bool("udp", true, "open the UDP probe channel (WebRTC) like the browser does")
	origin := fs.String("origin", "", "Origin header for the node (default: --api)")
	wsBase := fs.String("ws", "", "node WebSocket base; with --token skips the API")
	tok := fs.String("token", "", "session token for --ws")
	if err := fs.Parse(args); err != nil {
		return err
	}
	if *wsBase != "" {
		summary, err := client.Run(ctx, client.Options{WSBase: strings.TrimRight(*wsBase, "/"), Token: *tok, Origin: *origin, Insecure: *insecure, UDP: *udp})
		if err != nil {
			return fmt.Errorf("measure: %w", err)
		}
		fmt.Printf("phases=%v end=%s dlBytes=%d ulBytes=%d probes=%d\n", summary.Phases, summary.EndReason, summary.DlBytes, summary.UlBytes, summary.ProbesSeen)
		return nil
	}
	base := strings.TrimRight(*apiBase, "/")
	if *origin == "" {
		*origin = base
	}
	jar, _ := cookiejar.New(nil)
	httpClient := &http.Client{Jar: jar, Timeout: 30 * time.Second, Transport: &http.Transport{TLSClientConfig: &tls.Config{InsecureSkipVerify: *insecure}}} //nolint:gosec
	body := map[string]any{"mode": *mode, "consentVersion": "1", "engineVersion": "stlctl"}
	if *nodeID != "" {
		body["nodeId"] = *nodeID
	}
	var created struct {
		SessionID string `json:"sessionId"`
		ShareID   string `json:"shareId"`
		Token     string `json:"token"`
		Node      struct {
			ID     string `json:"id"`
			WSBase string `json:"wsBase"`
		} `json:"node"`
	}
	if err := postJSON(ctx, httpClient, base+"/v1/sessions", body, &created); err != nil {
		return err
	}
	fmt.Printf("session %s on node %s (%s)\n", created.SessionID, created.Node.ID, created.Node.WSBase)
	summary, err := client.Run(ctx, client.Options{WSBase: created.Node.WSBase, Token: created.Token, Origin: *origin, Insecure: *insecure, UDP: *udp})
	if err != nil {
		return fmt.Errorf("measure: %w", err)
	}
	fmt.Printf("phases=%v end=%s dlBytes=%d ulBytes=%d probes=%d\n", summary.Phases, summary.EndReason, summary.DlBytes, summary.UlBytes, summary.ProbesSeen)
	deadline := time.Now().Add(90 * time.Second)
	for time.Now().Before(deadline) {
		req, _ := http.NewRequestWithContext(ctx, http.MethodGet, base+"/v1/sessions/"+created.SessionID, nil)
		resp, err := httpClient.Do(req)
		if err != nil {
			return err
		}
		var result map[string]any
		_ = json.NewDecoder(resp.Body).Decode(&result)
		resp.Body.Close()
		if result["status"] == "computed" {
			out, _ := json.MarshalIndent(map[string]any{"status": result["status"], "flags": result["flags"], "metrics": result["metrics"]}, "", "  ")
			fmt.Println(string(out))
			fmt.Printf("share: %s/vi/result/%s\n", base, created.ShareID)
			return nil
		}
		time.Sleep(2 * time.Second)
	}
	return errors.New("result not computed within 90 s")
}

func mintToken(args []string) error {
	fs := flag.NewFlagSet("token mint", flag.ContinueOnError)
	nodeID := fs.String("node", "", "node id")
	mode := fs.String("mode", protocol.ModeSpeed, "test mode")
	paramsFile := fs.String("params", "", "measurement-params.yaml (default: built-in defaults)")
	dlStreams := fs.Int("dl-streams", 0, "override dlStreams")
	ulStreams := fs.Int("ul-streams", 0, "override ulStreams")
	ttl := fs.Duration("ttl", 10*time.Minute, "token lifetime")
	if err := fs.Parse(args); err != nil {
		return err
	}
	if *nodeID == "" || !protocol.ValidMode(*mode) {
		return errors.New("token mint needs --node and a valid --mode")
	}
	key, err := token.ParsePrivateKey(os.Getenv("SESSION_SIGNING_KEY"))
	if err != nil {
		return err
	}
	params := protocol.DefaultParams()
	if *paramsFile != "" {
		if params, err = config.LoadParams(*paramsFile); err != nil {
			return err
		}
	}
	if *dlStreams > 0 {
		params.DlStreams = *dlStreams
	}
	if *ulStreams > 0 {
		params.UlStreams = *ulStreams
	}
	sid := uuid.NewString()
	signed, err := token.NewSigner(key, *ttl).Sign(token.Claims{Sid: sid, Nid: *nodeID, Net: "test", Mode: *mode, Prm: params}, time.Now())
	if err != nil {
		return err
	}
	return json.NewEncoder(os.Stdout).Encode(map[string]any{"sessionId": sid, "token": signed, "mode": *mode, "params": params})
}

func postJSON(ctx context.Context, c *http.Client, url string, body, out any) error {
	b, _ := json.Marshal(body)
	req, err := http.NewRequestWithContext(ctx, http.MethodPost, url, bytes.NewReader(b))
	if err != nil {
		return err
	}
	req.Header.Set("Content-Type", "application/json")
	resp, err := c.Do(req)
	if err != nil {
		return err
	}
	defer resp.Body.Close()
	if resp.StatusCode/100 != 2 {
		var e map[string]any
		_ = json.NewDecoder(resp.Body).Decode(&e)
		return fmt.Errorf("POST %s: %d %v", url, resp.StatusCode, e)
	}
	return json.NewDecoder(resp.Body).Decode(out)
}
