package node

import (
	"context"
	"io"
	"log/slog"
	"net"
	"net/http"
	"net/http/httptest"
	"testing"
	"time"

	"github.com/statelite/statelite/server/internal/client"
	"github.com/statelite/statelite/server/internal/protocol"
	"github.com/statelite/statelite/server/internal/token"
)

func TestUDPProbesEchoedAndReported(t *testing.T) {
	logger := slog.New(slog.NewTextHandler(io.Discard, nil))
	privB64, pubB64, _ := token.GenerateKeys()
	priv, _ := token.ParsePrivateKey(privB64)
	pub, _ := token.ParsePublicKey(pubB64)
	received := make(chan []byte, 1)
	central := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		if r.Method == http.MethodPut {
			body, _ := io.ReadAll(r.Body)
			received <- body
			w.WriteHeader(http.StatusCreated)
			return
		}
		w.WriteHeader(http.StatusNoContent)
	}))
	defer central.Close()
	spool, err := NewSpool(t.TempDir())
	if err != nil {
		t.Fatal(err)
	}
	uploader := NewUploader(UploaderConfig{NodeID: "hn1", CentralURL: central.URL, APIKey: "k", BackoffMax: time.Second, Retention: time.Hour}, spool, central.Client(), logger)
	srv, err := NewServer(Config{NodeID: "hn1", Version: "test", AppOrigin: "https://app.example", CcAlgo: "cubic", MaxSessions: 2, CheckClientIP: true, MediaDir: t.TempDir(), MsgSizeMax: 1 << 20, UDPListen: ":0"}, token.NewVerifier(pub, "hn1"), spool, uploader, logger)
	if err != nil {
		t.Fatal(err)
	}
	defer srv.udp.Close()
	tlsConfig, _ := SelfSignedTLSConfig([]string{"127.0.0.1"})
	ln, err := net.Listen("tcp", "127.0.0.1:0")
	if err != nil {
		t.Fatal(err)
	}
	ctx, cancel := context.WithCancel(context.Background())
	defer cancel()
	go func() { _ = srv.Serve(ctx, ln, tlsConfig) }()
	go uploader.Run(ctx)

	prm := testParams()
	prm.UDPTimeoutMs = 500
	signer := token.NewSigner(priv, 120*time.Second)
	raw, _ := signer.Sign(token.Claims{Sid: "22222222-2222-4222-8222-222222222222", Nid: "hn1", Cip: "127.0.0.1/32", Net: "test", Mode: protocol.ModeSpeed, Prm: prm}, time.Now())
	runCtx, runCancel := context.WithTimeout(ctx, 30*time.Second)
	defer runCancel()
	summary, err := client.Run(runCtx, client.Options{WSBase: "wss://" + ln.Addr().String(), Token: raw, Origin: "https://app.example", Insecure: true, UDP: true})
	if err != nil {
		t.Fatalf("run: %v", err)
	}
	if summary.EndReason != "complete" || summary.UDPReceived == 0 {
		t.Fatalf("summary %+v", summary)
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
	if sp.UDPStatus == nil || sp.UDPStatus.Status != "ok" || sp.UDPReport == nil {
		t.Fatalf("status %+v report %+v", sp.UDPStatus, sp.UDPReport)
	}
	has, ok := protocol.DecodeReceived(sp.UDPReport.Received)
	if !ok {
		t.Fatal("bad report")
	}
	perPhase := map[string]int{}
	echoed, down := 0, 0
	for i, p := range sp.UDPProbes {
		if p.Seq != i+1 {
			t.Fatalf("seq %d at %d", p.Seq, i)
		}
		perPhase[p.Phase]++
		if p.TRecv != nil {
			echoed++
		}
		if has(p.Seq) {
			down++
		}
	}
	// idle lasts 10 × 100 ms and each load phase 1.5 s, at one probe per 5 ms.
	if perPhase["idle"] < 150 || perPhase["download"] < 250 || perPhase["upload"] < 250 {
		t.Fatalf("probes per phase %v", perPhase)
	}
	if total := len(sp.UDPProbes); down < total*9/10 || echoed < total*9/10 {
		t.Fatalf("sent %d, browser got %d, echoed %d", total, down, echoed)
	}
}
