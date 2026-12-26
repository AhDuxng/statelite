package node

import (
	"context"
	"errors"
	"net"
	"net/netip"
	"sync"
	"sync/atomic"
	"time"

	"github.com/coder/websocket"

	"github.com/statelite/statelite/server/internal/protocol"
	"github.com/statelite/statelite/server/internal/token"
)

var (
	errBusy     = errors.New("node at capacity")
	errUsed     = errors.New("token already used")
	errDraining = errors.New("node draining")
)

type Registry struct {
	mu          sync.Mutex
	maxSessions int
	active      map[string]*Session
	used        map[string]time.Time
	draining    bool
	idle        chan struct{}
}

func NewRegistry(maxSessions int) *Registry {
	return &Registry{maxSessions: maxSessions, active: map[string]*Session{}, used: map[string]time.Time{}}
}

func (r *Registry) Claim(s *Session, expires time.Time, now time.Time) error {
	r.mu.Lock()
	defer r.mu.Unlock()
	for sid, exp := range r.used {
		if now.After(exp) {
			delete(r.used, sid)
		}
	}
	if r.draining {
		return errDraining
	}
	if _, ok := r.used[s.sid]; ok {
		return errUsed
	}
	if len(r.active) >= r.maxSessions {
		return errBusy
	}
	r.used[s.sid] = expires
	r.active[s.sid] = s
	return nil
}

func (r *Registry) Release(sid string) {
	r.mu.Lock()
	defer r.mu.Unlock()
	delete(r.active, sid)
	if len(r.active) == 0 && r.idle != nil {
		close(r.idle)
		r.idle = nil
	}
}

func (r *Registry) Get(sid string) *Session {
	r.mu.Lock()
	defer r.mu.Unlock()
	return r.active[sid]
}

func (r *Registry) Count() int {
	r.mu.Lock()
	defer r.mu.Unlock()
	return len(r.active)
}

func (r *Registry) Drain() {
	r.mu.Lock()
	defer r.mu.Unlock()
	r.draining = true
}

func (r *Registry) Draining() bool {
	r.mu.Lock()
	defer r.mu.Unlock()
	return r.draining
}

func (r *Registry) WaitIdle(ctx context.Context) {
	r.mu.Lock()
	if len(r.active) == 0 {
		r.mu.Unlock()
		return
	}
	if r.idle == nil {
		r.idle = make(chan struct{})
	}
	idle := r.idle
	r.mu.Unlock()
	select {
	case <-idle:
	case <-ctx.Done():
	}
}

type dataConn struct {
	id       int
	role     string
	stream   int
	ws       *websocket.Conn
	tcp      *net.TCPConn
	cc       string
	tOpen    int64
	tClose   atomic.Int64
	appBytes atomic.Int64
	mss      atomic.Uint32
	closed   atomic.Bool
	// lastCount is the role's kernel counter at the latest sample (bytes acked for dl, received for ul).
	lastCount atomic.Uint64
}

type phaseState struct {
	name    string
	dir     string
	want    int
	arrived chan *dataConn
	started chan struct{}
	done    chan struct{}
	wg      sync.WaitGroup
}

func newPhaseState(name, dir string, want int) *phaseState {
	return &phaseState{
		name:    name,
		dir:     dir,
		want:    want,
		arrived: make(chan *dataConn, want),
		started: make(chan struct{}),
		done:    make(chan struct{}),
	}
}

type Session struct {
	sid    string
	claims *token.Claims
	prm    protocol.Params
	t0     time.Time
	t0Wall time.Time
	ctx    context.Context
	cancel context.CancelFunc
	ctrl   *websocket.Conn
	ccAlgo string

	mu           sync.Mutex
	conns        []*dataConn
	connRecords  []protocol.ConnRecord
	tcp          []protocol.TCPRecord
	probes       []protocol.ProbeRecord
	probeIndex   map[int]int
	phases       []protocol.PhaseRecord
	httpRecords  []protocol.HTTPRecord
	client       []protocol.ClientRecord
	clientEvents []protocol.ClientEventRecord
	udpProbes    []protocol.UDPProbeRecord
	udpNonces    [][udpNonceSize]byte
	udpLastSent  int64
	udpStatus    *protocol.UDPStatusRecord
	udpReport    *protocol.UDPReportRecord
	hops         []protocol.HopRecord
	pathStatus   *protocol.PathStatusRecord
	clientAddr   netip.Addr
	liveJitter   liveJitter
	pathPrefixes []netip.Prefix
	pending      *phaseState
	nextConnID   int

	currentPhase atomic.Pointer[string]
	lastRttUs    atomic.Int64
	lastUDPRttUs atomic.Int64
	metricsCh    chan string
	udpOffers    chan string
	udpReports   chan string
	udp          *udpChannel
}

func newSession(parent context.Context, claims *token.Claims, ctrl *websocket.Conn, ccAlgo string) *Session {
	ctx, cancel := context.WithCancel(parent)
	prm := claims.Prm
	loadSamples := (prm.DlDurationMs+prm.UlDurationMs+2*prm.ConnectTimeoutMs)/max(prm.SampleIntervalMs, 1) + 16
	probeCap := prm.IdleProbeCount + (prm.DlDurationMs+prm.UlDurationMs)/max(prm.ProbeIntervalMs, 1) + 16
	udpCap := 0
	if prm.UDPIntervalMs > 0 {
		udpCap = (prm.IdleProbeCount*prm.ProbeIntervalMs+prm.DlDurationMs+prm.UlDurationMs)/prm.UDPIntervalMs + 64
	}
	s := &Session{
		sid:        claims.Sid,
		claims:     claims,
		prm:        prm,
		t0:         time.Now(),
		ctx:        ctx,
		cancel:     cancel,
		ctrl:       ctrl,
		ccAlgo:     ccAlgo,
		tcp:        make([]protocol.TCPRecord, 0, loadSamples*max(prm.DlStreams, prm.UlStreams)),
		probes:     make([]protocol.ProbeRecord, 0, probeCap),
		probeIndex: make(map[int]int, probeCap),
		metricsCh:  make(chan string, 8),
		udpProbes:  make([]protocol.UDPProbeRecord, 0, udpCap),
		udpNonces:  make([][udpNonceSize]byte, 0, udpCap),
		udpOffers:  make(chan string, 1),
		udpReports: make(chan string, 1),
		nextConnID: 1,
	}
	s.t0Wall = time.Now().UTC()
	s.lastRttUs.Store(-1)
	s.lastUDPRttUs.Store(-1)
	empty := ""
	s.currentPhase.Store(&empty)
	return s
}

func (s *Session) now() int64 { return time.Since(s.t0).Microseconds() }

func (s *Session) phase() string { return *s.currentPhase.Load() }

func (s *Session) setPhase(name string) { s.currentPhase.Store(&name) }

func (s *Session) setPending(p *phaseState) {
	s.mu.Lock()
	s.pending = p
	s.mu.Unlock()
}

func (s *Session) pendingFor(dir string) *phaseState {
	s.mu.Lock()
	defer s.mu.Unlock()
	if s.pending == nil || s.pending.dir != dir {
		return nil
	}
	return s.pending
}

func (s *Session) addConn(dc *dataConn) {
	s.mu.Lock()
	dc.id = s.nextConnID
	s.nextConnID++
	s.conns = append(s.conns, dc)
	s.mu.Unlock()
}

func (s *Session) addHTTP(rec protocol.HTTPRecord) {
	s.mu.Lock()
	s.httpRecords = append(s.httpRecords, rec)
	s.mu.Unlock()
}
