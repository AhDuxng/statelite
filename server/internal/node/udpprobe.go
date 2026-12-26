package node

import (
	"bytes"
	"crypto/rand"
	"encoding/binary"
	"errors"
	"fmt"
	"net"
	"net/netip"
	"slices"
	"sync"
	"sync/atomic"
	"time"

	"github.com/pion/logging"
	"github.com/pion/webrtc/v4"

	"github.com/statelite/statelite/server/internal/netclass"
	"github.com/statelite/statelite/server/internal/protocol"
)

const (
	udpLabel      = "probe"
	udpPacketSize = 32
	udpSeqSize    = 4
	udpNonceSize  = 8
	udpOfferWait  = 5 * time.Second
	udpOpenWait   = 5 * time.Second
	udpReportWait = 3 * time.Second
	udpGatherWait = 3 * time.Second
)

const (
	udpStatusOK          = "ok"
	udpStatusNoOffer     = "no_offer"
	udpStatusUnsupported = "unsupported"
	udpStatusFailed      = "failed"
)

// UDPProbe answers WebRTC offers on one UDP port. ICE-lite with the public address as the only
// candidate: the browser connects straight to the node, no STUN or TURN server (project rule 5).
type UDPProbe struct {
	api  *webrtc.API
	conn net.PacketConn
}

func NewUDPProbe(listen string, publicIPs []string) (*UDPProbe, error) {
	conn, err := net.ListenPacket("udp", listen)
	if err != nil {
		return nil, fmt.Errorf("listen udp %s: %w", listen, err)
	}
	var se webrtc.SettingEngine
	se.LoggerFactory = &logging.DefaultLoggerFactory{DefaultLogLevel: logging.LogLevelDisabled}
	se.SetLite(true)
	se.SetICEUDPMux(webrtc.NewICEUDPMux(nil, conn))
	se.SetNetworkTypes([]webrtc.NetworkType{webrtc.NetworkTypeUDP4, webrtc.NetworkTypeUDP6})
	if len(publicIPs) > 0 {
		rule := webrtc.ICEAddressRewriteRule{External: publicIPs, AsCandidateType: webrtc.ICECandidateTypeHost}
		if err := se.SetICEAddressRewriteRules(rule); err != nil {
			conn.Close()
			return nil, fmt.Errorf("udp public ips: %w", err)
		}
	}
	return &UDPProbe{api: webrtc.NewAPI(webrtc.WithSettingEngine(se)), conn: conn}, nil
}

func (u *UDPProbe) Close() error { return u.conn.Close() }

type udpChannel struct {
	pc     *webrtc.PeerConnection
	dc     atomic.Pointer[webrtc.DataChannel]
	opened chan struct{}
}

func (u *UDPProbe) answer(offer string, onEcho func(data []byte), fromClient func(address string) bool) (*udpChannel, string, error) {
	pc, err := u.api.NewPeerConnection(webrtc.Configuration{})
	if err != nil {
		return nil, "", fmt.Errorf("peer connection: %w", err)
	}
	ch := &udpChannel{pc: pc, opened: make(chan struct{})}
	pc.SCTP().Transport().ICETransport().OnSelectedCandidatePairChange(func(pair *webrtc.ICECandidatePair) {
		if !fromClient(pair.Remote.Address) {
			go pc.Close()
		}
	})
	var once sync.Once
	pc.OnDataChannel(func(dc *webrtc.DataChannel) {
		if dc.Label() != udpLabel {
			return
		}
		dc.OnOpen(func() {
			ch.dc.Store(dc)
			once.Do(func() { close(ch.opened) })
		})
		dc.OnMessage(func(msg webrtc.DataChannelMessage) {
			onEcho(msg.Data)
		})
	})
	if err := pc.SetRemoteDescription(webrtc.SessionDescription{Type: webrtc.SDPTypeOffer, SDP: offer}); err != nil {
		pc.Close()
		return nil, "", fmt.Errorf("remote description: %w", err)
	}
	answer, err := pc.CreateAnswer(nil)
	if err != nil {
		pc.Close()
		return nil, "", fmt.Errorf("answer: %w", err)
	}
	gathered := webrtc.GatheringCompletePromise(pc)
	if err := pc.SetLocalDescription(answer); err != nil {
		pc.Close()
		return nil, "", fmt.Errorf("local description: %w", err)
	}
	select {
	case <-gathered:
	case <-time.After(udpGatherWait):
		pc.Close()
		return nil, "", errors.New("ice gathering timeout")
	}
	return ch, pc.LocalDescription().SDP, nil
}

func (sess *Session) setupUDP(u *UDPProbe) {
	status := sess.openUDP(u)
	sess.mu.Lock()
	sess.udpStatus = &protocol.UDPStatusRecord{Type: "udp_status", Status: status, T: sess.now()}
	sess.mu.Unlock()
}

