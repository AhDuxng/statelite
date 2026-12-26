package api

import (
	"context"
	"crypto/rand"
	"crypto/subtle"
	"encoding/base64"
	"encoding/hex"
	"encoding/json"
	"errors"
	"fmt"
	"io"
	"log/slog"
	"net/http"
	"net/netip"
	"strings"
	"sync"
	"sync/atomic"
	"time"

	"github.com/google/uuid"
	"github.com/riverqueue/river"

	"github.com/statelite/statelite/server/internal/interpret"
	"github.com/statelite/statelite/server/internal/netclass"
	"github.com/statelite/statelite/server/internal/protocol"
	"github.com/statelite/statelite/server/internal/ratelimit"
	"github.com/statelite/statelite/server/internal/store"
	"github.com/statelite/statelite/server/internal/token"
)

type Config struct {
	AppOrigin          string
	CookieSecure       bool
	TrustedProxies     []netip.Prefix
	Allowlist          []netip.Prefix
	DefaultNodeRegion  string
	HeartbeatWindow    time.Duration
	RateDevicePerHour  int
	RateIPPerHour      int
	AllowHidePoint     bool
	FeatureInterpret   bool
	EngineVersion      string
	EstimateDlMbps     float64
	EstimateUlMbps     float64
	NodeScheme         string
	RefTargets         []RefTarget
	GoogleClientID     string
	GoogleClientSecret string
	AdminEmails        []string
	DevLogin           bool
}

type Server struct {
	cfg        Config
	store      *store.Store
	signer     *token.Signer
	params     protocol.Params
	thresholds *interpret.Thresholds
	river      *river.Client[pgxTx]
	logger     *slog.Logger
	table      atomic.Pointer[netclass.Table]
	location   *time.Location

	sessionDevice  *ratelimit.Limiter
	sessionIP      *ratelimit.Limiter
	connectionIP   *ratelimit.Limiter
	chartsIP       *ratelimit.Limiter
	csvDevice      *ratelimit.Limiter
	csvIP          *ratelimit.Limiter
	threadAccount  *ratelimit.Limiter
	commentAccount *ratelimit.Limiter
	reportAccount  *ratelimit.Limiter
	seriesAccount  *ratelimit.Limiter

	reservations reservations

	statMu    sync.Mutex
	statCache []store.StatRow
	statUntil time.Time
	probes    probeCache
}

func NewServer(cfg Config, st *store.Store, signer *token.Signer, params protocol.Params, thresholds *interpret.Thresholds, riverClient *river.Client[pgxTx], logger *slog.Logger) *Server {
	loc, err := time.LoadLocation("Asia/Ho_Chi_Minh")
	if err != nil {
		loc = time.FixedZone("ICT", 7*3600)
	}
	s := &Server{
		cfg: cfg, store: st, signer: signer, params: params, thresholds: thresholds, river: riverClient, logger: logger, location: loc,
		sessionDevice:  ratelimit.New(cfg.RateDevicePerHour, time.Hour),
		sessionIP:      ratelimit.New(cfg.RateIPPerHour, time.Hour),
		connectionIP:   ratelimit.New(30, time.Minute),
		chartsIP:       ratelimit.New(120, time.Minute),
		csvDevice:      ratelimit.New(30, time.Hour),
		csvIP:          ratelimit.New(60, time.Hour),
		threadAccount:  ratelimit.New(10, 24*time.Hour),
		commentAccount: ratelimit.New(60, time.Hour),
		reportAccount:  ratelimit.New(20, 24*time.Hour),
		seriesAccount:  ratelimit.New(5, 24*time.Hour),
	}
	s.table.Store(netclass.NewTable(0, nil, cfg.Allowlist))
	return s
}

func (s *Server) ReloadGeofeed(ctx context.Context) error {
	id, prefixes, err := s.store.LatestGeofeed(ctx)
	if err != nil {
		return fmt.Errorf("load geofeed: %w", err)
	}
	if current := s.table.Load(); current != nil && current.SnapshotID == id && id != 0 {
		return nil
	}
	list := make([]netclass.Prefix, len(prefixes))
	for i, p := range prefixes {
		list[i] = netclass.Prefix{Prefix: p.Prefix, Country: p.Country, Region: p.Region, City: p.City, Pop: p.Pop}
	}
	s.table.Store(netclass.NewTable(id, list, s.cfg.Allowlist))
	s.logger.Info("geofeed loaded", "snapshotId", id, "prefixes", len(list))
	return nil
}

