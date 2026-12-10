package node

import (
	"testing"
	"time"
)

func TestSampleAllKeepsClosedConnectionCounters(t *testing.T) {
	s := &Session{t0: time.Now()}
	for i, n := range []uint64{1000, 2500} {
		dc := &dataConn{id: i + 1, role: "ul"}
		dc.lastCount.Store(n)
		dc.closed.Store(true)
		s.conns = append(s.conns, dc)
	}
	dl := &dataConn{id: 3, role: "dl"}
	dl.lastCount.Store(700)
	dl.closed.Store(true)
	s.conns = append(s.conns, dl)
	gotDl, gotUl := s.sampleAll()
	if gotDl != 700 || gotUl != 3500 {
		t.Fatalf("dl %d ul %d", gotDl, gotUl)
	}
}
