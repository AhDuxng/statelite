package node

import (
	"bytes"
	"context"
	"crypto/sha256"
	"encoding/hex"
	"encoding/json"
	"fmt"
	"io"
	"log/slog"
	"net/http"
	"os"
	"time"
)

type UploaderConfig struct {
	NodeID     string
	CentralURL string
	APIKey     string
	BackoffMax time.Duration
	Retention  time.Duration
}

type Uploader struct {
	cfg     UploaderConfig
	spool   *Spool
	client  *http.Client
	logger  *slog.Logger
	trigger chan struct{}
	retry   map[string]retryState
}

type retryState struct {
	next    time.Time
	backoff time.Duration
}

type uploadOutcome int

const (
	outcomeAcked uploadOutcome = iota
	outcomeRetry
	outcomeFailed
)

func NewUploader(cfg UploaderConfig, spool *Spool, client *http.Client, logger *slog.Logger) *Uploader {
	return &Uploader{cfg: cfg, spool: spool, client: client, logger: logger, trigger: make(chan struct{}, 1), retry: map[string]retryState{}}
}

func (u *Uploader) Notify() {
	select {
	case u.trigger <- struct{}{}:
	default:
	}
}

func (u *Uploader) Run(ctx context.Context) {
	ticker := time.NewTicker(time.Second)
	defer ticker.Stop()
	prune := time.NewTicker(time.Hour)
	defer prune.Stop()
	u.spool.PruneAcked(u.cfg.Retention, time.Now())
	for {
		u.Flush(ctx)
		select {
		case <-ctx.Done():
			return
		case <-u.trigger:
		case <-ticker.C:
		case <-prune.C:
			if n := u.spool.PruneAcked(u.cfg.Retention, time.Now()); n > 0 {
				u.logger.Info("pruned acked spool", "files", n)
			}
		}
	}
}

func (u *Uploader) Flush(ctx context.Context) {
	files, err := u.spool.Pending()
	if err != nil {
		u.logger.Error("list spool", "err", err)
		return
	}
	now := time.Now()
	for _, path := range files {
		if ctx.Err() != nil {
			return
		}
		sid := sidFromPath(path)
		state := u.retry[sid]
		if now.Before(state.next) {
			continue
		}
		outcome, err := u.upload(ctx, path, sid)
		switch outcome {
		case outcomeAcked:
			delete(u.retry, sid)
			if err := u.spool.Move(path, dirAcked); err != nil {
				u.logger.Error("move acked", "sessionId", sid, "err", err)
			}
			u.logger.Info("spool acked", "sessionId", sid)
		case outcomeFailed:
			delete(u.retry, sid)
			if err := u.spool.Move(path, dirFailed); err != nil {
				u.logger.Error("move failed", "sessionId", sid, "err", err)
			}
			u.logger.Error("spool rejected by central", "sessionId", sid, "err", err)
		case outcomeRetry:
			state.backoff = nextBackoff(state.backoff, u.cfg.BackoffMax)
			state.next = time.Now().Add(state.backoff)
			u.retry[sid] = state
			u.logger.Warn("spool upload retry", "sessionId", sid, "backoff", state.backoff.String(), "err", err)
		}
	}
}

func nextBackoff(current, maxBackoff time.Duration) time.Duration {
	if current == 0 {
		return time.Second
	}
	return min(current*2, maxBackoff)
}