func (s *Server) RunGeofeedReloader(ctx context.Context) {
	ticker := time.NewTicker(5 * time.Minute)
	defer ticker.Stop()
	for {
		if err := s.ReloadGeofeed(ctx); err != nil {
			s.logger.Warn("geofeed reload", "err", err)
		}
		select {
		case <-ctx.Done():
			return
		case <-ticker.C:
		}
	}
}

func (s *Server) Handler() http.Handler {
	mux := http.NewServeMux()
	mux.HandleFunc("GET /healthz", func(w http.ResponseWriter, _ *http.Request) { w.WriteHeader(http.StatusOK) })
	mux.HandleFunc("GET /readyz", s.handleReady)

	mux.HandleFunc("GET /v1/nodes", s.handleNodes)
	mux.HandleFunc("POST /v1/sessions", s.handleCreateSession)
	mux.HandleFunc("POST /v1/sessions/{id}/context", s.handleContext)
	mux.HandleFunc("GET /v1/sessions/{id}", s.handleGetSession)
	mux.HandleFunc("DELETE /v1/sessions/{id}", s.handleDeleteSession)
	mux.HandleFunc("GET /v1/sessions/{id}/compare", s.handleCompare)
	mux.HandleFunc("GET /v1/sessions/{id}/insights", s.handleInsights)
	mux.HandleFunc("POST /v1/sessions/{id}/visibility", s.handleVisibility)
	mux.HandleFunc("GET /v1/sessions/{id}/samples.csv", s.handleSamplesCSV)
	mux.HandleFunc("GET /v1/me/sessions", s.handleHistory)
	mux.HandleFunc("GET /v1/me/sessions.csv", s.handleHistoryCSV)
	mux.HandleFunc("DELETE /v1/me", s.handleDeleteMe)
	mux.HandleFunc("GET /v1/me/usage", s.handleUsage)
	mux.HandleFunc("GET /v1/share/{shareId}", s.handleShare)
	mux.HandleFunc("GET /v1/connection", s.handleConnection)
	mux.HandleFunc("GET /v1/methodology", s.handleMethodology)
	mux.HandleFunc("GET /v1/reports", s.handleReports)
	mux.HandleFunc("GET /v1/reports/{period}", s.handleReport)
	mux.HandleFunc("GET /v1/charts", s.handleCharts)
	mux.HandleFunc("GET /v1/charts/areas", s.handleChartAreas)
	mux.HandleFunc("GET /v1/series", s.handleGetSeries)
	mux.HandleFunc("POST /v1/series", s.handleRequestSeries)
	mux.HandleFunc("GET /v1/network", s.handleNetwork)
	mux.HandleFunc("GET /v1/starlink-metrics", s.handleStarlinkMetrics)

	mux.HandleFunc("GET /v1/auth/me", s.handleAuthMe)
	mux.HandleFunc("DELETE /v1/auth/me", s.handleDeleteAccount)
	mux.HandleFunc("POST /v1/auth/logout", s.handleLogout)
	mux.HandleFunc("POST /v1/auth/dev-login", s.handleDevLogin)
	mux.HandleFunc("GET /v1/auth/google/start", s.handleGoogleStart)
	mux.HandleFunc("GET /v1/auth/google/callback", s.handleGoogleCallback)

	mux.HandleFunc("GET /v1/threads", s.handleListThreads)
	mux.HandleFunc("GET /v1/threads.csv", s.handleThreadsCSV)
	mux.HandleFunc("POST /v1/threads", s.handleCreateThread)
	mux.HandleFunc("GET /v1/threads/{id}", s.handleGetThread)
	mux.HandleFunc("PATCH /v1/threads/{id}", s.handleUpdateThread)
	mux.HandleFunc("DELETE /v1/threads/{id}", s.handleDeleteThread)
	mux.HandleFunc("GET /v1/threads/{id}/samples.csv", s.handleThreadSamplesCSV)
	mux.HandleFunc("POST /v1/threads/{id}/comments", s.handleCreateComment)
	mux.HandleFunc("PATCH /v1/comments/{id}", s.handleUpdateComment)
	mux.HandleFunc("DELETE /v1/comments/{id}", s.handleDeleteComment)
	mux.HandleFunc("POST /v1/abuse-reports", s.handleCreateReport)

	mux.HandleFunc("GET /v1/admin/stats", s.adminOnly(s.handleAdminStats))
	mux.HandleFunc("GET /v1/admin/abuse-reports", s.adminOnly(s.handleAdminReports))
	mux.HandleFunc("POST /v1/admin/abuse-reports/{id}/resolve", s.adminOnly(s.handleAdminResolveReport))
	mux.HandleFunc("GET /v1/admin/series-requests", s.adminOnly(s.handleAdminSeries))
	mux.HandleFunc("PATCH /v1/admin/series-requests/{id}", s.adminOnly(s.handleAdminDecideSeries))
	mux.HandleFunc("GET /v1/admin/threads", s.adminOnly(s.handleAdminThreads))
	mux.HandleFunc("GET /v1/admin/comments", s.adminOnly(s.handleAdminComments))
	mux.HandleFunc("GET /v1/admin/accounts", s.adminOnly(s.handleAdminAccounts))
	mux.HandleFunc("PATCH /v1/admin/accounts/{id}", s.adminOnly(s.handleAdminUpdateAccount))

	mux.HandleFunc("PUT /internal/v1/sessions/{sid}/raw", s.handleIngest)
	mux.HandleFunc("POST /internal/v1/nodes/{nid}/heartbeat", s.handleHeartbeat)
	return s.middleware(mux)
}

