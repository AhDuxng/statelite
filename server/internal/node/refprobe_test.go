package node

import (
	"context"
	"encoding/json"
	"errors"
	"io"
	"log/slog"
	"net"
	"net/http"
	"net/http/httptest"
	"testing"
	"time"

	"github.com/statelite/statelite/server/internal/protocol"
)

func TestProbeRefCountsLossAndMedian(t *testing.T) {
	delays := []time.Duration{10 * time.Millisecond, 0, 30 * time.Millisecond, 20 * time.Millisecond}
	i := 0
	dial := func(ctx context.Context, _ string) error {
		d := delays[i]
		i++
		if d == 0 {
			return errors.New("refused")
		}
		time.Sleep(d)
		return nil
	}
	r := ProbeRef(context.Background(), RefTarget{ID: "hn1", Addr: "x:1"}, RefProbeConfig{Count: 4, Timeout: time.Second}, dial)
	if r.Target != "hn1" || r.Sent != 4 || r.Received != 3 {
		t.Fatalf("got %+v", r)
	}
	if *r.RttMinMs < 10 || *r.RttMinMs > 15 || *r.RttMedianMs < 20 || *r.RttMedianMs > 25 {
		t.Fatalf("rtt min %.1f median %.1f", *r.RttMinMs, *r.RttMedianMs)
	}
}

func TestProbeRefTimeoutIsLoss(t *testing.T) {
	dial := func(ctx context.Context, _ string) error {
		<-ctx.Done()
		return ctx.Err()
	}
	r := ProbeRef(context.Background(), RefTarget{ID: "a", Addr: "x:1"}, RefProbeConfig{Count: 2, Timeout: 20 * time.Millisecond}, dial)
	if r.Sent != 2 || r.Received != 0 || r.RttMinMs != nil || r.RttMedianMs != nil {
		t.Fatalf("got %+v", r)
	}
}

func TestProbeRefsOverTCP(t *testing.T) {
	ln, err := net.Listen("tcp", "127.0.0.1:0")
	if err != nil {
		t.Fatal(err)
	}
	defer ln.Close()
	go func() {
		for {
			c, err := ln.Accept()
			if err != nil {
				return
			}
			c.Close()
		}
	}()
	closed, err := net.Listen("tcp", "127.0.0.1:0")
	if err != nil {
		t.Fatal(err)
	}
	closedAddr := closed.Addr().String()
	closed.Close()
	targets := []RefTarget{{ID: "up", Addr: ln.Addr().String()}, {ID: "down", Addr: closedAddr}}
	rs := ProbeRefs(context.Background(), targets, RefProbeConfig{Count: 3, Gap: time.Millisecond, Timeout: 500 * time.Millisecond}, tcpDial)
	if len(rs) != 2 || rs[0].Received != 3 || rs[1].Received != 0 || rs[1].Sent != 3 {
		t.Fatalf("got %+v", rs)
	}
}

func TestHeartbeatSendsRefsAndReadsTargets(t *testing.T) {
	var got heartbeat
	central := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		if r.URL.Path != "/internal/v1/nodes/sg1/heartbeat" || r.Header.Get("Authorization") != "Bearer k" {
			w.WriteHeader(http.StatusUnauthorized)
			return
		}
		_ = json.NewDecoder(r.Body).Decode(&got)
		w.Header().Set("Content-Type", "application/json")
		_, _ = w.Write([]byte(`{"refTargets":[{"id":"hn1","addr":"hn1.example:8443"}]}`))
	}))
	defer central.Close()
	spool, _ := NewSpool(t.TempDir())
	if _, err := spool.Write("abc", []any{protocol.Header{Type: "header", Sid: "abc"}}); err != nil {
		t.Fatal(err)
	}
	u := NewUploader(UploaderConfig{NodeID: "sg1", CentralURL: central.URL, APIKey: "k"}, spool, central.Client(), slog.New(slog.NewTextHandler(io.Discard, nil)))
	ms := 12.5
	age, ok := spool.OldestAge(dirPending, time.Now().Add(time.Minute))
	if !ok || age < 59*time.Second {
		t.Fatalf("oldest pending age %v %v", age, ok)
	}
	reply, err := u.sendHeartbeat(context.Background(), heartbeat{Version: "v", Refs: []RefResult{{Target: "hn1", Sent: 5, Received: 5, RttMinMs: &ms, RttMedianMs: &ms}}})
	if err != nil {
		t.Fatal(err)
	}
	if len(reply.RefTargets) != 1 || reply.RefTargets[0] != (RefTarget{ID: "hn1", Addr: "hn1.example:8443"}) {
		t.Fatalf("reply %+v", reply)
	}
	if len(got.Refs) != 1 || got.Refs[0].Target != "hn1" || *got.Refs[0].RttMedianMs != 12.5 {
		t.Fatalf("sent %+v", got)
	}
	if _, ok := spool.OldestAge(dirFailed, time.Now()); ok {
		t.Fatal("empty failed dir has no oldest file")
	}
}
