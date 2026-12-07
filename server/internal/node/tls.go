package node

import (
	"crypto/ecdsa"
	"crypto/elliptic"
	"crypto/rand"
	"crypto/tls"
	"crypto/x509"
	"crypto/x509/pkix"
	"fmt"
	"math/big"
	"net"
	"os"
	"sync"
	"time"
)

type reloadingCert struct {
	certFile string
	keyFile  string
	mu       sync.Mutex
	cert     *tls.Certificate
	modTime  time.Time
	checked  time.Time
}

func FileTLSConfig(certFile, keyFile string) (*tls.Config, error) {
	rc := &reloadingCert{certFile: certFile, keyFile: keyFile}
	if _, err := rc.get(); err != nil {
		return nil, err
	}
	return &tls.Config{GetCertificate: func(*tls.ClientHelloInfo) (*tls.Certificate, error) { return rc.get() }}, nil
}

func (rc *reloadingCert) get() (*tls.Certificate, error) {
	rc.mu.Lock()
	defer rc.mu.Unlock()
	if rc.cert != nil && time.Since(rc.checked) < time.Minute {
		return rc.cert, nil
	}
	rc.checked = time.Now()
	info, err := os.Stat(rc.certFile)
	if err != nil {
		if rc.cert != nil {
			return rc.cert, nil
		}
		return nil, fmt.Errorf("stat cert: %w", err)
	}
	if rc.cert != nil && !info.ModTime().After(rc.modTime) {
		return rc.cert, nil
	}
	cert, err := tls.LoadX509KeyPair(rc.certFile, rc.keyFile)
	if err != nil {
		if rc.cert != nil {
			return rc.cert, nil
		}
		return nil, fmt.Errorf("load key pair: %w", err)
	}
	rc.cert = &cert
	rc.modTime = info.ModTime()
	return rc.cert, nil
}

func SelfSignedTLSConfig(hosts []string) (*tls.Config, error) {
	key, err := ecdsa.GenerateKey(elliptic.P256(), rand.Reader)
	if err != nil {
		return nil, err
	}
	tmpl := &x509.Certificate{
		SerialNumber: big.NewInt(time.Now().UnixNano()),
		Subject:      pkix.Name{CommonName: "statelite-dev-node"},
		NotBefore:    time.Now().Add(-time.Hour),
		NotAfter:     time.Now().Add(365 * 24 * time.Hour),
		KeyUsage:     x509.KeyUsageDigitalSignature,
		ExtKeyUsage:  []x509.ExtKeyUsage{x509.ExtKeyUsageServerAuth},
	}
	for _, h := range hosts {
		if ip := net.ParseIP(h); ip != nil {
			tmpl.IPAddresses = append(tmpl.IPAddresses, ip)
		} else {
			tmpl.DNSNames = append(tmpl.DNSNames, h)
		}
	}
	der, err := x509.CreateCertificate(rand.Reader, tmpl, tmpl, &key.PublicKey, key)
	if err != nil {
		return nil, err
	}
	return &tls.Config{Certificates: []tls.Certificate{{Certificate: [][]byte{der}, PrivateKey: key}}}, nil
}
