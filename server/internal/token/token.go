package token

import (
	"crypto/ed25519"
	"crypto/rand"
	"encoding/base64"
	"errors"
	"fmt"
	"time"

	"github.com/golang-jwt/jwt/v5"

	"github.com/statelite/statelite/server/internal/protocol"
)

type Claims struct {
	Sid  string          `json:"sid"`
	Nid  string          `json:"nid"`
	Cip  string          `json:"cip"`
	Net  string          `json:"net"`
	Mode string          `json:"mode"`
	Prm  protocol.Params `json:"prm"`
	jwt.RegisteredClaims
}

var (
	ErrWrongNode = errors.New("token issued for another node")
	ErrWrongIP   = errors.New("token issued for another client ip")
)

func GenerateKeys() (privateB64, publicB64 string, err error) {
	pub, priv, err := ed25519.GenerateKey(rand.Reader)
	if err != nil {
		return "", "", fmt.Errorf("generate ed25519: %w", err)
	}
	return base64.StdEncoding.EncodeToString(priv), base64.StdEncoding.EncodeToString(pub), nil
}

func ParsePrivateKey(b64 string) (ed25519.PrivateKey, error) {
	raw, err := base64.StdEncoding.DecodeString(b64)
	if err != nil || len(raw) != ed25519.PrivateKeySize {
		return nil, fmt.Errorf("invalid ed25519 private key")
	}
	return ed25519.PrivateKey(raw), nil
}

func ParsePublicKey(b64 string) (ed25519.PublicKey, error) {
	raw, err := base64.StdEncoding.DecodeString(b64)
	if err != nil || len(raw) != ed25519.PublicKeySize {
		return nil, fmt.Errorf("invalid ed25519 public key")
	}
	return ed25519.PublicKey(raw), nil
}

type Signer struct {
	key ed25519.PrivateKey
	ttl time.Duration
}

func NewSigner(key ed25519.PrivateKey, ttl time.Duration) *Signer {
	return &Signer{key: key, ttl: ttl}
}

func (s *Signer) Sign(c Claims, now time.Time) (string, error) {
	c.IssuedAt = jwt.NewNumericDate(now)
	c.ExpiresAt = jwt.NewNumericDate(now.Add(s.ttl))
	signed, err := jwt.NewWithClaims(jwt.SigningMethodEdDSA, c).SignedString(s.key)
	if err != nil {
		return "", fmt.Errorf("sign token: %w", err)
	}
	return signed, nil
}

type Verifier struct {
	key    ed25519.PublicKey
	nodeID string
}

func NewVerifier(key ed25519.PublicKey, nodeID string) *Verifier {
	return &Verifier{key: key, nodeID: nodeID}
}

func (v *Verifier) Verify(raw string, clientPrefix string, now time.Time) (*Claims, error) {
	claims := &Claims{}
	parser := jwt.NewParser(
		jwt.WithValidMethods([]string{jwt.SigningMethodEdDSA.Alg()}),
		jwt.WithExpirationRequired(),
		jwt.WithTimeFunc(func() time.Time { return now }),
	)
	_, err := parser.ParseWithClaims(raw, claims, func(*jwt.Token) (any, error) { return v.key, nil })
	if err != nil {
		return nil, fmt.Errorf("verify token: %w", err)
	}
	if claims.Nid != v.nodeID {
		return nil, ErrWrongNode
	}
	if clientPrefix != "" && claims.Cip != clientPrefix {
		return nil, ErrWrongIP
	}
	return claims, nil
}

// VerifyActive accepts an expired token: it is only used for connections that belong to a
// session whose control socket was already opened with a fresh, single-use token.
func (v *Verifier) VerifyActive(raw string, clientPrefix string) (*Claims, error) {
	claims := &Claims{}
	parser := jwt.NewParser(jwt.WithValidMethods([]string{jwt.SigningMethodEdDSA.Alg()}), jwt.WithoutClaimsValidation())
	_, err := parser.ParseWithClaims(raw, claims, func(*jwt.Token) (any, error) { return v.key, nil })
	if err != nil {
		return nil, fmt.Errorf("verify token: %w", err)
	}
	if claims.Nid != v.nodeID {
		return nil, ErrWrongNode
	}
	if clientPrefix != "" && claims.Cip != clientPrefix {
		return nil, ErrWrongIP
	}
	return claims, nil
}
