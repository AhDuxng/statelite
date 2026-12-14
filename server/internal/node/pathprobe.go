package node

import (
	"bufio"
	"encoding/binary"
	"errors"
	"fmt"
	"math/rand/v2"
	"net"
	"net/netip"
	"os"
	"strings"
	"sync"
	"time"

	"golang.org/x/net/icmp"
	"golang.org/x/net/ipv4"

	"github.com/statelite/statelite/server/internal/protocol"
)

const (
	pathSpacing = 10 * time.Millisecond
	pathWait    = 1500 * time.Millisecond
	icmpProto   = 1
)

const (
	PathOK          = "ok"
	PathUnsupported = "unsupported"
	PathFailed      = "failed"
)

func LoadPrefixes(path string) ([]netip.Prefix, error) {
	f, err := os.Open(path)
	if err != nil {
		return nil, fmt.Errorf("open prefixes %s: %w", path, err)
	}
	defer f.Close()
	var out []netip.Prefix
	scanner := bufio.NewScanner(f)
	for scanner.Scan() {
		line := strings.TrimSpace(scanner.Text())
		if line == "" || strings.HasPrefix(line, "#") {
			continue
		}
		p, err := netip.ParsePrefix(line)
		if err != nil {
			return nil, fmt.Errorf("prefixes %s: %w", path, err)
		}
		out = append(out, p.Masked())
	}
	return out, scanner.Err()
}

func containsAddr(prefixes []netip.Prefix, addr netip.Addr) bool {
	for _, p := range prefixes {
		if p.Contains(addr) {
			return true
		}
	}
	return false
}

// parisEcho builds an ICMP echo request whose checksum does not depend on seq: the payload carries
// ^seq, so the one's-complement sum of seq and payload stays 0xFFFF. Routers that balance ICMP by
// the first four header bytes then keep every probe of the session on one path (Paris traceroute).
func parisEcho(id, seq int) ([]byte, error) {
	data := make([]byte, 2)
	binary.BigEndian.PutUint16(data, ^uint16(seq))
	msg := icmp.Message{Type: ipv4.ICMPTypeEcho, Body: &icmp.Echo{ID: id, Seq: seq, Data: data}}
	return msg.Marshal(nil)
}

// parseReply maps an ICMP message to the echo it answers: a Time Exceeded quoting our echo
// request (a router on the path) or an Echo Reply (the destination itself).
// parseReply returns the echo id and seq a reply answers and the address the echo was sent to: the
// quoted header's destination for Time Exceeded, the sender for Echo Reply. Matching that address
// keeps another session's probes with the same id out.
func parseReply(b []byte, from netip.Addr) (id, seq int, reply string, target netip.Addr, ok bool) {
	msg, err := icmp.ParseMessage(icmpProto, b)
	if err != nil {
		return 0, 0, "", netip.Addr{}, false
	}
	switch msg.Type {
	case ipv4.ICMPTypeTimeExceeded:
		body, isTE := msg.Body.(*icmp.TimeExceeded)
		if !isTE || len(body.Data) < 20 {
			return 0, 0, "", netip.Addr{}, false
		}
		ihl := int(body.Data[0]&0x0f) * 4
		if ihl < 20 || body.Data[9] != icmpProto || len(body.Data) < ihl+8 {
			return 0, 0, "", netip.Addr{}, false
		}
		inner := body.Data[ihl:]
		if inner[0] != byte(ipv4.ICMPTypeEcho) {
			return 0, 0, "", netip.Addr{}, false
		}
		dst := netip.AddrFrom4([4]byte(body.Data[16:20]))
		return int(binary.BigEndian.Uint16(inner[4:6])), int(binary.BigEndian.Uint16(inner[6:8])), "router", dst, true
	case ipv4.ICMPTypeEchoReply:
		body, isEcho := msg.Body.(*icmp.Echo)
		if !isEcho {
			return 0, 0, "", netip.Addr{}, false
		}
		return body.ID, body.Seq, "dest", from, true
	}
	return 0, 0, "", netip.Addr{}, false
}

// probePath sends rounds × maxTTL TTL-limited echoes toward the client's public address and records
// which TTLs answered, when, and whether the answering router is inside AS14593. Router and client
// addresses are never recorded (rule 7).
func (sess *Session) probePath(starlink []netip.Prefix) {
	rounds, maxTTL := sess.prm.PathRounds, sess.prm.PathMaxTtl
	dst := sess.clientAddr.Unmap()
	if !dst.Is4() {
		sess.setPathStatus(PathUnsupported)
		return
	}
	conn, err := icmp.ListenPacket("ip4:icmp", "0.0.0.0")
	if err != nil {
		sess.setPathStatus(PathFailed)
		return
	}
	defer conn.Close()
	pc := conn.IPv4PacketConn()
	id := rand.IntN(0xfffe) + 1
	hops := make([]protocol.HopRecord, rounds*maxTTL)
	var hopsMu sync.Mutex
	target := &net.IPAddr{IP: dst.AsSlice()}

	sendDone := make(chan time.Time, 1)
	go func() {
		defer func() { sendDone <- time.Now() }()
		for round := 0; round < rounds; round++ {
			for ttl := 1; ttl <= maxTTL; ttl++ {
				if sess.ctx.Err() != nil {
					return
				}
				seq := round*maxTTL + ttl
				b, err := parisEcho(id, seq)
				if err != nil || pc.SetTTL(ttl) != nil {
					return
				}
				hopsMu.Lock()
				hops[seq-1] = protocol.HopRecord{Type: "hop", TTL: ttl, Round: round, TSent: sess.now()}
				hopsMu.Unlock()
				if _, err := conn.WriteTo(b, target); err != nil {
					return
				}
				time.Sleep(pathSpacing)
			}
		}
	}()

	buf := make([]byte, 1500)
	sent := false
	deadline := time.Now().Add(pathWait)
	for {
		if !sent {
			select {
			case last := <-sendDone:
				sent, deadline = true, last.Add(pathWait)
			default:
			}
		}
		_ = conn.SetReadDeadline(deadline)
		n, peer, err := conn.ReadFrom(buf)
		if err != nil {
			var ne net.Error
			if !errors.As(err, &ne) || !ne.Timeout() {
				break
			}
			if !sent {
				deadline = time.Now().Add(pathWait)
				continue
			}
			if time.Now().Before(deadline) {
				continue
			}
			break
		}
		t := sess.now()
		var from netip.Addr
		if ip, isIP := peer.(*net.IPAddr); isIP {
			from, _ = netip.AddrFromSlice(ip.IP)
			from = from.Unmap()
		}
		gotID, seq, reply, target, ok := parseReply(buf[:n], from)
		if !ok || gotID != id || target != dst || seq < 1 || seq > len(hops) {
			continue
		}
		starlinkHop := from.IsValid() && containsAddr(starlink, from)
		hopsMu.Lock()
		if hop := &hops[seq-1]; hop.Type != "" && hop.TRecv == nil {
			hop.TRecv, hop.Reply, hop.Starlink = &t, reply, starlinkHop
		}
		hopsMu.Unlock()
	}
	if !sent {
		<-sendDone
	}

	sess.mu.Lock()
	for _, h := range hops {
		if h.Type != "" {
			sess.hops = append(sess.hops, h)
		}
	}
	sess.mu.Unlock()
	sess.setPathStatus(PathOK)
}

func (sess *Session) setPathStatus(status string) {
	sess.mu.Lock()
	sess.pathStatus = &protocol.PathStatusRecord{Type: "path_status", Status: status, T: sess.now()}
	sess.mu.Unlock()
}
