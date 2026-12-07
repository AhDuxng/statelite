package token

import (
	"errors"
	"testing"
	"time"

	"github.com/statelite/statelite/server/internal/protocol"
)

func TestSignVerify(t *testing.T) {
	privB64, pubB64, err := GenerateKeys()
	if err != nil {
		t.Fatal(err)
	}
	priv, _ := ParsePrivateKey(privB64)
	pub, _ := ParsePublicKey(pubB64)
	now := time.Unix(1_800_000_000, 0)
	signer := NewSigner(priv, 120*time.Second)
	raw, err := signer.Sign(Claims{Sid: "s1", Nid: "hn1", Cip: "203.0.113.5/32", Net: "test", Mode: "full", Prm: protocol.DefaultParams()}, now)
	if err != nil {
		t.Fatal(err)
	}
	ok := NewVerifier(pub, "hn1")
	c, err := ok.Verify(raw, "203.0.113.5/32", now.Add(10*time.Second))
	if err != nil || c.Sid != "s1" || c.Prm.DlStreams != 8 {
		t.Fatalf("verify: %v %+v", err, c)
	}
	if _, err := ok.Verify(raw, "203.0.113.5/32", now.Add(121*time.Second)); err == nil {
		t.Fatal("expired token accepted")
	}
	if _, err := NewVerifier(pub, "jp1").Verify(raw, "203.0.113.5/32", now); !errors.Is(err, ErrWrongNode) {
		t.Fatalf("wrong node: %v", err)
	}
	if _, err := ok.Verify(raw, "198.51.100.1/32", now); !errors.Is(err, ErrWrongIP) {
		t.Fatalf("wrong ip: %v", err)
	}
	_, otherPub, _ := GenerateKeys()
	otherKey, _ := ParsePublicKey(otherPub)
	if _, err := NewVerifier(otherKey, "hn1").Verify(raw, "", now); err == nil {
		t.Fatal("foreign key accepted")
	}
}