type ctxKey int

const requestIDKey ctxKey = 1

func (s *Server) middleware(next http.Handler) http.Handler {
	return http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		start := time.Now()
		reqID := newRequestID()
		w.Header().Set("X-Request-Id", reqID)
		w.Header().Set("X-Content-Type-Options", "nosniff")
		ctx := context.WithValue(r.Context(), requestIDKey, reqID)
		r = r.WithContext(ctx)
		if !strings.HasPrefix(r.URL.Path, "/internal/") && r.ContentLength > 64<<10 {
			s.writeError(w, r, http.StatusRequestEntityTooLarge, "invalid_request", "body too large")
			return
		}
		if !s.sameOrigin(r) {
			s.writeError(w, r, http.StatusForbidden, "forbidden", "cross-site request")
			return
		}
		rec := &statusRecorder{ResponseWriter: w, status: http.StatusOK}
		defer func() {
			if v := recover(); v != nil {
				s.logger.Error("panic", "requestId", reqID, "path", r.URL.Path, "panic", fmt.Sprint(v))
				s.writeError(rec, r, http.StatusInternalServerError, "internal", "internal error")
			}
			if r.URL.Path != "/healthz" && r.URL.Path != "/readyz" {
				s.logger.Info("http", "requestId", reqID, "method", r.Method, "path", r.URL.Path, "status", rec.status, "tookMs", time.Since(start).Milliseconds())
			}
		}()
		next.ServeHTTP(rec, r)
	})
}

type statusRecorder struct {
	http.ResponseWriter
	status int
}

func (r *statusRecorder) WriteHeader(status int) {
	r.status = status
	r.ResponseWriter.WriteHeader(status)
}

func (r *statusRecorder) Flush() {
	if f, ok := r.ResponseWriter.(http.Flusher); ok {
		f.Flush()
	}
}

func newRequestID() string {
	b := make([]byte, 8)
	_, _ = rand.Read(b)
	return hex.EncodeToString(b)
}

func requestID(r *http.Request) string {
	id, _ := r.Context().Value(requestIDKey).(string)
	return id
}

func (s *Server) writeError(w http.ResponseWriter, r *http.Request, status int, code, message string) {
	w.Header().Set("Content-Type", "application/json")
	w.Header().Set("Cache-Control", "no-store")
	w.WriteHeader(status)
	_ = json.NewEncoder(w).Encode(map[string]any{"error": map[string]string{"code": code, "message": message, "requestId": requestID(r)}})
}

func (s *Server) internalError(w http.ResponseWriter, r *http.Request, err error) {
	s.logger.Error("internal error", "requestId", requestID(r), "path", r.URL.Path, "err", err)
	s.writeError(w, r, http.StatusInternalServerError, "internal", "internal error")
}

func writeJSON(w http.ResponseWriter, status int, v any) {
	w.Header().Set("Content-Type", "application/json")
	w.Header().Set("Cache-Control", "no-store")
	w.WriteHeader(status)
	_ = json.NewEncoder(w).Encode(v)
}

func decodeJSON(w http.ResponseWriter, r *http.Request, v any) error {
	body := http.MaxBytesReader(w, r.Body, 64<<10)
	dec := json.NewDecoder(body)
	if err := dec.Decode(v); err != nil && !errors.Is(err, io.EOF) {
		return err
	}
	return nil
}

func dbCtx(r *http.Request) (context.Context, context.CancelFunc) {
	return context.WithTimeout(r.Context(), 3*time.Second)
}