// upload deletes nothing itself: the caller moves the file to acked/ only after a 2xx for the
// exact sha256 that was sent, so the spool survives any central outage (CLAUDE.md rule 6).
func (u *Uploader) upload(ctx context.Context, path, sid string) (uploadOutcome, error) {
	body, err := os.ReadFile(path)
	if err != nil {
		return outcomeRetry, fmt.Errorf("read spool: %w", err)
	}
	sum := sha256.Sum256(body)
	reqCtx, cancel := context.WithTimeout(ctx, 60*time.Second)
	defer cancel()
	req, err := http.NewRequestWithContext(reqCtx, http.MethodPut, u.cfg.CentralURL+"/internal/v1/sessions/"+sid+"/raw", bytes.NewReader(body))
	if err != nil {
		return outcomeRetry, fmt.Errorf("build request: %w", err)
	}
	req.Header.Set("Authorization", "Bearer "+u.cfg.APIKey)
	req.Header.Set("X-Content-SHA256", hex.EncodeToString(sum[:]))
	req.Header.Set("X-Node-Id", u.cfg.NodeID)
	req.Header.Set("Content-Type", "application/zstd")
	resp, err := u.client.Do(req)
	if err != nil {
		return outcomeRetry, fmt.Errorf("put raw: %w", err)
	}
	defer resp.Body.Close()
	msg, _ := io.ReadAll(io.LimitReader(resp.Body, 4096))
	switch {
	case resp.StatusCode == http.StatusOK || resp.StatusCode == http.StatusCreated:
		return outcomeAcked, nil
	case resp.StatusCode >= 500 || resp.StatusCode == http.StatusTooManyRequests || resp.StatusCode == http.StatusUnauthorized:
		return outcomeRetry, fmt.Errorf("status %d: %s", resp.StatusCode, msg)
	default:
		return outcomeFailed, fmt.Errorf("status %d: %s", resp.StatusCode, msg)
	}
}

type heartbeat struct {
	Version             string      `json:"version"`
	ActiveSessions      int         `json:"activeSessions"`
	SpoolPending        int         `json:"spoolPending"`
	SpoolFailed         int         `json:"spoolFailed"`
	SpoolOldestPendingS *float64    `json:"spoolOldestPendingS"`
	CcAlgo              string      `json:"ccAlgo"`
	ClockOffsetMs       *float64    `json:"clockOffsetMs"`
	Refs                []RefResult `json:"refs,omitempty"`
}

type heartbeatReply struct {
	RefTargets []RefTarget `json:"refTargets"`
}

// RunHeartbeat reports every 30 s. Reference probes to the targets of the last reply run only while no session is
// active, so they never compete with a measurement and a busy uplink never shows up as a slow reference path.
func (u *Uploader) RunHeartbeat(ctx context.Context, version, ccAlgo string, active func() int, probe RefProbeConfig) {
	ticker := time.NewTicker(30 * time.Second)
	defer ticker.Stop()
	var targets []RefTarget
	for {
		hb := heartbeat{Version: version, SpoolPending: u.spool.Count(dirPending), SpoolFailed: u.spool.Count(dirFailed), CcAlgo: ccAlgo}
		if len(targets) > 0 && active() == 0 {
			hb.Refs = ProbeRefs(ctx, targets, probe, tcpDial)
		}
		hb.ActiveSessions = active()
		if age, ok := u.spool.OldestAge(dirPending, time.Now()); ok {
			seconds := age.Seconds()
			hb.SpoolOldestPendingS = &seconds
		}
		reply, err := u.sendHeartbeat(ctx, hb)
		if err != nil {
			u.logger.Warn("heartbeat failed", "err", err)
		} else {
			targets = reply.RefTargets
		}
		select {
		case <-ctx.Done():
			return
		case <-ticker.C:
		}
	}
}

func (u *Uploader) sendHeartbeat(ctx context.Context, hb heartbeat) (heartbeatReply, error) {
	var reply heartbeatReply
	body, err := json.Marshal(hb)
	if err != nil {
		return reply, err
	}
	reqCtx, cancel := context.WithTimeout(ctx, 10*time.Second)
	defer cancel()
	req, err := http.NewRequestWithContext(reqCtx, http.MethodPost, u.cfg.CentralURL+"/internal/v1/nodes/"+u.cfg.NodeID+"/heartbeat", bytes.NewReader(body))
	if err != nil {
		return reply, err
	}
	req.Header.Set("Authorization", "Bearer "+u.cfg.APIKey)
	req.Header.Set("Content-Type", "application/json")
	resp, err := u.client.Do(req)
	if err != nil {
		return reply, err
	}
	defer resp.Body.Close()
	if resp.StatusCode >= 300 {
		return reply, fmt.Errorf("status %d", resp.StatusCode)
	}
	if resp.StatusCode == http.StatusOK {
		if err := json.NewDecoder(io.LimitReader(resp.Body, 64<<10)).Decode(&reply); err != nil {
			return reply, fmt.Errorf("heartbeat reply: %w", err)
		}
	}
	return reply, nil
}
