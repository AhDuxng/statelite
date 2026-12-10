package jobs

import (
	"bytes"
	"context"
	"encoding/json"
	"fmt"
	"net/http"
	"time"

	"github.com/riverqueue/river"

	"github.com/statelite/statelite/server/internal/monitor"
)

type MonitorArgs struct{}

func (MonitorArgs) Kind() string { return "monitor" }

func (MonitorArgs) InsertOpts() river.InsertOpts {
	return river.InsertOpts{UniqueOpts: river.UniqueOpts{ByPeriod: time.Minute}}
}

type AlertConfig struct {
	WebhookURL string
	Client     *http.Client
}

type MonitorWorker struct {
	river.WorkerDefaults[MonitorArgs]
	deps Deps
}

func (w *MonitorWorker) Work(ctx context.Context, _ *river.Job[MonitorArgs]) error {
	now := time.Now().UTC()
	nodes, err := w.deps.Store.NodeHealth(ctx)
	if err != nil {
		return fmt.Errorf("node health: %w", err)
	}
	samples, err := w.deps.Store.RefSamplesSince(ctx, now.Add(-monitor.RefWindow))
	if err != nil {
		return fmt.Errorf("ref samples: %w", err)
	}
	open, err := w.deps.Store.OpenAlerts(ctx)
	if err != nil {
		return fmt.Errorf("open alerts: %w", err)
	}
	active := map[string]bool{}
	for _, f := range monitor.Evaluate(now, nodes, samples) {
		active[f.Key()] = true
		detail, _ := json.Marshal(f.Detail)
		opened, err := w.deps.Store.OpenAlert(ctx, f.Kind, f.Subject, detail)
		if err != nil {
			return fmt.Errorf("open alert %s: %w", f.Key(), err)
		}
		if opened {
			w.deps.Logger.Error("alert opened", "kind", f.Kind, "subject", f.Subject, "detail", f.Detail)
			w.notify(ctx, "opened", f.Kind, f.Subject, detail, now)
		}
	}
	for _, a := range open {
		if active[a.Kind+" "+a.Subject] {
			continue
		}
		if err := w.deps.Store.ResolveAlert(ctx, a.ID); err != nil {
			return fmt.Errorf("resolve alert %d: %w", a.ID, err)
		}
		w.deps.Logger.Info("alert resolved", "kind", a.Kind, "subject", a.Subject, "openedAt", a.OpenedAt)
		w.notify(ctx, "resolved", a.Kind, a.Subject, a.Detail, now)
	}
	return nil
}

// notify posts to ALERT_WEBHOOK_URL when set. The alert table is the record; a failed post is only logged.
func (w *MonitorWorker) notify(ctx context.Context, state, kind, subject string, detail json.RawMessage, at time.Time) {
	if w.deps.Alerts.WebhookURL == "" {
		return
	}
	body, _ := json.Marshal(map[string]any{
		"text":  fmt.Sprintf("[Statelite] %s: %s %s", state, kind, subject),
		"state": state, "kind": kind, "subject": subject, "detail": detail, "at": at.Format(time.RFC3339),
	})
	reqCtx, cancel := context.WithTimeout(ctx, 10*time.Second)
	defer cancel()
	req, err := http.NewRequestWithContext(reqCtx, http.MethodPost, w.deps.Alerts.WebhookURL, bytes.NewReader(body))
	if err != nil {
		w.deps.Logger.Warn("alert webhook", "err", err)
		return
	}
	req.Header.Set("Content-Type", "application/json")
	resp, err := w.deps.Alerts.Client.Do(req)
	if err != nil {
		w.deps.Logger.Warn("alert webhook", "err", err)
		return
	}
	resp.Body.Close()
	if resp.StatusCode >= 300 {
		w.deps.Logger.Warn("alert webhook", "status", resp.StatusCode)
	}
}
