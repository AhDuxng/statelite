package jobs

import (
	"testing"
	"time"
)

func TestAggregateSoonSharesOneRunPerMinute(t *testing.T) {
	minute := time.Date(2026, 12, 9, 13, 29, 0, 0, time.UTC)
	next := minute.Add(time.Minute)
	for _, offset := range []time.Duration{0, 2 * time.Second, 59*time.Second + 999*time.Millisecond} {
		opts := AggregateSoon(minute.Add(offset))
		if !opts.ScheduledAt.Equal(next) {
			t.Fatalf("offset %v: scheduled %v, want %v", offset, opts.ScheduledAt, next)
		}
		if opts.UniqueOpts.ByPeriod != time.Minute {
			t.Fatalf("offset %v: unique period %v, want 1m", offset, opts.UniqueOpts.ByPeriod)
		}
	}
	if later := AggregateSoon(next); !later.ScheduledAt.Equal(next.Add(time.Minute)) {
		t.Fatalf("change at the boundary scheduled %v, want %v", later.ScheduledAt, next.Add(time.Minute))
	}
}