func (sess *Session) openUDP(u *UDPProbe) string {
	var offer string
	select {
	case offer = <-sess.udpOffers:
	case <-time.After(udpOfferWait):
		return udpStatusNoOffer
	case <-sess.ctx.Done():
		return udpStatusFailed
	}
	if offer == "" {
		return udpStatusUnsupported
	}
	ch, answer, err := u.answer(offer, sess.echoUDP, sess.udpFromClient)
	if err != nil {
		return udpStatusFailed
	}
	sess.send(protocol.UDPAnswer{Type: "udp_answer", Sdp: answer})
	select {
	case <-ch.opened:
		sess.udp = ch
		return udpStatusOK
	case <-time.After(udpOpenWait):
	case <-sess.ctx.Done():
	}
	ch.pc.Close()
	return udpStatusFailed
}

// udpFromClient accepts the address the token was issued for, or another Starlink address: a home may use IPv6 for
// the WebSocket and IPv4 for UDP. Anything else would mix a second network into the loss figures.
func (sess *Session) udpFromClient(address string) bool {
	remote, err := netip.ParseAddr(address)
	if err != nil || !sess.clientAddr.IsValid() {
		return false
	}
	if netclass.ClientPrefix(remote) == netclass.ClientPrefix(sess.clientAddr) {
		return true
	}
	remote = remote.Unmap()
	return slices.ContainsFunc(sess.pathPrefixes, func(p netip.Prefix) bool { return p.Contains(remote) })
}

// startUDP sends probes every udpIntervalMs until the returned stop function is called.
func (sess *Session) startUDP(phase string) func() {
	if sess.udp == nil {
		return func() {}
	}
	dc := sess.udp.dc.Load()
	stop := make(chan struct{})
	done := make(chan struct{})
	go func() {
		defer close(done)
		ticker := time.NewTicker(protocol.Ms(sess.prm.UDPIntervalMs))
		defer ticker.Stop()
		for {
			sess.sendUDP(dc, phase)
			select {
			case <-ticker.C:
			case <-stop:
				return
			case <-sess.ctx.Done():
				return
			}
		}
	}()
	return func() {
		close(stop)
		<-done
	}
}

func (sess *Session) sendUDP(dc *webrtc.DataChannel, phase string) {
	buf := make([]byte, udpPacketSize)
	var nonce [udpNonceSize]byte
	_, _ = rand.Read(nonce[:])
	sess.mu.Lock()
	seq := len(sess.udpProbes) + 1
	t := sess.now()
	sess.udpProbes = append(sess.udpProbes, protocol.UDPProbeRecord{Type: "udp", Seq: seq, Phase: phase, TSent: t, Buffered: dc.BufferedAmount()})
	sess.udpNonces = append(sess.udpNonces, nonce)
	sess.udpLastSent = t
	sess.mu.Unlock()
	binary.BigEndian.PutUint32(buf, uint32(seq))
	copy(buf[udpSeqSize:], nonce[:])
	if err := dc.Send(buf); err != nil {
		// Never sent, so not a loss: drop the record and reuse the sequence number.
		sess.mu.Lock()
		if len(sess.udpProbes) == seq {
			sess.udpProbes, sess.udpNonces = sess.udpProbes[:seq-1], sess.udpNonces[:seq-1]
		}
		sess.mu.Unlock()
	}
}

// echoUDP needs the probe's random bytes back, so an echo cannot be sent before the probe arrives.
func (sess *Session) echoUDP(data []byte) {
	t := sess.now()
	if len(data) < udpSeqSize+udpNonceSize {
		return
	}
	seq := int(binary.BigEndian.Uint32(data))
	sess.mu.Lock()
	defer sess.mu.Unlock()
	i := seq - 1
	if i < 0 || i >= len(sess.udpProbes) || sess.udpProbes[i].TRecv != nil || !bytes.Equal(sess.udpNonces[i][:], data[udpSeqSize:udpSeqSize+udpNonceSize]) {
		return
	}
	sess.udpProbes[i].TRecv = &t
	sess.lastUDPRttUs.Store(t - sess.udpProbes[i].TSent)
}

// finishUDP waits out the loss timeout after the last probe, then asks the browser which probes it
// received, which splits round-trip loss into downstream and upstream loss.
func (sess *Session) finishUDP() {
	if sess.udp == nil {
		return
	}
	defer sess.udp.pc.Close()
	sess.mu.Lock()
	wait := time.Duration(sess.udpLastSent+int64(sess.prm.UDPTimeoutMs)*1000-sess.now()) * time.Microsecond
	sess.mu.Unlock()
	if wait > 0 && !sess.sleep(wait) {
		return
	}
	sess.send(protocol.Envelope{Type: "udp_report_request"})
	select {
	case received := <-sess.udpReports:
		sess.mu.Lock()
		sess.udpReport = &protocol.UDPReportRecord{Type: "udp_report", T: sess.now(), Received: received}
		sess.mu.Unlock()
	case <-time.After(udpReportWait):
	case <-sess.ctx.Done():
	}
}
