package main

import (
	"bufio"
	"bytes"
	"context"
	"crypto/tls"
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

	"github.com/statelite/statelite/server/internal/client"
	"github.com/statelite/statelite/server/internal/compute"
	"github.com/statelite/statelite/server/internal/config"
	"github.com/statelite/statelite/server/internal/protocol"
	"github.com/statelite/statelite/server/internal/token"
)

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