func (s *Server) handleReady(w http.ResponseWriter, r *http.Request) {
	ctx, cancel := dbCtx(r)
	defer cancel()
	if err := s.store.Pool().Ping(ctx); err != nil {
		w.WriteHeader(http.StatusServiceUnavailable)
		return
	}
	w.WriteHeader(http.StatusOK)
}

// sameOrigin rejects state-changing requests that a browser sent from another site. SameSite=Lax already
// keeps the cookies off such requests; this is the second lock, and it stops other sites from starting tests here.
func (s *Server) sameOrigin(r *http.Request) bool {
	if r.Method == http.MethodGet || r.Method == http.MethodHead {
		return true
	}
	origin := r.Header.Get("Origin")
	return origin == "" || origin == s.cfg.AppOrigin
}

// clientIP trusts X-Forwarded-For only when the TCP peer is a configured proxy (the host nginx);
// otherwise any client could spoof its address and bypass the Starlink check and rate limits.
// Only the last hop counts: it is the one our proxy wrote, everything before it came from the client.
func (s *Server) clientIP(r *http.Request) (netip.Addr, bool) {
	peer, err := netip.ParseAddrPort(r.RemoteAddr)
	if err != nil {
		return netip.Addr{}, false
	}
	addr := peer.Addr().Unmap()
	for _, p := range s.cfg.TrustedProxies {
		if p.Contains(addr) {
			if fwd := strings.Join(r.Header.Values("X-Forwarded-For"), ","); fwd != "" {
				last := strings.TrimSpace(fwd[strings.LastIndex(fwd, ",")+1:])
				if a, err := netip.ParseAddr(last); err == nil {
					return a.Unmap(), true
				}
			}
			break
		}
	}
	return addr, true
}

// rateKey is what the limits count as one client. Starlink delegates up to a /56 to one home, so counting smaller
// IPv6 ranges would let that home start again with each new /64.
func rateKey(ip netip.Addr) string {
	ip = ip.Unmap()
	if ip.Is4() {
		return ip.String()
	}
	p, _ := ip.Prefix(56)
	return p.String()
}

const deviceCookie = "sl_dev"

func (s *Server) currentDevice(r *http.Request) (string, bool) {
	c, err := r.Cookie(deviceCookie)
	if err != nil {
		return "", false
	}
	id, secretB64, ok := strings.Cut(c.Value, ".")
	if !ok || uuid.Validate(id) != nil {
		return "", false
	}
	secret, err := base64.RawURLEncoding.DecodeString(secretB64)
	if err != nil || len(secret) != 32 {
		return "", false
	}
	ctx, cancel := dbCtx(r)
	defer cancel()
	hash, owner, err := s.store.DeviceSecretHash(ctx, id)
	if err != nil || subtle.ConstantTimeCompare(hash, store.HashSecret(secret)) != 1 {
		return "", false
	}
	_ = s.store.TouchDevice(ctx, owner)
	return owner, true
}

func (s *Server) ensureDevice(w http.ResponseWriter, r *http.Request) (string, error) {
	if id, ok := s.currentDevice(r); ok {
		return id, nil
	}
	id := uuid.NewString()
	secret := make([]byte, 32)
	if _, err := rand.Read(secret); err != nil {
		return "", err
	}
	ctx, cancel := dbCtx(r)
	defer cancel()
	if err := s.store.CreateDevice(ctx, id, store.HashSecret(secret)); err != nil {
		return "", fmt.Errorf("create device: %w", err)
	}
	http.SetCookie(w, &http.Cookie{
		Name: deviceCookie, Value: id + "." + base64.RawURLEncoding.EncodeToString(secret),
		Path: "/", HttpOnly: true, Secure: s.cfg.CookieSecure, SameSite: http.SameSiteLaxMode,
		MaxAge: 2 * 365 * 24 * 3600,
	})
	return id, nil
}

func (s *Server) requireDevice(w http.ResponseWriter, r *http.Request) (string, bool) {
	id, ok := s.currentDevice(r)
	if !ok {
		s.writeError(w, r, http.StatusUnauthorized, "device_required", "device cookie missing or invalid")
	}
	return id, ok
}

func (s *Server) rateLimited(w http.ResponseWriter, r *http.Request, retry time.Duration) {
	secs := int(retry.Seconds()) + 1
	w.Header().Set("Retry-After", fmt.Sprint(secs))
	s.writeError(w, r, http.StatusTooManyRequests, "rate_limited", "too many requests")
}
