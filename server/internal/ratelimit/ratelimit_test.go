package ratelimit

import (
	"testing"
	"time"
)

func TestAllow(t *testing.T) {
	l := New(2, time.Hour)
	now := time.Unix(0, 0)
	if ok, _ := l.Allow("a", now); !ok {
		t.Fatal("1st")
	}
	if ok, _ := l.Allow("a", now); !ok {
		t.Fatal("2nd")
	}
	ok, retry := l.Allow("a", now.Add(time.Minute))
	if ok || retry != 59*time.Minute {
		t.Fatalf("3rd allowed=%v retry=%v", ok, retry)
	}
	if ok, _ := l.Allow("b", now); !ok {
		t.Fatal("other key")
	}
	if ok, _ := l.Allow("a", now.Add(time.Hour)); !ok {
		t.Fatal("new window")
	}
}
