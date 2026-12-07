package node

import (
	"context"
	"crypto/tls"
	"io"
	"log/slog"
	"net"
	"net/http"
	"net/http/httptest"
	"os"
	"path/filepath"
	"sync/atomic"
	"testing"
	"time"

	"github.com/statelite/statelite/server/internal/client"
	"github.com/statelite/statelite/server/internal/protocol"
	"github.com/statelite/statelite/server/internal/token"
)

func testParams() protocol.Params {
	p := protocol.DefaultParams()
	p.IdleProbeCount = 10
	p.DlStreams, p.UlStreams = 3, 3
	p.DlDurationMs, p.UlDurationMs = 1500, 1500
	p.GapMs = 200
	p.ConnectTimeoutMs = 2000
	return p
}

func TestFullSessionSpooledAndUploaded(t *testing.T) {
	logger := slog.New(slog.NewTextHandler(io.Discard, nil))
	privB64, pubB64, _ := token.GenerateKeys()
	priv, _ := token.ParsePrivateKey(privB64)
	pub, _ := token.ParsePublicKey(pubB64)

	var attempts atomic.Int32
	received := make(chan []byte, 1)
	central := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		if r.Method != http.MethodPut {
			w.WriteHeader(http.StatusNoContent)
			return
		}
		if attempts.Add(1) == 1 {
			w.WriteHeader(http.StatusServiceUnavailable)
			return
		}
		body, _ := io.ReadAll(r.Body)
		received <- body
		w.WriteHeader(http.StatusCreated)
	}))
	defer central.Close()

	spoolDir := t.TempDir()
	spool, err := NewSpool(spoolDir)
	if err != nil {
		t.Fatal(err)
	}
	uploader := NewUploader(UploaderConfig{NodeID: "hn1", CentralURL: central.URL, APIKey: "k", BackoffMax: time.Second, Retention: time.Hour}, spool, central.Client(), logger)
	srv, err := NewServer(Config{NodeID: "hn1", Version: "test", AppOrigin: "https://app.example", CcAlgo: "cubic", MaxSessions: 2, CheckClientIP: true, MediaDir: t.TempDir(), MsgSizeMax: 1 << 20}, token.NewVerifier(pub, "hn1"), spool, uploader, logger)
	if err != nil {
		t.Fatal(err)
	}
	tlsConfig, _ := SelfSignedTLSConfig([]string{"127.0.0.1"})
	ln, err := net.Listen("tcp", "127.0.0.1:0")
	if err != nil {
		t.Fatal(err)
	}
	ctx, cancel := context.WithCancel(context.Background())
	defer cancel()
	go func() { _ = srv.Serve(ctx, ln, tlsConfig) }()
	go uploader.Run(ctx)

	signer := token.NewSigner(priv, 120*time.Second)
	raw, _ := signer.Sign(token.Claims{Sid: "11111111-1111-4111-8111-111111111111", Nid: "hn1", Cip: "127.0.0.1/32", Net: "test", Mode: protocol.ModeSpeed, Prm: testParams()}, time.Now())
	wsBase := "wss://" + ln.Addr().String()

	assertNoH2(t, ln.Addr().String())

	runCtx, runCancel := context.WithTimeout(ctx, 30*time.Second)
	defer runCancel()
	summary, err := client.Run(runCtx, client.Options{WSBase: wsBase, Token: raw, Origin: "https://app.example", Insecure: true})
	if err != nil {
		t.Fatalf("run: %v", err)
	}
	if summary.EndReason != "complete" {
		t.Fatalf("end reason %q", summary.EndReason)
	}
	want := []string{"idle", "download", "upload"}
	if len(summary.Phases) != len(want) {
		t.Fatalf("phases %v", summary.Phases)
	}
	if summary.DlBytes == 0 || summary.UlBytes == 0 || summary.ProbesSeen < 10 {
		t.Fatalf("summary %+v", summary)
	}

	if _, err := client.Run(runCtx, client.Options{WSBase: wsBase, Token: raw, Origin: "https://app.example", Insecure: true}); err == nil {
		t.Fatal("reused token accepted")
	}

	var body []byte
	select {
	case body = <-received:
	case <-time.After(10 * time.Second):
		t.Fatal("spool never uploaded")
	}
	sp, err := protocol.DecodeSpool(body)
	if err != nil {
		t.Fatal(err)
	}
	if sp.Header.Sid == "" || sp.Header.Mode != "speed" || sp.End == nil || sp.End.Reason != "complete" {
		t.Fatalf("header/end %+v %+v", sp.Header, sp.End)
	}
	if len(sp.Phases) != 3 || len(sp.Conns) != 6 {
		t.Fatalf("phases=%d conns=%d", len(sp.Phases), len(sp.Conns))
	}
	idle := 0
	for _, p := range sp.Probes {
		if p.Phase == "idle" {
			idle++
		}
	}
	if idle != 10 {
		t.Fatalf("idle probes %d", idle)
	}
	time.Sleep(200 * time.Millisecond)
	if n, _ := filepath.Glob(filepath.Join(spoolDir, "acked", "*.slr")); len(n) != 1 {
		t.Fatalf("acked files %v", n)
	}
	if attempts.Load() < 2 {
		t.Fatal("expected a retry after 503")
	}
}

func assertNoH2(t *testing.T, addr string) {
	t.Helper()
	conn, err := tls.Dial("tcp", addr, &tls.Config{InsecureSkipVerify: true, NextProtos: []string{"h2", "http/1.1"}}) //nolint:gosec
	if err != nil {
		t.Fatal(err)
	}
	defer conn.Close()
	if p := conn.ConnectionState().NegotiatedProtocol; p == "h2" {
		t.Fatalf("node negotiated %q", p)
	}
}

func TestSpoolFailedOn409(t *testing.T) {
	logger := slog.New(slog.NewTextHandler(io.Discard, nil))
	central := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, _ *http.Request) { w.WriteHeader(http.StatusConflict) }))
	defer central.Close()
	dir := t.TempDir()
	spool, _ := NewSpool(dir)
	if _, err := spool.Write("abc", []any{protocol.Header{Type: "header", Sid: "abc"}}); err != nil {
		t.Fatal(err)
	}
	u := NewUploader(UploaderConfig{NodeID: "hn1", CentralURL: central.URL, BackoffMax: time.Second}, spool, central.Client(), logger)
	u.Flush(context.Background())
	if _, err := os.Stat(filepath.Join(dir, "failed", "abc.slr")); err != nil {
		t.Fatal("expected failed/abc.slr")
	}
}
