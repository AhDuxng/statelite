package main

import (
	"context"
	"crypto/rand"
	"encoding/base64"
	"errors"
	"flag"
	"fmt"
	"time"

	"github.com/jackc/pgx/v5"
	"github.com/riverqueue/river"
	"github.com/riverqueue/river/riverdriver/riverpgxv5"

	"github.com/statelite/statelite/server/internal/stats"
	"github.com/statelite/statelite/server/internal/store"
)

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
